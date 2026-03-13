export interface Device {
  id: number;
  name: string;
  ip_address: string;
  hostname?: string;
  status: "online" | "offline" | "warning" | "critical" | "unknown";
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
  latestForensicId?: number | null;
  spec?: DeviceSpec;
  [key: string]: any;
}

export interface DeviceSpec {
  id?: number;
  device_id: number;
  deviceId?: number;
  cpu_cores: number | null;
  cpuCores?: number | null;
  ram_total_gb: number | null;
  ramTotalGb?: number | null;
  storage_total_gb: number | null;
  storageTotalGb?: number | null;
  os_name: string | null;
  osName?: string | null;
  os_version: string | null;
  osVersion?: string | null;
}

export interface DeviceGroup {
  id: number;
  name: string;
  description?: string;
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

export interface User {
  id: number;
  name: string;
  email: string;
  role?: string;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface Alert {
  id: number;
  device_id: number;
  device?: Device;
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
