export interface Device {
  id: number;
  name: string;
  ip_address: string;
  hostname?: string;
  status:
    | "online"
    | "offline"
    | "warning"
    | "critical"
    | "unknown"
    | "disabled";
  connection_type?: "snmp" | "winrm" | "local_agent";
  snmp_version?: number;
  snmp_community?: string;
  group_id?: number;
  polling_interval?: number;
  sys_name?: string;
  sys_descr?: string;
  sys_location?: string;
  sys_contact?: string;
  last_polled_at?: string;
  created_at?: string;
  updated_at?: string;
  latest_forensic_id?: number | null;
  db_monitor?: boolean;
  databases?: any[];
  spec?: DeviceSpec;
  [key: string]: any;
}

export interface DeviceSpec {
  id?: number;
  device_id: number;
  cpu_cores: number | null;
  ram_total_gb: number | null;
  storage_total_gb: number | null;
  os_name: string | null;
  os_version: string | null;
}

export interface UnifiedResponse<T> {
  status: "success" | "error";
  data: T;
  message: string | null;
  meta: any;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    per_page: number;
    current_page: number;
    last_page: number;
    first_page: number;
    first_page_url: string;
    last_page_url: string;
    next_page_url: string | null;
    previous_page_url: string | null;
  };
}

export interface UserRole {
  id: number;
  slug: string;
  title: string | null;
}

export interface User {
  id: number;
  name: string;
  email: string;
  avatar_url?: string;
  created_at: string;
  roles?: UserRole[];
  subscription?: {
    status?: string;
    start_date?: string;
    end_date?: string;
    plan?: {
      id: number;
      name: string;
    };
  };
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface Alert {
  id: number;
  user_id: number;
  metric_type: string;
  operator: string;
  threshold: number;
  severity: "info" | "warning" | "critical";
  is_active: boolean;
  name?: string;
  description?: string;
  cooldown_minutes?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Metric {
  id: number;
  device_id: number;
  metric_type: string;
  value: number;
  unit: string;
  identifier?: string;
  metadata?: Record<string, any>;
  collected_at: string;
}

export interface Prediction {
  predicted_hours: number;
  predicted_days: number;
  predicted_date?: string;
  predicted_users: number;
  accuracy?: number;
  status: "critical" | "warning" | "healthy" | "insufficient_data" | "training";
  solutions?: { title: string; action: string; meta?: any }[];
  reasons?: string[];
  forecast_anomaly_minutes?: number | null;
  is_recurring?: boolean;
  confidence_label?: string;
  based_on_data_days?: number;
  /** Wall-clock seconds the last model training took (from the ML service). */
  training_duration_seconds?: number | null;
  total_rows?: number;
  feature_importance?: {
    cpu: number;
    memory: number;
    disk: number;
    network: number;
    top_cause?: string;
    cause_confidence?: number;
  };
  confidence_score?: number;
  consecutive_anomalies?: number;
  data_start_date?: string;
  data_end_date?: string;
  is_validated?: boolean;
  reconstruction_error?: number;
  quality_label?: string;
  quality_message?: string;
  sanity_predicted_hours?: number;
  trigger_heavy_logging?: boolean;
  anomaly_score?: number;
  system_insight?: string;
}

export interface Incident {
  id: number;
  device_id?: number;
  device?: Device;
  alert?: Alert;
  device_name?: string;
  message: string;
  severity: "info" | "warning" | "critical";
  status: "open" | "acknowledged" | "resolved";
  triggered_at: string;
  acknowledged_at?: string;
  resolved_at?: string;
  resolution?: string;
  triggered_value?: number | string;
  notes?: string;
  parent_id?: number | null;
  children?: Incident[];
}

export interface DashboardStats {
  total: number;
  online: number;
  offline: number;
  warning: number;
  critical: number;
}

export interface DashboardUpdateEvent {
  device_id?: number;
  global_stats?: DashboardStats;
  devices?: Device[];
  incidents?: Incident[];
  updated_at?: string;
}

export interface ServerPrediction {
  id: number;
  name: string;
  ip_address: string;
  connection_type: string;
  status: string;
  spec: DeviceSpec | null;
  metrics: {
    cpu: string | number;
    memory: string | number;
  };
  prediction: Prediction | null;
  last_trained_at: string | null;
  next_train_at: string | null;
  created_at: string | null;
}
