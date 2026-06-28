<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { useSettingsStore } from "@stores/settings";
import PageHeader from "@common/PageHeader.vue";
import axios from "@utils/axios";

const settingsStore = useSettingsStore();

const manualContent = {
  overview: {
    title: "MonitorApp",
    subtitle:
      "Real-time infrastructure monitoring with AI-driven anomaly detection",
    introText:
      "MonitorApp is an enterprise-grade infrastructure monitoring platform that combines multi-protocol device monitoring, real-time WebSocket streaming, and a hybrid machine learning engine to give operations teams complete visibility into their infrastructure health — before issues escalate into outages.",
    quickStartTitle: "Quick Start Checklist",
    architectureTitle: "Architecture:",
    architectureText:
      "Backend is an AdonisJS v6 API server. Frontend is a Vue 3 SPA served statically. They communicate over REST + Socket.IO. The database is MySQL 8.",
  },
  dashboard: {
    title: "Dashboard",
    introText:
      "The main control center. All critical health indicators are visible at a glance without navigating away from this page.",
    globalStatsTitle: "Global Stats Bar",
    globalStatsText:
      "The top row shows four counters that update in real-time via WebSocket:",
    deviceHealthTitle: "Device Health Cards",
    deviceHealthText:
      "Each device card shows its current status badge (Online / Offline / Warning / Critical), live CPU, RAM, and Disk gauges, latest polling timestamp, and a sparkline of the last 60 minutes. Clicking the card opens the full Device Detail view.",
    sidebarBadgeTitle: "Sidebar Incident Badge",
    sidebarBadgeText:
      "The red counter next to Incidents in the sidebar reflects the number of currently open incidents. It increments immediately on a new alert.triggered WebSocket event and resets to the authoritative backend count on each incident.updated event. Navigating to the Incidents page automatically clears the badge.",
    realtimeTitle: "Real-time updates:",
    realtimeText:
      "No manual refresh is needed. The dashboard listens on a persistent Socket.IO connection. If the connection drops and reconnects, it automatically re-fetches the current incident count from the server.",
  },
  devices: {
    title: "Managing Devices",
    introText:
      "Devices are the core monitored objects. Each device represents a physical or virtual machine, network appliance, or any host reachable by the server.",
    addDeviceTitle: "Adding a Device",
    addDeviceText:
      "Navigate to <strong>Devices → Add Device</strong>. The wizard guides you through three steps: Basic Info → Protocol Config → Connection Test.",
    deviceGroupsTitle: "Device Groups",
    deviceGroupsText:
      "Devices can be assigned to logical groups (e.g., <em>Production</em>, <em>Staging</em>, <em>DMZ</em>). Groups are used to filter the device list and to apply alert rules to all members at once. Groups are managed from <strong>Devices → Manage Groups</strong>.",
    customOidsTitle: "Custom SNMP OIDs",
    customOidsText:
      "For SNMP devices you can register additional OIDs beyond the built-in metrics. Each custom OID requires a <strong>Name</strong> (display label), the <strong>OID string</strong> (e.g., <code>1.3.6.1.4.1.9.9.48.1.1.1.5</code>), and an optional <strong>Unit</strong> (e.g., <code>%</code>, <code>ms</code>). Collected values appear in the device's Metrics History table under the custom label.",
    deviceDetailTabsTitle: "Device Detail Tabs",
  },
  metrics: {
    title: "Metrics & History",
    introText:
      "Every polling cycle produces a metric record stored in the database. The Metrics History page provides filtered access to the full dataset across all devices.",
    availableMetricsTitle: "Available Metric Types",
    filteringTitle: "Filtering & Pagination",
    retentionTitle: "Data Retention:",
    retentionText:
      "Raw metrics are stored for the number of days configured in <strong>Settings → Data Retention</strong> (default: 30 days). Records older than the retention period are automatically purged during the nightly cleanup job.",
  },
  network: {
    title: "Network Monitoring",
    introText:
      "The Network tab inside each Device Detail view shows per-interface traffic metrics collected on every polling cycle.",
    collectedTitle: "Collected Interface Metrics",
    bandwidthTitle: "Bandwidth Charts",
    bandwidthText:
      "A dual-axis area chart plots RX (green) and TX (blue) over the selected time window. The chart is synchronized with the Metrics History filter — changing the time range updates both the table and the chart simultaneously.",
    snmpNoteTitle: "SNMP Note:",
    snmpNoteText:
      "Counter-based OIDs (ifInOctets, ifOutOctets) can wrap at 2³² on 32-bit counters. MonitorApp detects and corrects counter rollovers automatically using the delta calculation engine.",
  },
  database: {
    title: "Database Monitoring",
    introText:
      "Deep inspection for relational database management systems. This feature enables performance tracking at the query and transaction level, providing insights into potential bottlenecks before they affect application uptime.",
    keyMetricsTitle: "Key Metrics Captured:",
    configTitle: "Configuration:",
    configText:
      "Database monitoring is enabled per device. Ensure the configured database user has sufficient privileges (e.g., <code>VIEW SERVER STATE</code> on MSSQL or <code>pg_monitor</code> on Postgres) to read performance counters.",
  },
  ai: {
    title: "AI Insights",
    introText:
      "The AI engine runs per device and produces four outputs: a health risk score, a time-to-exhaustion forecast, a capacity ceiling, and an anomaly explanation. All results are persisted so trends can be tracked longitudinally.",
    neuralTitle: "Neural Baseline (TensorFlow.js)",
    neuralText1:
      "A Deep Neural Network trained on <strong>24 engineered features</strong> including raw CPU/RAM/Disk values, network I/O rates, process spike counts, hardware spec ratios, and 3-lag historical deltas. Training runs in a dedicated <strong>Node.js Worker Thread</strong> to avoid blocking the main event loop.",
    neuralText2:
      "Outputs a continuous <strong>risk score</strong> (0–1) mapped to a health label. Minimum 5 data points to activate; optimal accuracy after 30 days of context.",
    xaiTitle: "XAI Anomaly Engine (ONNX)",
    xaiText1:
      "Uses an <strong>ONNX Runtime</strong> model for fast, synchronous inference. Detects anomalies that haven't yet crossed static thresholds. Provides <strong>Explainable AI (XAI)</strong> output identifying which of the 24 features contributed most to the anomaly score via the <em>Anomaly Cause Widget</em>.",
    xaiText2:
      'Automatically creates an <strong>"AI Anomaly"</strong> incident when the anomaly score exceeds the configured sensitivity threshold.',
    capacityTitle: "Capacity Planning",
    capacityText:
      "A <strong>Polynomial Regression (degree 2)</strong> model fits historical load data to project the number of concurrent users (or workload units) the device can sustain before hitting its hardware ceiling. The dual-constraint model accounts for both <strong>CPU core count</strong> and <strong>physical RAM</strong>, producing a minimum of the two projections as the authoritative capacity limit.",
    riskLevelsTitle: "Risk Level Definitions",
    neuralResetTitle: "Neural Reset:",
    neuralResetText:
      "If you significantly change hardware (e.g., add RAM or upgrade CPUs) or drastically change workload type, trigger a manual <strong>Neural Reset</strong> from the device's AI tab. This discards the stale model and starts fresh training from the current data window.",
  },
  alerts: {
    title: "Alerts & Incidents",
    introText:
      "Alerts define the conditions under which an incident should be created. Incidents track the full lifecycle from detection through resolution.",
    configTitle: "Configuring an Alert Rule",
    configText:
      "Each rule is scoped to a <strong>Device</strong> (or all devices in a group), a <strong>Metric</strong>, a <strong>Threshold Operator</strong>, a <strong>Value</strong>, and a <strong>Duration</strong>.",
    exampleRuleTitle: "EXAMPLE RULE",
    exampleRuleText:
      "This rule opens a Critical incident only after CPU has remained above 90% for 5 continuous minutes — preventing false positives from momentary spikes.",
    lifecycleTitle: "Incident Lifecycle",
    lifecycleOpenTitle: "Open",
    lifecycleOpenText:
      "System detects a threshold breach or AI anomaly. Incident created automatically. Real-time notification pushed to all connected browser sessions via WebSocket.",
    lifecycleAckTitle: "Acknowledged",
    lifecycleAckText:
      "An operator accepts the incident. Suppresses duplicate alert notifications for the same device + metric combination. Timestamp and operator name are recorded.",
    lifecycleResolvedTitle: "Resolved",
    lifecycleResolvedText:
      "Operator marks the incident as resolved with an optional resolution note. The incident is closed and counted toward MTTR (Mean Time to Resolve) analytics.",
    forensicTitle: "Forensic Snapshot",
    forensicText:
      "At the moment an incident is triggered, the platform captures a full system snapshot and attaches it to the incident record. The Forensic Report is accessible from the incident detail page.",
  },
  agent: {
    title: "Node Agent",
    introText:
      "The Node Agent is a lightweight zero-dependency daemon deployed directly on a monitored host. It exposes a secured HTTP API that the backend polls on each cycle to collect deep OS-level metrics unavailable via SNMP.",
    guideAlertText:
      "For the full download, installation commands, and token setup, visit the <strong>Agent Guide</strong> page in the sidebar.",
    collectedTitle: "Metrics Collected by the Agent",
    authTitle: "Security & Authentication",
    authText:
      "The agent requires a shared <strong>AUTH_TOKEN</strong> set in its <code>.env</code> file. The backend must send the same token in the <code>Authorization: Bearer &lt;token&gt;</code> header. Requests without a valid token are rejected with <code>401 Unauthorized</code>.",
    runTitle: "Running as a Background Service",
    pm2Title: "PM2 (Recommended)",
    pm2Install: "# Install PM2 globally",
    pm2Start: "# Start agent with auto-restart",
    pm2Persist: "# Persist across reboots",
    systemdTitle: "systemd (Linux)",
  },
  notifications: {
    title: "Email Notifications",
    introText:
      "The platform can send email alerts whenever an incident is opened. Email delivery is powered by a configurable SMTP connection managed from the Settings page.",
    smtpTitle: "SMTP Configuration",
    profileTitle: "Profile Settings",
    profileText:
      "Each user can update their own <strong>display name</strong>, <strong>email address</strong>, and <strong>password</strong> from the user menu in the top-right corner → <em>Profile Settings</em>. Password changes require confirming the current password. All changes are saved per-user and do not affect other accounts.",
  },
  requirements: {
    title: "Server Requirements",
    introText:
      "The following specifications apply to the host running the <strong>MonitorApp backend</strong>. The frontend is served as a static SPA and has no dedicated server requirements beyond a web server (Nginx / Apache / Caddy).",
    cpuTitle: "CPU",
    cpuMin: "4-core × 2.5 GHz",
    cpuRec: "6-core × 3.0 GHz+",
    cpuNote:
      "AVX/SIMD instructions required for TensorFlow.js & ONNX operations.",
    ramTitle: "RAM",
    ramMin: "8 GB",
    ramRec: "16 GB",
    ramNote: "16 GB enables concurrent DNN training without swapping.",
    storageTitle: "Storage",
    storageMin: "50 GB SSD",
    storageRec: "100 GB NVMe SSD",
    storageNote:
      "High random I/O needed for metric writes and model persistence.",
    minLabel: "Minimum",
    recLabel: "Recommended",
    softwareTitle: "Software Stack",
    portsTitle: "Required Network Ports",
  },
  deployment: {
    title: "Deployment & Setup",
    introText:
      "Step-by-step instructions to deploy the platform in a production environment.",
    backendTitle: "Backend — AdonisJS API Server",
    backendSub: "Port 3333 · Node.js · MySQL",
    backendAlert:
      "Copy <code>.env.example</code> to <code>.env</code> and configure <code>DB_HOST</code>, <code>DB_USER</code>, <code>DB_PASSWORD</code>, and <code>APP_KEY</code> before running migrations.",
    backendStep1: "# 1. Install dependencies",
    backendStep2: "# 2. Run database migrations",
    backendStep3: "# 3. Seed default admin account (first run only)",
    backendStep4: "# 4. Build for production",
    backendStep5: "# 5. Start with PM2",
    frontendTitle: "Frontend — Vue 3 SPA (Vite)",
    frontendSub: "Static files served via Nginx / Apache",
    frontendAlert:
      "Set <code>VITE_API_URL=https://your-domain.com/api</code> in <code>.env.production</code> before building.",
    frontendStep1: "# Install dependencies",
    frontendStep2: "# Build production bundle",
    frontendText:
      "The <code>dist/</code> folder contains the compiled SPA. Point your web server root at this directory. All routes must fall back to <code>index.html</code>:",
    nginxTitle: "# Nginx location block",
    envTitle: "Key Environment Variables",
  },
  docker: {
    title: "Docker Monitoring",
    introText:
      "Manage and observe containers on monitored hosts — no separate Docker UI required.",
    mainText:
      "MonitorApp integrates directly with the Docker daemon on each monitored device to provide container visibility. The Docker tab is available on any device where container data is detected during a polling cycle.",
    protocolTitle: "Protocol Support",
    metricsTitle: "Container Metrics",
    operationsTitle: "Container Operations",
    permissionsAlert:
      "<strong>Permissions required:</strong> The user account running the backend process (or the WinRM/Agent user on the remote host) must have access to the Docker socket (<code>/var/run/docker.sock</code> on Linux) or be a member of the <code>docker</code> group. Operations will fail silently if permissions are missing.",
    snmpAlert:
      "<strong>SNMP limitation:</strong> Devices monitored exclusively via SNMP can view container metrics but cannot perform start / stop / restart / log operations. Install the Node Agent on the host for full container management.",
  },
  subscriptions: {
    title: "Plans & Billing",
    introText:
      "Manage your platform capabilities and device limits through integrated subscription management.",
    emptyTitle: "No active plans configured.",
    emptyText:
      "Subscription details will appear here once plans are added to the system.",
    quotaAlert:
      "<strong>Quota Management:</strong> When a device limit is reached, additional devices cannot be added until the plan is upgraded or existing devices are removed.",
  },
  logs: {
    title: "System Logs",
    introText:
      "Structured server-side event log for auditing and diagnostics. Admin only.",
    mainText:
      "The System Logs page surfaces internal backend log entries written by the AdonisJS application. Every significant system event — metric collection errors, alert engine evaluations, AI training runs, authentication events — is recorded with a level, timestamp, message, and structured context payload.",
    levelsTitle: "Log Levels",
    filtersTitle: "Filtering & Search",
    contextTitle: "Context Column",
    contextText:
      "Each log entry carries a structured <strong>Context</strong> JSON payload attached by the originating service. Common context keys include:",
    clearTitle: "Clearing Logs",
    clearText:
      "Administrators can clear all stored log entries using the <strong>Clear Logs</strong> button at the top of the page. This action is permanent and cannot be undone. A confirmation dialog is shown before the operation proceeds.",
    accessAlert:
      "<strong>Access control:</strong> The System Logs page is restricted to users with the <strong>Administrator</strong> role. Operators do not see this page in the sidebar. Attempting to access the route directly will return a <code>403 Forbidden</code> response.",
  },
  troubleshooting: {
    title: "Troubleshooting",
    introText: "Common issues and their resolutions.",
    stuckAlert:
      "<strong>Still stuck?</strong> Open the browser DevTools console and the Network tab while reproducing the issue. Check System Logs for server-side context. Most problems surface as <code>ERROR</code>-level entries with a clear message and a <code>deviceId</code> or <code>protocol</code> context key that points to the root cause.",
  },
};

const activeTab = ref("overview");
const searchQuery = ref("");
const plans = ref<any[]>([]);

const fetchPlans = async () => {
  try {
    const res = await axios.get("/subscription-plans");
    plans.value = res.data?.data || res.data || res;
  } catch (error) {
    console.error("Failed to fetch plans for manual", error);
  }
};

onMounted(() => {
  fetchPlans();
});

const headersAddingDevice = [
  { title: "Protocol", key: "protocol" },
  { title: "Target", key: "target" },
  { title: "Required Configuration", key: "config" },
];

const itemsAddingDevice = [
  {
    protocol: "SNMP v1/v2c",
    color: "primary",
    target: "Linux, routers, switches, NAS",
    config: "Community string (default: <code>public</code>), UDP port 161",
  },
  {
    protocol: "SNMP v3",
    color: "primary",
    target: "Secure network devices",
    config:
      "Username, auth protocol (SHA), priv protocol (AES), security level",
  },
  {
    protocol: "WinRM",
    color: "secondary",
    target: "Windows Server 2012+",
    config: "Domain/local username, password, port 5985 (HTTP) or 5986 (HTTPS)",
  },
  {
    protocol: "Node Agent",
    color: "success",
    target: "Any OS with Node.js ≥ 18",
    config:
      "Agent port (default 3001), auth token matching the agent's <code>.env</code>",
  },
];

const headersManual7 = [
  { title: "Field", key: "field" },
  { title: "Source", key: "source" },
  { title: "Description", key: "desc" },
];

const headersRiskLevel = [
  { title: "Level", key: "level" },
  { title: "Condition", key: "condition" },
  { title: "Recommended Action", key: "action" },
];

const itemsRiskLevel = [
  {
    level: "Stable",
    color: "success",
    condition: "Time-to-exhaustion &gt; 168 h (1 week)",
    action: "No action required. Continue monitoring.",
  },
  {
    level: "Warning",
    color: "warning",
    condition: "Exhaustion predicted within 3 – 7 days",
    action: "Schedule capacity review and plan for scaling.",
  },
  {
    level: "Critical",
    color: "error",
    condition: "Exhaustion predicted within 72 hours",
    action: "Immediate intervention — scale resources or reduce load.",
  },
  {
    level: "Insufficient Data",
    color: "grey",
    condition: "Fewer than 5 historical data points",
    action: "Wait for more polling cycles to accumulate.",
  },
];

const headersManual10 = [
  { title: "Field", key: "field" },
  { title: "Example", key: "example" },
  { title: "Notes", key: "notes" },
];

const headersManual17 = [
  { title: "Component", key: "component" },
  { title: "Port", key: "port" },
  { title: "Protocol", key: "protocol" },
  { title: "Direction", key: "direction" },
  { title: "Purpose", key: "purpose" },
];

const headersManual18 = [
  { title: "Variable", key: "variable" },
  { title: "Used In", key: "used_in" },
  { title: "Description", key: "desc" },
];

const headersManual19 = [
  { title: "Protocol", key: "protocol" },
  { title: "Collection Method", key: "method" },
  { title: "Supported Operations", key: "operations" },
];

const headersManual22 = [
  { title: "Level", key: "level" },
  { title: "Color", key: "color_col" },
  { title: "When it appears", key: "appears" },
];

const troubleshootingItems = [
  {
    title: "Device shows Offline immediately after being added",
    icon: "mdi-server-off",
    color: "error",
    steps: [
      "Verify the IP address and port are reachable from the backend server (use ping / telnet).",
      "For SNMP: confirm the community string matches the device configuration and UDP 161 is open.",
      "For WinRM: confirm WinRM is enabled on the Windows host (winrm quickconfig) and the port (5985/5986) is open.",
      "For Node Agent: confirm the agent service is running and the AUTH_TOKEN in the device config matches the agent .env file.",
      "Check System Logs → ERROR entries for the specific failure message from the collection cycle.",
    ],
  },
  {
    title: 'AI Insights shows "Insufficient Data" indefinitely',
    icon: "mdi-brain",
    color: "primary",
    steps: [
      "The device must have at least 5 collected metric records before the AI engine activates.",
      "Confirm the device is Online and metrics are being collected (check the Metrics History tab).",
      "If the device recently went Online, wait for the next AI training evaluation cycle (runs every minute).",
      "If the issue persists, trigger a Neural Reset from the device AI tab to clear any stale model state.",
    ],
  },
  {
    title: "Email notifications are not being delivered",
    icon: "mdi-email-alert-outline",
    color: "warning",
    steps: [
      "Verify SMTP settings in Settings → Email. Use the Test SMTP Connection button.",
      "For Gmail: ensure you are using an App Password, not your regular account password.",
      "Confirm Email Notifications is toggled ON in Settings.",
      "Check that the Notification Email field contains a valid recipient address.",
      "Check System Logs for ERROR entries from the mail service around the time of the incident.",
    ],
  },
  {
    title: "SNMP counter rollover causes spikes in network metrics",
    icon: "mdi-chart-line-variant",
    color: "info",
    steps: [
      "MonitorApp automatically detects and corrects 32-bit counter rollovers (wrap at 2³²).",
      "If you still see spikes, the device likely uses 64-bit SNMP counters (ifHCInOctets). Verify the device supports SNMPv2c or SNMPv3 which expose 64-bit OIDs.",
      "Alternatively, switch the device to the Node Agent for more reliable byte counting via OS-native APIs.",
    ],
  },
  {
    title: "WebSocket connection drops and real-time updates stop",
    icon: "mdi-connection",
    color: "secondary",
    steps: [
      "The frontend automatically reconnects when a WebSocket drop is detected. Wait 5–10 seconds.",
      "If the connection does not recover, check that the backend API server (port 3333 by default) is reachable from the browser's network.",
      'Reverse proxy setups (Nginx) must be configured to support WebSocket upgrades: proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";',
      "Increase the proxy_read_timeout value to prevent the proxy from closing long-lived connections.",
    ],
  },
  {
    title: "High CPU usage on the backend server during AI training",
    icon: "mdi-cpu-64-bit",
    color: "error",
    steps: [
      "AI training runs in a dedicated worker thread via Piscina to avoid blocking the main event loop. Some CPU pressure during training is expected.",
      "The worker pool is intentionally limited to a single thread to prevent CPU starvation. Do not increase this without testing.",
      "If monitoring more than 50 devices, stagger training intervals — each device trains at a randomized 1–5 minute offset to spread the load.",
      "Consider upgrading to a host with more physical cores. Minimum 4 cores recommended; 6+ recommended for large fleets.",
      "TensorFlow.js and ONNX Runtime require AVX/SIMD CPU instructions. Verify your CPU supports these (check System Logs for TF initialization errors).",
    ],
  },
  {
    title: "Docker tab is empty or shows no containers",
    icon: "mdi-docker",
    color: "primary",
    steps: [
      "Confirm Docker is installed and running on the remote host.",
      "For Node Agent: the user running the agent process must be in the docker group or have access to /var/run/docker.sock.",
      "For WinRM: the WinRM user must have permission to execute docker commands remotely.",
      "SNMP-only devices have limited Docker visibility. Install the Node Agent for full container management.",
      "If the tab is present but empty, trigger a manual metric collection and check System Logs for docker-related errors.",
    ],
  },
];

const manualData1 = [
  {
    icon: "mdi-security-network",
    color: "primary",
    title: "Multi-Protocol",
    desc: "Monitor via SNMP, WinRM, or Node Agent from a single interface.",
  },
  {
    icon: "mdi-brain",
    color: "secondary",
    title: "AI Prediction",
    desc: "TensorFlow.js + ONNX hybrid engine forecasting resource exhaustion.",
  },
  {
    icon: "mdi-lightning-bolt",
    color: "warning",
    title: "Real-time Streaming",
    desc: "Socket.IO WebSocket pushes live metric updates to the dashboard.",
  },
  {
    icon: "mdi-shield-alert",
    color: "error",
    title: "Incident Engine",
    desc: "Configurable alert rules with automatic incident lifecycle tracking.",
  },
  {
    icon: "mdi-database-search",
    color: "info",
    title: "Forensic Snapshots",
    desc: "Full process matrix + AI explainer captured at incident trigger time.",
  },
  {
    icon: "mdi-account-group",
    color: "success",
    title: "Role-Based Access",
    desc: "Admin and operator roles with full user management from the UI.",
  },
];

const manualData2 = [
  "Provision infrastructure & deploy backend (AdonisJS v6)",
  "Run database migrations & initial data seeding",
  "Build & serve the Vue 3 frontend via high-performance Nginx",
  "Initialize application settings & custom branding",
  "Onboard your first monitoring target via the Device Wizard",
  "Configure intelligent alert rules & notification relays",
  "Enable AI-driven predictive insights after data warm-up",
  "Manage user access & role-based permissions",
];

const manualData3 = [
  {
    label: "Total Devices",
    color: "primary",
    desc: "All registered devices regardless of status.",
  },
  {
    label: "Online",
    color: "success",
    desc: "Devices responding within the last polling cycle.",
  },
  {
    label: "Warning / Critical",
    color: "warning",
    desc: "Devices with at least one triggered alert rule.",
  },
  {
    label: "Offline",
    color: "error",
    desc: "Devices that missed consecutive polling cycles.",
  },
];

const manualData4 = [
  {
    title: "Overview",
    icon: "mdi-speedometer",
    desc: "Live gauges for CPU, RAM, Disk, and Uptime. Hardware spec summary (CPU model, core count, total RAM, OS). Latest 60-minute sparkline charts.",
  },
  {
    title: "Metrics History",
    icon: "mdi-chart-timeline-variant",
    desc: "Full historical table with server-side pagination. Filter by metric type and time range. Area charts synchronized with table filters.",
  },
  {
    title: "Network",
    icon: "mdi-lan",
    desc: "Network interface list with real-time TX/RX counters and error rates. Bandwidth trend charts for each active interface.",
  },
  {
    title: "Processes",
    icon: "mdi-format-list-bulleted",
    desc: "Live process table showing PID, name, CPU%, and RAM%. Sortable columns. Refreshes on each polling cycle.",
  },
  {
    title: "Docker",
    icon: "mdi-docker",
    desc: "Lists all containers running on the device with status, CPU%, memory usage, and uptime. Start, stop, or restart containers directly from the UI. Container logs are available in a scrollable overlay.",
  },
  {
    title: "AI History",
    icon: "mdi-brain",
    desc: "Prediction trace chart, quality pie chart, user-impact projection, and anomaly cause breakdown — all from persisted AI model runs.",
  },
  {
    title: "History",
    icon: "mdi-history",
    desc: "Full timeline of metric charts across CPU, RAM, and Disk. Supports configurable time windows (1h, 6h, 24h, 7d). Useful for post-incident root cause analysis.",
  },
];

const manualData5 = [
  {
    label: "CPU Usage",
    unit: "%",
    desc: "Aggregate processor utilization across all cores.",
  },
  {
    label: "Memory Usage",
    unit: "%",
    desc: "Physical RAM consumption (used/total).",
  },
  {
    label: "Disk Usage",
    unit: "%",
    desc: "Root filesystem or primary volume utilization.",
  },
  {
    label: "Uptime",
    unit: "sec",
    desc: "Continuous system uptime in seconds since last boot.",
  },
  {
    label: "Network RX",
    unit: "B/s",
    desc: "Incoming bytes per second on the primary interface.",
  },
  {
    label: "Network TX",
    unit: "B/s",
    desc: "Outgoing bytes per second on the primary interface.",
  },
];

const manualData6 = [
  {
    title: "Device filter",
    desc: "Scope results to a single device or view cross-device.",
  },
  {
    title: "Metric type",
    desc: "Focus on CPU, Memory, Disk, Uptime, Network RX, or Network TX.",
  },
  {
    title: "Time range",
    desc: "Preset options: Last 1h / 6h / 12h / 24h / 7d. Custom range picker available.",
  },
  {
    title: "Server-side pages",
    desc: "Pagination is handled by the backend. Browsing millions of rows does not impact browser performance.",
  },
];

const manualData7 = [
  [
    "Interface Name",
    "All protocols",
    "Logical name (e.g. eth0, ens3, Ethernet0)",
  ],
  ["RX Bytes/s", "All protocols", "Inbound throughput in bytes per second"],
  ["TX Bytes/s", "All protocols", "Outbound throughput in bytes per second"],
  ["RX Errors", "SNMP / Agent", "Receive error counter delta since last poll"],
  ["TX Errors", "SNMP / Agent", "Transmit error counter delta since last poll"],
  ["Operational Status", "SNMP", "Up / Down / Testing — from ifOperStatus OID"],
];

const manualData8 = [
  {
    icon: "mdi-view-list",
    color: "error",
    title: "Process Matrix",
    desc: "All running processes with PID, CPU%, and RAM% at the exact trigger time.",
  },
  {
    icon: "mdi-brain",
    color: "primary",
    title: "AI Explainer",
    desc: "Feature importance breakdown showing which metric drove the anomaly score highest.",
  },
  {
    icon: "mdi-code-json",
    color: "secondary",
    title: "Raw JSON Preview",
    desc: "Full metric payload as a searchable, collapsible JSON tree for deep inspection.",
  },
];

const manualData9 = [
  "CPU usage per core + aggregate",
  "Physical + virtual memory breakdown",
  "Per-mount-point disk usage",
  "Network interface TX/RX counters",
  "Full running process list (PID, name, CPU, RAM)",
  "System uptime (seconds)",
  "OS name, version, architecture",
  "CPU model, core count, clock speed",
];

const manualData10 = [
  ["SMTP Host", "smtp.gmail.com", "Hostname of your mail relay server"],
  ["SMTP Port", "587", "465 for implicit TLS, 587 for STARTTLS"],
  ["Username", "alerts@company.com", "Authentication identity"],
  ["Password", "••••••••", "App password recommended for Gmail/Office 365"],
  ["Recipient", "ops@company.com", "Address that receives incident emails"],
  ["TLS", "STARTTLS", "Enabled by default on port 587"],
];

const manualData16 = [
  {
    label: "Node.js",
    version: "≥ 20 LTS",
    note: "Primary runtime. Worker Threads utilized for AI inference and metric processing.",
  },
  {
    label: "MySQL / MSSQL",
    version: "8.0+ / 2012+",
    note: "System database and metrics storage. Supports high-concurrency write operations.",
  },
  {
    label: "npm / pnpm",
    version: "≥ 9 / ≥ 8",
    note: "Package management for building backend services and frontend assets.",
  },
  {
    label: "PM2 / Docker",
    version: "Latest",
    note: "Recommended process managers for production service orchestration.",
  },
];

const manualData17 = [
  [
    "API Gateway",
    "3333",
    "TCP",
    "Inbound",
    "AdonisJS v6 REST API and Socket.IO real-time endpoint",
  ],
  [
    "SNMP v1/v2c/v3",
    "161",
    "UDP",
    "Outbound",
    "Poll device metrics via SNMP GET/WALK",
  ],
  [
    "WinRM (HTTP)",
    "5985",
    "TCP",
    "Outbound",
    "Execute WMI queries on Windows hosts",
  ],
  [
    "WinRM (HTTPS)",
    "5986",
    "TCP",
    "Outbound",
    "Secure WinRM on TLS-enabled Windows hosts",
  ],
  [
    "Node Agent",
    "3001*",
    "TCP",
    "Outbound",
    "HTTP poll to agent API (* configurable per device)",
  ],
  [
    "SMTP Relay",
    "587 / 465",
    "TCP",
    "Outbound",
    "Send email incident notifications",
  ],
  [
    "MySQL",
    "3306",
    "TCP",
    "Loopback",
    "Database connection (should NOT be public-facing)",
  ],
];

const manualData18 = [
  [
    "APP_KEY",
    "Backend",
    "Random 32-char secret used for encryption. Generate with: node ace generate:key",
  ],
  ["DB_HOST / DB_PORT", "Backend", "MySQL server address and port"],
  [
    "DB_USER / DB_PASSWORD",
    "Backend",
    "MySQL credentials for the application database",
  ],
  ["DB_DATABASE", "Backend", "Name of the MySQL database to use"],
  [
    "VITE_API_URL",
    "Frontend",
    "Full base URL of the backend API (e.g., https://api.company.com/api)",
  ],
];

const manualData19 = [
  [
    "SNMP",
    "Docker stats OIDs via net-snmp",
    "Read-only metrics (CPU, memory, status)",
  ],
  [
    "WinRM",
    "WMI + Docker CLI over WinRM session",
    "Metrics + start / stop / restart + logs",
  ],
  [
    "Node Agent",
    "Docker SDK via systeminformation library",
    "Full metrics + start / stop / restart + logs",
  ],
];

const manualData20 = [
  {
    icon: "mdi-checkbox-blank-circle",
    color: "success",
    title: "Status",
    desc: "Running, Stopped, Paused, or Restarting — updated on each polling cycle.",
  },
  {
    icon: "mdi-cpu-64-bit",
    color: "warning",
    title: "CPU %",
    desc: "Per-container CPU utilization relative to the host total.",
  },
  {
    icon: "mdi-memory",
    color: "primary",
    title: "Memory Usage",
    desc: "Current memory consumption vs. the container memory limit.",
  },
  {
    icon: "mdi-clock-outline",
    color: "info",
    title: "Uptime",
    desc: "Time since the container last started.",
  },
  {
    icon: "mdi-tag-outline",
    color: "secondary",
    title: "Image & Tag",
    desc: "Docker image name and version tag for identification.",
  },
  {
    icon: "mdi-identifier",
    color: "error",
    title: "Container ID",
    desc: "Truncated container ID for correlation with Docker CLI output.",
  },
];

const manualData21 = [
  {
    icon: "mdi-play-circle-outline",
    color: "success",
    label: "Start",
    desc: "Starts a stopped container. Only available when the container status is Stopped.",
  },
  {
    icon: "mdi-stop-circle-outline",
    color: "error",
    label: "Stop",
    desc: "Gracefully stops a running container (SIGTERM → SIGKILL after timeout).",
  },
  {
    icon: "mdi-restart",
    color: "warning",
    label: "Restart",
    desc: "Stops then immediately restarts the container. Useful to apply config changes.",
  },
  {
    icon: "mdi-text-box-search-outline",
    color: "primary",
    label: "Logs",
    desc: "Opens an inline overlay with the last 200 lines of the container stdout/stderr. Refreshes on each open.",
  },
];

const manualData22 = [
  [
    "FATAL",
    "deep-purple",
    "Unrecoverable application errors that require immediate attention.",
  ],
  [
    "ERROR",
    "error",
    "Handled exceptions — device unreachable, SMTP failure, DB write error.",
  ],
  [
    "WARNING",
    "warning",
    "Non-critical issues — circuit breaker opened, stale model detected.",
  ],
  [
    "INFO",
    "info",
    "Normal operational events — metric collection cycle complete, model trained.",
  ],
  [
    "DEBUG",
    "success",
    "Verbose diagnostic output. Only written when DEBUG mode is enabled.",
  ],
];

const manualData23 = [
  {
    icon: "mdi-filter-outline",
    color: "primary",
    label: "Level filter",
    desc: "Scope the log table to a single severity level. Useful for isolating errors from noise.",
  },
  {
    icon: "mdi-magnify",
    color: "secondary",
    label: "Text search",
    desc: "Full-text search across the message and context fields. Resets pagination to page 1.",
  },
  {
    icon: "mdi-page-next-outline",
    color: "info",
    label: "Pagination",
    desc: "Server-side paging at 15 entries per page. Large log tables do not impact browser performance.",
  },
];

const manualData24 = [
  {
    key: "deviceId",
    desc: "Database ID of the device that triggered the event.",
  },
  { key: "deviceName", desc: "Human-readable name for quick identification." },
  {
    key: "protocol",
    desc: "Collection protocol in use: snmp, winrm, or agent.",
  },
  { key: "metric", desc: "Metric type that triggered an alert or anomaly." },
  {
    key: "error",
    desc: "Raw error message or stack trace for ERROR-level entries.",
  },
  {
    key: "duration",
    desc: "Time taken for a collection cycle or training run (ms).",
  },
];

const manualData25 = [
  {
    title: "SQL Server (MSSQL)",
    metrics: [
      "Buffer Pool Hit Ratio",
      "Page Life Expectancy",
      "Active User Connections",
      "Transactions/sec",
      "Lock Waits/sec",
      "Deadlocks",
    ],
    desc: "Deep integration for SQL Server 2012–2022. Monitors memory pressure, locking contention, and transaction throughput.",
  },
  {
    title: "MySQL / MariaDB",
    metrics: [
      "Threads Connected",
      "Questions/Queries/sec",
      "Slow Queries",
      "Innodb Buffer Pool Usage",
      "Select/Insert/Update deltas",
    ],
    desc: "Performance monitoring for MySQL 5.7+ and MariaDB. Tracks query efficiency and InnoDB buffer pool health.",
  },
  {
    title: "PostgreSQL",
    metrics: [
      "Backends Active",
      "Transaction Commit Ratio",
      "Cache Hit Ratio",
      "Deadlock Count",
      "Rollback Count",
    ],
    desc: "Insight into Postgres health including cache efficiency and transaction integrity across all databases.",
  },
];

const manualData26 = computed(() => {
  return plans.value.map((p) => ({
    tier: p.name,
    limit: (p.max_devices === 0 ? "Unlimited" : p.max_devices) + " Devices",
    features: Array.isArray(p.features) ? p.features : [],
  }));
});

const sections = [
  {
    group: "Introduction",
    items: [
      {
        value: "overview",
        title: "Platform Overview",
        icon: "mdi-view-dashboard-outline",
      },
      { value: "dashboard", title: "Dashboard", icon: "mdi-monitor-dashboard" },
    ],
  },
  {
    group: "Infrastructure",
    items: [
      {
        value: "devices",
        title: "Managing Devices",
        icon: "mdi-server-network",
      },
      {
        value: "metrics",
        title: "Metrics & History",
        icon: "mdi-chart-timeline-variant",
      },
      { value: "network", title: "Network Monitoring", icon: "mdi-lan" },
      { value: "docker", title: "Docker Monitoring", icon: "mdi-docker" },
      { value: "database", title: "Database Monitoring", icon: "mdi-database" },
    ],
  },
  {
    group: "Intelligence",
    items: [
      { value: "ai", title: "AI Insights", icon: "mdi-brain" },
      {
        value: "alerts",
        title: "Alerts & Incidents",
        icon: "mdi-alert-circle-outline",
      },
    ],
  },
  {
    group: "Commerce & Scale",
    items: [
      {
        value: "subscriptions",
        title: "Plans & Billing",
        icon: "mdi-credit-card-outline",
      },
    ],
  },
  {
    group: "Integration",
    items: [
      {
        value: "agent",
        title: "Node Agent",
        icon: "mdi-download-network-outline",
      },
      {
        value: "notifications",
        title: "Email Notifications",
        icon: "mdi-email-outline",
      },
    ],
  },
  {
    group: "Administration",
    items: [
      {
        value: "rbac",
        title: "Users & Access Control",
        icon: "mdi-shield-account-outline",
      },
      { value: "settings", title: "System Settings", icon: "mdi-cog-outline" },
      { value: "logs", title: "System Logs", icon: "mdi-text-box-outline" },
    ],
  },
  {
    group: "Operations",
    items: [
      {
        value: "requirements",
        title: "Server Requirements",
        icon: "mdi-server-security",
      },
      {
        value: "deployment",
        title: "Deployment & Setup",
        icon: "mdi-cloud-upload-outline",
      },
      {
        value: "troubleshooting",
        title: "Troubleshooting",
        icon: "mdi-wrench-outline",
      },
    ],
  },
];

const filteredSections = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return sections;
  return sections
    .map((s) => ({
      ...s,
      items: s.items.filter((i) => i.title.toLowerCase().includes(q)),
    }))
    .filter((s) => s.items.length > 0);
});
</script>

<template>
  <div>
    <PageHeader
      title="User Manual"
      :subtitle="`Complete reference guide for ${settingsStore.appName} — infrastructure monitoring & AI-driven incident management.`"
    />

    <v-card rounded="xl" elevation="0" border class="mt-6 overflow-hidden">
      <v-row no-gutters style="min-height: 600px">
        <!-- ── Left Navigation ──────────────────────────────────── -->
        <v-col
          cols="12"
          md="3"
          class="border-e d-flex flex-column"
          style="background: rgba(var(--v-theme-on-surface), 0.02)"
        >
          <!-- Search -->
          <div class="pa-3 border-b">
            <v-text-field
              v-model="searchQuery"
              placeholder="Search sections…"
              prepend-inner-icon="mdi-magnify"
              density="compact"
              variant="outlined"
              hide-details
              rounded="lg"
            />
          </div>

          <!-- Nav groups -->
          <div class="pa-2 overflow-y-auto flex-1">
            <template v-for="section in filteredSections" :key="section.group">
              <div
                class="text-caption font-weight-bold text-medium-emphasis px-3 pt-3 pb-1"
                style="
                  letter-spacing: 0.08em;
                  text-transform: uppercase;
                  font-size: 0.65rem;
                "
              >
                {{ section.group }}
              </div>
              <v-btn
                v-for="item in section.items"
                :key="item.value"
                :color="activeTab === item.value ? 'primary' : ''"
                :variant="activeTab === item.value ? 'tonal' : 'text'"
                class="justify-start w-100 mb-1 text-left"
                style="
                  font-size: 0.8rem;
                  font-weight: 500;
                  text-transform: none;
                  letter-spacing: 0;
                "
                height="36"
                @click="activeTab = item.value"
              >
                <v-icon start size="16">{{ item.icon }}</v-icon>
                {{ item.title }}
              </v-btn>
            </template>
          </div>

          <!-- Version badge -->
          <div class="pa-3 border-t">
            <div class="d-flex align-center ga-2">
              <v-chip size="x-small" color="primary" variant="tonal"
                >v1.0</v-chip
              >
              <span class="text-caption text-medium-emphasis"
                >MonitorApp Platform</span
              >
            </div>
          </div>
        </v-col>

        <!-- ── Content ──────────────────────────────────────────── -->
        <v-col cols="12" md="9">
          <v-window v-model="activeTab">
            <!-- ══════════════════════════════════════════════════ -->
            <!--  1. PLATFORM OVERVIEW                              -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="overview">
              <div class="pa-7">
                <div class="d-flex align-center ga-3 mb-6">
                  <div
                    class="pa-3 rounded-xl"
                    style="background: rgba(var(--v-theme-primary), 0.1)"
                  >
                    <v-icon color="primary" size="28">mdi-brain</v-icon>
                  </div>
                  <div>
                    <h2 class="text-h5 font-weight-bold">
                      {{ manualContent.overview.title }}
                    </h2>
                    <p class="text-body-2 text-medium-emphasis mb-0">
                      {{ manualContent.overview.subtitle }}
                    </p>
                  </div>
                </div>

                <p class="text-body-1 mb-6">
                  {{ manualContent.overview.introText }}
                </p>

                <!-- Feature grid -->
                <v-row class="mb-6">
                  <v-col
                    v-for="feat in manualData1"
                    :key="feat.title"
                    cols="12"
                    sm="6"
                    md="4"
                  >
                    <div
                      class="border rounded-xl pa-4 h-100"
                      style="background: rgba(var(--v-theme-on-surface), 0.01)"
                    >
                      <v-icon :color="feat.color" class="mb-2" size="22">{{
                        feat.icon
                      }}</v-icon>
                      <div class="text-subtitle-2 font-weight-bold mb-1">
                        {{ feat.title }}
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        {{ feat.desc }}
                      </div>
                    </div>
                  </v-col>
                </v-row>

                <!-- Quick start checklist -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.overview.quickStartTitle }}
                </div>
                <v-list density="compact" class="bg-transparent pa-0">
                  <v-list-item
                    v-for="(step, i) in manualData2"
                    :key="i"
                    class="px-0 mb-1"
                  >
                    <template #prepend>
                      <v-avatar
                        size="22"
                        :color="'primary'"
                        variant="tonal"
                        class="mr-3 text-caption font-weight-bold"
                      >
                        {{ i + 1 }}
                      </v-avatar>
                    </template>
                    <v-list-item-title class="text-body-2">{{
                      step
                    }}</v-list-item-title>
                  </v-list-item>
                </v-list>

                <v-alert type="info" variant="tonal" class="mt-6" rounded="lg">
                  <strong>{{
                    manualContent.overview.architectureTitle
                  }}</strong>
                  {{ manualContent.overview.architectureText }}
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  2. DASHBOARD                                      -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="dashboard">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.dashboard.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.dashboard.introText }}
                </p>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.dashboard.globalStatsTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  {{ manualContent.dashboard.globalStatsText }}
                </p>
                <v-row class="mb-6">
                  <v-col
                    v-for="s in manualData3"
                    :key="s.label"
                    cols="12"
                    sm="6"
                  >
                    <div class="border rounded-lg pa-3 d-flex align-start ga-3">
                      <v-icon :color="s.color" size="18" class="mt-1"
                        >mdi-circle</v-icon
                      >
                      <div>
                        <div class="text-subtitle-2 font-weight-bold">
                          {{ s.label }}
                        </div>
                        <div class="text-caption text-medium-emphasis">
                          {{ s.desc }}
                        </div>
                      </div>
                    </div>
                  </v-col>
                </v-row>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.dashboard.deviceHealthTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  {{ manualContent.dashboard.deviceHealthText }}
                </p>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.dashboard.sidebarBadgeTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  <span
                    v-html="
                      manualContent.dashboard.sidebarBadgeText
                        .replace('Incidents', '<strong>Incidents</strong>')
                        .replace(
                          'alert.triggered',
                          '<code>alert.triggered</code>',
                        )
                        .replace(
                          'incident.updated',
                          '<code>incident.updated</code>',
                        )
                    "
                  ></span>
                </p>

                <v-alert type="success" variant="tonal" rounded="lg">
                  <strong>{{ manualContent.dashboard.realtimeTitle }}</strong>
                  {{ manualContent.dashboard.realtimeText }}
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  3. MANAGING DEVICES                               -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="devices">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.devices.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.devices.introText }}
                </p>

                <!-- Adding a device -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.devices.addDeviceTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  <span v-html="manualContent.devices.addDeviceText"></span>
                </p>

                <v-data-table
                  :headers="headersAddingDevice"
                  :items="itemsAddingDevice"
                  hide-default-footer
                  disable-sort
                  density="compact"
                  class="border rounded-lg mb-6"
                >
                  <template #item.protocol="{ item }">
                    <v-chip
                      size="x-small"
                      :color="item.color"
                      variant="tonal"
                      >{{ item.protocol }}</v-chip
                    >
                  </template>
                  <template #item.config="{ item }">
                    <span v-html="item.config"></span>
                  </template>
                </v-data-table>

                <!-- Device Groups -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.devices.deviceGroupsTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  <span v-html="manualContent.devices.deviceGroupsText"></span>
                </p>

                <!-- Custom OIDs -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.devices.customOidsTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  <span v-html="manualContent.devices.customOidsText"></span>
                </p>

                <!-- Device detail tabs -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.devices.deviceDetailTabsTitle }}
                </div>
                <v-expansion-panels
                  variant="accordion"
                  class="border rounded-lg"
                  elevation="0"
                >
                  <v-expansion-panel
                    v-for="tab in manualData4"
                    :key="tab.title"
                  >
                    <v-expansion-panel-title>
                      <v-icon :icon="tab.icon" start size="16" class="mr-2" />
                      <span class="text-body-2 font-weight-medium">{{
                        tab.title
                      }}</span>
                    </v-expansion-panel-title>
                    <v-expansion-panel-text>
                      <p class="text-body-2 text-medium-emphasis mb-0">
                        {{ tab.desc }}
                      </p>
                    </v-expansion-panel-text>
                  </v-expansion-panel>
                </v-expansion-panels>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  4. METRICS & HISTORY                              -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="metrics">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.metrics.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.metrics.introText }}
                </p>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.metrics.availableMetricsTitle }}
                </div>
                <v-row class="mb-6">
                  <v-col
                    v-for="m in manualData5"
                    :key="m.label"
                    cols="12"
                    sm="6"
                    md="4"
                  >
                    <div class="border rounded-lg pa-3">
                      <div
                        class="d-flex justify-space-between align-center mb-1"
                      >
                        <span class="text-subtitle-2 font-weight-bold">{{
                          m.label
                        }}</span>
                        <v-chip size="x-small" variant="tonal">{{
                          m.unit
                        }}</v-chip>
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        {{ m.desc }}
                      </div>
                    </div>
                  </v-col>
                </v-row>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.metrics.filteringTitle }}
                </div>
                <v-list density="compact" class="bg-transparent pa-0 mb-4">
                  <v-list-item
                    v-for="f in manualData6"
                    :key="f.title"
                    class="px-0 mb-2"
                  >
                    <template #prepend>
                      <v-icon color="primary" size="16" class="mr-2"
                        >mdi-filter-outline</v-icon
                      >
                    </template>
                    <v-list-item-title class="text-body-2 font-weight-medium">{{
                      f.title
                    }}</v-list-item-title>
                    <v-list-item-subtitle class="text-caption">{{
                      f.desc
                    }}</v-list-item-subtitle>
                  </v-list-item>
                </v-list>

                <v-alert type="info" variant="tonal" rounded="lg">
                  <strong>{{ manualContent.metrics.retentionTitle }}</strong>
                  <span v-html="manualContent.metrics.retentionText"></span>
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  5. NETWORK MONITORING                             -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="network">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.network.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.network.introText }}
                </p>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.network.collectedTitle }}
                </div>
                <v-data-table
                  :headers="headersManual7"
                  :items="
                    manualData7.map((r) => ({
                      field: r[0],
                      source: r[1],
                      desc: r[2],
                    }))
                  "
                  hide-default-footer
                  disable-sort
                  density="compact"
                  class="border rounded-lg mb-6"
                >
                  <template #item.field="{ item }">
                    <strong>{{ item.field }}</strong>
                  </template>
                  <template #item.source="{ item }">
                    <v-chip size="x-small" variant="outlined">{{
                      item.source
                    }}</v-chip>
                  </template>
                  <template #item.desc="{ item }">
                    <span class="text-caption">{{ item.desc }}</span>
                  </template>
                </v-data-table>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.network.bandwidthTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  {{ manualContent.network.bandwidthText }}
                </p>

                <v-alert type="warning" variant="tonal" rounded="lg">
                  <strong>{{ manualContent.network.snmpNoteTitle }}</strong>
                  {{ manualContent.network.snmpNoteText }}
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  X. DATABASE MONITORING                             -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="database">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.database.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.database.introText }}
                </p>

                <v-row class="mb-6">
                  <v-col
                    v-for="db in manualData25"
                    :key="db.title"
                    cols="12"
                    md="4"
                  >
                    <v-card variant="flat" border class="rounded-xl pa-4 h-100">
                      <div class="d-flex align-center ga-2 mb-3">
                        <v-icon color="primary" size="20">mdi-database</v-icon>
                        <div class="text-subtitle-2 font-weight-bold">
                          {{ db.title }}
                        </div>
                      </div>
                      <p class="text-caption text-medium-emphasis mb-4">
                        {{ db.desc }}
                      </p>
                      <div class="text-caption font-weight-bold mb-2">
                        {{ manualContent.database.keyMetricsTitle }}
                      </div>
                      <div class="d-flex flex-wrap ga-1">
                        <v-chip
                          v-for="m in db.metrics"
                          :key="m"
                          size="x-small"
                          variant="tonal"
                          color="secondary"
                          >{{ m }}</v-chip
                        >
                      </div>
                    </v-card>
                  </v-col>
                </v-row>

                <v-alert type="info" variant="tonal" rounded="lg">
                  <strong>{{ manualContent.database.configTitle }}</strong>
                  <span v-html="manualContent.database.configText"></span>
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  6. AI INSIGHTS                                    -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="ai">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.ai.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.ai.introText }}
                </p>

                <!-- Two model cards -->
                <v-row class="mb-6">
                  <v-col cols="12" md="6">
                    <v-card variant="flat" border class="h-100 rounded-xl pa-5">
                      <div class="d-flex align-center ga-3 mb-3">
                        <v-icon color="primary" size="22"
                          >mdi-neural-network</v-icon
                        >
                        <div
                          class="text-subtitle-1 font-weight-bold text-primary"
                        >
                          {{ manualContent.ai.neuralTitle }}
                        </div>
                      </div>
                      <p class="text-body-2 mb-3">
                        <span v-html="manualContent.ai.neuralText1"></span>
                      </p>
                      <div class="text-caption text-medium-emphasis">
                        <span v-html="manualContent.ai.neuralText2"></span>
                      </div>
                    </v-card>
                  </v-col>
                  <v-col cols="12" md="6">
                    <v-card variant="flat" border class="h-100 rounded-xl pa-5">
                      <div class="d-flex align-center ga-3 mb-3">
                        <v-icon color="secondary" size="22"
                          >mdi-chart-scatter-plot</v-icon
                        >
                        <div
                          class="text-subtitle-1 font-weight-bold text-secondary"
                        >
                          {{ manualContent.ai.xaiTitle }}
                        </div>
                      </div>
                      <p class="text-body-2 mb-3">
                        <span v-html="manualContent.ai.xaiText1"></span>
                      </p>
                      <div class="text-caption text-medium-emphasis">
                        <span v-html="manualContent.ai.xaiText2"></span>
                      </div>
                    </v-card>
                  </v-col>
                </v-row>

                <!-- Capacity Planning -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.ai.capacityTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  <span v-html="manualContent.ai.capacityText"></span>
                </p>

                <!-- Risk levels -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.ai.riskLevelsTitle }}
                </div>
                <v-data-table
                  :headers="headersRiskLevel"
                  :items="itemsRiskLevel"
                  hide-default-footer
                  disable-sort
                  density="compact"
                  class="border rounded-lg mb-6"
                >
                  <template #item.level="{ item }">
                    <v-chip size="x-small" :color="item.color" variant="flat">{{
                      item.level
                    }}</v-chip>
                  </template>
                  <template #item.condition="{ item }">
                    <span v-html="item.condition"></span>
                  </template>
                </v-data-table>

                <v-alert type="info" variant="tonal" rounded="lg">
                  <strong>{{ manualContent.ai.neuralResetTitle }}</strong>
                  <span v-html="manualContent.ai.neuralResetText"></span>
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  7. ALERTS & INCIDENTS                             -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="alerts">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.alerts.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.alerts.introText }}
                </p>

                <!-- Alert rule config -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.alerts.configTitle }}
                </div>
                <p class="text-body-2 mb-3">
                  <span v-html="manualContent.alerts.configText"></span>
                </p>

                <div
                  class="border rounded-lg pa-4 mb-6"
                  style="background: rgba(var(--v-theme-on-surface), 0.01)"
                >
                  <div
                    class="text-caption font-weight-bold text-medium-emphasis mb-3"
                  >
                    {{ manualContent.alerts.exampleRuleTitle }}
                  </div>
                  <div class="d-flex align-center flex-wrap ga-2">
                    <v-chip size="small" variant="tonal" color="primary"
                      >Device: prod-db-01</v-chip
                    >
                    <v-icon size="14" color="medium-emphasis"
                      >mdi-arrow-right</v-icon
                    >
                    <v-chip size="small" variant="tonal" color="primary"
                      >Metric: CPU</v-chip
                    >
                    <v-icon size="14" color="medium-emphasis"
                      >mdi-arrow-right</v-icon
                    >
                    <v-chip size="small" variant="tonal" color="warning"
                      >Operator: &gt;</v-chip
                    >
                    <v-chip size="small" variant="tonal" color="warning"
                      >Value: 90%</v-chip
                    >
                    <v-icon size="14" color="medium-emphasis"
                      >mdi-arrow-right</v-icon
                    >
                    <v-chip size="small" variant="tonal" color="error"
                      >Duration: 5 min</v-chip
                    >
                    <v-icon size="14" color="medium-emphasis"
                      >mdi-arrow-right</v-icon
                    >
                    <v-chip size="small" variant="flat" color="error"
                      >Severity: CRITICAL</v-chip
                    >
                  </div>
                  <div class="text-caption text-medium-emphasis mt-3">
                    {{ manualContent.alerts.exampleRuleText }}
                  </div>
                </div>

                <!-- Incident lifecycle -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.alerts.lifecycleTitle }}
                </div>
                <v-timeline
                  side="end"
                  align="start"
                  density="compact"
                  class="mb-6"
                  truncate-line="start"
                >
                  <v-timeline-item dot-color="error" size="small">
                    <div class="text-body-2 font-weight-bold">
                      {{ manualContent.alerts.lifecycleOpenTitle }}
                    </div>
                    <div class="text-caption text-medium-emphasis">
                      {{ manualContent.alerts.lifecycleOpenText }}
                    </div>
                  </v-timeline-item>
                  <v-timeline-item dot-color="warning" size="small">
                    <div class="text-body-2 font-weight-bold">
                      {{ manualContent.alerts.lifecycleAckTitle }}
                    </div>
                    <div class="text-caption text-medium-emphasis">
                      {{ manualContent.alerts.lifecycleAckText }}
                    </div>
                  </v-timeline-item>
                  <v-timeline-item dot-color="success" size="small">
                    <div class="text-body-2 font-weight-bold">
                      {{ manualContent.alerts.lifecycleResolvedTitle }}
                    </div>
                    <div class="text-caption text-medium-emphasis">
                      {{ manualContent.alerts.lifecycleResolvedText }}
                    </div>
                  </v-timeline-item>
                </v-timeline>

                <!-- Forensic snapshot -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.alerts.forensicTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  {{ manualContent.alerts.forensicText }}
                </p>
                <v-row class="mb-4">
                  <v-col
                    v-for="f in manualData8"
                    :key="f.title"
                    cols="12"
                    md="4"
                  >
                    <div class="border rounded-xl pa-4 h-100">
                      <v-icon :color="f.color" class="mb-2" size="20">{{
                        f.icon
                      }}</v-icon>
                      <div class="text-subtitle-2 font-weight-bold mb-1">
                        {{ f.title }}
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        {{ f.desc }}
                      </div>
                    </div>
                  </v-col>
                </v-row>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  8. NODE AGENT                                     -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="agent">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.agent.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.agent.introText }}
                </p>

                <v-alert type="info" variant="tonal" class="mb-6" rounded="lg">
                  <span v-html="manualContent.agent.guideAlertText"></span>
                </v-alert>

                <!-- What it collects -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.agent.collectedTitle }}
                </div>
                <v-row class="mb-6">
                  <v-col v-for="m in manualData9" :key="m" cols="12" sm="6">
                    <div class="d-flex align-start ga-2">
                      <v-icon color="success" size="14" class="mt-1"
                        >mdi-check-circle</v-icon
                      >
                      <span class="text-body-2">{{ m }}</span>
                    </div>
                  </v-col>
                </v-row>

                <!-- Auth -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.agent.authTitle }}
                </div>
                <p class="text-body-2 mb-3">
                  <span v-html="manualContent.agent.authText"></span>
                </p>

                <!-- PM2 / Systemd -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.agent.runTitle }}
                </div>
                <v-row>
                  <v-col cols="12" md="6">
                    <div class="text-subtitle-2 font-weight-bold mb-2">
                      {{ manualContent.agent.pm2Title }}
                    </div>
                    <div
                      class="rounded-lg pa-3 font-monospace text-caption mb-2"
                      style="
                        background: rgb(var(--v-theme-surface-variant));
                        border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
                      "
                    >
                      <div class="text-medium-emphasis">
                        {{ manualContent.agent.pm2Install }}
                      </div>
                      <div>npm install -g pm2</div>
                      <div class="text-medium-emphasis mt-2">
                        {{ manualContent.agent.pm2Start }}
                      </div>
                      <div>pm2 start server.js --name monitoring-agent</div>
                      <div class="text-medium-emphasis mt-2">
                        # Persist across reboots
                      </div>
                      <div>pm2 startup && pm2 save</div>
                    </div>
                  </v-col>
                  <v-col cols="12" md="6">
                    <div class="text-subtitle-2 font-weight-bold mb-2">
                      systemd (Linux)
                    </div>
                    <div
                      class="rounded-lg pa-3 font-monospace text-caption"
                      style="
                        background: rgb(var(--v-theme-surface-variant));
                        border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
                      "
                    >
                      <div>[Unit]</div>
                      <div>Description=MonitorApp Node Agent</div>
                      <div>After=network.target</div>
                      <div class="mt-1">[Service]</div>
                      <div>WorkingDirectory=/opt/monitoring-agent</div>
                      <div>ExecStart=/usr/bin/node src/index.js</div>
                      <div>Restart=always</div>
                      <div>EnvironmentFile=/opt/monitoring-agent/.env</div>
                      <div class="mt-1">[Install]</div>
                      <div>WantedBy=multi-user.target</div>
                    </div>
                  </v-col>
                </v-row>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  9. EMAIL NOTIFICATIONS                            -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="notifications">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.notifications.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.notifications.introText }}
                </p>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.notifications.smtpTitle }}
                </div>
                <v-data-table
                  :headers="headersManual10"
                  :items="
                    manualData10.map((r) => ({
                      field: r[0],
                      example: r[1],
                      notes: r[2],
                    }))
                  "
                  hide-default-footer
                  disable-sort
                  density="compact"
                  class="border rounded-lg mb-6"
                >
                  <template #item.field="{ item }">
                    <strong>{{ item.field }}</strong>
                  </template>
                  <template #item.example="{ item }">
                    <code>{{ item.example }}</code>
                  </template>
                  <template #item.notes="{ item }">
                    <span class="text-caption text-medium-emphasis">{{
                      item.notes
                    }}</span>
                  </template>
                </v-data-table>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.notifications.profileTitle }}
                </div>
                <p class="text-body-2 mb-0">
                  <span v-html="manualContent.notifications.profileText"></span>
                </p>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  12. SERVER REQUIREMENTS                           -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="requirements">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.requirements.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  <span v-html="manualContent.requirements.introText"></span>
                </p>

                <v-row class="mb-6">
                  <v-col cols="12" md="4">
                    <div
                      class="text-subtitle-2 font-weight-bold mb-3 d-flex align-center ga-2"
                    >
                      <v-icon color="primary" size="18">mdi-cpu-64-bit</v-icon>
                      {{ manualContent.requirements.cpuTitle }}
                    </div>
                    <div class="border rounded-lg pa-3">
                      <div class="text-body-2 font-weight-medium">
                        {{ manualContent.requirements.minLabel }}
                      </div>
                      <div class="text-caption text-medium-emphasis mb-2">
                        {{ manualContent.requirements.cpuMin }}
                      </div>
                      <div class="text-body-2 font-weight-medium">
                        {{ manualContent.requirements.recLabel }}
                      </div>
                      <div class="text-caption text-medium-emphasis mb-2">
                        {{ manualContent.requirements.cpuRec }}
                      </div>
                      <div class="text-caption text-warning">
                        {{ manualContent.requirements.cpuNote }}
                      </div>
                    </div>
                  </v-col>
                  <v-col cols="12" md="4">
                    <div
                      class="text-subtitle-2 font-weight-bold mb-3 d-flex align-center ga-2"
                    >
                      <v-icon color="secondary" size="18">mdi-memory</v-icon>
                      {{ manualContent.requirements.ramTitle }}
                    </div>
                    <div class="border rounded-lg pa-3">
                      <div class="text-body-2 font-weight-medium">
                        {{ manualContent.requirements.minLabel }}
                      </div>
                      <div class="text-caption text-medium-emphasis mb-2">
                        {{ manualContent.requirements.ramMin }}
                      </div>
                      <div class="text-body-2 font-weight-medium">
                        {{ manualContent.requirements.recLabel }}
                      </div>
                      <div class="text-caption text-medium-emphasis mb-2">
                        {{ manualContent.requirements.ramRec }}
                      </div>
                      <div class="text-caption text-warning">
                        {{ manualContent.requirements.ramNote }}
                      </div>
                    </div>
                  </v-col>
                  <v-col cols="12" md="4">
                    <div
                      class="text-subtitle-2 font-weight-bold mb-3 d-flex align-center ga-2"
                    >
                      <v-icon color="success" size="18">mdi-harddisk</v-icon>
                      {{ manualContent.requirements.storageTitle }}
                    </div>
                    <div class="border rounded-lg pa-3">
                      <div class="text-body-2 font-weight-medium">
                        {{ manualContent.requirements.minLabel }}
                      </div>
                      <div class="text-caption text-medium-emphasis mb-2">
                        {{ manualContent.requirements.storageMin }}
                      </div>
                      <div class="text-body-2 font-weight-medium">
                        {{ manualContent.requirements.recLabel }}
                      </div>
                      <div class="text-caption text-medium-emphasis mb-2">
                        {{ manualContent.requirements.storageRec }}
                      </div>
                      <div class="text-caption text-warning">
                        {{ manualContent.requirements.storageNote }}
                      </div>
                    </div>
                  </v-col>
                </v-row>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.requirements.softwareTitle }}
                </div>
                <v-row class="mb-6">
                  <v-col
                    v-for="sw in manualData16"
                    :key="sw.label"
                    cols="12"
                    sm="6"
                  >
                    <div class="border rounded-lg pa-3">
                      <div
                        class="d-flex justify-space-between align-center mb-1"
                      >
                        <span class="text-subtitle-2 font-weight-bold">{{
                          sw.label
                        }}</span>
                        <v-chip
                          size="x-small"
                          color="primary"
                          variant="tonal"
                          >{{ sw.version }}</v-chip
                        >
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        {{ sw.note }}
                      </div>
                    </div>
                  </v-col>
                </v-row>

                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.requirements.portsTitle }}
                </div>
                <v-data-table
                  :headers="headersManual17"
                  :items="
                    manualData17.map((r) => ({
                      component: r[0],
                      port: r[1],
                      protocol: r[2],
                      direction: r[3],
                      purpose: r[4],
                    }))
                  "
                  hide-default-footer
                  disable-sort
                  density="compact"
                  class="border rounded-lg"
                >
                  <template #item.component="{ item }">
                    <strong>{{ item.component }}</strong>
                  </template>
                  <template #item.port="{ item }">
                    <code>{{ item.port }}</code>
                  </template>
                  <template #item.protocol="{ item }">
                    <v-chip size="x-small" variant="outlined">{{
                      item.protocol
                    }}</v-chip>
                  </template>
                  <template #item.purpose="{ item }">
                    <span class="text-caption text-medium-emphasis">{{
                      item.purpose
                    }}</span>
                  </template>
                </v-data-table>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  13. DEPLOYMENT & SETUP                            -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="deployment">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.deployment.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.deployment.introText }}
                </p>

                <!-- Backend -->
                <div class="border rounded-xl overflow-hidden mb-5">
                  <div
                    class="pa-4 d-flex align-center ga-3 border-b"
                    style="background: rgba(var(--v-theme-primary), 0.06)"
                  >
                    <v-avatar
                      color="primary"
                      variant="tonal"
                      size="28"
                      class="text-caption font-weight-bold"
                      >1</v-avatar
                    >
                    <div>
                      <div class="text-subtitle-2 font-weight-bold">
                        {{ manualContent.deployment.backendTitle }}
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        {{ manualContent.deployment.backendSub }}
                      </div>
                    </div>
                  </div>
                  <div class="pa-4">
                    <v-alert
                      type="warning"
                      variant="tonal"
                      density="compact"
                      class="mb-4"
                      rounded="lg"
                    >
                      <span
                        v-html="manualContent.deployment.backendAlert"
                      ></span>
                    </v-alert>
                    <div
                      class="rounded-lg pa-4 font-monospace text-caption"
                      style="
                        background: rgb(var(--v-theme-surface-variant));
                        border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
                      "
                    >
                      <div class="text-medium-emphasis">
                        {{ manualContent.deployment.backendStep1 }}
                      </div>
                      <div class="mb-2">npm install</div>
                      <div class="text-medium-emphasis">
                        {{ manualContent.deployment.backendStep2 }}
                      </div>
                      <div class="mb-2">node ace migration:run --force</div>
                      <div class="text-medium-emphasis">
                        {{ manualContent.deployment.backendStep3 }}
                      </div>
                      <div class="mb-2">node ace db:seed</div>
                      <div class="text-medium-emphasis">
                        {{ manualContent.deployment.backendStep4 }}
                      </div>
                      <div class="mb-2">node ace build</div>
                      <div class="text-medium-emphasis">
                        {{ manualContent.deployment.backendStep5 }}
                      </div>
                      <div>
                        pm2 start build/bin/server.js --name pulse-backend
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Frontend -->
                <div class="border rounded-xl overflow-hidden mb-5">
                  <div
                    class="pa-4 d-flex align-center ga-3 border-b"
                    style="background: rgba(var(--v-theme-secondary), 0.06)"
                  >
                    <v-avatar
                      color="secondary"
                      variant="tonal"
                      size="28"
                      class="text-caption font-weight-bold"
                      >2</v-avatar
                    >
                    <div>
                      <div class="text-subtitle-2 font-weight-bold">
                        {{ manualContent.deployment.frontendTitle }}
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        {{ manualContent.deployment.frontendSub }}
                      </div>
                    </div>
                  </div>
                  <div class="pa-4">
                    <v-alert
                      type="info"
                      variant="tonal"
                      density="compact"
                      class="mb-4"
                      rounded="lg"
                    >
                      <span
                        v-html="manualContent.deployment.frontendAlert"
                      ></span>
                    </v-alert>
                    <div
                      class="rounded-lg pa-4 font-monospace text-caption mb-4"
                      style="
                        background: rgb(var(--v-theme-surface-variant));
                        border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
                      "
                    >
                      <div class="text-medium-emphasis">
                        {{ manualContent.deployment.frontendStep1 }}
                      </div>
                      <div class="mb-2">npm install</div>
                      <div class="text-medium-emphasis">
                        {{ manualContent.deployment.frontendStep2 }}
                      </div>
                      <div>npm run build</div>
                    </div>
                    <p class="text-body-2 text-medium-emphasis mb-3">
                      <span
                        v-html="manualContent.deployment.frontendText"
                      ></span>
                    </p>
                    <div
                      class="rounded-lg pa-4 font-monospace text-caption"
                      style="
                        background: rgb(var(--v-theme-surface-variant));
                        border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
                      "
                    >
                      <div class="text-medium-emphasis">
                        {{ manualContent.deployment.nginxTitle }}
                      </div>
                      <div>location / &#123;</div>
                      <div>&nbsp;&nbsp;root /var/www/pulse-frontend/dist;</div>
                      <div>&nbsp;&nbsp;try_files $uri $uri/ /index.html;</div>
                      <div>&#125;</div>
                    </div>
                  </div>
                </div>

                <!-- Environment variables -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.deployment.envTitle }}
                </div>
                <v-data-table
                  :headers="headersManual18"
                  :items="
                    manualData18.map((r) => ({
                      variable: r[0],
                      used_in: r[1],
                      desc: r[2],
                    }))
                  "
                  hide-default-footer
                  disable-sort
                  density="compact"
                  class="border rounded-lg"
                >
                  <template #item.variable="{ item }">
                    <code>{{ item.variable }}</code>
                  </template>
                  <template #item.used_in="{ item }">
                    <v-chip size="x-small" variant="outlined">{{
                      item.used_in
                    }}</v-chip>
                  </template>
                  <template #item.desc="{ item }">
                    <span class="text-caption text-medium-emphasis">{{
                      item.desc
                    }}</span>
                  </template>
                </v-data-table>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  14. DOCKER MONITORING                             -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="docker">
              <div class="pa-7">
                <div class="d-flex align-center ga-3 mb-6">
                  <div
                    class="pa-3 rounded-xl"
                    style="background: rgba(var(--v-theme-primary), 0.1)"
                  >
                    <v-icon color="primary" size="28">mdi-docker</v-icon>
                  </div>
                  <div>
                    <h2 class="text-h5 font-weight-bold">
                      {{ manualContent.docker.title }}
                    </h2>
                    <p class="text-body-2 text-medium-emphasis mb-0">
                      {{ manualContent.docker.introText }}
                    </p>
                  </div>
                </div>

                <p class="text-body-1 mb-6">
                  {{ manualContent.docker.mainText }}
                </p>

                <!-- Protocol support -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.docker.protocolTitle }}
                </div>
                <v-data-table
                  :headers="headersManual19"
                  :items="
                    manualData19.map((r) => ({
                      protocol: r[0],
                      method: r[1],
                      operations: r[2],
                    }))
                  "
                  hide-default-footer
                  disable-sort
                  density="compact"
                  class="border rounded-lg mb-6"
                >
                  <template #item.protocol="{ item }">
                    <v-chip
                      size="x-small"
                      :color="
                        item.protocol === 'SNMP'
                          ? 'primary'
                          : item.protocol === 'WinRM'
                            ? 'secondary'
                            : 'success'
                      "
                      variant="tonal"
                      >{{ item.protocol }}</v-chip
                    >
                  </template>
                  <template #item.method="{ item }">
                    <span class="text-caption">{{ item.method }}</span>
                  </template>
                  <template #item.operations="{ item }">
                    <span class="text-caption text-medium-emphasis">{{
                      item.operations
                    }}</span>
                  </template>
                </v-data-table>

                <!-- Container metrics -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.docker.metricsTitle }}
                </div>
                <v-row class="mb-6">
                  <v-col
                    v-for="m in manualData20"
                    :key="m.title"
                    cols="12"
                    sm="6"
                    md="4"
                  >
                    <div
                      class="border rounded-xl pa-4 h-100"
                      style="background: rgba(var(--v-theme-on-surface), 0.01)"
                    >
                      <v-icon :color="m.color" class="mb-2" size="20">{{
                        m.icon
                      }}</v-icon>
                      <div class="text-subtitle-2 font-weight-bold mb-1">
                        {{ m.title }}
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        {{ m.desc }}
                      </div>
                    </div>
                  </v-col>
                </v-row>

                <!-- Container operations -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.docker.operationsTitle }}
                </div>
                <v-list density="compact" class="bg-transparent pa-0 mb-6">
                  <v-list-item
                    v-for="op in manualData21"
                    :key="op.label"
                    class="px-0 mb-2"
                  >
                    <template #prepend>
                      <v-icon :color="op.color" size="18" class="mr-3">{{
                        op.icon
                      }}</v-icon>
                    </template>
                    <v-list-item-title class="text-body-2 font-weight-medium">{{
                      op.label
                    }}</v-list-item-title>
                    <v-list-item-subtitle class="text-caption">{{
                      op.desc
                    }}</v-list-item-subtitle>
                  </v-list-item>
                </v-list>

                <v-alert
                  type="warning"
                  variant="tonal"
                  rounded="lg"
                  class="mb-4"
                >
                  <span v-html="manualContent.docker.permissionsAlert"></span>
                </v-alert>

                <v-alert type="info" variant="tonal" rounded="lg">
                  <span v-html="manualContent.docker.snmpAlert"></span>
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  Y. SUBSCRIPTIONS & BILLING                         -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="subscriptions">
              <div class="pa-7">
                <h2 class="text-h5 font-weight-bold mb-2">
                  {{ manualContent.subscriptions.title }}
                </h2>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  {{ manualContent.subscriptions.introText }}
                </p>

                <v-row v-if="manualData26.length > 0" class="mb-6">
                  <v-col
                    v-for="plan in manualData26"
                    :key="plan.tier"
                    cols="12"
                    md="4"
                  >
                    <v-card
                      variant="flat"
                      border
                      class="rounded-xl pa-5 h-100"
                      :style="
                        plan.tier.includes('Pro')
                          ? 'border: 2px solid rgba(var(--v-theme-primary), 0.3) !important'
                          : ''
                      "
                    >
                      <div class="text-subtitle-1 font-weight-bold mb-1">
                        {{ plan.tier }}
                      </div>
                      <div class="text-h6 font-weight-bold text-primary mb-3">
                        {{ plan.limit }}
                      </div>
                      <v-divider class="mb-4" />
                      <v-list density="compact" class="bg-transparent pa-0">
                        <v-list-item
                          v-for="f in plan.features"
                          :key="f"
                          class="px-0 py-0"
                          style="min-height: 24px"
                        >
                          <template #prepend>
                            <v-icon color="success" size="14" class="mr-2"
                              >mdi-check-circle-outline</v-icon
                            >
                          </template>
                          <span class="text-caption">{{ f }}</span>
                        </v-list-item>
                      </v-list>
                    </v-card>
                  </v-col>
                </v-row>

                <div
                  v-else
                  class="text-center pa-10 border rounded-xl mb-6"
                  style="background: rgba(var(--v-theme-on-surface), 0.02)"
                >
                  <v-icon size="48" color="medium-emphasis" class="mb-3"
                    >mdi-package-variant-closed</v-icon
                  >
                  <div class="text-subtitle-1 font-weight-bold">
                    {{ manualContent.subscriptions.emptyTitle }}
                  </div>
                  <div class="text-caption text-medium-emphasis">
                    {{ manualContent.subscriptions.emptyText }}
                  </div>
                </div>

                <v-alert
                  type="warning"
                  variant="tonal"
                  rounded="lg"
                  prepend-icon="mdi-shield-lock"
                >
                  <span v-html="manualContent.subscriptions.quotaAlert"></span>
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  15. SYSTEM LOGS                                   -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="logs">
              <div class="pa-7">
                <div class="d-flex align-center ga-3 mb-6">
                  <div
                    class="pa-3 rounded-xl"
                    style="background: rgba(var(--v-theme-on-surface), 0.06)"
                  >
                    <v-icon size="28">mdi-text-box-outline</v-icon>
                  </div>
                  <div>
                    <h2 class="text-h5 font-weight-bold">
                      {{ manualContent.logs.title }}
                    </h2>
                    <p class="text-body-2 text-medium-emphasis mb-0">
                      {{ manualContent.logs.introText }}
                    </p>
                  </div>
                </div>

                <p class="text-body-1 mb-6">
                  {{ manualContent.logs.mainText }}
                </p>

                <!-- Log levels -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.logs.levelsTitle }}
                </div>
                <v-data-table
                  :headers="headersManual22"
                  :items="
                    manualData22.map((r) => ({
                      level: r[0],
                      color_val: r[1],
                      appears: r[2],
                    }))
                  "
                  hide-default-footer
                  disable-sort
                  density="compact"
                  class="border rounded-lg mb-6"
                >
                  <template #item.level="{ item }">
                    <v-chip
                      :color="item.color_val"
                      size="x-small"
                      variant="flat"
                      >{{ item.level }}</v-chip
                    >
                  </template>
                  <template #item.color_col="{ item }">
                    <span class="text-caption">{{ item.color_val }}</span>
                  </template>
                  <template #item.appears="{ item }">
                    <span class="text-caption text-medium-emphasis">{{
                      item.appears
                    }}</span>
                  </template>
                </v-data-table>

                <!-- Filters -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.logs.filtersTitle }}
                </div>
                <v-list density="compact" class="bg-transparent pa-0 mb-6">
                  <v-list-item
                    v-for="f in manualData23"
                    :key="f.label"
                    class="px-0 mb-2"
                  >
                    <template #prepend>
                      <v-icon :color="f.color" size="18" class="mr-3">{{
                        f.icon
                      }}</v-icon>
                    </template>
                    <v-list-item-title class="text-body-2 font-weight-medium">{{
                      f.label
                    }}</v-list-item-title>
                    <v-list-item-subtitle class="text-caption">{{
                      f.desc
                    }}</v-list-item-subtitle>
                  </v-list-item>
                </v-list>

                <!-- Context column -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.logs.contextTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  <span v-html="manualContent.logs.contextText"></span>
                </p>
                <v-row class="mb-6">
                  <v-col
                    v-for="ctx in manualData24"
                    :key="ctx.key"
                    cols="12"
                    sm="6"
                  >
                    <div class="d-flex align-start ga-2 border rounded-lg pa-3">
                      <code
                        class="text-caption font-weight-bold text-primary"
                        style="white-space: nowrap"
                        >{{ ctx.key }}</code
                      >
                      <span class="text-caption text-medium-emphasis">{{
                        ctx.desc
                      }}</span>
                    </div>
                  </v-col>
                </v-row>

                <!-- Clear logs -->
                <div class="text-subtitle-1 font-weight-bold mb-3">
                  {{ manualContent.logs.clearTitle }}
                </div>
                <p class="text-body-2 mb-4">
                  <span v-html="manualContent.logs.clearText"></span>
                </p>

                <v-alert type="warning" variant="tonal" rounded="lg">
                  <span v-html="manualContent.logs.accessAlert"></span>
                </v-alert>
              </div>
            </v-window-item>

            <!-- ══════════════════════════════════════════════════ -->
            <!--  16. TROUBLESHOOTING                               -->
            <!-- ══════════════════════════════════════════════════ -->
            <v-window-item value="troubleshooting">
              <div class="pa-7">
                <div class="d-flex align-center ga-3 mb-6">
                  <div
                    class="pa-3 rounded-xl"
                    style="background: rgba(var(--v-theme-warning), 0.1)"
                  >
                    <v-icon color="warning" size="28"
                      >mdi-wrench-outline</v-icon
                    >
                  </div>
                  <div>
                    <h2 class="text-h5 font-weight-bold">
                      {{ manualContent.troubleshooting.title }}
                    </h2>
                    <p class="text-body-2 text-medium-emphasis mb-0">
                      {{ manualContent.troubleshooting.introText }}
                    </p>
                  </div>
                </div>

                <v-expansion-panels
                  variant="accordion"
                  class="border rounded-lg mb-6"
                  elevation="0"
                >
                  <v-expansion-panel
                    v-for="item in troubleshootingItems"
                    :key="item.title"
                  >
                    <v-expansion-panel-title>
                      <div class="d-flex align-center ga-2">
                        <v-icon :color="item.color" size="16">{{
                          item.icon
                        }}</v-icon>
                        <span class="text-body-2 font-weight-medium">{{
                          item.title
                        }}</span>
                      </div>
                    </v-expansion-panel-title>
                    <v-expansion-panel-text>
                      <v-list density="compact" class="bg-transparent pa-0">
                        <v-list-item
                          v-for="(step, i) in item.steps"
                          :key="i"
                          class="px-0 mb-1"
                          align="start"
                        >
                          <template #prepend>
                            <v-avatar
                              size="20"
                              color="primary"
                              variant="tonal"
                              class="mr-3 text-caption font-weight-bold"
                              style="flex-shrink: 0"
                            >
                              {{ i + 1 }}
                            </v-avatar>
                          </template>
                          <v-list-item-title
                            class="text-body-2"
                            style="white-space: normal"
                            >{{ step }}</v-list-item-title
                          >
                        </v-list-item>
                      </v-list>
                    </v-expansion-panel-text>
                  </v-expansion-panel>
                </v-expansion-panels>

                <v-alert type="info" variant="tonal" rounded="lg">
                  <span
                    v-html="manualContent.troubleshooting.stuckAlert"
                  ></span>
                </v-alert>
              </div>
            </v-window-item>
          </v-window>
        </v-col>
      </v-row>
    </v-card>
  </div>
</template>

<style scoped>
.font-monospace {
  font-family: "JetBrains Mono", "Fira Code", "Consolas", monospace;
  line-height: 1.6;
}

.overflow-y-auto {
  overflow-y: auto;
}
</style>
