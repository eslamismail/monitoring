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

FEATURE_INDICES = {
    "cpu": 0,
    "memory": 1,
    "disk": 2,
    "procs": 3,
    "max_cp": 4,
    "max_mp": 5,
    "net_in": 6,
    "net_out": 7,
    "forecast_cpu": 8,
    "forecast_mem": 9,
    "forecast_net_in": 10,
    "forecast_net_out": 11,
    "cpu_lag_1": 12,
    "cpu_lag_2": 13,
    "mem_lag_1": 14,
    "mem_lag_2": 15,
    "cpu_diff": 16,
    "hour_sin": 17,
    "hour_cos": 18,
    "day_of_week_sin": 19,
    "day_of_week_cos": 20,
    "cpu_cores": 21,
    "ram_total_gb": 22,
    "swap": 23,
    "disk_io": 24,
    "active_users": 25,
    "forecast_active_users": 26,
    "http_users": 27,
    "forecast_http_users": 28,
    "https_users": 29,
    "forecast_https_users": 30,
    "cpu_std": 31,
    "mem_std": 32,
    "usage_intensity": 33,
    "cpu_roc": 34,
    "mem_roc": 35
}

FEATURE_COUNT = len(FEATURE_INDICES)

