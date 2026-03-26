import { DateTime } from 'luxon'
import * as tf from '@tensorflow/tfjs'
import { DataScaler } from './data_scaler.js'
import { MetricType } from '../../enums/metric_type.js'

/**
 * Core ML Type Definitions
 * Replaces scattered 'any' types with strict, well-documented interfaces
 */

// ============================================================================
// DEVICE & CONFIGURATION TYPES
// ============================================================================

export interface DeviceSpecs {
  cpu_cores: number
  ram_total_gb: number
  storage_total_gb: number
}

export interface LatestMetricsMap {
  cpu?: MetricValue
  memory?: MetricValue
  disk?: Record<string, DiskPartition>
  [MetricType.PROCESS_STATS]?: ProcessStats
  [MetricType.NETWORK_IN]?: MetricValue
  [MetricType.NETWORK_OUT]?: MetricValue
}

export interface MetricValue {
  value: number | string
  metadata?: Record<string, any>
}

export interface DiskPartition {
  value: number
  metadata?: DiskMetadata
}

export interface DiskMetadata {
  effective_percentage?: number
  used_kb?: number
  total_kb?: number
}

export interface ProcessStats {
  value: number
  metadata?: {
    max_cpu?: number
    max_mem?: number
  }
}

// ============================================================================
// METRIC HISTORY & PROCESSING
// ============================================================================

export interface RawMetricRow {
  collected_at: Date | string
  metric_type: string
  value: number | string
  metadata?: string | Record<string, any>
}

export interface MetricHistory {
  collected_at: DateTime | string | number
  metric_type: string
  value: number
  metadata: Record<string, any>
}

export interface ProcessedMetricPoint {
  timestamp: number
  hour: number
  dayOfWeek: number
  cpu?: number
  memory?: number
  disk?: number
  diskCount?: number
  processes?: number
  maxCpuProc?: number
  maxMemProc?: number
  netIn?: number
  netInSum?: number
  netInCount?: number
  netOut?: number
  netOutSum?: number
  netOutCount?: number
}

export interface SequenceFeatures {
  cpu: number
  memory: number
  disk: number
  procs: number
  maxCP: number
  maxMP: number
  netIn: number
  netOut: number
  forecastCpu: number
  forecastMem: number
  forecastNetIn: number
  forecastNetOut: number
  cpuLag1: number
  cpuLag2: number
  memLag1: number
  memLag2: number
  cpuDiff: number
  hourSin: number
  hourCos: number
  dayOfWeekSin: number
  dayOfWeekCos: number
  storage_total_gb: number
  cpu_cores: number
  ram_total_gb: number
}

// Unified Feature Index Mapping to ensure consistency between Engineer, Scaler, and Detector
export const ML_FEATURE_INDEX = {
  CPU: 0,
  MEMORY: 1,
  DISK: 2,
  PROCS: 3,
  MAX_CP: 4,
  MAX_MP: 5,
  NET_IN: 6,
  NET_OUT: 7,
  FORECAST_CPU: 8,
  FORECAST_MEM: 9,
  FORECAST_NET_IN: 10,
  FORECAST_NET_OUT: 11,
  CPU_LAG1: 12,
  CPU_LAG2: 13,
  MEM_LAG1: 14,
  MEM_LAG2: 15,
  CPU_DIFF: 16,
  HOUR_SIN: 17,
  HOUR_COS: 18,
  DOW_SIN: 19,
  DOW_COS: 20,
  STORAGE: 21,
  CORES: 22,
  RAM: 23,
} as const

// ============================================================================
// MODEL & TRAINING TYPES
// ============================================================================

export interface TrainingWorkerData {
  device_id: number
  specs: DeviceSpecs
  raw_metrics: SerializedMetric[]
  model_path: string
  capacity_model_path: string
  ae_model_path: string
  existing_scaler?: Record<string, any>
}

export interface SerializedMetric extends Omit<MetricHistory, 'collected_at'> {
  collected_at: string | null
}

export interface TrainingResult {
  success: boolean
  error?: string
  scaler?: Record<string, any>
  batchSize?: number
  epochsTrained?: number
}

export interface ModelCache {
  crashModel: tf.LayersModel | null
  aeModel: tf.LayersModel | null
  scaler: DataScaler | null
  capData: CapacityModelData | null
}

export interface CapacityModelData {
  firstTs: number
  a?: number
  b?: number
  c?: number
  slope?: number
  intercept?: number
}

// ============================================================================
// PREDICTION OUTPUT TYPES
// ============================================================================

export interface FeatureImportance {
  cpu: number
  memory: number
  disk: number
  network: number
  top_cause?: string
  cause_confidence?: number
}

export interface Solution {
  category: string
  priority: 'critical' | 'high' | 'medium' | 'low'
  action: string
  impact?: string
}

export interface PredictionResult {
  predicted_hours: number
  predicted_days: number
  predicted_date: string
  predicted_users: number
  status: 'critical' | 'warning' | 'normal'
  quality_label: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR'
  quality_message: string
  anomaly_score: number
  feature_importance: FeatureImportance
  solutions?: Solution[]
  based_on_data_days: number
  confidence_score: number
  consecutive_anomalies: number
  trigger_heavy_logging: boolean
  total_rows: number
  is_validated: boolean
  reconstruction_error: number
  sanity_predicted_hours: number
  data_start_date: string | null
  data_end_date: string | null
}

// ============================================================================
// ANOMALY DETECTION TYPES
// ============================================================================

export interface AnomalyContext {
  reconstructionError: number
  anomalyScore: number
  isValidated: boolean
  profileData: Record<number, number>
  expectedError: number
  isBaselineAnomaly: boolean
  isGlobalAnomaly: boolean
}

export interface FeatureCategory {
  name: string
  featureIndices: number[]
  error?: number
}

export interface FeatureErrors {
  [key: string]: number
}

// ============================================================================
// FORECASTING & TIME SERIES
// ============================================================================

export interface TimeSeriesData {
  timestamps: number[]
  values: number[]
}

export interface ForecastedValues {
  forecastCpu: number
  forecastMem: number
  forecastNetIn: number
  forecastNetOut: number
}

export interface TimeFeaturesInput {
  hourSin: number
  hourCos: number
  dayOfWeekSin: number
  dayOfWeekCos: number
}

// ============================================================================
// CACHE MANAGEMENT TYPES
// ============================================================================

export interface CacheMetadata {
  lastAccessTime: number
  accessCount: number
  memoryEstimate: number
}

export interface CacheEntry<T> {
  data: T
  metadata: CacheMetadata
}

// ============================================================================
// ERROR & RECOVERY TYPES
// ============================================================================

export enum ErrorRecoverySeverity {
  HARD_FAIL = 'hard_fail',
  DEGRADE_MODEL = 'degrade_model',
  USE_FALLBACK = 'use_fallback',
  RETRY = 'retry',
}

export interface RecoveryStrategy {
  severity: ErrorRecoverySeverity
  action: string
  fallback?: any
}

export type MetricTypeValue = (typeof MetricType)[keyof typeof MetricType]
