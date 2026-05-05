import { ref, reactive, computed, watch } from "vue";
import { deviceService } from "@api";
import axios from "@utils/axios";

export interface DeviceFormData {
  name: string;
  connection_type: string;
  hostname: string;
  ip_address: string;
  snmp_version: number;
  snmp_community: string;
  snmp_username: string;
  snmp_auth_protocol: string;
  snmp_auth_password: string;
  snmp_priv_protocol: string;
  snmp_priv_password: string;
  snmp_security_level: string;
  snmp_port: number;
  polling_interval: number;
  winrm_port: number;
  winrm_use_https: boolean;
  winrm_username: string;
  winrm_password: string;
  winrm_verify_ssl: boolean;
  agent_port: number;
  agent_token: string;
  agent_use_https: boolean;
  device_group_id: number | null;
  db_monitor: boolean;
  db_type: string;
  db_host: string;
  db_port: number;
  db_username: string;
  db_password: string;
  databases: Array<{
    id?: number;
    label: string;
    db_type: string;
    db_host: string;
    db_port: number;
    db_username: string;
    db_password: string;
    is_active: boolean;
  }>;
  notes: string;
  custom_oids: { name: string; oid: string; unit: string }[];
  [key: string]: any;
}

export function useDeviceForm() {
  const step = ref(1);
  const testing = ref(false);
  const testResult = ref<any>(null);
  const groups = ref<any[]>([]);
  const processing = ref(false);
  const errors = ref<Record<string, any>>({});

  const form = reactive<DeviceFormData>({
    name: "",
    connection_type: "snmp",
    hostname: "",
    ip_address: "",
    snmp_version: 2,
    snmp_community: "public",
    snmp_username: "",
    snmp_auth_protocol: "SHA",
    snmp_auth_password: "",
    snmp_priv_protocol: "AES",
    snmp_priv_password: "",
    snmp_security_level: "authPriv",
    snmp_port: 161,
    polling_interval: 60,
    winrm_port: 5985,
    winrm_use_https: false,
    winrm_username: "",
    winrm_password: "",
    winrm_verify_ssl: false,
    agent_port: 3001,
    agent_token: "secure-token",
    agent_use_https: false,
    device_group_id: null,
    db_monitor: false,
    db_type: "mysql",
    db_host: "127.0.0.1",
    db_port: 3306,
    db_username: "",
    db_password: "",
    databases: [],
    notes: "",
    custom_oids: [],
  });

  watch(
    () => form.connection_type,
    (newType) => {
      if (newType === "snmp") {
        form.snmp_port = 161;
      } else if (newType === "winrm") {
        form.winrm_port = 5985;
      } else {
        form.agent_port = 3001;
      }

      // Database monitoring is supported via Local Agent and WinRM
      if (newType !== "local_agent" && newType !== "winrm") {
        form.db_monitor = false;
      }
    },
  );

  const steps = computed(() => {
    const baseSteps = [{ title: "Basic Info", icon: "mdi-server-outline" }];

    if (form.connection_type === "snmp") {
      baseSteps.push({ title: "SNMP Config", icon: "mdi-network-outline" });
    } else if (form.connection_type === "winrm") {
      baseSteps.push({ title: "WinRM Config", icon: "mdi-windows" });
    } else {
      baseSteps.push({ title: "Agent Config", icon: "mdi-robot-outline" });
    }

    if (form.db_monitor) {
      baseSteps.push({ title: "Database Config", icon: "mdi-database" });
    }

    baseSteps.push(
      { title: "Test", icon: "mdi-connection" },
      { title: "Finish", icon: "mdi-check-circle-outline" },
    );

    return baseSteps;
  });

  const pollingIntervals = [
    { title: "1 second", value: 1 },
    { title: "5 seconds", value: 5 },
    { title: "10 seconds", value: 10 },
    { title: "30 seconds", value: 30 },
    { title: "1 minute", value: 60 },
    { title: "5 minutes", value: 300 },
  ];

  const currentPort = computed({
    get: () => {
      if (form.connection_type === "snmp") return form.snmp_port;
      if (form.connection_type === "winrm") return form.winrm_port;
      return form.agent_port;
    },
    set: (val: number) => {
      if (form.connection_type === "snmp") {
        form.snmp_port = val;
      } else if (form.connection_type === "winrm") {
        form.winrm_port = val;
      } else {
        form.agent_port = val;
      }
    },
  });

  const fetchGroups = async () => {
    try {
      groups.value = await deviceService.getGroups();
    } catch {
      // silently ignore — groups list is optional
    }
  };

  const testConnection = async () => {
    testing.value = true;
    testResult.value = null;
    try {
      const response = await axios.post("/devices/test-connection", form);
      testResult.value = response.data;
    } catch (err: any) {
      testResult.value = {
        success: false,
        message: err.response?.data?.message || err.message,
      };
    } finally {
      testing.value = false;
    }
  };

  const addCustomMetric = () => {
    form.custom_oids.push({ name: "", oid: "", unit: "" });
  };

  const removeCustomMetric = (index: number) => {
    form.custom_oids.splice(index, 1);
  };

  /**
   * Populate form from an existing device (for Edit mode).
   */
  const populateFromDevice = (device: any) => {
    // Explicitly handle fields that might have different casing or types
    const fields = Object.keys(form);
    for (const key of fields) {
      if (key === "custom_oids") continue;

      const camelKey = key.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
      const val = device[key] !== undefined ? device[key] : device[camelKey];

      if (val !== undefined && val !== null) {
        if (typeof form[key] === "boolean") {
          form[key] =
            val === true || val === 1 || val === "1" || val === "true";
        } else if (typeof form[key] === "number") {
          form[key] = Number(val);
        } else {
          form[key] = val;
        }
      }
    }

    // Force db_monitor to be boolean
    form.db_monitor = !!(device.db_monitor || device.dbMonitor);

    if (device.customOids) {
      form.custom_oids = device.customOids.map((c: any) => ({
        name: c.name,
        oid: c.oid,
        unit: c.unit,
      }));
    }

    // Load database configs
    if (device.databases && Array.isArray(device.databases)) {
      form.databases = device.databases.map((db: any) => ({
        id: db.id,
        label: db.label || "",
        db_type: db.db_type || db.dbType || "mysql",
        db_host: db.db_host || db.dbHost || "127.0.0.1",
        db_port: db.db_port || db.dbPort || 3306,
        db_username: db.db_username || db.dbUsername || "",
        db_password: db.db_password || db.dbPassword || "",
        is_active: db.is_active !== undefined ? !!db.is_active : true,
      }));
    }
  };

  const addDatabase = () => {
    form.databases.push({
      label: `MySQL Server ${form.databases.length + 1}`,
      db_type: "mysql",
      db_host: "127.0.0.1",
      db_port: 3306,
      db_username: "",
      db_password: "",
      is_active: true,
    });
  };

  const removeDatabase = (index: number) => {
    form.databases.splice(index, 1);
  };

  return {
    step,
    testing,
    testResult,
    groups,
    processing,
    errors,
    form,
    steps,
    pollingIntervals,
    currentPort,
    fetchGroups,
    testConnection,
    addCustomMetric,
    removeCustomMetric,
    addDatabase,
    removeDatabase,
    populateFromDevice,
  };
}
