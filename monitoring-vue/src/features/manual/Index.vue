<script setup>
import { ref } from "vue";

const activeTab = ref("getting-started");

const tabs = [
  {
    value: "getting-started",
    title: "Getting Started",
    icon: "mdi-rocket-launch-outline",
  },
  {
    value: "use-cases",
    title: "Enterprise Use Cases",
    icon: "mdi-briefcase-check-outline",
  },
  { value: "devices", title: "Managing Devices", icon: "mdi-server-network" },
  {
    value: "metrics-history",
    title: "Metrics History",
    icon: "mdi-chart-timeline-variant",
  },
  {
    value: "ai-insights",
    title: "AI Insights",
    icon: "mdi-robot-outline",
  },
  {
    value: "agent",
    title: "Node Agent Integration",
    icon: "mdi-download-network-outline",
  },
  {
    value: "alerts",
    title: "Alerts & Incidents",
    icon: "mdi-alert-outline",
  },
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
    value: "settings",
    title: "Settings & Profile",
    icon: "mdi-cog-outline",
  },
];
</script>

<template>
  <div class="user-manual">
    <div class="d-flex justify-space-between align-center mb-6">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1">User Manual</h1>
        <p class="text-body-1 text-medium-emphasis">
          Comprehensive guide to using and managing the Network Monitoring
          Platform.
        </p>
      </div>
    </div>

    <v-card rounded="xl" elevation="0" class="border">
      <v-row no-gutters>
        <!-- Sidebar Navigation for Manual -->
        <v-col cols="12" md="3" class="border-e bg-surface-variant">
          <v-tabs
            v-model="activeTab"
            direction="vertical"
            color="primary"
            class="pa-4 h-100 manual-tabs"
            bg-color="transparent"
          >
            <v-tab
              v-for="tab in tabs"
              :key="tab.value"
              :value="tab.value"
              class="text-left justify-start rounded-lg mb-2 pl-4"
              height="48"
            >
              <v-icon start class="mr-3">{{ tab.icon }}</v-icon>
              {{ tab.title }}
            </v-tab>
          </v-tabs>
        </v-col>

        <!-- Content Area -->
        <v-col cols="12" md="9">
          <v-window v-model="activeTab" class="pa-6">
            <!-- 1. Getting Started -->
            <v-window-item value="getting-started">
              <h2 class="text-h5 font-weight-bold mb-4">Getting Started</h2>
              <p class="text-body-1 mb-4">
                Welcome to the Network Monitoring Platform! This tool is
                designed to help you monitor your infrastructure, track
                performance metrics, and respond to incidents in real-time.
              </p>

              <v-card variant="tonal" color="primary" class="mb-6 rounded-lg">
                <v-card-text>
                  <h3 class="text-h6 mb-2 d-flex align-center">
                    <v-icon start class="mr-2">mdi-lightbulb-on-outline</v-icon>
                    Quick Tip
                  </h3>
                  <p class="mb-0">
                    The Dashboard is your control center. It allows you to see
                    the health of all your devices and active incidents at a
                    glance.
                  </p>
                </v-card-text>
              </v-card>

              <h3 class="text-h6 font-weight-bold mb-2">Key Highlights:</h3>
              <v-list class="bg-transparent text-body-1">
                <v-list-item prepend-icon="mdi-check-circle" class="px-0">
                  <strong>Multi-Protocol Support:</strong> Monitor via SNMP,
                  WinRM, or our custom Node Agent.
                </v-list-item>
                <v-list-item prepend-icon="mdi-check-circle" class="px-0">
                  <strong>Real-time Data:</strong> Collect and monitor CPU,
                  Memory, Disk, and Network usage efficiently.
                </v-list-item>
                <v-list-item prepend-icon="mdi-check-circle" class="px-0">
                  <strong>Advanced Alert Engine:</strong> Define custom rules
                  and conditions to receive alerts before critical failures
                  occur.
                </v-list-item>
                <v-list-item prepend-icon="mdi-check-circle" class="px-0">
                  <strong>Artificial Intelligence (AI):</strong> Analyze historical data across <strong>24 core metrics</strong> to predict resource exhaustion and <strong>automatically trigger incidents</strong> for pattern shifts.
                </v-list-item>
              </v-list>
            </v-window-item>

            <!-- 2. Use Cases -->
            <v-window-item value="use-cases">
              <h2 class="text-h5 font-weight-bold mb-4">
                Enterprise Use Cases
              </h2>
              <p class="text-body-1 mb-8">
                This platform is engineered to empower system administrators and
                enterprise IT teams with the data-driven insights necessary for
                maintaining high-availability environments and optimizing
                operational costs.
              </p>

              <v-row>
                <v-col cols="12" md="6">
                  <v-card
                    variant="flat"
                    border
                    class="h-100 rounded-xl pa-6 bg-surface"
                  >
                    <div class="d-flex align-center mb-4">
                      <v-avatar
                        color="primary-lighten-5"
                        rounded="lg"
                        size="48"
                      >
                        <v-icon color="primary" size="28"
                          >mdi-security-network</v-icon
                        >
                      </v-avatar>
                      <h3 class="text-h6 font-weight-bold ml-4 text-primary">
                        Full-Spectrum Visibility
                      </h3>
                    </div>
                    <p class="text-body-2 text-medium-emphasis leading-relaxed">
                      Bridge the gap between heterogeneous systems. By unifying
                      metrics from <strong>SNMP</strong> (Network),
                      <strong>WinRM</strong> (Windows), and
                      <strong>Node Agents</strong> (Custom), you gain a
                      single-pane-of-glass view across your entire
                      infrastructure, eliminating blind spots in legacy and
                      modern environments.
                    </p>
                  </v-card>
                </v-col>

                <v-col cols="12" md="6">
                  <v-card
                    variant="flat"
                    border
                    class="h-100 rounded-xl pa-6 bg-surface"
                  >
                    <div class="d-flex align-center mb-4">
                      <v-avatar
                        color="secondary-lighten-5"
                        rounded="lg"
                        size="48"
                      >
                        <v-icon color="secondary" size="28">mdi-brain</v-icon>
                      </v-avatar>
                      <h3 class="text-h6 font-weight-bold ml-4 text-secondary">
                        AI-Driven Proactivity
                      </h3>
                    </div>
                    <p class="text-body-2 text-medium-emphasis leading-relaxed">
                      Shift from reactive troubleshooting to predictive
                      maintenance. Our hybrid <strong>TensorFlow.js</strong> and
                      <strong>ONNX Runtime</strong> models analyze
                      <strong>24 core performance features</strong>—including
                      network I/O, hardware specs, and historical lags—to
                      forecast resource exhaustion with up to 95% confidence,
                      providing explainable insights and <strong>automated anomaly attribution</strong> before system degradation
                      occurs.
                    </p>
                  </v-card>
                </v-col>

                <v-col cols="12" md="6">
                  <v-card
                    variant="flat"
                    border
                    class="h-100 rounded-xl pa-6 bg-surface"
                  >
                    <div class="d-flex align-center mb-4">
                      <v-avatar
                        color="success-lighten-5"
                        rounded="lg"
                        size="48"
                      >
                        <v-icon color="success" size="28"
                          >mdi-file-check-outline</v-icon
                        >
                      </v-avatar>
                      <h3 class="text-h6 font-weight-bold ml-4 text-success">
                        Compliance & Auditing
                      </h3>
                    </div>
                    <p class="text-body-2 text-medium-emphasis leading-relaxed">
                      Maintain a rigorous source of truth for internal SLAs and
                      regulatory compliance. High-resolution historical data
                      allows for precise
                      <strong>Root Cause Analysis (RCA)</strong>, providing
                      stakeholders with detailed reports on incident timelines
                      and resource state during critical windows.
                    </p>
                  </v-card>
                </v-col>

                <v-col cols="12" md="6">
                  <v-card
                    variant="flat"
                    border
                    class="h-100 rounded-xl pa-6 bg-surface"
                  >
                    <div class="d-flex align-center mb-4">
                      <v-avatar
                        color="warning-lighten-5"
                        rounded="lg"
                        size="48"
                      >
                        <v-icon color="warning" size="28"
                          >mdi-chart-areaspline</v-icon
                        >
                      </v-avatar>
                      <h3 class="text-h6 font-weight-bold ml-4 text-warning">
                        Capacity Optimization
                      </h3>
                    </div>
                    <p class="text-body-2 text-medium-emphasis leading-relaxed">
                      Streamline infrastructure spend by identifying
                      over-provisioned assets. Use longitudinal usage patterns
                      to inform hardware procurement and license allocations,
                      ensuring your budget is targeted towards high-impact
                      scaling needs rather than idle resources.
                    </p>
                  </v-card>
                </v-col>
              </v-row>
            </v-window-item>

            <!-- 3. Managing Devices -->
            <v-window-item value="devices">
              <h2 class="text-h5 font-weight-bold mb-4">Managing Devices</h2>
              <p class="text-body-1 mb-4">
                This interface allows you to add new servers or devices for
                monitoring, as well as manage their state or remove them.
              </p>

              <h3 class="text-h6 font-weight-bold mt-6 mb-2">
                Adding a New Device
              </h3>
              <p class="text-body-1 mb-4">
                Go to <strong>Managing Devices &larr; Add Device</strong>. To
                start, you must enter the Hostname or IP address, OS Family, and
                select the connection protocol:
              </p>

              <v-table density="compact" class="border rounded-lg mb-6">
                <thead>
                  <tr>
                    <th>Protocol</th>
                    <th>Best For</th>
                    <th>Required Details</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>SNMP</strong></td>
                    <td>Linux Servers & Network Gear</td>
                    <td>Community String (e.g., <code>public</code>) & Port</td>
                  </tr>
                  <tr>
                    <td><strong>WinRM</strong></td>
                    <td>Windows OS Servers</td>
                    <td>Username, Password, & Port</td>
                  </tr>
                  <tr>
                    <td><strong>Agent</strong></td>
                    <td>Isolated or Closed Environments</td>
                    <td>Requires installing Node Agent on target device</td>
                  </tr>
                </tbody>
              </v-table>

              <h3 class="text-h6 font-weight-bold mb-2">Device Details</h3>
              <p class="text-body-1">
                Clicking a specific device navigates you to its dedicated card
                showing live gauges for CPU, memory, and disk usage, alongside
                24-hour historical charts and system logs from the Agent.
              </p>
            </v-window-item>

            <!-- 4. Metrics History -->
            <v-window-item value="metrics-history">
              <h2 class="text-h5 font-weight-bold mb-4">Metrics History</h2>
              <p class="text-body-1 mb-4">
                The system stores all resource readings in the database over
                periods, allowing you to review the historical performance of
                your servers.
              </p>

              <v-alert type="info" variant="tonal" class="mb-6">
                <strong>Fast & Smart Pagination:</strong> The table incorporates
                advanced server-side pagination, ensuring smooth browsing even
                through millions of records without lagging your browser.
              </v-alert>

              <ul class="text-body-1 pl-4 mb-4">
                <li class="mb-2">
                  <strong>Data Filtering:</strong> You can filter by specific
                  device, metric type (CPU, Memory, Disk), or set a fixed
                  timeframe (e.g., last 6, 12, or 24 hours).
                </li>
                <li class="mb-2">
                  <strong>Dynamic Charts:</strong> Charts automatically sync
                  with selected filters, plotting data points accurately without
                  limits to ensure full transparency on resource spikes.
                </li>
                <li class="mb-2">
                  <strong>Exporting Data:</strong> You can easily view,
                  orchestrate, and identify anomalies by sorting columns in
                  ascending or descending order.
                </li>
              </ul>
            </v-window-item>

            <!-- 5. AI Insights -->
            <v-window-item value="ai-insights">
              <h2 class="text-h5 font-weight-bold mb-4">AI Insights</h2>
              <p class="text-body-1 mb-4">
                The platform utilizes a state-of-the-art
                <strong>Hybrid Machine Learning</strong> approach. Unlike simple
                thresholds, our models are <strong>Stateful</strong>—predictions
                are persisted in the database, ensuring stability and providing
                longitudinal tracking of system health trends.
              </p>
              <v-row class="mb-6">
                <v-col cols="12" md="6">
                  <v-card
                    variant="flat"
                    border
                    class="h-100 rounded-lg pa-4 bg-surface"
                  >
                    <h3
                      class="text-subtitle-1 font-weight-bold text-primary mb-2"
                    >
                      AI Neural Baseline (Worker Threads)
                    </h3>
                    <p class="text-body-2">
                      Deep Neural Network (TensorFlow.js) trained on
                      <strong>24 core features</strong>: CPU/RAM/Disk,
                      <strong>Network I/O</strong>, Process spikes, and
                      <strong>Historical Lag</strong>. To maintain UI responsiveness, training is isolated in high-priority <strong>Node.js Worker Threads</strong>, providing non-blocking analytical power.
                    </p>
                  </v-card>
                </v-col>
                <v-col cols="12" md="6">
                  <v-card
                    variant="flat"
                    border
                    class="h-100 rounded-lg pa-4 bg-surface"
                  >
                    <h3
                      class="text-subtitle-1 font-weight-bold text-secondary mb-2"
                    >
                      XAI Anomaly Engine (ONNX)
                    </h3>
                    <p class="text-body-2">
                      Leverages the high-performance
                      <strong>ONNX Runtime</strong> for real-time baseline
                      monitoring. It provides <strong>Explainable AI (XAI)</strong> via the <strong>Anomaly Cause Widget</strong>, which identifies the exact system feature (e.g., a specific memory leak or CPU spike) contributing most to the risk profile.
                    </p>
                  </v-card>
                </v-col>
              </v-row>
              <h3 class="text-h6 font-weight-bold mb-2">
                Capacity Planning (Quadratic Model):
              </h3>
              <p class="text-body-1 mb-4">
                Our capacity engine uses a
                <strong>Polynomial Regression</strong>
                (2nd-degree) to forecast user growth. By analyzing the
                <strong>Dual-Constraint</strong> of CPU Cores and Physical RAM,
                it provides a scientifically grounded limit for your scaling
                needs.
              </p>
              <h3 class="text-h6 font-weight-bold mb-2">
                Neural Trust & Indicators:
              </h3>
              <p class="text-body-1 mb-4">
                Every prediction carries a <strong>Confidence Score</strong>.
                The system requires at least 5 data points to start and reaches
                peak accuracy (95%) after 30 days of continuous historical
                context.
              </p>
              <v-list density="compact" class="bg-transparent text-body-1">
                <v-list-item>
                  <v-icon color="success" size="small" class="mr-2"
                    >mdi-check-circle</v-icon
                  >
                  <strong>Stable:</strong> Healthy operation with predicted
                  longevity > 1 week (168h+).
                </v-list-item>
                <v-list-item>
                  <v-icon color="warning" size="small" class="mr-2"
                    >mdi-alert-circle-outline</v-icon
                  >
                  <strong>Warning:</strong> Predicted failure within 3-7 days.
                </v-list-item>
                <v-list-item>
                  <v-icon color="error" size="small" class="mr-2"
                    >mdi-fire</v-icon
                  >
                  <strong>Critical:</strong> Imminent failure within 72 hours.
                </v-list-item>
                <v-list-item>
                  <v-icon color="primary" size="small" class="mr-2"
                    >mdi-sync</v-icon
                  >
                  <strong>Neural Reset:</strong> Use this to manually trigger a
                  complete model re-training when you significantly change
                  server hardware or workload types.
                </v-list-item>
              </v-list>
            </v-window-item>

            <!-- 6. Node Agent Integration -->
            <v-window-item value="agent">
              <h2 class="text-h5 font-weight-bold mb-4">
                Node Agent Integration
              </h2>
              <p class="text-body-1 mb-4">
                Our bespoke Node Agent is a highly lightweight software tool
                built with Node.js. It's locally installed on servers to gather
                and securely transmit metrics over HTTP.
              </p>

              <v-alert type="info" variant="tonal" class="mb-6">
                For complete installation and setup commands, please visit the
                detailed
                <a
                  href="/agent-guide"
                  class="font-weight-bold text-decoration-none"
                  >Agent Guide</a
                >
                page.
              </v-alert>

              <h3 class="text-h6 font-weight-bold mb-2">
                New Feature: Continuous Background Operation
              </h3>
              <p class="text-body-1 mb-4">
                Capability added to run the Agent persistently in the background
                without termination when closing the terminal session.
              </p>

              <ul class="text-body-1 pl-4 mb-4">
                <li class="mb-2">
                  <strong>Using PM2 (Recommended):</strong> Process manager for
                  Node.js guaranteeing background operation and auto-restart
                  upon server rebots. Run:
                  <code>pm2 start server.js --name monitoring-agent</code>
                </li>
                <li class="mb-2">
                  <strong>Using Systemd (Linux):</strong> Deploy the Agent as a native OS service for enterprise-grade stability. This allows the OS to manage the Agent lifecycle, including auto-start on boot and automatic restarts on service updates.
                  <v-card variant="outlined" class="pa-4 mt-2 rounded-lg bg-grey-darken-4 font-monospace text-caption">
                    <pre>
[Unit]
Description=Monitoring AI Agent
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/monitoring-agent
ExecStart=/usr/bin/node src/index.js
Restart=always

[Install]
WantedBy=multi-user.target</pre>
                  </v-card>
                </li>
                <li class="mb-2">
                  <strong>Security & Auth:</strong> Every request from main
                  server must be paired with an
                  <code>AUTH_TOKEN</code> registered in the Agent's `.env` file
                  to block unauthorized query attempts.
                </li>
              </ul>
            </v-window-item>

            <!-- 7. Alerts & Incidents -->
            <v-window-item value="alerts">
              <h2 class="text-h5 font-weight-bold mb-4">
                Alerts & Incident Management
              </h2>
              <p class="text-body-1 mb-6">
                The platform monitors system metrics against custom boundaries and <strong>AI-detected anomalies</strong> to proactively warn you of issues before causing system outages.
              </p>

              <v-card variant="tonal" color="error" class="mb-6 rounded-lg">
                <v-card-text>
                  <h3 class="text-h6 mb-2 d-flex align-center">
                    <v-icon start class="mr-2">mdi-robot-alert</v-icon>
                    Automated AI Incidents
                  </h3>
                  <p class="mb-0">
                    The AI engine automatically creates "AI Anomaly" incidents when it detects significant pattern shifts, even if traditional thresholds haven't been breached.
                  </p>
                </v-card-text>
              </v-card>

              <v-row class="mb-6">
                <v-col cols="12" md="6">
                  <v-card variant="flat" border class="h-100 rounded-lg pa-4">
                    <h3
                      class="text-h6 font-weight-bold mb-2 text-primary d-flex align-center"
                    >
                      <v-icon start class="mr-2" color="primary"
                        >mdi-playlist-check</v-icon
                      >
                      1. Defining Alert Rules
                    </h3>
                    <p class="text-body-2 mb-3">
                      An Alert Rule acts as the logic overseeing a specific
                      performance metric.
                    </p>
                    <v-list density="compact" class="bg-transparent">
                      <v-list-item class="px-0">
                        <template v-slot:prepend
                          ><v-icon
                            icon="mdi-numeric-1-circle"
                            color="primary"
                          ></v-icon
                        ></template>
                        <v-list-item-title
                          >Select Metric (e.g., CPU, Memory)</v-list-item-title
                        >
                      </v-list-item>
                      <v-list-item class="px-0">
                        <template v-slot:prepend
                          ><v-icon
                            icon="mdi-numeric-2-circle"
                            color="primary"
                          ></v-icon
                        ></template>
                        <v-list-item-title
                          >Threshold Limit (e.g., > 90%)</v-list-item-title
                        >
                      </v-list-item>
                      <v-list-item class="px-0">
                        <template v-slot:prepend
                          ><v-icon
                            icon="mdi-numeric-3-circle"
                            color="primary"
                          ></v-icon
                        ></template>
                        <v-list-item-title
                          >Duration (e.g., sustained for 5 continuous minutes
                          before warning)</v-list-item-title
                        >
                      </v-list-item>
                    </v-list>
                  </v-card>
                </v-col>

                <v-col cols="12" md="6">
                  <v-card variant="flat" border class="h-100 rounded-lg pa-4">
                    <h3
                      class="text-h6 font-weight-bold mb-2 text-error d-flex align-center"
                    >
                      <v-icon start class="mr-2" color="error">mdi-fire</v-icon>
                      2. Incident Triggering
                    </h3>
                    <p class="text-body-2 mb-3">
                      When a custom rule condition is fully met, the system
                      opens a new incident.
                    </p>
                    <v-chip-group>
                      <v-chip color="error" variant="flat" size="small"
                        >CRITICAL</v-chip
                      >
                      <v-chip color="warning" variant="flat" size="small"
                        >WARNING</v-chip
                      >
                      <v-chip color="info" variant="flat" size="small"
                        >INFO</v-chip
                      >
                    </v-chip-group>
                    <p class="text-caption mt-2 text-medium-emphasis">
                      Severity relies on how drastically the metric distances
                      from the safest line alongside metric's nature.
                    </p>
                  </v-card>
                </v-col>
              </v-row>

              <h3 class="text-h6 font-weight-bold mb-3">Incident Lifecycle</h3>
              <v-timeline
                side="end"
                align="start"
                density="compact"
                class="mb-6 mr-4"
                truncate-line="start"
              >
                <v-timeline-item dot-color="error" size="small">
                  <div class="d-flex justify-space-between">
                    <div>
                      <strong>Triggered</strong>
                      <p class="text-caption">
                        System has logged the breach or AI pattern shift.
                      </p>
                    </div>
                  </div>
                </v-timeline-item>
                <v-timeline-item dot-color="warning" size="small">
                  <div class="d-flex justify-space-between">
                    <div>
                      <strong>Acknowledged</strong>
                      <p class="text-caption">
                        A technician is investigating the root cause.
                      </p>
                    </div>
                  </div>
                </v-timeline-item>
                <v-timeline-item dot-color="success" size="small">
                  <div class="d-flex justify-space-between">
                    <div>
                      <strong>Resolved</strong>
                      <p class="text-caption">
                        Issue addressed and resource levels restored.
                      </p>
                    </div>
                  </div>
                </v-timeline-item>
              </v-timeline>

              <h3 class="text-h6 font-weight-bold mb-3 d-flex align-center">
                <v-icon start color="primary">mdi-database-search</v-icon>
                Forensic Diagnostics
              </h3>
              <p class="text-body-1 mb-4">
                When an incident occurs, the platform captures a high-resolution <strong>Forensic Snapshot</strong> of the target system. This includes:
              </p>
              <v-row class="mb-4">
                <v-col cols="12" md="4">
                  <div class="text-subtitle-2 font-weight-bold mb-1">Process Matrix</div>
                  <div class="text-caption">Real-time PID consumption matrix identifying resource-heavy processes at the moment of failure.</div>
                </v-col>
                <v-col cols="12" md="4">
                  <div class="text-subtitle-2 font-weight-bold mb-1">Explainer Engine</div>
                  <div class="text-caption">AI-driven root cause analysis identifying the most probable reason for the anomaly.</div>
                </v-col>
                <v-col cols="12" md="4">
                  <div class="text-subtitle-2 font-weight-bold mb-1">JSON Deep Preview</div>
                  <div class="text-caption">Interactive, searchable JSON tree for low-level inspection of raw metric signatures.</div>
                </v-col>
              </v-row>
            </v-window-item>

            <!-- 8. Server Requirements -->
            <v-window-item value="requirements">
              <h2 class="text-h5 font-weight-bold mb-4">Server Requirements</h2>
              <p class="text-body-1 mb-6">
                Before installing the platform (Backend & Frontend), verify the
                following specifications are met on the host server to assure
                processing speed and efficacy.
              </p>

              <v-row>
                <v-col cols="12" md="6">
                  <h3
                    class="text-subtitle-1 font-weight-bold mb-3 d-flex align-center"
                  >
                    <v-icon color="primary" start class="mr-2"
                      >mdi-cpu-64-bit</v-icon
                    >
                    Hardware Requirements
                  </h3>
                  <v-list
                    density="compact"
                    class="bg-transparent border rounded-lg"
                  >
                    <v-list-item
                      ><template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      ><v-list-item-title
                        ><strong>CPU:</strong> Hexa-Core 2.5GHz+ (AVX/SIMD
                        instruction set is required for TensorFlow.js & ONNX
                        ops)</v-list-item-title
                      ></v-list-item
                    >
                    <v-list-item
                      ><template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      ><v-list-item-title
                        ><strong>RAM:</strong> 8 GB minimum (16 GB Recommended
                        for concurrent DNN training)</v-list-item-title
                      ></v-list-item
                    >
                    <v-list-item
                      ><template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      ><v-list-item-title
                        ><strong>Storage:</strong> 100 GB NVMe SSD (High I/O for
                        stateful model persistence & large history
                        sets)</v-list-item-title
                      ></v-list-item
                    >
                  </v-list>
                </v-col>
                <v-col cols="12" md="6">
                  <h3
                    class="text-subtitle-1 font-weight-bold mb-3 d-flex align-center"
                  >
                    <v-icon color="secondary" start class="mr-2"
                      >mdi-application-brackets</v-icon
                    >
                    Software Stack
                  </h3>
                  <v-list
                    density="compact"
                    class="bg-transparent border rounded-lg"
                  >
                    <v-list-item
                      ><template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      ><v-list-item-title
                        ><strong>Runtime:</strong> Node.js version
                        20+</v-list-item-title
                      ></v-list-item
                    >
                    <v-list-item
                      ><template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      ><v-list-item-title
                        ><strong>Database:</strong> MySQL 8.0+ / MariaDB 10.6+
                      </v-list-item-title></v-list-item
                    >
                    <v-list-item
                      ><template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      ><v-list-item-title
                        ><strong>Manager:</strong> PM2 assuring service
                        survivability</v-list-item-title
                      ></v-list-item
                    >
                  </v-list>
                </v-col>
              </v-row>

              <h3
                class="text-subtitle-1 font-weight-bold mt-6 mb-3 d-flex align-center"
              >
                <v-icon color="warning" start class="mr-2"
                  >mdi-lan-connect</v-icon
                >
                Network Ports
              </h3>
              <v-table class="border rounded-lg">
                <thead class="bg-surface-variant">
                  <tr>
                    <th>Component</th>
                    <th>Port</th>
                    <th>Direction</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Backend App Server</strong></td>
                    <td><code>3333</code></td>
                    <td>Inbound</td>
                    <td>Accept requests & renders UI elements</td>
                  </tr>
                  <tr>
                    <td><strong>SNMP Monitoring</strong></td>
                    <td><code>161</code></td>
                    <td>Outbound</td>
                    <td>Queries isolated device data</td>
                  </tr>
                  <tr>
                    <td><strong>WinRM Monitoring</strong></td>
                    <td><code>5985/5986</code></td>
                    <td>Outbound</td>
                    <td>Queries logic executions on Windows instances</td>
                  </tr>
                  <tr>
                    <td><strong>Node Agent</strong></td>
                    <td><code>3001</code></td>
                    <td>Outbound</td>
                    <td>Requests metric data from agent endpoints</td>
                  </tr>
                </tbody>
              </v-table>
            </v-window-item>

            <!-- 9. Deployment & Setup -->
            <v-window-item value="deployment">
              <h2 class="text-h5 font-weight-bold mb-4">Deployment & Setup</h2>
              <p class="text-body-1 mb-6">
                Follow these commands to build and run all platform parts inside
                a production space.
              </p>

              <!-- Backend Deployment -->
              <v-card
                variant="outlined"
                class="mb-6 rounded-lg overflow-hidden border-primary"
              >
                <v-toolbar color="primary" density="compact">
                  <v-toolbar-title class="text-subtitle-1 font-weight-bold"
                    >1. Backend (AdonisJS)</v-toolbar-title
                  >
                </v-toolbar>
                <v-card-text>
                  <p class="mb-4">
                    Backend receives monitoring metrics, powers AI prediction
                    layers, and stores database sequences.
                  </p>
                  <v-alert
                    density="compact"
                    variant="tonal"
                    color="warning"
                    icon="mdi-alert-circle"
                    class="mb-4"
                    >Do not forget configuring `.env` utilizing corresponding
                    MySQL User authentication codes.</v-alert
                  >
                  <div
                    class="bg-grey-darken-4 pa-3 rounded font-monospace mb-4 text-left"
                  >
                    <div class="text-grey-lighten-1">
                      # Install dependencies
                    </div>
                    <div class="text-white">npm install</div>
                    <div class="text-grey-lighten-1 mt-2">
                      # Build for production
                    </div>
                    <div class="text-white">node ace build</div>
                    <div class="text-grey-lighten-1 mt-2">
                      # Run migrations & Table setups
                    </div>
                    <div class="text-white">node ace migration:run --force</div>
                    <div class="text-grey-lighten-1 mt-2">
                      # Start production server (Use PM2 in prod)
                    </div>
                    <div class="text-white">node build/bin/server.js</div>
                  </div>
                </v-card-text>
              </v-card>

              <!-- Frontend Deployment -->
              <v-card
                variant="outlined"
                class="mb-6 rounded-lg overflow-hidden border-secondary"
              >
                <v-toolbar color="secondary" density="compact">
                  <v-toolbar-title class="text-subtitle-1 font-weight-bold"
                    >2. Frontend (Vue 3 / Vite)</v-toolbar-title
                  >
                </v-toolbar>
                <v-card-text>
                  <p class="mb-4">
                    Web client represents a Single Page Application (SPA),
                    operating statically by rendering code bundles optionally
                    served utilizing Nginx or Apache tools.
                  </p>
                  <div
                    class="bg-grey-darken-4 pa-3 rounded font-monospace mb-4 text-left"
                  >
                    <div class="text-grey-lighten-1">
                      # Install dependencies
                    </div>
                    <div class="text-white">npm install</div>
                    <div class="text-grey-lighten-1 mt-2">
                      # Build for production
                    </div>
                    <div class="text-white">npm run build</div>
                  </div>
                  <p class="text-body-2 text-medium-emphasis mb-0">
                    Upon execution, navigate into the created
                    <code>dist/</code> folder yielding finalized Nginx host
                    deliverables.
                  </p>
                </v-card-text>
              </v-card>
            </v-window-item>

            <!-- 10. Settings & Profile -->
            <v-window-item value="settings">
              <h2 class="text-h5 font-weight-bold mb-4">Settings & Profile</h2>
              <p class="text-body-1 mb-4">
                Access settings attributes controlling aesthetic and functional
                personal preferences exclusively inside your account dashboard.
              </p>

              <v-list class="bg-transparent text-body-1">
                <v-list-item class="px-0 mb-3">
                  <template v-slot:prepend>
                    <v-avatar
                      color="primary"
                      variant="tonal"
                      size="40"
                      class="mr-4"
                    >
                      <v-icon>mdi-theme-light-dark</v-icon>
                    </v-avatar>
                  </template>
                  <v-list-item-title class="font-weight-bold mb-1"
                    >Theme Mode</v-list-item-title
                  >
                  <v-list-item-subtitle class="text-wrap">
                    Swap to Light / Dark themes by pressing the glowing
                    celestial Sun/Moon icon housed over the main Navigation
                    Header targeting ocular comfort constraints depending on
                    surroundings.
                  </v-list-item-subtitle>
                </v-list-item>

                <v-list-item class="px-0 mb-3">
                  <template v-slot:prepend>
                    <v-avatar
                      color="primary"
                      variant="tonal"
                      size="40"
                      class="mr-4"
                    >
                      <v-icon>mdi-volume-high</v-icon>
                    </v-avatar>
                  </template>
                  <v-list-item-title class="font-weight-bold mb-1"
                    >Sound Notifications</v-list-item-title
                  >
                  <v-list-item-subtitle class="text-wrap">
                    Audible incident chime signals can be activated or
                    completely muted swiftly over navigating toward ringing Bell
                    parameters allowing total absolute silence.
                  </v-list-item-subtitle>
                </v-list-item>

                <v-list-item class="px-0">
                  <template v-slot:prepend>
                    <v-avatar
                      color="primary"
                      variant="tonal"
                      size="40"
                      class="mr-4"
                    >
                      <v-icon>mdi-account-edit</v-icon>
                    </v-avatar>
                  </template>
                  <v-list-item-title class="font-weight-bold mb-1"
                    >Profile Details</v-list-item-title
                  >
                  <v-list-item-subtitle class="text-wrap">
                    Reach user dropdown configuration panel toward top
                    boundaries to alter mail entries, assign username
                    pseudonyms, or generate secured new credential passwords. <strong>AI Training Intervals</strong> now support decimal values (e.g., 1.5 hours) for granular collection control.
                  </v-list-item-subtitle>
                </v-list-item>
              </v-list>
            </v-window-item>
          </v-window>
        </v-col>
      </v-row>
    </v-card>
  </div>
</template>

<style scoped>
.manual-tabs :deep(.v-btn__content) {
  text-transform: none;
  font-weight: 500;
  letter-spacing: normal;
}
</style>
