export interface Device {
  id: number;
  name: string;
  ip_address: string;
  status: "online" | "offline" | "warning" | "critical";
  community?: string;
  snmp_version?: string;
  group_id?: number;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export interface DeviceGroup {
  id: number;
  name: string;
  description?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  last_page: number;
  current_page: number;
  meta?: {
    total: number;
    last_page: number;
    current_page: number;
    [key: string]: any;
  };
}

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface Incident {
  id: number;
  device_id?: number;
  device?: Device;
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
