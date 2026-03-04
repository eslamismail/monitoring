<script setup>
import { ref } from "vue";

const activeTab = ref("getting-started");

const tabs = [
  {
    value: "getting-started",
    title: "Getting Started",
    icon: "mdi-rocket-launch-outline",
  },
  { value: "devices", title: "Managing Devices", icon: "mdi-server-network" },
  {
    value: "requirements",
    title: "Server Requirements",
    icon: "mdi-server-security",
  },
  { value: "alerts", title: "Alerts & Incidents", icon: "mdi-alert-outline" },
  {
    value: "agent",
    title: "Node Agent Integration",
    icon: "mdi-download-network-outline",
  },
  {
    value: "deployment",
    title: "Deployment & Setup",
    icon: "mdi-cloud-upload-outline",
  },
  { value: "settings", title: "Settings & Profile", icon: "mdi-cog-outline" },
];
</script>

<template>
  <div class="user-manual">
    <div class="d-flex justify-space-between align-center mb-6">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1">User Manual</h1>
        <p class="text-body-1 text-medium-emphasis">
          Comprehensive guide to using the Network Monitoring Platform.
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
              class="text-left justify-start rounded-lg mb-2"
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
            <!-- Getting Started -->
            <v-window-item value="getting-started">
              <h2 class="text-h5 font-weight-bold mb-4">Getting Started</h2>
              <p class="text-body-1 mb-4">
                Welcome to the Network Monitoring Platform! This tool helps you
                monitor your infrastructure, track performance metrics, and
                respond to incidents in real-time.
              </p>

              <v-card variant="tonal" color="primary" class="mb-6 rounded-lg">
                <v-card-text>
                  <h3 class="text-h6 mb-2 d-flex align-center">
                    <v-icon start>mdi-lightbulb-on-outline</v-icon>
                    Quick Tip
                  </h3>
                  <p class="mb-0">
                    The Dashboard is your control center. It shows the health of
                    your devices and any active incidents at a glance.
                  </p>
                </v-card-text>
              </v-card>

              <h3 class="text-h6 font-weight-bold mb-2">Key Highlights:</h3>
              <v-list class="bg-transparent text-body-1">
                <v-list-item prepend-icon="mdi-check-circle" class="px-0">
                  <strong>Multiple Protocols:</strong> Support for SNMP, WinRM,
                  and custom Node Agents.
                </v-list-item>
                <v-list-item prepend-icon="mdi-check-circle" class="px-0">
                  <strong>Real-time Metrics:</strong> Collects CPU, Memory,
                  Disk, and Network stats efficiently.
                </v-list-item>
                <v-list-item prepend-icon="mdi-check-circle" class="px-0">
                  <strong>Alert Engine:</strong> Define custom thresholds to
                  keep infrastructure stable.
                </v-list-item>
              </v-list>
            </v-window-item>

            <!-- Managing Devices -->
            <v-window-item value="devices">
              <h2 class="text-h5 font-weight-bold mb-4">Managing Devices</h2>
              <p class="text-body-1 mb-4">
                The Devices section allows you to catalog and monitor servers
                seamlessly.
              </p>

              <h3 class="text-h6 font-weight-bold mt-6 mb-2">
                Adding a Device
              </h3>
              <p class="text-body-1 mb-4">
                Navigate to <strong>Devices &rarr; Add Device</strong>. You must
                provide a hostname or IP address, the OS family, and choose a
                monitoring protocol:
              </p>
              <v-table density="compact" class="border rounded-lg mb-6">
                <thead>
                  <tr>
                    <th>Protocol</th>
                    <th>Use Case</th>
                    <th>Required Details</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>SNMP</strong></td>
                    <td>Linux/Network gear</td>
                    <td>Community String (e.g., <code>public</code>), Port</td>
                  </tr>
                  <tr>
                    <td><strong>WinRM</strong></td>
                    <td>Windows Servers</td>
                    <td>Username, Password, Port</td>
                  </tr>
                  <tr>
                    <td><strong>Agent</strong></td>
                    <td>Universal Local Setup</td>
                    <td>Node Agent running on target machine</td>
                  </tr>
                </tbody>
              </v-table>

              <h3 class="text-h6 font-weight-bold mb-2">
                Device Details & Metrics
              </h3>
              <p class="text-body-1">
                Clicking on a specific device shows real-time gauges for CPU and
                Memory, and historical charts representing past performance. If
                a device goes offline, it will be marked automatically by the
                background pooling system.
              </p>
            </v-window-item>

            <!-- Alerts & Incidents -->
            <v-window-item value="alerts">
              <h2 class="text-h5 font-weight-bold mb-4">
                Alerting & Incident Management
              </h2>
              <p class="text-body-1 mb-6">
                The platform monitors your metrics against custom thresholds to
                proactively detect issues before they become outages.
              </p>

              <v-row class="mb-6">
                <v-col cols="12" md="6">
                  <v-card variant="flat" border class="h-100 rounded-lg pa-4">
                    <h3
                      class="text-h6 font-weight-bold mb-2 text-primary d-flex align-center"
                    >
                      <v-icon start color="primary">mdi-playlist-check</v-icon>
                      1. Defining Alert Rules
                    </h3>
                    <p class="text-body-2 mb-3">
                      An Alert Rule is the logic that monitors a specific
                      metric.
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
                          >Select Metric (CPU, RAM, etc.)</v-list-item-title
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
                          >Define Threshold (e.g., > 90%)</v-list-item-title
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
                          >Set Duration (e.g., for 5 mins)</v-list-item-title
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
                      <v-icon start color="error">mdi-fire</v-icon>
                      2. Incident Creation
                    </h3>
                    <p class="text-body-2 mb-3">
                      When a rule condition is met, an Incident is automatically
                      opened.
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
                      Severity depends on how far the metric deviates from the
                      norm.
                    </p>
                  </v-card>
                </v-col>
              </v-row>

              <h3 class="text-h6 font-weight-bold mb-3">Incident Lifecycle</h3>
              <v-timeline
                side="end"
                align="start"
                density="compact"
                class="mb-6"
              >
                <v-timeline-item dot-color="error" size="small">
                  <div class="d-flex justify-space-between">
                    <div>
                      <strong>Triggered</strong>
                      <p class="text-caption">
                        System detects a threshold breach.
                      </p>
                    </div>
                  </div>
                </v-timeline-item>

                <v-timeline-item dot-color="warning" size="small">
                  <div class="d-flex justify-space-between">
                    <div>
                      <strong>Acknowledged</strong>
                      <p class="text-caption">
                        A team member starts investigating.
                      </p>
                    </div>
                  </div>
                </v-timeline-item>

                <v-timeline-item dot-color="success" size="small">
                  <div class="d-flex justify-space-between">
                    <div>
                      <strong>Resolved</strong>
                      <p class="text-caption">
                        The issue is fixed and the metric is normal again.
                      </p>
                    </div>
                  </div>
                </v-timeline-item>
              </v-timeline>

              <v-alert
                type="warning"
                variant="tonal"
                border="start"
                density="compact"
              >
                <template v-slot:title>Multi-Stage Notifications</template>
                Alerts can escalate! If an incident stays in "Triggered" state
                for too long without acknowledgment, the system can notify
                additional supervisors.
              </v-alert>
            </v-window-item>

            <!-- Server Requirements -->
            <v-window-item value="requirements">
              <h2 class="text-h5 font-weight-bold mb-4">Server Requirements</h2>
              <p class="text-body-1 mb-6">
                Before deploying the Network Monitoring Platform, ensure your
                host server meets the following requirements for optimal
                performance.
              </p>

              <v-row>
                <v-col cols="12" md="6">
                  <h3
                    class="text-subtitle-1 font-weight-bold mb-3 d-flex align-center"
                  >
                    <v-icon color="primary" start>mdi-cpu-64-bit</v-icon>
                    Hardware Requirements
                  </h3>
                  <v-list
                    density="compact"
                    class="bg-transparent border rounded-lg"
                  >
                    <v-list-item>
                      <template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      >
                      <v-list-item-title
                        ><strong>CPU:</strong> 1 Core (Min), 2+ Cores
                        (Rec)</v-list-item-title
                      >
                    </v-list-item>
                    <v-list-item>
                      <template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      >
                      <v-list-item-title
                        ><strong>RAM:</strong> 2 GB (Min), 4 GB
                        (Rec)</v-list-item-title
                      >
                    </v-list-item>
                    <v-list-item>
                      <template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      >
                      <v-list-item-title
                        ><strong>Disk:</strong> 20 GB SSD
                        (Min)</v-list-item-title
                      >
                    </v-list-item>
                  </v-list>
                </v-col>

                <v-col cols="12" md="6">
                  <h3
                    class="text-subtitle-1 font-weight-bold mb-3 d-flex align-center"
                  >
                    <v-icon color="secondary" start
                      >mdi-application-brackets</v-icon
                    >
                    Software Stack
                  </h3>
                  <v-list
                    density="compact"
                    class="bg-transparent border rounded-lg"
                  >
                    <v-list-item>
                      <template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      >
                      <v-list-item-title
                        ><strong>Node.js:</strong> Version 20.x or
                        higher</v-list-item-title
                      >
                    </v-list-item>
                    <v-list-item>
                      <template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      >
                      <v-list-item-title
                        ><strong>Database:</strong> MySQL / MariaDB
                        8.0+</v-list-item-title
                      >
                    </v-list-item>
                    <v-list-item>
                      <template v-slot:prepend
                        ><v-icon size="small">mdi-check</v-icon></template
                      >
                      <v-list-item-title
                        ><strong>Process Manager:</strong> PM2
                        (Recommended)</v-list-item-title
                      >
                    </v-list-item>
                  </v-list>
                </v-col>
              </v-row>

              <h3
                class="text-subtitle-1 font-weight-bold mt-6 mb-3 d-flex align-center"
              >
                <v-icon color="warning" start>mdi-lan-connect</v-icon>
                Network & Port Access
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
                    <td><strong>API Server</strong></td>
                    <td><code>3333</code></td>
                    <td>Inbound</td>
                    <td>Backend Communication</td>
                  </tr>
                  <tr>
                    <td><strong>SNMP Monitoring</strong></td>
                    <td><code>161</code></td>
                    <td>Outbound</td>
                    <td>Querying target devices</td>
                  </tr>
                  <tr>
                    <td><strong>WinRM (HTTP/S)</strong></td>
                    <td><code>5985/5986</code></td>
                    <td>Outbound</td>
                    <td>Windows Management</td>
                  </tr>
                  <tr>
                    <td><strong>Node Agent</strong></td>
                    <td><code>3001</code></td>
                    <td>Outbound</td>
                    <td>Local Agent Communication</td>
                  </tr>
                </tbody>
              </v-table>
            </v-window-item>

            <!-- Node Agent Integration -->
            <v-window-item value="agent">
              <h2 class="text-h5 font-weight-bold mb-4">
                Node Agent Integration
              </h2>
              <p class="text-body-1 mb-4">
                The local Node Agent is a lightweight JavaScript service
                providing secure and fast metrics over HTTP.
              </p>

              <v-alert type="info" variant="tonal" class="mb-6" border="start">
                For complete installation commands, visit the
                <a
                  href="/agent-guide"
                  class="font-weight-bold text-decoration-none"
                  >Agent Guide</a
                >
                page.
              </v-alert>

              <h3 class="text-h6 font-weight-bold mb-2">How it works</h3>
              <ol class="text-body-1 pl-4 mb-4">
                <li class="mb-2">Install Node.js on your target server.</li>
                <li class="mb-2">
                  Run the provided setup script to clone the agent repository.
                </li>
                <li class="mb-2">
                  Start the agent on port <code>3001</code>. Ensure you set the
                  <code>AUTH_TOKEN</code> in your <code>.env</code> for secure
                  communication.
                </li>
                <li class="mb-2">
                  Add the device via the web interface using the "Agent"
                  protocol.
                </li>
              </ol>
            </v-window-item>

            <!-- Settings & Profile -->
            <v-window-item value="settings">
              <h2 class="text-h5 font-weight-bold mb-4">Settings & Profile</h2>
              <p class="text-body-1 mb-4">
                Customize your monitoring experience.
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
                    >Theme Preferences</v-list-item-title
                  >
                  <v-list-item-subtitle class="text-wrap">
                    Toggle between Light and Dark mode using the sun/moon icon
                    in the top header. This selection is saved to your profile.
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
                    Enable or disable audible alerts for incoming real-time
                    incidents. This is controlled via the speaker icon in the
                    header.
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
                    >Profile Attributes</v-list-item-title
                  >
                  <v-list-item-subtitle class="text-wrap">
                    Navigate to your Profile from the user dropdown to update
                    your name, email, or change your password.
                  </v-list-item-subtitle>
                </v-list-item>
              </v-list>
            </v-window-item>

            <!-- Deployment & Setup -->
            <v-window-item value="deployment">
              <h2 class="text-h5 font-weight-bold mb-4">Deployment & Setup</h2>
              <p class="text-body-1 mb-6">
                Follow these steps to deploy the various components of the
                Network Monitoring Platform to a production environment.
              </p>

              <!-- Backend Deployment -->
              <v-card
                variant="outlined"
                class="mb-6 rounded-lg overflow-hidden"
              >
                <v-toolbar color="primary" density="compact">
                  <v-toolbar-title class="text-subtitle-1 font-weight-bold">
                    1. Backend (AdonisJS)
                  </v-toolbar-title>
                </v-toolbar>
                <v-card-text>
                  <p class="mb-4">
                    The backend handles data collection, API requests, and
                    database management.
                  </p>
                  <v-alert
                    density="compact"
                    variant="tonal"
                    color="warning"
                    icon="mdi-alert-circle"
                    class="mb-4"
                  >
                    Ensure your <code>.env</code> file is properly configured.
                  </v-alert>
                  <div
                    class="bg-grey-darken-4 pa-3 rounded font-monospace mb-4"
                  >
                    <div class="text-grey-lighten-1">
                      # Install dependencies
                    </div>
                    <div class="text-white">npm install</div>
                    <div class="text-grey-lighten-1 mt-2">
                      # Build for production
                    </div>
                    <div class="text-white">node ace build</div>
                    <div class="text-grey-lighten-1 mt-2"># Run migrations</div>
                    <div class="text-white">node ace migration:run --force</div>
                    <div class="text-grey-lighten-1 mt-2">
                      # Start production server
                    </div>
                    <div class="text-white">node build/bin/server.js</div>
                  </div>
                </v-card-text>
              </v-card>

              <!-- Frontend Deployment -->
              <v-card
                variant="outlined"
                class="mb-6 rounded-lg overflow-hidden"
              >
                <v-toolbar color="secondary" density="compact">
                  <v-toolbar-title class="text-subtitle-1 font-weight-bold">
                    2. Frontend (Vue 3 / Vite)
                  </v-toolbar-title>
                </v-toolbar>
                <v-card-text>
                  <p class="mb-4">
                    The frontend is a static single-page application that can be
                    hosted on Nginx, Apache, or any static hosting service.
                  </p>
                  <div
                    class="bg-grey-darken-4 pa-3 rounded font-monospace mb-4"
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
                    The build output will be in the <code>dist/</code> folder.
                  </p>
                </v-card-text>
              </v-card>

              <!-- Node Agent Deployment -->
              <v-card
                variant="outlined"
                class="mb-0 rounded-lg overflow-hidden"
              >
                <v-toolbar color="surface-variant" density="compact">
                  <v-toolbar-title class="text-subtitle-1 font-weight-bold">
                    3. Local Node Agent
                  </v-toolbar-title>
                </v-toolbar>
                <v-card-text>
                  <p class="mb-4">
                    Deploy this lightweight agent to target servers that cannot
                    be reached via SNMP or WinRM.
                  </p>
                  <div class="bg-grey-darken-4 pa-3 rounded font-monospace">
                    <div class="text-grey-lighten-1">
                      # Install dependencies
                    </div>
                    <div class="text-white">npm install</div>
                    <div class="text-grey-lighten-1 mt-2">
                      # Start the service
                    </div>
                    <div class="text-white">npm start</div>
                  </div>
                </v-card-text>
              </v-card>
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
