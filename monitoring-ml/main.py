from fastapi import FastAPI, HTTPException, BackgroundTasks, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from ml_engine import engine
import time
import logging
import os
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import Manager

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ml-service")

app = FastAPI(title="Monitoring ML Service")

# Initialize Manager and shared state
# Using global for the executor to maintain it across requests
manager = Manager()
training_statuses = manager.dict()
executor = ProcessPoolExecutor(max_workers=2)

# Share status dictionary with engine for cycle coordination
engine.set_training_statuses(training_statuses)

class TrainRequest(BaseModel):
    specs: Dict[str, Any]
    raw_metrics: Any # Use Any to avoid slow recursive validation of thousands of items
    throttle_delay_ms: Optional[int] = 0

class PredictRequest(BaseModel):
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

@app.get("/health")
async def health():
    return {"status": "healthy", "timestamp": time.time()}

def run_training_task_sync(device_id: int, specs: Dict[str, Any], raw_metrics: List[Dict[str, Any]], throttle_delay_ms: int, status_store: Dict[int, Dict[str, Any]]):
    """Execution function that runs in a separate process"""
    try:
        status_store[device_id] = {
            "status": "training",
            "start_time": time.time(),
            "last_updated": time.time()
        }
        
        # We must re-import/access engine within the process if it's not picklable, 
        # but MLEngine should be picklable or we can re-instantiate if needed.
        # Actually, since we are using ProcessPoolExecutor, the engine instance 
        # from the parent might be copied (on fork) or re-initialized (on spawn).
        # On Windows, it's 'spawn'.
        from ml_engine import engine as ml_engine_instance
        
        result = ml_engine_instance.train(
            device_id=device_id,
            specs=specs,
            raw_metrics=raw_metrics,
            throttle_delay_ms=throttle_delay_ms
        )
        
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
            
    except Exception as e:
        status_store[device_id] = {
            "status": "failed",
            "last_updated": time.time(),
            "error": str(e)
        }

@app.post("/train/{device_id}", status_code=202)
async def train(device_id: int, request: TrainRequest):
    start = time.time()
    current = training_statuses.get(device_id)
    if current and current["status"] == "training":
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
        training_statuses
    )
    
    duration = time.time() - start
    logger.info(f"Accepted training request for device {device_id} in {duration:.4f}s")
    
    return {
        "status": "accepted",
        "device_id": device_id,
        "message": "Training started in background process"
    }

@app.get("/train/status/{device_id}")
async def get_train_status(device_id: int):
    status = training_statuses.get(device_id)
    if not status:
        return {"status": "idle", "device_id": device_id}
    # Return a regular dict from the proxy dict
    return dict(status)

@app.post("/predict/{device_id}")
async def predict(device_id: int, request: PredictRequest):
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
            latest_metrics=request.latest_metrics
        )
        duration = time.time() - start
        logger.info(f"Handled prediction for device {device_id} in {duration:.4f}s")
        return result
    except Exception as e:
        logger.error(f"Prediction failed for device {device_id}: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/models/{device_id}")
async def delete_models(device_id: int):
    result = engine.delete_models(device_id)
    if not result.get("success"):
        raise HTTPException(status_code=500, detail=result.get("error"))
    
    # Also clear training status if any
    if device_id in training_statuses:
        del training_statuses[device_id]
        
    return result

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=5001)
