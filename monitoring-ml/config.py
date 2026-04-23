from pydantic import BaseModel
from typing import Dict, Any

class SmoothingConfig(BaseModel):
    alpha: float = 0.6
    beta: float = 0.4
    forecastSteps: int = 2

class DataConfig(BaseModel):
    historyDays: int = 30
    minHistoryForForecast: int = 5
    rollingAvgWindow: int = 5

class DefaultsConfig(BaseModel):
    cpu: float = 10
    memory: float = 20
    disk: float = 50
    procs: int = 50
    maxCpuProc: float = 5
    maxMemProc: float = 100
    networkIn: float = 0
    networkOut: float = 0
    netDivisor: int = 1024 * 1024
    swap: float = 0
    diskIo: float = 0
    activeUsers: int = 0

class CapacityConfig(BaseModel):
    cpuPerUserMultiplier: float = 0.5
    ramPerUserGb: float = 0.25 # Optimized default
    baseCpuCores: int = 4
    minCpuPerUser: float = 0.05
    absoluteMaxUsers: int = 2000 # Increased for larger server specs

class LongevityConfig(BaseModel):
    baseLifeYears: int = 3
    baseLifeDays: int = 365 * 3
    criticalCpuThreshold: float = 85
    criticalMemThreshold: float = 85
    criticalDiskThreshold: float = 95
    criticalNetThreshold: float = 100
    penaltyBase: float = 1.5
    stressCpuWeight: float = 0.05
    stressMemWeight: float = 0.05
    stressDiskWeight: float = 0.02
    stressProcsWeight: float = 0.005
    stressNetWeight: float = 0.02

class StatusConfig(BaseModel):
    criticalHours: int = 72
    warningHours: int = 168
    criticalCpuValue: float = 95
    warningCpuValue: float = 85

class ValidationConfig(BaseModel):
    threshold: float = 0.15

class MlConfig(BaseModel):
    smoothing: SmoothingConfig = SmoothingConfig()
    data: DataConfig = DataConfig()
    defaults: DefaultsConfig = DefaultsConfig()
    capacity: CapacityConfig = CapacityConfig()
    longevity: LongevityConfig = LongevityConfig()
    status: StatusConfig = StatusConfig()
    validation: ValidationConfig = ValidationConfig()
    training: Dict[str, Any] = {
        "maxConcurrent": 1,
        "throttleDelayMs": 50,
        "cpuPercentLimit": 30,
        "retrainIntervalHours": 24,
        "retrainIntervalHoursMedium": 8,
        "retrainIntervalHoursHigh": 2,
        "batchSize": 64,
        "epochs": 50,
        "minEpochs": 10,
        "patience": 10,
        "learningRate": 0.001
    }

ml_config = MlConfig()

WINDOW_SIZE = 24 # Increased for more temporal context (one full day)
FEATURE_COUNT = 36 # 27 original + 2 rolling_std + 1 usage_intensity + 2 rate_of_change + 4 (http/https users)
