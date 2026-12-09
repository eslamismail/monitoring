import os
import json
import numpy as np
import psutil
import time
import logging

# Suppress TensorFlow logging to clean up logs
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '2' 
import tensorflow as tf
from tensorflow.keras import layers, Sequential, callbacks, Model
from tensorflow.keras.models import load_model

# Further suppress TF retracing warnings
tf.get_logger().setLevel('ERROR')

import onnxruntime as ort
from datetime import datetime
from typing import List, Dict, Any, Tuple
from device_id import DeviceId, normalize_device_id
from utils import process_metrics, create_sequences, DataScaler, DoubleExponentialSmoothing
from config import ml_config, WINDOW_SIZE, FEATURE_COUNT, FEATURE_INDICES

# Forecast the worst state over the next hour (12 x 5-minute steps).
FORECAST_HORIZON = 12

STORAGE_PATH = "/app/storage/models"

# Configure logging
logger = logging.getLogger("ml-engine")

class AttentionLayer(layers.Layer):
    """
    Simple self-attention layer for weighting time steps in a sequence.
    """
    def __init__(self, **kwargs):
        super(AttentionLayer, self).__init__(**kwargs)

    def build(self, input_shape):
        self.W = self.add_weight(name="att_weight", shape=(input_shape[-1], 1), initializer="normal")
        self.b = self.add_weight(name="att_bias", shape=(input_shape[1], 1), initializer="zeros")
        super(AttentionLayer, self).build(input_shape)

    def call(self, x):
        e = tf.math.tanh(tf.matmul(x, self.W) + self.b)
        a = tf.nn.softmax(e, axis=1)
        output = x * a
        return tf.reduce_sum(output, axis=1)

    def compute_output_shape(self, input_shape):
        return (input_shape[0], input_shape[-1])

    def get_config(self):
        return super(AttentionLayer, self).get_config()

class GatedLinearUnit(layers.Layer):
    """
    Gated Linear Unit (GLU) for adaptive information flow control.
    """
    def __init__(self, units, **kwargs):
        super(GatedLinearUnit, self).__init__(**kwargs)
        self.units = units
        self.dense = layers.Dense(units * 2)

    def call(self, inputs):
        x = self.dense(inputs)
        value, gate = tf.split(x, num_or_size_splits=2, axis=-1)
        return value * tf.sigmoid(gate)

    def get_config(self):
        config = super(GatedLinearUnit, self).get_config()
        config.update({"units": self.units})
        return config

class GatedResidualNetwork(layers.Layer):
    """
    Gated Residual Network (GRN) to enable skip connections and adaptive filtering.
    """
    def __init__(self, units, dropout_rate=0.1, **kwargs):
        super(GatedResidualNetwork, self).__init__(**kwargs)
        self.units = units
        self.dropout_rate = dropout_rate
        self.dense1 = layers.Dense(units, activation='elu')
        self.dense2 = layers.Dense(units)
        self.glu = GatedLinearUnit(units)
        self.dropout = layers.Dropout(dropout_rate)
        self.layernorm = layers.LayerNormalization()
        self.project = None

    def build(self, input_shape):
        input_dim = input_shape[-1]
        if input_dim != self.units:
            self.project = layers.Dense(self.units)
        super(GatedResidualNetwork, self).build(input_shape)

    def call(self, inputs, training=None):
        x = self.dense1(inputs)
        x = self.dense2(x)
        x = self.dropout(x, training=training)
        x = self.glu(x)
        
        residual = inputs
        if self.project is not None:
            residual = self.project(residual)
            
        return self.layernorm(x + residual)

    def get_config(self):
        config = super(GatedResidualNetwork, self).get_config()
        config.update({
            "units": self.units,
            "dropout_rate": self.dropout_rate
        })
        return config

class PositionalEncoding(layers.Layer):
    """
    Injects positional information into the input sequence using sinusoidal values.
    """
    def __init__(self, **kwargs):
        super(PositionalEncoding, self).__init__(**kwargs)

    def call(self, inputs):
        seq_len = tf.shape(inputs)[1]
        d_model = tf.shape(inputs)[2]
        
        position = tf.cast(tf.range(seq_len)[:, tf.newaxis], tf.float32)
        # Calculate division term based on d_model dimension
        div_term = tf.exp(tf.range(0, d_model, 2, dtype=tf.float32) * -(tf.math.log(10000.0) / tf.cast(d_model, tf.float32)))
        
        pos_enc_sin = tf.sin(position * div_term)
        pos_enc_cos = tf.cos(position * div_term)
        
        # Concatenate and trim if odd dimension
        pos_enc = tf.concat([pos_enc_sin, pos_enc_cos], axis=-1)
        pos_enc = pos_enc[:, :d_model]
        
        # Add to the input batch
        return inputs + pos_enc[tf.newaxis, :, :]

    def get_config(self):
        return super(PositionalEncoding, self).get_config()

def _num(metrics: Dict[str, Any], key: str) -> float:
    try:
        return float(metrics.get(key, 0) or 0)
    except (TypeError, ValueError):
        return 0.0


def calculate_solutions(metrics: Dict[str, Any], anomaly_score: float) -> List[str]:
    """Plain-language recommendations, most urgent first.

    Each line says what is wrong (with the actual value) and what to do about
    it, so an operator can act on it without interpreting jargon. The UI shows
    the first few, so ordering by urgency matters.
    """
    cpu = _num(metrics, 'cpu')
    memory = _num(metrics, 'memory')
    disk = _num(metrics, 'disk')
    processes = int(_num(metrics, 'processes'))
    http_users = int(_num(metrics, 'http_users'))
    https_users = int(_num(metrics, 'https_users'))
    net_in = _num(metrics, 'net_in')
    net_out = _num(metrics, 'net_out')

    # (priority, text): 0 = act now, 1 = act soon, 2 = keep an eye on it
    items: List[tuple] = []

    if disk > 95:
        items.append((0, f"Disk is almost full ({disk:.0f}% used). Free space now: delete old logs and temp files, or the server may stop writing data."))
    elif disk > 85:
        items.append((1, f"Disk space is getting low ({disk:.0f}% used). Plan a cleanup or add storage soon."))

    if memory > 90:
        items.append((0, f"Memory is nearly exhausted ({memory:.0f}% used). Find the process using the most memory and restart it; the server may slow down or crash."))
    elif memory > 80:
        items.append((1, f"Memory usage is high ({memory:.0f}%). Check which services use the most memory."))

    if cpu > 85:
        items.append((0, f"CPU is overloaded ({cpu:.0f}%). Look for stuck or runaway processes and stop them."))
    elif cpu > 70:
        items.append((1, f"CPU usage is high ({cpu:.0f}%). Keep an eye on which processes are busiest."))

    if (net_in + net_out) > 100 * ml_config.defaults.netDivisor:
        items.append((1, "Network traffic is unusually heavy. Check for large transfers or a possible traffic attack."))

    if anomaly_score > 0.8:
        items.append((1, "The server is behaving very differently from its normal pattern. Review recent changes, deployments or new workloads."))

    if processes > 500:
        items.append((2, f"A lot of processes are running ({processes}). Close services that aren't needed."))
    if http_users > 100:
        items.append((2, f"Many unencrypted (HTTP) connections ({http_users}). Check the traffic and redirect it to HTTPS where possible."))
    if https_users > 200:
        items.append((2, f"High number of users ({https_users} HTTPS connections). Consider adding capacity if response times increase."))

    if not items:
        if cpu > 60 or memory > 60:
            return [f"Everything is within safe limits, but usage is rising (CPU {cpu:.0f}%, memory {memory:.0f}%). No action needed yet."]
        return ["All good: the server is running normally. No action needed."]

    items.sort(key=lambda x: x[0])
    return [text for _, text in items]

def get_ts(m: Dict[str, Any]) -> float:
    ca = m.get('collected_at')
    if ca is None:
        ca = m.get('timestamp') # Fallback if already grouped
    
    if isinstance(ca, str):
        try:
            return datetime.fromisoformat(ca.replace('Z', '+00:00')).timestamp()
        except Exception as e:
            logger.debug(f"Failed parsing string timestamp '{ca}': {e}")
            return time.time()
    try:
        # Assume numeric (millis)
        return float(ca) / 1000.0
    except (TypeError, ValueError) as e:
        logger.debug(f"Failed parsing numeric timestamp '{ca}': {e}")
        return time.time()

def get_device_path(device_id: DeviceId, device_name: str = None) -> str:
    # Folder name = canonical device id ("12" or a UUID); normalizing also
    # guarantees no path separators can reach the filesystem.
    folder_name = normalize_device_id(device_id)
    path = os.path.join(STORAGE_PATH, folder_name)
    try:
        if os.path.exists(STORAGE_PATH) and not os.path.isdir(STORAGE_PATH):
            logger.warning(f"STORAGE_PATH {STORAGE_PATH} is not a directory. Removing and recreating...")
            os.remove(STORAGE_PATH)
        os.makedirs(STORAGE_PATH, exist_ok=True)

        if not os.path.exists(path):
            logger.info(f"Creating storage directory for device {device_id}: {path}")
            os.makedirs(path, exist_ok=True)
        elif not os.path.isdir(path):
            logger.warning(f"Storage path {path} exists but is not a directory! Attempting to fix...")
            if os.path.isfile(path) or os.path.islink(path):
                os.remove(path)
            elif os.path.isdir(path):
                import shutil
                shutil.rmtree(path)
            os.makedirs(path, exist_ok=True)
        return path
    except Exception as e:
        logger.error(f"Failed to ensure storage directory {path}: {e}")
        try:
            os.makedirs(path, exist_ok=True)
        except Exception:
            pass
        return path


class MLEngine:
    def __init__(self):
        self.anomaly_session = None
        self._load_anomaly_model()
        self._model_cache = {}  # {path: {"resource": model, "mtime": mtime, "last_accessed": ts}}
        self._scaler_cache = {} # {path: {"resource": scaler, "mtime": mtime, "last_accessed": ts}}
        self._training_statuses = {} # Shared manager proxy dict from main.py
        self._process = psutil.Process()
        self._max_cache_ram_bytes = 2 * 1024 * 1024 * 1024 # 2GB limit

    def set_training_statuses(self, statuses):
        """Setter for shared training status state"""
        self._training_statuses = statuses

    def _load_anomaly_model(self):
        """Load global anomaly model (not part of per-device caching)"""
        anomaly_path = os.path.join(STORAGE_PATH, "anomaly_model.onnx")
        if os.path.exists(anomaly_path):
            try:
                self.anomaly_session = ort.InferenceSession(anomaly_path)
            except Exception as e:
                print(f"Error loading anomaly model: {e}")

    def _prune_cache_if_needed(self):
        """Evict oldest models if process memory usage exceeds limit"""
        current_rss = self._process.memory_info().rss
        if current_rss < self._max_cache_ram_bytes:
            return

        logger.info(f"Memory limit reached ({current_rss / 1024**3:.2f}GB / {self._max_cache_ram_bytes / 1024**3:.2f}GB). Pruning cache...")
        
        # Combine all cacheable items for global LRU pruning
        all_items = []
        for path, data in self._model_cache.items():
            all_items.append((path, data['last_accessed'], self._model_cache))
        for path, data in self._scaler_cache.items():
            all_items.append((path, data['last_accessed'], self._scaler_cache))
            
        if not all_items:
            return

        # Sort by last_accessed ascending (oldest first)
        all_items.sort(key=lambda x: x[1])
        
        # Evict 25% of the cache or at least 1 item
        target_evict = max(1, len(all_items) // 4)
        clear_count = 0
        
        for path, _, cache_dict in all_items:
            if clear_count >= target_evict:
                break
            logger.info(f"Evicting from cache: {path}")
            del cache_dict[path]
            clear_count += 1
            
        import gc
        gc.collect()
        
        # Check memory again after eviction
        new_rss = self._process.memory_info().rss
        logger.info(f"Memory after eviction: {new_rss / 1024**3:.2f}GB")
        
        # Only if memory is still exceeding the limit AND we still have cached models,
        # we perform a full clear of model cache and session reset.
        if new_rss >= self._max_cache_ram_bytes and self._model_cache:
            logger.warning("Memory still high after eviction. Performing full cache clear and session reset.")
            self._model_cache.clear()
            tf.keras.backend.clear_session()
            gc.collect()

    def _get_resource(self, path: str, cache: dict, loader_func):
        """Generic resource loader with caching, mtime check and LRU pruning"""
        # Support both .keras and .h5 if path doesn't have extension but we know the base
        base_path = path
        if not os.path.exists(path):
            if path.endswith('.keras'):
                alt_path = path.replace('.keras', '.h5')
                if os.path.exists(alt_path): path = alt_path
            elif path.endswith('.h5'):
                alt_path = path.replace('.h5', '.keras')
                if os.path.exists(alt_path): path = alt_path

        if not os.path.exists(path):
            return None
        
        mtime = os.path.getmtime(path)
        cached = cache.get(path)
        
        if cached and cached['mtime'] == mtime:
            cached['last_accessed'] = time.time()
            return cached['resource']
        
        # Pre-emptively prune if we are already close to the limit
        self._prune_cache_if_needed()
        
        # Load and cache with error handling
        try:
            logger.info(f"Loading resource from disk: {path}")
            resource = loader_func(path)
            
            # If it's a Keras model, pre-warm it to avoid retracing on first predict
            if hasattr(resource, 'predict'):
                dummy_input = np.zeros((1, WINDOW_SIZE, FEATURE_COUNT), dtype=np.float32)
                try:
                    resource(dummy_input, training=False)
                except Exception as warm_err:
                    logger.debug(f"Warm up via direct call failed, trying .predict: {warm_err}")
                    try:
                        resource.predict(dummy_input, verbose=0)
                    except Exception as pred_err:
                        logger.warning(f"Could not warm up model: {pred_err}")
                
            cache[path] = {
                "resource": resource,
                "mtime": mtime,
                "last_accessed": time.time()
            }
            logger.info(f"Successfully loaded and cached: {path}")
            return resource
        except Exception as e:
            logger.error(f"Failed to load resource {path}: {e}", exc_info=True)
            return None

    def train(self, device_id: DeviceId, specs: Dict[str, Any], raw_metrics: List[Dict[str, Any]], throttle_delay_ms: int = 0, device_name: str = None):
        train_started_at = time.perf_counter()
        device_path = get_device_path(device_id, device_name)
        
        based_on_data_days = 0.0
        data_start_date = None
        data_end_date = None
        if raw_metrics:
            try:
                first_ts = get_ts(raw_metrics[0])
                last_ts = get_ts(raw_metrics[-1])
                based_on_data_days = max(0, (last_ts - first_ts) / 86400.0)
                data_start_date = datetime.fromtimestamp(first_ts).isoformat()
                data_end_date = datetime.fromtimestamp(last_ts).isoformat()
            except Exception as e:
                logger.debug(f"Error calculating dates from raw metrics: {e}")

        grouped_data = process_metrics(raw_metrics, specs)
        
        # Enforce minimum training set size to combat overfitting
        MIN_TRAIN_POINTS = 288 # 24 hours of 5-minute data
        if len(grouped_data) < MIN_TRAIN_POINTS:
            return {"success": False, "error": f"Insufficient data to train device model. Need at least {MIN_TRAIN_POINTS} points (24 hours), but have {len(grouped_data)}."}

        # 0. Calculate Initial Solutions
        latest = grouped_data[-1]
        solutions = calculate_solutions(latest, 0.5) # Initial estimate

        # 1. Prepare Sequences
        # Target = worst hours_to_failure over the next FORECAST_HORIZON steps (true forecasting).
        sequences, targets = create_sequences(grouped_data, WINDOW_SIZE, specs, horizon=FORECAST_HORIZON)

        # ─── TRAIN/VAL SPLIT BEFORE SCALING ───
        # Temporal split with a purge gap: windows overlap by up to WINDOW_SIZE + horizon steps,
        # so without the gap validation windows contain training data (leakage -> inflated accuracy).
        gap = WINDOW_SIZE + FORECAST_HORIZON
        split_idx = int(len(sequences) * 0.8)
        train_seqs = sequences[:split_idx]
        train_targets = targets[:split_idx]
        val_seqs = sequences[split_idx + gap:]
        val_targets = targets[split_idx + gap:]
        if len(val_seqs) < 10:
            return {"success": False, "error": "Insufficient data for a leak-free validation split."}
        
        # Flatten training only for scaler fitting
        flattened_train = train_seqs.reshape(-1, FEATURE_COUNT)
        scaler = DataScaler(FEATURE_COUNT)
        scaler.fit(flattened_train)
        
        # Scale both sets using training scaler
        X_train = np.array([scaler.transform(seq) for seq in train_seqs])
        X_val = np.array([scaler.transform(seq) for seq in val_seqs])
        
        # Normalize targets in log space: hours span 0.1 .. 26k, a linear scale makes the
        # critical low-hours region (what users care about) almost invisible to the loss.
        norm_factor = ml_config.longevity.baseLifeDays * 24
        log_norm = np.log1p(norm_factor)
        y_train = np.log1p(train_targets) / log_norm
        y_val = np.log1p(val_targets) / log_norm

        # Scale model complexity based on training data size
        num_points = len(grouped_data)
        if num_points < 1000:
            lstm_units = 16
            ae_units = 16
            ae_mid_units = 8
            attention_heads = 2
            key_dim = 8
            dense_units = 8
            dropout_rate = 0.3
            epochs = min(30, ml_config.training.get("epochs", 50))
        else:
            lstm_units = 64
            ae_units = 32
            ae_mid_units = 16
            attention_heads = 4
            key_dim = 16
            dense_units = 16
            dropout_rate = 0.2
            epochs = ml_config.training.get("epochs", 50)

        # 2. Train Temporal Fusion Transformer (TFT) Predictor
        inputs = layers.Input(shape=(WINDOW_SIZE, FEATURE_COUNT))
        
        # Gated Residual Processing over inputs
        x = GatedResidualNetwork(lstm_units, dropout_rate=dropout_rate)(inputs)
        
        # Recurrent temporal processing (Sequence-to-Sequence layer)
        lstm_out = layers.LSTM(lstm_units, return_sequences=True)(x)
        lstm_out = GatedResidualNetwork(lstm_units, dropout_rate=dropout_rate)(lstm_out)
        
        # Inject positional encoding before MultiHeadAttention
        lstm_out_pe = PositionalEncoding()(lstm_out)
        
        # Temporal Multi-Head Self-Attention
        attn_out = layers.MultiHeadAttention(num_heads=attention_heads, key_dim=key_dim)(lstm_out_pe, lstm_out_pe)
        attn_out = layers.Dropout(0.1)(attn_out)
        
        # Gated skip connection around attention
        attn_gate = GatedLinearUnit(lstm_units)(attn_out)
        attn_combined = layers.LayerNormalization()(lstm_out + attn_gate)
        
        # Feed-forward processing (GRN)
        ff_out = GatedResidualNetwork(lstm_units // 2, dropout_rate=0.1)(attn_combined)
        
        # Temporal attention pooling to compress time steps
        pooled = AttentionLayer()(ff_out)
        
        # Dense context projection
        dense1 = layers.Dense(dense_units, activation='relu')(pooled)
        dense1 = layers.LayerNormalization()(dense1)
        dense1 = layers.Dropout(0.1)(dense1)
        
        outputs = layers.Dense(1)(dense1)
        
        model = Model(inputs=inputs, outputs=outputs, name="Temporal_Fusion_Transformer")
        
        model.compile(
            optimizer=tf.keras.optimizers.Adam(learning_rate=ml_config.training.get("learningRate", 0.001)), 
            loss='huber',
            metrics=['mae', 'mape']
        )
        
        stop_callback = callbacks.EarlyStopping(
            monitor='val_loss', 
            patience=ml_config.training.get("patience", 15), 
            restore_best_weights=True
        )
        
        lr_callback = callbacks.ReduceLROnPlateau(
            monitor='val_loss', 
            factor=0.5, 
            patience=5, 
            min_lr=1e-6,
            verbose=1
        )
        
        history = model.fit(
            X_train, 
            y_train, 
            epochs=epochs, 
            batch_size=ml_config.training.get("batchSize", 64),
            verbose=2, 
            validation_data=(X_val, y_val),
            # Each sample is a self-contained window (order lives inside it), so shuffling
            # training windows is safe and gives far better SGD generalisation. Val stays held-out.
            shuffle=True,
            callbacks=[stop_callback, lr_callback]
        )

        # Evaluate model performance on validation set
        try:
            val_predictions = np.expm1(model.predict(X_val, verbose=0).flatten() * log_norm)
            val_targets_actual = val_targets.flatten() # already in hours

            mae = float(np.mean(np.abs(val_predictions - val_targets_actual)))
            rmse = float(np.sqrt(np.mean(np.square(val_predictions - val_targets_actual))))
            # sMAPE is bounded (0..200) and not dominated by tiny denominators like MAPE.
            mape = float(np.mean(
                2 * np.abs(val_predictions - val_targets_actual)
                / np.clip(np.abs(val_predictions) + np.abs(val_targets_actual), 1e-3, None)
            ) * 100)
            # Naive baseline (persistence: future = current value). Skill > 0 means the model beats it.
            naive = np.array([grouped_data[split_idx + gap + i + WINDOW_SIZE - 1]['hours_to_failure']
                              for i in range(len(val_targets_actual))])
            naive_mae = float(np.mean(np.abs(naive - val_targets_actual)))
            skill = float(1 - mae / naive_mae) if naive_mae > 1e-9 else 0.0
            
            # R2 Score
            y_bar = np.mean(val_targets_actual)
            ss_tot = np.sum((val_targets_actual - y_bar)**2)
            ss_res = np.sum((val_targets_actual - val_predictions)**2)
            r2 = float(1 - (ss_res / (ss_tot + 1e-9)))
            
            metrics = {
                "mae": round(mae, 2),
                "rmse": round(rmse, 2),
                "mape": round(mape, 2),
                "r2": round(r2, 4),
                "naive_mae": round(naive_mae, 2),
                "skill_vs_naive": round(skill, 4),
            }
        except Exception as e:
            logger.warning(f"Error calculating regression metrics: {e}")
            metrics = {
                "mae": 0.0,
                "rmse": 0.0,
                "mape": 99.0,
                "r2": 0.0
            }
        
        # 3. Capacity Model using Double Exponential Smoothing
        y_cap = np.array([d['capacity'] for d in grouped_data])
        # Fitted alpha/beta + damped trend: a 288-step linear extrapolation of a fixed trend diverges.
        des = DoubleExponentialSmoothing.fit_best(y_cap.tolist(), phi=0.98)
        cap_model = {
            "model_type": "double_exponential_smoothing",
            "level": float(des.level),
            "trend": float(des.trend),
            "alpha": float(des.alpha),
            "beta": float(des.beta),
            "phi": float(des.phi),
            "initialized": bool(des.initialized)
        }
            
        # 3. Save Capacity Model
        # Ensure path still exists (might have been deleted during long training)
        device_path = get_device_path(device_id, device_name)
        try:
            with open(os.path.join(device_path, "capacity_model.json"), "w") as f:
                json.dump(cap_model, f)
        except Exception as e:
            logger.error(f"Failed to save capacity_model for device {device_id}: {e}")
            return {"success": False, "error": f"IO Error saving capacity model: {str(e)}"}

        # 4. Train Symmetric Bottleneck Autoencoder
        ae_model = Sequential([
            layers.Input(shape=(WINDOW_SIZE, FEATURE_COUNT)),
            layers.LSTM(lstm_units, return_sequences=True),
            layers.LSTM(ae_units, return_sequences=True),
            layers.LSTM(ae_mid_units, return_sequences=False), # Bottleneck
            layers.RepeatVector(WINDOW_SIZE),
            layers.LSTM(ae_mid_units, return_sequences=True),
            layers.LSTM(ae_units, return_sequences=True),
            layers.LSTM(lstm_units, return_sequences=True),
            layers.TimeDistributed(layers.Dense(FEATURE_COUNT))
        ])
        
        ae_model.compile(optimizer='adam', loss='mse')
        ae_model.fit(
            X_train, 
            X_train, 
            epochs=max(5, epochs // 2), 
            batch_size=ml_config.training.get("batchSize", 64),
            verbose=2,
            validation_data=(X_val, X_val),
            shuffle=False,
            callbacks=[callbacks.EarlyStopping(patience=5, restore_best_weights=True)]
        )
        
        # 5. Dynamic Anomaly Threshold from held-out data.
        # Training errors are optimistic (AE memorised them) and right-skewed, so mean+3σ was wrong
        # both ways. Use the 99th percentile of validation reconstruction error instead.
        val_reconstructions = ae_model.predict(X_val, verbose=0)
        val_errors = np.mean(np.square(X_val - val_reconstructions), axis=(1, 2))
        err_mean = float(np.mean(val_errors))
        err_std = float(np.std(val_errors))
        anomaly_threshold = max(float(np.percentile(val_errors, 99)), 1e-6)
        logger.info(f"Dynamic anomaly threshold for device {device_id}: {anomaly_threshold:.6f} (μ={err_mean:.6f}, σ={err_std:.6f})")

        # 5. Final Save and Cleanup
        # Final directory check before bulk saves
        device_path = get_device_path(device_id, device_name)
        version = int(time.time())
        
        metadata = {
            "active_version": version,
            "anomaly_threshold": anomaly_threshold,
            "error_stats": {"mean": err_mean, "std": err_std},
            "norm_factor": norm_factor,
            "target_transform": "log1p",
            "forecast_horizon": FORECAST_HORIZON,
            "based_on_data_days": based_on_data_days,
            "data_start_date": data_start_date,
            "data_end_date": data_end_date,
            "solutions": solutions,
            "metrics": metrics,
            "accuracy": round(max(0.0, 100.0 - metrics["mape"]), 2),
            "training_duration_seconds": round(time.perf_counter() - train_started_at, 2),
            "last_training": datetime.now().isoformat()
        }
        
        try:
            ae_path = os.path.join(device_path, f"autoencoder_{version}.keras")
            model_path = os.path.join(device_path, f"model_{version}.keras")
            scaler_path = os.path.join(device_path, f"scaler_{version}.json")
            
            # 1. Save all versioned model files
            model.save(model_path)
            ae_model.save(ae_path)
            with open(scaler_path, "w") as f:
                json.dump(scaler.to_json(), f)
                
            # 2. Save metadata atomically to temp file, then rename it
            meta_path = os.path.join(device_path, "metadata.json")
            meta_tmp_path = os.path.join(device_path, "metadata.json.tmp")
            with open(meta_tmp_path, "w") as f:
                json.dump(metadata, f)
            os.replace(meta_tmp_path, meta_path) # Atomic operation
            
            # 3. ONLY after metadata is atomically written, clean up old versions
            for filename in os.listdir(device_path):
                if filename.startswith(("model_", "autoencoder_", "scaler_")) and str(version) not in filename:
                    try:
                        os.remove(os.path.join(device_path, filename))
                    except Exception as e:
                        logger.debug(f"Failed to remove old file {filename}: {e}")
            
            # Cleanup legacy files if they exist to save space
            for ext in ['h5', 'hdf5']:
                for m_name in ['model', 'autoencoder']:
                    old_path = os.path.join(device_path, f"{m_name}.{ext}")
                    if os.path.exists(old_path): 
                        try:
                            os.remove(old_path)
                        except Exception as e:
                            logger.debug(f"Failed to remove old legacy file {old_path}: {e}")
        except Exception as e:
            logger.error(f"Failed to save model files for device {device_id}: {e}")
            return {"success": False, "error": f"IO Error saving final models: {str(e)}"}

        # Clear memory after heavy training session explicitly deleting references
        del model
        del ae_model
        import gc
        gc.collect()
        tf.keras.backend.clear_session()

        return {"success": True, "scaler": scaler.to_json()}

    def predict(self, device_id: DeviceId, specs: Dict[str, Any], history_metrics: List[Dict[str, Any]], latest_metrics: Dict[str, Any], device_name: str = None):
        device_path = get_device_path(device_id, device_name)
        needs_retraining = False
        
        # 1. Check if training is already in progress or recently failed
        current_status = self._training_statuses.get(device_id)
        is_training = current_status and current_status.get("status") in ["queued", "training"]
        
        recently_failed = False
        if current_status and current_status.get("status") == "failed":
            if (time.time() - current_status.get("last_updated", 0)) < 3600: # 1 hour cooldown
                recently_failed = True

        # 2. Check if models exist
        # We first check if metadata.json exists to retrieve the version
        meta_path = os.path.join(device_path, "metadata.json")
        active_version = None
        if os.path.exists(meta_path):
            try:
                with open(meta_path, "r") as f:
                    meta_data = json.load(f)
                    active_version = meta_data.get("active_version")
            except Exception as e:
                logger.debug(f"Error reading metadata.json for device {device_id}: {e}")

        if active_version:
            model_path = os.path.join(device_path, f"model_{active_version}.keras")
            ae_path = os.path.join(device_path, f"autoencoder_{active_version}.keras")
            scaler_path = os.path.join(device_path, f"scaler_{active_version}.json")
        else:
            model_path = os.path.join(device_path, "model.keras")
            ae_path = os.path.join(device_path, "autoencoder.keras")
            scaler_path = os.path.join(device_path, "scaler.json")
            
        cap_path = os.path.join(device_path, "capacity_model.json")
        
        if not all(os.path.exists(p) for p in [model_path, ae_path, scaler_path, cap_path]):
            if recently_failed:
                return {"status": "training_failed"}
            if is_training:
                return {"status": "training"}
            return {"status": "training_required"}

        # 3. Check for model freshness
        try:
            model_mtime = os.path.getmtime(model_path)
            age_hours = (time.time() - model_mtime) / 3600
            if age_hours > ml_config.training.get("retrainIntervalHours", 24):
                if not recently_failed:
                    logger.info(f"Model for device {device_id} is stale ({age_hours:.1f}h). Flagging for retraining.")
                    needs_retraining = True
                else:
                    logger.info(f"Model for device {device_id} is stale, but a recent training attempt failed. On cooldown.")
        except Exception as e:
            logger.debug(f"Failed to check model age for {model_path}: {e}")

        # Load resources
        custom_objects = {
            "AttentionLayer": AttentionLayer,
            "GatedLinearUnit": GatedLinearUnit,
            "GatedResidualNetwork": GatedResidualNetwork,
            "PositionalEncoding": PositionalEncoding
        }
        model = self._get_resource(model_path, self._model_cache, lambda p: tf.keras.models.load_model(p, custom_objects=custom_objects))
        ae_model = self._get_resource(ae_path, self._model_cache, tf.keras.models.load_model)
        
        def load_scaler(path):
            with open(path, "r") as f:
                return DataScaler.from_json(json.load(f))
        
        scaler = self._get_resource(scaler_path, self._scaler_cache, load_scaler)
        
        with open(cap_path, "r") as f:
            cap_data = json.load(f)

        # Load metadata for dynamic threshold
        metadata = {}
        if os.path.exists(meta_path):
            with open(meta_path, "r") as f:
                metadata = json.load(f)
        
        anomaly_threshold = metadata.get("anomaly_threshold", ml_config.validation.threshold)
        norm_factor = metadata.get("norm_factor", ml_config.longevity.baseLifeDays * 24)
        accuracy = metadata.get("accuracy", 95.0)

        # Calculate data duration
        based_on_data_days = metadata.get("based_on_data_days", 0.0)
        data_start_date = metadata.get("data_start_date")
        data_end_date = metadata.get("data_end_date")
        
        if not based_on_data_days and history_metrics:
            try:
                first_ts = get_ts(history_metrics[0])
                last_ts = get_ts(history_metrics[-1])
                based_on_data_days = max(0.01, (last_ts - first_ts) / 86400.0)
                data_start_date = datetime.fromtimestamp(first_ts).isoformat()
                data_end_date = datetime.fromtimestamp(last_ts).isoformat()
            except Exception as e:
                logger.debug(f"Failed to calculate dates from history metrics: {e}")

        processed_history = process_metrics(history_metrics, specs)
        
        if len(processed_history) < WINDOW_SIZE:
            last = processed_history[-1] if processed_history else latest_metrics
            while len(processed_history) < WINDOW_SIZE:
                processed_history.insert(0, last)

        sequences, _ = create_sequences(processed_history, WINDOW_SIZE, specs)
        last_sequence = sequences[-1]
        
        scaled_sequence = scaler.transform(last_sequence)
        input_tensor = np.expand_dims(scaled_sequence.astype(np.float32), axis=0)
        
        # Safe runtime shape verification replacing asserts for production compatibility
        if input_tensor.shape != (1, WINDOW_SIZE, FEATURE_COUNT):
            raise ValueError(f"Input shape mismatch: expected (1, {WINDOW_SIZE}, {FEATURE_COUNT}), got {input_tensor.shape}")

        sanity_predicted_hours = 0.0
        if processed_history:
            sanity_predicted_hours = float(processed_history[-1].get('hours_to_failure', 0.0))

        # Run Predictions
        # Optimized: Using direct call instead of .predict() for small samples 
        # to avoid overhead and retracing warnings
        input_tensor_tf = tf.convert_to_tensor(input_tensor, dtype=tf.float32)

        # Longevity Forecast (LSTM)
        raw_prediction = float(model(input_tensor_tf, training=False).numpy()[0][0])
        raw_prediction = max(0.001, raw_prediction)
        if metadata.get("target_transform") == "log1p":
            neural_predicted_hours = float(np.expm1(min(raw_prediction, 1.2) * np.log1p(norm_factor)))
        else:  # models trained before the log-target change
            neural_predicted_hours = raw_prediction * norm_factor
        
        # Reconstruction Error (Autoencoder)
        decoded = ae_model(input_tensor_tf, training=False).numpy()
        reconstruction_error = float(np.mean(np.square(scaled_sequence - decoded[0])))

        # ─── Physical Stress Overlay (The "Objectivity Guard") ───
        # Ensure that objectively high resource usage is ALWAYS flagged, 
        # even if the AI model has "accepted" it as a baseline.
        cpu_val = latest_metrics.get('cpu', 0)
        if isinstance(cpu_val, dict): cpu_val = cpu_val.get('value', 0)
        
        mem_val = latest_metrics.get('memory', 0)
        if isinstance(mem_val, dict): mem_val = mem_val.get('value', 0)
        
        disk_val = latest_metrics.get('disk', 0)
        if isinstance(disk_val, dict): disk_val = disk_val.get('value', 0)
        
        # Ensure they are numeric
        try:
            cpu_val = float(cpu_val or 0)
            mem_val = float(mem_val or 0)
            disk_val = float(disk_val or 0)
        except (ValueError, TypeError):
            cpu_val, mem_val, disk_val = 0, 0, 0
        
        stress_anomaly_boost = 0.0
        if cpu_val > 90 or mem_val > 95 or disk_val > 98:
            stress_anomaly_boost = 0.9 # Extreme stress
        elif cpu_val > 85 or mem_val > 90 or disk_val > 95:
            stress_anomaly_boost = 0.7 # High stress
        elif cpu_val > 75 or mem_val > 80 or disk_val > 90:
            stress_anomaly_boost = 0.4 # Moderate stress

        # Anomaly Score relative to dynamic threshold, blended with physical stress
        neural_anomaly_score = min(1.0, reconstruction_error / (anomaly_threshold or 1e-9))
        
        # Soft-blending formula to preserve neural model variance under physical stress
        anomaly_score = stress_anomaly_boost + (1.0 - stress_anomaly_boost) * neural_anomaly_score

        # 6. Calculate Dynamic Solutions
        solutions = calculate_solutions(processed_history[-1] if processed_history else latest_metrics, anomaly_score)

        system_insight = 'Stable'
        if anomaly_score > 0.85:
            system_insight = 'Critical Load'
        elif anomaly_score > 0.6:
            system_insight = 'Deviated State'
        elif processed_history:
            system_insight = str(processed_history[-1].get('system_insight', 'Stable'))

        # Feature Importance from reconstruction error attribution + Physical Stress bias
        neural_feature_importance = {"cpu": 25, "memory": 25, "disk": 25, "network": 25}
        feature_importance = {"cpu": 25, "memory": 25, "disk": 25, "network": 25}
        try:
            feat_errors = np.mean(np.square(scaled_sequence - decoded[0]), axis=0)
            
            # Base weights from AI (Reconstruction Error) using FEATURE_INDICES
            cpu_idx = FEATURE_INDICES["cpu"]
            mem_idx = FEATURE_INDICES["memory"]
            disk_idx = FEATURE_INDICES["disk"]
            net_in_idx = FEATURE_INDICES["net_in"]
            net_out_idx = FEATURE_INDICES["net_out"]
            
            raw_weights_ai = {
                "cpu": float(feat_errors[cpu_idx]),
                "memory": float(feat_errors[mem_idx]),
                "disk": float(feat_errors[disk_idx]),
                "network": float(feat_errors[net_in_idx]) + float(feat_errors[net_out_idx]),
            }
            
            total_ai = sum(raw_weights_ai.values()) or 1e-9
            neural_feature_importance = {k: round(v / total_ai * 100, 1) for k, v in raw_weights_ai.items()}
            if total_ai < 1e-6:
                neural_feature_importance = {"cpu": 25, "memory": 25, "disk": 25, "network": 25}
                
            # Create a copy for blending physical bias
            raw_weights_blended = dict(raw_weights_ai)
            
            # ─── Soft Physical Bias Overlay ───
            # Instead of a completely overriding floor, we blend the physical bias softly
            # to let the neural weights shine through.
            if cpu_val > 80:
                raw_weights_blended["cpu"] = (raw_weights_blended["cpu"] + 0.5) * (1.3 ** ((cpu_val - 80) / 2.0))
            if mem_val > 85:
                raw_weights_blended["memory"] = (raw_weights_blended["memory"] + 0.5) * (1.3 ** ((mem_val - 85) / 2.0))
            if disk_val > 90:
                raw_weights_blended["disk"] = (raw_weights_blended["disk"] + 0.5) * (1.3 ** ((disk_val - 90) / 2.0))
            
            # Soft floor: if critical, boost representation without completely wiping other scores
            if mem_val > 95:
                total_others = sum(v for k, v in raw_weights_blended.items() if k != "memory") or 1.0
                raw_weights_blended["memory"] = max(raw_weights_blended["memory"], total_others * 2.0)
            elif cpu_val > 90:
                total_others = sum(v for k, v in raw_weights_blended.items() if k != "cpu") or 1.0
                raw_weights_blended["cpu"] = max(raw_weights_blended["cpu"], total_others * 1.8)
                
            total_blended = sum(raw_weights_blended.values()) or 1e-9
            feature_importance = {k: round(v / total_blended * 100, 1) for k, v in raw_weights_blended.items()}
            if total_blended < 1e-6:
                feature_importance = {"cpu": 25, "memory": 25, "disk": 25, "network": 25}
        except Exception as e:
            logger.error(f"Error calculating feature importance: {e}", exc_info=True)

        # Capacity Prediction
        current_capacity = int(processed_history[-1].get('capacity', 1))
        predicted_capacity_future = 0
        
        if "model_type" in cap_data and cap_data["model_type"] == "double_exponential_smoothing":
            des = DoubleExponentialSmoothing(alpha=cap_data["alpha"], beta=cap_data["beta"], phi=cap_data.get("phi", 1.0))
            des.level = cap_data["level"]
            des.trend = cap_data["trend"]
            des.initialized = cap_data["initialized"]
            # Predict 24 hours ahead (288 steps of 5m intervals)
            predicted_capacity_future = int(des.predict(288))
        else:
            # Fallback for legacy models
            first_ts = cap_data.get("firstTs", time.time())
            if first_ts > 1e11:
                # Backward compatibility: old models trained on milliseconds
                x = (int(datetime.now().timestamp() * 1000) + 24 * 3600000) - first_ts
            else:
                # New models trained on seconds
                x = (datetime.now().timestamp() + 24 * 3600) - first_ts
                
            if "a" in cap_data:
                predicted_capacity_future = int(cap_data["a"] * x * x + cap_data["b"] * x + cap_data["c"])
            elif "slope" in cap_data:
                predicted_capacity_future = int(cap_data["slope"] * x + cap_data["intercept"])
            
        final_predicted_capacity = predicted_capacity_future
        final_predicted_capacity = min(ml_config.capacity.absoluteMaxUsers, max(final_predicted_capacity, 1))

        # Dynamic confidence score percentage
        training_mape = metadata.get("metrics", {}).get("mape")
        if training_mape is None:
            training_mape = 100.0 - metadata.get("accuracy", 95.0)
        base_confidence = 1.0 - (training_mape / 100.0)
        base_confidence = max(0.5, min(1.0, base_confidence))
        anomaly_penalty = 1.0 - (anomaly_score * 0.3)
        confidence_pct = round(max(10.0, min(99.0, base_confidence * anomaly_penalty * 100)), 1)

        # Root Cause Analysis (RCA)
        root_cause = None
        if anomaly_score > 0.6:
            primary_driver = max(feature_importance, key=feature_importance.get)
            if primary_driver == "memory":
                if mem_val > 90:
                    root_cause = {
                        "reason": "Severe Memory Depletion / Potential Leak",
                        "affected_resource": "RAM",
                        "details": f"Memory usage is critical at {mem_val:.1f}%. High risk of OOM daemon termination."
                    }
                else:
                    root_cause = {
                        "reason": "Anomalous Memory Allocation Pattern",
                        "affected_resource": "RAM",
                        "details": f"Memory usage deviated from baseline patterns (current: {mem_val:.1f}%)."
                    }
            elif primary_driver == "cpu":
                if cpu_val > 80:
                    root_cause = {
                        "reason": "High CPU Saturation / Process Spike",
                        "affected_resource": "CPU",
                        "details": f"CPU workload is saturated at {cpu_val:.1f}%. Check for runaway processes."
                    }
                else:
                    root_cause = {
                        "reason": "Unusual CPU Activity Deviation",
                        "affected_resource": "CPU",
                        "details": f"CPU processing patterns diverged from standard workload baseline (current: {cpu_val:.1f}%)."
                    }
            elif primary_driver == "disk":
                if disk_val > 90:
                    root_cause = {
                        "reason": "Disk Storage Exhaustion Alert",
                        "affected_resource": "Disk",
                        "details": f"Storage volume utilization is critical at {disk_val:.1f}%."
                    }
                else:
                    root_cause = {
                        "reason": "Anomalous Disk I/O or Storage Growth",
                        "affected_resource": "Disk",
                        "details": f"Disk occupancy patterns deviated from baseline (current: {disk_val:.1f}%)."
                    }
            elif primary_driver == "network":
                root_cause = {
                    "reason": "Network Traffic Saturation / Spike",
                    "affected_resource": "Network",
                    "details": "High network payload volume or request throughput anomaly detected."
                }

        return {
            "predicted_hours": neural_predicted_hours,
            "sanity_predicted_hours": sanity_predicted_hours,
            "reconstruction_error": reconstruction_error,
            "anomaly_score": anomaly_score,
            "neural_anomaly_score": neural_anomaly_score,
            "system_insight": system_insight,
            "feature_importance": feature_importance,
            "neural_feature_importance": neural_feature_importance,
            "predicted_capacity": final_predicted_capacity,
            "current_capacity": current_capacity,
            "is_validated": reconstruction_error < anomaly_threshold,
            "based_on_data_days": round(based_on_data_days, 2),
            "data_start_date": data_start_date,
            "data_end_date": data_end_date,
            "solutions": solutions,
            "needs_retraining": needs_retraining,
            "is_training": is_training or False,
            "accuracy": accuracy,
            "confidence": confidence_pct,
            "metrics": metadata.get("metrics", {"mae": 0.0, "rmse": 0.0, "mape": round(100.0 - accuracy, 2), "r2": 0.0}),
            "root_cause": root_cause,
            "training_duration_seconds": metadata.get("training_duration_seconds"),
            "last_training": metadata.get("last_training"),
        }

    def delete_models(self, device_id: DeviceId, device_name: str = None):
        import shutil
        device_path = get_device_path(device_id, device_name)
        
        # Also clean cache specifically for this device path
        for k in list(self._model_cache.keys()):
            if device_path in k:
                del self._model_cache[k]
        for k in list(self._scaler_cache.keys()):
            if device_path in k:
                del self._scaler_cache[k]
                
        import gc
        gc.collect()

        if os.path.exists(device_path):
            try:
                shutil.rmtree(device_path)
                return {"success": True, "message": f"Deleted models for device {device_id}"}
            except Exception as e:
                return {"success": False, "error": str(e)}
        return {"success": True, "message": f"No models found for device {device_id}"}

    def clear_all_models(self):
        import shutil
        try:
            # Clear in-memory caches
            self._model_cache.clear()
            self._scaler_cache.clear()
            
            # Delete all subdirectories in STORAGE_PATH
            if os.path.exists(STORAGE_PATH):
                for item in os.listdir(STORAGE_PATH):
                    item_path = os.path.join(STORAGE_PATH, item)
                    if os.path.isdir(item_path):
                        shutil.rmtree(item_path)
                    elif item.endswith('.keras') or item.endswith('.onnx') or item.endswith('.json'):
                        # Optional: delete root level models if any (like anomaly_model.onnx)
                        # but maybe we should keep them? The user said "metrics, logs, and models".
                        # Usually anomaly_model.onnx is a base model.
                        # I'll only delete per-device directories and per-device specific models.
                        pass
                
                # Reload anomaly model if it still exists
                self._load_anomaly_model()
                
            return {"success": True, "message": "All device models cleared"}
        except Exception as e:
            return {"success": False, "error": str(e)}

engine = MLEngine()
