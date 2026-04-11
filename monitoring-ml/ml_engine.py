import os
import json
import time
import logging
import numpy as np
import tensorflow as tf

# Limit TensorFlow memory and thread usage
tf.config.threading.set_inter_op_parallelism_threads(1)
tf.config.threading.set_intra_op_parallelism_threads(2)

from tensorflow.keras import layers, Sequential, callbacks, Model
import onnxruntime as ort
from datetime import datetime
from typing import List, Dict, Any, Tuple
from utils import process_metrics, create_sequences, DataScaler, DoubleExponentialSmoothing
from config import ml_config, WINDOW_SIZE, FEATURE_COUNT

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
        e = tf.keras.backend.tanh(tf.keras.backend.dot(x, self.W) + self.b)
        a = tf.keras.backend.softmax(e, axis=1)
        output = x * a
        return tf.keras.backend.sum(output, axis=1)

    def compute_output_shape(self, input_shape):
        return (input_shape[0], input_shape[-1])

    def get_config(self):
        return super(AttentionLayer, self).get_config()

def get_device_path(device_id: int) -> str:
    path = os.path.join(STORAGE_PATH, str(device_id))
    os.makedirs(path, exist_ok=True)
    return path

class MLEngine:
    def __init__(self):
        self.anomaly_session = None
        self._load_anomaly_model()
        self._model_cache = {}  # {path: {"resource": model, "mtime": mtime}}
        self._scaler_cache = {} # {path: {"resource": scaler, "mtime": mtime}}
        self._training_statuses = {} # Shared manager proxy dict from main.py

    def set_training_statuses(self, statuses):
        """Setter for shared training status state"""
        self._training_statuses = statuses

    def _load_anomaly_model(self):
        anomaly_path = os.path.join(STORAGE_PATH, "anomaly_model.onnx")
        if os.path.exists(anomaly_path):
            try:
                self.anomaly_session = ort.InferenceSession(anomaly_path)
            except Exception as e:
                print(f"Error loading anomaly model: {e}")

    def _get_resource(self, path: str, cache: dict, loader_func):
        """Generic resource loader with caching and mtime check"""
        if not os.path.exists(path):
            return None
        
        mtime = os.path.getmtime(path)
        cached = cache.get(path)
        
        if cached and cached['mtime'] == mtime:
            return cached['resource']
        
        # Load and cache with error handling
        try:
            logger.info(f"Loading resource from disk: {path}")
            resource = loader_func(path)
            cache[path] = {
                "resource": resource,
                "mtime": mtime
            }
            logger.info(f"Successfully loaded and cached: {path}")
            return resource
        except Exception as e:
            logger.error(f"Failed to load resource {path}: {e}", exc_info=True)
            return None

    def train(self, device_id: int, specs: Dict[str, Any], raw_metrics: List[Dict[str, Any]], throttle_delay_ms: int = 0):
        device_path = get_device_path(device_id)
        
        grouped_data = process_metrics(raw_metrics, specs)
        if len(grouped_data) < WINDOW_SIZE + 5:
            return {"success": False, "error": "Insufficient data"}

        # 1. Prepare Sequences
        sequences, targets = create_sequences(grouped_data, WINDOW_SIZE, specs)
        
        # Flatten for scaler fitting
        flattened = sequences.reshape(-1, FEATURE_COUNT)
        scaler = DataScaler(FEATURE_COUNT)
        scaler.fit(flattened)
        
        scaled_sequences = np.array([scaler.transform(seq) for seq in sequences])

        # 2. Train Bidirectional LSTM Predictor with Attention
        model = Sequential([
            layers.Input(shape=(WINDOW_SIZE, FEATURE_COUNT)),
            layers.Bidirectional(layers.LSTM(64, return_sequences=True, recurrent_initializer='glorot_uniform')),
            layers.BatchNormalization(),
            layers.Dropout(0.2),
            layers.Bidirectional(layers.LSTM(32, return_sequences=True, recurrent_initializer='glorot_uniform')),
            layers.BatchNormalization(),
            AttentionLayer(),
            layers.Dense(16, activation='relu'),
            layers.BatchNormalization(),
            layers.Dropout(0.1),
            layers.Dense(1)
        ])
        
        # Use Huber loss for robustness to outliers
        model.compile(optimizer=tf.keras.optimizers.Adam(learning_rate=ml_config.training.get("learningRate", 0.001)), loss='huber')
        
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
        
        model.fit(
            scaled_sequences, 
            targets / (ml_config.longevity.baseLifeDays * 24), 
            epochs=ml_config.training.get("epochs", 100), 
            batch_size=ml_config.training.get("batchSize", 64),
            verbose=2, 
            validation_split=0.2, 
            callbacks=[stop_callback, lr_callback]
        )
        
        # Save model and scaler
        model.save(os.path.join(device_path, "model.keras"))
        with open(os.path.join(device_path, "scaler.json"), "w") as f:
            json.dump(scaler.to_json(), f)

        # 3. Capacity Model (2nd Degree Polynomial)
        timestamps = np.array([d['timestamp'] for d in grouped_data])
        first_ts = timestamps[0]
        x = timestamps - first_ts
        y = np.array([d['capacity'] for d in grouped_data])
        
        # Fit polynomial
        try:
            poly_coeffs = np.polyfit(x, y, 2)
            cap_model = {
                "a": float(poly_coeffs[0]),
                "b": float(poly_coeffs[1]),
                "c": float(poly_coeffs[2]),
                "firstTs": int(first_ts)
            }
        except Exception:
            # Fallback to linear if poly fails
            poly_coeffs = np.polyfit(x, y, 1)
            cap_model = {
                "slope": float(poly_coeffs[0]),
                "intercept": float(poly_coeffs[1]),
                "firstTs": int(first_ts)
            }
            
        with open(os.path.join(device_path, "capacity_model.json"), "w") as f:
            json.dump(cap_model, f)

        # 4. Train Enhanced Autoencoder
        ae_model = Sequential([
            layers.Input(shape=(WINDOW_SIZE, FEATURE_COUNT)),
            layers.LSTM(48, return_sequences=True, recurrent_initializer='glorot_uniform'),
            layers.LSTM(24, return_sequences=False, recurrent_initializer='glorot_uniform'),
            layers.RepeatVector(WINDOW_SIZE),
            layers.LSTM(24, return_sequences=True, recurrent_initializer='glorot_uniform'),
            layers.LSTM(48, return_sequences=True, recurrent_initializer='glorot_uniform'),
            layers.TimeDistributed(layers.Dense(FEATURE_COUNT))
        ])
        
        ae_model.compile(optimizer='adam', loss='mse')
        ae_model.fit(
            scaled_sequences, 
            scaled_sequences, 
            epochs=ml_config.training.get("epochs", 100) // 2, 
            batch_size=ml_config.training.get("batchSize", 64),
            verbose=2,
            validation_split=0.1,
            callbacks=[callbacks.EarlyStopping(patience=5)]
        )
        
        ae_model.save(os.path.join(device_path, "autoencoder.keras"))

        return {"success": True, "scaler": scaler.to_json()}

    def predict(self, device_id: int, specs: Dict[str, Any], history_metrics: List[Dict[str, Any]], latest_metrics: Dict[str, Any]):
        device_path = get_device_path(device_id)
        needs_retraining = False
        
        # 1. Check if training is already in progress (informational only — never block predictions)
        current_status = self._training_statuses.get(device_id)
        is_training = current_status and current_status.get("status") in ["queued", "training"]

        # 2. Check if models exist
        model_path = os.path.join(device_path, "model.keras")
        ae_path = os.path.join(device_path, "autoencoder.keras")
        scaler_path = os.path.join(device_path, "scaler.json")
        cap_path = os.path.join(device_path, "capacity_model.json")
        
        if not all(os.path.exists(p) for p in [model_path, ae_path, scaler_path, cap_path]):
            # No models at all — cannot predict, training is truly required
            return {"status": "training_required"}

        # 3. Check for model freshness (24h default) — flag for retraining but STILL predict
        try:
            model_mtime = os.path.getmtime(model_path)
            age_hours = (time.time() - model_mtime) / 3600
            if age_hours > ml_config.training.get("retrainIntervalHours", 24):
                logger.info(f"Model for device {device_id} is stale ({age_hours:.1f}h). Flagging for retraining but still predicting.")
                needs_retraining = True
        except Exception:
            pass

        # Load models and data using cache
        custom_objects = {"AttentionLayer": AttentionLayer}
        model = self._get_resource(model_path, self._model_cache, lambda p: tf.keras.models.load_model(p, custom_objects=custom_objects))
        ae_model = self._get_resource(ae_path, self._model_cache, tf.keras.models.load_model)
        
        def load_scaler(path):
            with open(path, "r") as f:
                return DataScaler.from_json(json.load(f))
        
        scaler = self._get_resource(scaler_path, self._scaler_cache, load_scaler)
        
        with open(cap_path, "r") as f:
            cap_data = json.load(f)

        # Calculate actual data duration in days
        based_on_data_days = 0.0
        if history_metrics:
            try:
                def get_ts(m):
                    ca = m['collected_at']
                    if isinstance(ca, str):
                        return datetime.fromisoformat(ca.replace('Z', '+00:00')).timestamp()
                    return float(ca) / 1000.0
                
                # Metrics are expected to be sorted from Adonis
                first_ts = get_ts(history_metrics[0])
                last_ts = get_ts(history_metrics[-1])
                based_on_data_days = max(0, (last_ts - first_ts) / 86400.0)
            except Exception as e:
                logger.error(f"Error calculating data duration: {e}")

        # Process history
        processed_history = process_metrics(history_metrics, specs)
        
        if len(processed_history) < WINDOW_SIZE:
            # Replicate last entry if not enough history (matching TS logic)
            last = processed_history[-1] if processed_history else latest_metrics
            while len(processed_history) < WINDOW_SIZE:
                processed_history.insert(0, last)

        # Prepare sequence
        sequences, _ = create_sequences(processed_history, WINDOW_SIZE, specs)
        last_sequence = sequences[-1] # Take the most recent window
        
        scaled_sequence = scaler.transform(last_sequence)
        input_tensor = np.expand_dims(scaled_sequence.astype(np.float32), axis=0)

        # Sanity Prediction
        sanity_predicted_hours = 0.0
        if processed_history:
            sanity_predicted_hours = float(processed_history[-1].get('hours_to_failure', 0.0))

        # Run Predictions
        raw_prediction = float(model.predict(input_tensor, verbose=0)[0][0])
        raw_prediction = max(0.001, raw_prediction)
        neural_predicted_hours = raw_prediction * (ml_config.longevity.baseLifeDays * 24)
        
        # Reconstruction Error (Autoencoder)
        decoded = ae_model.predict(input_tensor, verbose=0)
        reconstruction_error = float(np.mean(np.square(scaled_sequence - decoded[0])))

        # Anomaly Score: normalized reconstruction error clamped to [0, 1]
        anomaly_score = min(1.0, reconstruction_error / ml_config.validation.threshold)

        # System Insight from processed history
        system_insight = 'Stable'
        if processed_history:
            system_insight = str(processed_history[-1].get('system_insight', 'Stable'))

        # Feature Importance from scaler variance (higher std = more model influence)
        feature_importance = {"cpu": 25, "memory": 25, "disk": 25, "network": 25}
        try:
            # Map features: cpu=idx0, memory=idx1, disk=idx2, net_in=idx6, net_out=idx7
            stds = scaler.stds
            raw_weights = {
                "cpu": float(stds[0]),
                "memory": float(stds[1]),
                "disk": float(stds[2]),
                "network": float(stds[6]) + float(stds[7]),
            }
            total = sum(raw_weights.values()) or 1.0
            feature_importance = {k: round(v / total * 100, 1) for k, v in raw_weights.items()}
        except Exception:
            pass

        # Capacity Prediction Logic
        current_capacity = int(processed_history[-1].get('capacity', 1))
        
        predicted_capacity_future = 0
        if "a" in cap_data:
            x = (int(datetime.now().timestamp() * 1000) + 24 * 3600000) - cap_data["firstTs"]
            predicted_capacity_future = int(cap_data["a"] * x * x + cap_data["b"] * x + cap_data["c"])
        elif "slope" in cap_data:
            x = (int(datetime.now().timestamp() * 1000) + 24 * 3600000) - cap_data["firstTs"]
            predicted_capacity_future = int(cap_data["slope"] * x + cap_data["intercept"])
            
        # Fallback to current capacity if future prediction is negative or suspiciously low
        final_predicted_capacity = max(current_capacity, predicted_capacity_future)
        final_predicted_capacity = min(ml_config.capacity.absoluteMaxUsers, max(final_predicted_capacity, 1))

        return {
            "predicted_hours": neural_predicted_hours, # Primary neural output
            "sanity_predicted_hours": sanity_predicted_hours,
            "reconstruction_error": reconstruction_error,
            "anomaly_score": anomaly_score,
            "system_insight": system_insight,
            "feature_importance": feature_importance,
            "predicted_capacity": final_predicted_capacity,
            "current_capacity": current_capacity,
            "is_validated": reconstruction_error < ml_config.validation.threshold,
            "based_on_data_days": round(based_on_data_days, 2),
            "needs_retraining": needs_retraining,
            "is_training": is_training or False
        }

    def delete_models(self, device_id: int):
        import shutil
        device_path = os.path.join(STORAGE_PATH, str(device_id))
        
        # Clear from cache
        for cache in [self._model_cache, self._scaler_cache]:
            keys_to_remove = [k for k in cache.keys() if f"/{device_id}/" in k]
            for k in keys_to_remove:
                del cache[k]

        if os.path.exists(device_path):
            try:
                shutil.rmtree(device_path)
                return {"success": True, "message": f"Deleted models for device {device_id}"}
            except Exception as e:
                return {"success": False, "error": str(e)}
        return {"success": True, "message": f"No models found for device {device_id}"}

engine = MLEngine()
