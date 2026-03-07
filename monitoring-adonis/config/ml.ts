/**
 * Machine Learning Configuration Constants
 */
export const mlConfig = {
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
    historyDays: 30,
    minHistoryForForecast: 5,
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
    penaltyBase: 1.5,
    stressCpuWeight: 0.05,
    stressMemWeight: 0.05,
    stressProcsWeight: 0.005,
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
}
