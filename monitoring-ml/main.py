from fastapi import FastAPI, HTTPException, BackgroundTasks, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from ml_engine import engine
from device_id import DeviceId, normalize_device_id
import time
import logging
import os
import multiprocessing

try:
    multiprocessing.set_start_method('spawn', force=True)
except RuntimeError:
    pass

from concurrent.futures import ThreadPoolExecutor

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ml-service")

# Limit TensorFlow to use minimal threads to reduce memory
os.environ.setdefault('TF_NUM_INTEROP_THREADS', '1')
os.environ.setdefault('TF_NUM_INTRAOP_THREADS', '2')

app = FastAPI(title="Monitoring ML Service")

# Simple in-process dict — no Manager process needed
training_statuses: Dict[DeviceId, Dict[str, Any]] = {}

# Single thread for training — avoids duplicating TensorFlow in separate processes
executor = ThreadPoolExecutor(max_workers=1)

# Share status dictionary with engine for cycle coordination
engine.set_training_statuses(training_statuses)

class TrainRequest(BaseModel):
    device_name: Optional[str] = None
    specs: Dict[str, Any]
    raw_metrics: Any # Use Any to avoid slow recursive validation of thousands of items
    throttle_delay_ms: Optional[int] = 0

class PredictRequest(BaseModel):
    device_name: Optional[str] = None
    specs: Dict[str, Any]
    history_metrics: Any # Use Any to avoid slow recursive validation
    latest_metrics: Dict[str, Any]

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Global error handler caught: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"message": "Internal server error occurred.", "detail": str(exc)},
    )

def parse_device_id(raw: str) -> DeviceId:
    """Accept an integer id or a UUID from the URL; reject anything else with 422."""
    try:
        return normalize_device_id(raw)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

@app.get("/health")
async def health():
    return {"status": "healthy", "timestamp": time.time()}

def training_process_target(device_id: DeviceId, specs: Dict[str, Any], raw_metrics: List[Dict[str, Any]], throttle_delay_ms: int, device_name: str, conn):
    """Execution target run within a separate multiprocessing Process"""
    try:
        # Import inside the process to avoid any potential CUDA/TF context inheritance issues
        from ml_engine import MLEngine
        # Create a fresh engine instance for this process's training
        train_engine = MLEngine()
        
        result = train_engine.train(
            device_id=device_id,
            specs=specs,
            raw_metrics=raw_metrics,
            throttle_delay_ms=throttle_delay_ms,
            device_name=device_name
        )
        conn.send(result)
    except Exception as e:
        logger.error(f"Error inside training process for device {device_id}: {e}", exc_info=True)
        conn.send({"success": False, "error": str(e)})
    finally:
        conn.close()

def run_training_task_sync(device_id: DeviceId, specs: Dict[str, Any], raw_metrics: List[Dict[str, Any]], throttle_delay_ms: int, status_store: Dict[DeviceId, Dict[str, Any]], device_name: str = None):
    """Execution function that runs in a background thread and spawns a separate worker process for TF training"""
    try:
        status_store[device_id] = {
            "status": "training",
            "start_time": time.time(),
            "last_updated": time.time()
        }
        
        # Create a pipe for IPC
        parent_conn, child_conn = multiprocessing.Pipe()
        
        # Spawn the child process
        p = multiprocessing.Process(
            target=training_process_target,
            args=(device_id, specs, raw_metrics, throttle_delay_ms, device_name, child_conn)
        )
        p.start()
        
        # Wait for the process to finish or for the result
        result = None
        while p.is_alive():
            if parent_conn.poll(1.0): # Poll every second to keep thread responsive
                result = parent_conn.recv()
                break
        
        # If the process finished but we didn't get a result, check one last time
        if result is None and parent_conn.poll(0.1):
            result = parent_conn.recv()
            
        p.join()
        parent_conn.close()
        
        if result is None:
            exit_code = p.exitcode
            result = {"success": False, "error": f"Training process terminated unexpectedly with exit code {exit_code}"}
        
        if result.get("success"):
            status_store[device_id] = {
                "status": "completed",
                "last_updated": time.time(),
                "result": result
            }
        else:
            status_store[device_id] = {
                "status": "failed",
                "last_updated": time.time(),
                "error": result.get("error", "Unknown training error")
            }
            
        # Cleanup if the device was deleted while training was running
        if device_id in aborted_trainings:
            logger.warning(f"Device {device_id} training finished but device was deleted. Cleaning up models.")
            engine.delete_models(device_id, device_name)
            aborted_trainings.discard(device_id)
            if device_id in status_store:
                del status_store[device_id]
                
    except Exception as e:
        status_store[device_id] = {
            "status": "failed",
            "last_updated": time.time(),
            "error": str(e)
        }
        if device_id in aborted_trainings:
            aborted_trainings.discard(device_id)

@app.post("/train/{device_id}", status_code=202)
async def train(device_id: DeviceId, request: TrainRequest):
    device_id = parse_device_id(device_id)
    start = time.time()
    current = training_statuses.get(device_id)
    if current and current["status"] in ["queued", "training"]:
        return {"status": "already_training", "message": f"Training already in progress for device {device_id}"}
    
    # Initialize status
    training_statuses[device_id] = {
        "status": "queued",
        "last_updated": time.time()
    }
    
    # Offload to process pool
    executor.submit(
        run_training_task_sync, 
        device_id, 
        request.specs, 
        request.raw_metrics, 
        request.throttle_delay_ms,
        training_statuses,
        request.device_name
    )
    
    duration = time.time() - start
    logger.info(f"Accepted training request for device {device_id} in {duration:.4f}s")
    
    return {
        "status": "accepted",
        "device_id": device_id,
        "message": "Training started in background process"
    }

@app.get("/train/status/{device_id}")
async def get_train_status(device_id: DeviceId):
    device_id = parse_device_id(device_id)
    status = training_statuses.get(device_id)
    if not status:
        return {"status": "idle", "device_id": device_id}
    # Return a regular dict from the proxy dict
    return dict(status)

@app.post("/predict/{device_id}")
async def predict(device_id: DeviceId, request: PredictRequest):
    device_id = parse_device_id(device_id)
    start = time.time()
    try:
        metric_count = len(request.history_metrics) if isinstance(request.history_metrics, list) else 0
        logger.info(f"Incoming prediction request for device {device_id} with {metric_count} metrics")
        
        # Prediction is still sync but much shorter than training.
        # It won't be blocked by training now because training is in a separate process.
        result = engine.predict(
            device_id=device_id,
            specs=request.specs,
            history_metrics=request.history_metrics,
            latest_metrics=request.latest_metrics,
            device_name=request.device_name
        )
        duration = time.time() - start
        logger.info(f"Handled prediction for device {device_id} in {duration:.4f}s")
        return result
    except Exception as e:
        logger.error(f"Prediction failed for device {device_id}: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/models")
async def delete_all_models():
    # Check for any active training
    active_devices = [d for d, s in training_statuses.items() if s["status"] in ["queued", "training"]]
    if active_devices:
        logger.warning(f"Prevented mass model deletion: devices {active_devices} are currently training")
        return {
            "success": False, 
            "error": f"Cannot clear all models: training is in progress for devices {active_devices}. Please wait for completion."
        }

    result = engine.clear_all_models()
    if not result.get("success"):
        raise HTTPException(status_code=500, detail=result.get("error"))
    
    # Also clear all training statuses
    training_statuses.clear()
        
    return result

aborted_trainings = set()

@app.delete("/models/{device_id}")
async def delete_models(device_id: DeviceId, device_name: Optional[str] = None):
    device_id = parse_device_id(device_id)
    # If training is in progress, mark it as aborted so we can clean it up after it finishes
    status = training_statuses.get(device_id)
    if status and status["status"] in ["queued", "training"]:
        logger.warning(f"Device {device_id} models deleted while training is in progress. Marking as aborted.")
        aborted_trainings.add(device_id)

    result = engine.delete_models(device_id, device_name)
    if not result.get("success"):
        raise HTTPException(status_code=500, detail=result.get("error"))
    
    # Also clear training status if any
    if device_id in training_statuses:
        del training_statuses[device_id]
        
    return result

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=5001)
