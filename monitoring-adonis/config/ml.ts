import env from '#start/env'

/**
 * Machine Learning Configuration Interface
 */
export interface MlConfig {
  smoothing: {
    alpha: number
    beta: number
    forecastSteps: number
  }
  data: {
    historyDays: number
    minHistoryForForecast: number
    minHistoryForTraining: number
    rollingAvgWindow: number
  }
  defaults: {
    cpu: number
    memory: number
    disk: number
    procs: number
    maxCpuProc: number
    maxMemProc: number
    networkIn: number
    networkOut: number
    netDivisor: number
  }
  capacity: {
    cpuPerUserMultiplier: number
    ramPerUserGb: number
    baseCpuCores: number
    minCpuPerUser: number
    absoluteMaxUsers: number
  }
  longevity: {
    baseLifeYears: number
    baseLifeDays: number
    criticalCpuThreshold: number
    criticalMemThreshold: number
    criticalDiskThreshold: number
    criticalNetThreshold: number
    penaltyBase: number
    stressCpuWeight: number
    stressMemWeight: number
    stressDiskWeight: number
    stressProcsWeight: number
    stressNetWeight: number
  }
  xgboost: {
    objective: string
    maxDepth: number
    eta: number
    subsample: number
    iterations: number
  }
  status: {
    criticalHours: number
    warningHours: number
    criticalCpuValue: number
    warningCpuValue: number
  }
  solutions: {
    cpuHigh: number
    memHigh: number
    diskHigh: number
    procCountHigh: number
    maxCpuProcHigh: number
  }
  validation: {
    threshold: number
  }
}

/**
 * Machine Learning Configuration Constants
 */
export const mlConfig: MlConfig = Object.freeze({
  /**
   * Double Exponential Smoothing defaults
   */
  smoothing: {
    alpha: 0.6,
    beta: 0.4,
    forecastSteps: 2, // Steps ahead to predict (e.g., 2 hours if 1-hour intervals)
  },

  /**
   * Data collection defaults
   */
  data: {
    historyDays: env.get('DATA_RETENTION_DAYS') || 30,
    minHistoryForForecast: 5,
    minHistoryForTraining: 120,
    rollingAvgWindow: 5,
  },

  /**
   * Default values for missing metrics
   */
  defaults: {
    cpu: 10,
    memory: 20,
    disk: 50,
    procs: 50,
    maxCpuProc: 5,
    maxMemProc: 100,
    networkIn: 0,
    networkOut: 0,
    netDivisor: 1024 * 1024, // 1,048,576 (Bytes to MB)
  },

  /**
   * Capacity and Stress Calculation
   */
  capacity: {
    cpuPerUserMultiplier: 0.5,
    ramPerUserGb: 0.5, // 512MB per user
    baseCpuCores: 4,
    minCpuPerUser: 0.1,
    absoluteMaxUsers: 500,
  },

  /**
   * Longevity and Failure Prediction
   */
  longevity: {
    baseLifeYears: 3,
    baseLifeDays: 365 * 3,
    criticalCpuThreshold: 85,
    criticalMemThreshold: 85,
    criticalDiskThreshold: 95,
    criticalNetThreshold: 100, // MB/s
    penaltyBase: 1.5,
    stressCpuWeight: 0.005, // Was 0.05 — reduced 10x (CPU is 0-100%)
    stressMemWeight: 0.005, // Was 0.05 — reduced 10x (Memory is 0-100%)
    stressDiskWeight: 0.001, // Was 0.02 — reduced 20x (Disk can be summed % or high values)
    stressProcsWeight: 0.0005, // Was 0.005 — reduced 10x
    stressNetWeight: 0.001, // Was 0.02 — reduced 20x
  },

  /**
   * XGBoost Hyperparameters
   */
  xgboost: {
    objective: 'reg:linear', // Reverted from 'reg:squarederror' due to library compatibility issues
    maxDepth: 6,
    eta: 0.1,
    subsample: 0.5,
    iterations: 100,
  },

  /**
   * Status Thresholds (in hours)
   */
  status: {
    criticalHours: 72, // 3 days
    warningHours: 168, // 1 week
    criticalCpuValue: 95,
    warningCpuValue: 85,
  },

  /**
   * Solution Thresholds
   */
  solutions: {
    cpuHigh: 80,
    memHigh: 80,
    diskHigh: 90,
    procCountHigh: 500,
    maxCpuProcHigh: 50,
  },

  /**
   * Autoencoder Validation Layer
   */
  validation: {
    threshold: 0.15, // Reconstruction error (MSE) threshold or 0.30 if it still give error more than one week from today
  },
})
