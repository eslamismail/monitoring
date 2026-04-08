import os
import json
import numpy as np
import tensorflow as tf
from tensorflow.keras import layers, Sequential, callbacks
import onnxruntime as ort
from datetime import datetime
from typing import List, Dict, Any, Tuple
from utils import process_metrics, create_sequences, DataScaler, DoubleExponentialSmoothing
from config import ml_config, WINDOW_SIZE, FEATURE_COUNT

STORAGE_PATH = "/app/storage/models"

def get_device_path(device_id: int) -> str:
    path = os.path.join(STORAGE_PATH, str(device_id))
    os.makedirs(path, exist_ok=True)
    return path

class MLEngine:
    def __init__(self):
        self.anomaly_session = None
        self._load_anomaly_model()

    def _load_anomaly_model(self):
        anomaly_path = os.path.join(STORAGE_PATH, "anomaly_model.onnx")
        if os.path.exists(anomaly_path):
            try:
                self.anomaly_session = ort.InferenceSession(anomaly_path)
            except Exception as e:
                print(f"Error loading anomaly model: {e}")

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

        # 2. Train LSTM Predictor
        model = Sequential([
            layers.LSTM(32, input_shape=(WINDOW_SIZE, FEATURE_COUNT), return_sequences=True, recurrent_initializer='glorot_uniform'),
            layers.Dropout(0.1),
            layers.LSTM(16, return_sequences=False, recurrent_initializer='glorot_uniform'),
            layers.Dropout(0.1),
            layers.Dense(8, activation='relu'),
            layers.Dense(1)
        ])
        
        model.compile(optimizer='adam', loss='mse')
        
        stop_callback = callbacks.EarlyStopping(monitor='val_loss', patience=10)
        
        model.fit(scaled_sequences, targets, epochs=100, verbose=0, validation_split=0.1, callbacks=[stop_callback])
        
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

        # 4. Train Autoencoder
        ae_model = Sequential([
            layers.LSTM(32, input_shape=(WINDOW_SIZE, FEATURE_COUNT), return_sequences=False, recurrent_initializer='glorot_uniform'),
            layers.RepeatVector(WINDOW_SIZE),
            layers.LSTM(32, return_sequences=True, recurrent_initializer='glorot_uniform'),
            layers.TimeDistributed(layers.Dense(FEATURE_COUNT))
        ])
        
        ae_model.compile(optimizer='adam', loss='mse')
        ae_model.fit(scaled_sequences, scaled_sequences, epochs=50, verbose=0)
        
        ae_model.save(os.path.join(device_path, "autoencoder.keras"))

        return {"success": True, "scaler": scaler.to_json()}

    def predict(self, device_id: int, specs: Dict[str, Any], history_metrics: List[Dict[str, Any]], latest_metrics: Dict[str, Any]):
        device_path = get_device_path(device_id)
        
        # Check if models exist
        model_path = os.path.join(device_path, "model.keras")
        ae_path = os.path.join(device_path, "autoencoder.keras")
        scaler_path = os.path.join(device_path, "scaler.json")
        cap_path = os.path.join(device_path, "capacity_model.json")
        
        if not all(os.path.exists(p) for p in [model_path, ae_path, scaler_path, cap_path]):
            return {"status": "training_required"}

        # Load models and data
        model = tf.keras.models.load_all_all_layers(model_path) if hasattr(tf.keras.models, 'load_all_all_layers') else tf.keras.models.load_model(model_path)
        ae_model = tf.keras.models.load_model(ae_path)
        with open(scaler_path, "r") as f:
            scaler = DataScaler.from_json(json.load(f))
        with open(cap_path, "r") as f:
            cap_data = json.load(f)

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
        input_tensor = np.expand_dims(scaled_sequence, axis=0)

        # Run Predictions
        predicted_hours = float(model.predict(input_tensor, verbose=0)[0][0])
        
        # Reconstruction Error (Autoencoder)
        decoded = ae_model.predict(input_tensor, verbose=0)
        reconstruction_error = float(np.mean(np.square(scaled_sequence - decoded[0])))

        # Anomaly Detection (ONNX)
        anomaly_score = 0.0
        if self.anomaly_session:
            try:
                # Use current features (last point of the sequence)
                current_features = last_sequence[-1]
                # ONNX model expects 21 features in the original TS code
                scaled_features = scaler.transform(np.array([current_features]))[0]
                onnx_input = scaled_features[:21].astype(np.float32).reshape(1, 21)
                
                name = self.anomaly_session.get_inputs()[0].name
                onnx_results = self.anomaly_session.run(None, {name: onnx_input})
                anomaly_score = float(onnx_results[0][0])
            except Exception as e:
                print(f"Anomaly detection error: {e}")

        # Capacity Prediction
        predicted_capacity = 0
        if "a" in cap_data:
            x = (int(datetime.now().timestamp() * 1000) + 24 * 3600000) - cap_data["firstTs"]
            predicted_capacity = int(cap_data["a"] * x * x + cap_data["b"] * x + cap_data["c"])
        elif "slope" in cap_data:
            x = (int(datetime.now().timestamp() * 1000) + 24 * 3600000) - cap_data["firstTs"]
            predicted_capacity = int(cap_data["slope"] * x + cap_data["intercept"])
            
        predicted_capacity = min(ml_config.capacity.absoluteMaxUsers, max(predicted_capacity, 0))

        return {
            "predicted_hours": predicted_hours,
            "reconstruction_error": reconstruction_error,
            "anomaly_score": anomaly_score,
            "predicted_capacity": predicted_capacity,
            "is_validated": reconstruction_error < ml_config.validation.threshold
        }

    def delete_models(self, device_id: int):
        import shutil
        device_path = os.path.join(STORAGE_PATH, str(device_id))
        if os.path.exists(device_path):
            try:
                shutil.rmtree(device_path)
                return {"success": True, "message": f"Deleted models for device {device_id}"}
            except Exception as e:
                return {"success": False, "error": str(e)}
        return {"success": True, "message": f"No models found for device {device_id}"}

engine = MLEngine()
