<script setup lang="ts">
import { ref } from "vue";
import axios from "@utils/axios";

const isDownloading = ref(false);

const downloadAgent = async () => {
  if (isDownloading.value) return;

  try {
    isDownloading.value = true;
    const response = (await axios.get("/agent-download", {
      responseType: "blob",
    })) as unknown as Blob;

    // Since the axios interceptor returns response.data, and responseType is blob,
    // response here IS the blob.
    const url = window.URL.createObjectURL(new Blob([response]));
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "monitoring-node-agent.zip");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error("Failed to download agent:", error);
  } finally {
    isDownloading.value = false;
  }
};

const copyCommand = (command: string) => {
  navigator.clipboard.writeText(command);
  // Optional: show a small toast or visual feedback here
};
</script>

<template>
  <div class="agent-guide-container">
    <div class="d-flex align-center justify-space-between mb-8">
      <div class="d-flex align-center">
        <v-avatar
          color="primary"
          variant="tonal"
          rounded="lg"
          size="56"
          class="mr-4"
        >
          <v-icon size="36">mdi-robot-industrial-outline</v-icon>
        </v-avatar>
        <div>
          <h1 class="text-h4 font-weight-bold mb-1 letter-spacing-tight">
            Local Node Agent Guide
          </h1>
          <div class="text-subtitle-1 text-medium-emphasis">
            Deploy the high-performance AI-ready monitoring agent
          </div>
        </div>
      </div>
      <v-btn
        color="primary"
        prepend-icon="mdi-download"
        size="large"
        rounded="xl"
        @click="downloadAgent"
        :loading="isDownloading"
        :disabled="isDownloading"
        elevation="8"
        class="text-none px-8"
      >
        Download Agent
      </v-btn>
    </div>

    <!-- AI INTEGRATION HIGHLIGHT -->
    <v-card
      class="premium-card mb-8 rounded-xl overflow-hidden"
      variant="flat"
      elevation="0"
    >
      <div class="neural-pulse-line pulse-primary opacity-40"></div>
      <v-card-text class="pa-8">
        <v-row align="center">
          <v-col cols="12" md="7">
            <div class="d-flex align-center mb-4">
              <v-chip
                color="primary"
                size="small"
                variant="flat"
                class="font-weight-black mr-3 text-uppercase"
                >AI-Powered</v-chip
              >
              <h2 class="text-h5 font-weight-black">Next-Gen Intelligence</h2>
            </div>
            <p class="text-body-1 text-medium-emphasis mb-6">
              Unlike traditional monitoring, this agent is specifically designed
              to feed the <strong>Neural Insights Engine</strong>. It collects
              high-resolution telemetry data including hardware context and
              network signatures, enabling:
            </p>
            <v-row dense>
              <v-col cols="12" sm="6">
                <div class="d-flex align-center mb-3">
                  <v-icon color="success" class="mr-2"
                    >mdi-check-decagram-outline</v-icon
                  >
                  <span class="text-body-2 font-weight-bold"
                    >Longevity Forecasts</span
                  >
                </div>
                <div class="d-flex align-center">
                  <span class="text-body-2 font-weight-bold"
                    >Anomaly Detection</span
                  >
                </div>
                <div class="d-flex align-center">
                  <v-icon color="success" class="mr-2"
                    >mdi-check-decagram-outline</v-icon
                  >
                  <span class="text-body-2 font-weight-bold"
                    >Forensic Telemetry</span
                  >
                </div>
              </v-col>
              <v-col cols="12" sm="6">
                <div class="d-flex align-center mb-3">
                  <v-icon color="success" class="mr-2"
                    >mdi-check-decagram-outline</v-icon
                  >
                  <span class="text-body-2 font-weight-bold"
                    >Trend Isolation</span
                  >
                </div>
                <div class="d-flex align-center">
                  <v-icon color="success" class="mr-2"
                    >mdi-check-decagram-outline</v-icon
                  >
                  <span class="text-body-2 font-weight-bold"
                    >Capacity Planning</span
                  >
                </div>
              </v-col>
            </v-row>
          </v-col>
          <v-col cols="12" md="5" class="text-center d-none d-md-block">
            <v-icon size="160" color="primary" class="opacity-20"
              >mdi-brain</v-icon
            >
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-row>
      <v-col cols="12" md="8">
        <v-card class="glass-card mb-6" rounded="xl" elevation="0">
          <v-card-text class="pa-8">
            <h2 class="text-h6 font-weight-bold mb-6 d-flex align-center">
              <v-icon color="primary" class="mr-3"
                >mdi-rocket-launch-outline</v-icon
              >
              Installation Blueprint
            </h2>

            <v-timeline density="compact" align="start" truncate-line="both">
              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold text-body-1">
                  1. Deploy Assets
                </div>
                <div class="text-body-2 text-medium-emphasis mb-3">
                  Download and extract <code>agent-service.zip</code> to a
                  secure system directory (e.g., <code>/opt/monitoring</code> or
                  <code>C:\Program Files\Monitoring</code>).
                </div>
              </v-timeline-item>

              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold text-body-1">
                  2. Node.js Environment
                </div>
                <div class="text-body-2 text-medium-emphasis mb-3">
                  Ensure <strong>Node.js v18.0.0+</strong> is active.
                  <a
                    href="https://nodejs.org/"
                    target="_blank"
                    class="text-primary text-decoration-none font-weight-bold"
                    >Official Runtime
                    <v-icon size="14">mdi-open-in-new</v-icon></a
                  >
                </div>
              </v-timeline-item>

              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold text-body-1">
                  3. Initialize Runtime
                </div>
                <div class="text-body-2 text-medium-emphasis mb-3">
                  Resolve core dependencies and build metadata:
                </div>
                <v-card
                  variant="flat"
                  class="bg-surface-variant rounded-xl mb-4"
                >
                  <div class="d-flex align-center pa-4">
                    <code class="text-body-2 flex-grow-1">npm install</code>
                    <v-btn
                      icon="mdi-content-copy"
                      size="small"
                      variant="tonal"
                      color="primary"
                      @click="copyCommand('npm install')"
                    ></v-btn>
                  </div>
                </v-card>
              </v-timeline-item>

              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold text-body-1">
                  4. Security Configuration
                </div>
                <div class="text-body-2 text-medium-emphasis mb-4">
                  Configure the <code>.env</code> file with your unique cluster
                  credentials:
                </div>

                <v-card
                  variant="flat"
                  class="rounded-xl mb-5 bg-grey-darken-4 overflow-hidden border border-white-opacity-10"
                >
                  <div
                    class="d-flex align-center pa-3 bg-black-opacity-50 justify-space-between"
                  >
                    <div class="d-flex align-center">
                      <v-icon size="16" color="grey-lighten-1" class="mr-2"
                        >mdi-file-edit-outline</v-icon
                      >
                      <span
                        class="text-caption text-grey-lighten-1 font-weight-bold"
                        >.env</span
                      >
                    </div>
                    <v-btn
                      icon="mdi-content-copy"
                      size="x-small"
                      variant="text"
                      color="white"
                      @click="
                        copyCommand(
                          'PORT=3001\nAUTH_TOKEN=your_secure_token_here',
                        )
                      "
                    ></v-btn>
                  </div>
                  <pre
                    class="pa-5 text-white text-body-2 overflow-x-auto"
                  ><code class="line-height-lg"># Communication Port
PORT=3001

# Neural Cluster Security Token
# Verify this matches the Dashboard settings
AUTH_TOKEN=your_secure_token_here</code></pre>
                </v-card>

                <v-alert
                  variant="tonal"
                  color="info"
                  rounded="lg"
                  class="mb-4 text-caption"
                >
                  <template v-slot:prepend>
                    <v-icon size="20">mdi-information-outline</v-icon>
                  </template>
                  The <code>AUTH_TOKEN</code> is required for the AI model to
                  reliably trust the source data for its predictions.
                </v-alert>
              </v-timeline-item>

              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold text-body-1">
                  5. Active Monitoring
                </div>
                <div class="text-body-2 text-medium-emphasis mb-3">
                  Initiate the monitoring pulse:
                </div>
                <v-card
                  variant="flat"
                  class="bg-surface-variant rounded-xl mb-2"
                >
                  <div class="d-flex align-center pa-4">
                    <code class="text-body-2 flex-grow-1">npm start</code>
                    <v-btn
                      icon="mdi-content-copy"
                      size="small"
                      variant="tonal"
                      color="primary"
                      @click="copyCommand('npm start')"
                    ></v-btn>
                  </div>
                </v-card>
              </v-timeline-item>
            </v-timeline>
          </v-card-text>
        </v-card>

        <v-card class="glass-card mb-6" rounded="xl" elevation="0">
          <v-card-text class="pa-8">
            <h2 class="text-h6 font-weight-bold mb-6 d-flex align-center">
              <v-icon color="primary" class="mr-3">mdi-server-network</v-icon>
              Deployment Strategies
            </h2>
            <div class="text-body-2 text-medium-emphasis mb-6">
              For enterprise environments, it is imperative to run the agent as
              a managed background service.
            </div>

            <v-expansion-panels
              variant="accordion"
              class="rounded-xl overflow-hidden border"
            >
              <v-expansion-panel elevation="0" class="bg-transparent border-b">
                <v-expansion-panel-title class="font-weight-bold py-4">
                  <v-icon color="success" class="mr-3">mdi-infinity</v-icon>
                  Using PM2 (Native Lifecycle Management)
                </v-expansion-panel-title>
                <v-expansion-panel-text class="pa-4">
                  <p class="text-body-2 mb-4">
                    PM2 provides automatic restarts on crash and persistence
                    across system reboots.
                  </p>
                  <v-card
                    variant="flat"
                    class="bg-surface-variant rounded-xl pa-2"
                  >
                    <div class="pa-2">
                      <div class="d-flex align-center mb-1">
                        <code class="text-body-2 flex-grow-1"
                          >npm install -g pm2</code
                        >
                        <v-btn
                          icon="mdi-content-copy"
                          size="x-small"
                          variant="text"
                          @click="copyCommand('npm install -g pm2')"
                        ></v-btn>
                      </div>
                      <div class="d-flex align-center mb-1">
                        <code class="text-body-2 flex-grow-1"
                          >pm2 start src/index.js --name "agent"</code
                        >
                        <v-btn
                          icon="mdi-content-copy"
                          size="x-small"
                          variant="text"
                          @click="
                            copyCommand('pm2 start src/index.js --name agent')
                          "
                        ></v-btn>
                      </div>
                      <div class="d-flex align-center">
                        <code class="text-body-2 flex-grow-1"
                          >pm2 save && pm2 startup</code
                        >
                        <v-btn
                          icon="mdi-content-copy"
                          size="x-small"
                          variant="text"
                          @click="copyCommand('pm2 save && pm2 startup')"
                        ></v-btn>
                      </div>
                    </div>
                  </v-card>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel elevation="0" class="bg-transparent border-b">
                <v-expansion-panel-title class="font-weight-bold py-4">
                  <v-icon color="info" class="mr-3">mdi-linux</v-icon>
                  Systemd Integration (Linux)
                </v-expansion-panel-title>
                <v-expansion-panel-text class="pa-4">
                  <p class="text-body-2 mb-3">
                    Deploy as a native Linux service for **Zero-Downtime Updates** at
                    <code>/etc/systemd/system/monitoring-agent.service</code>:
                  </p>
                  <v-card
                    variant="flat"
                    class="bg-surface-variant rounded-xl mb-4"
                  >
                    <pre class="pa-4 text-caption overflow-x-auto">
[Unit]
Description=Monitoring AI Agent
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/monitoring-agent
ExecStart=/usr/bin/node src/index.js
Restart=always

[Install]
WantedBy=multi-user.target</pre
                    >
                  </v-card>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel elevation="0" class="bg-transparent">
                <v-expansion-panel-title class="font-weight-bold py-4">
                  <v-icon color="primary" class="mr-3"
                    >mdi-microsoft-windows</v-icon
                  >
                  Windows Service Control
                </v-expansion-panel-title>
                <v-expansion-panel-text class="pa-4">
                  <p class="text-body-2 mb-4">
                    Use
                    <a
                      href="https://nssm.cc/"
                      target="_blank"
                      class="text-primary text-decoration-none font-weight-bold"
                      >NSSM <v-icon size="14">mdi-open-in-new</v-icon></a
                    >
                    for deep Windows integration:
                  </p>
                  <v-card
                    variant="flat"
                    class="bg-surface-variant rounded-xl mb-3"
                  >
                    <div class="pa-4">
                      <div class="d-flex align-center mb-1">
                        <code class="text-body-2 flex-grow-1"
                          >nssm install monitoring-agent</code
                        >
                        <v-btn
                          icon="mdi-content-copy"
                          size="x-small"
                          variant="text"
                          @click="copyCommand('nssm install monitoring-agent')"
                        ></v-btn>
                      </div>
                      <div class="text-caption text-medium-emphasis mt-2">
                        Configure Path to <code>node.exe</code> and Arguments to
                        <code>src/index.js</code>
                      </div>
                    </div>
                  </v-card>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel elevation="0" class="bg-transparent border-t">
                <v-expansion-panel-title class="font-weight-bold py-4">
                  <v-icon color="warning" class="mr-3">mdi-refresh-circle</v-icon>
                  Automated Update Cycle
                </v-expansion-panel-title>
                <v-expansion-panel-text class="pa-4">
                  <div class="text-body-2 mb-4">
                    The Agent supports remote updates through a hardened 3-phase automated lifecycle:
                  </div>
                  <v-timeline density="compact" align="start" class="mb-2">
                    <v-timeline-item dot-color="primary" size="x-small">
                      <div class="text-caption font-weight-bold">1. Multi-part Reception</div>
                      <div class="text-[10px]">Dashboard pushes an <code>update.zip</code>. The Agent's <code>multer</code> service buffers the file in a <code>temp/</code> quarantine.</div>
                    </v-timeline-item>
                    <v-timeline-item dot-color="primary" size="x-small">
                      <div class="text-caption font-weight-bold">2. Atomic Extraction</div>
                      <div class="text-[10px]">Using <code>adm-zip</code>, the agent extracts all assets recursively into <code>process.cwd()</code>, overwriting the runtime.</div>
                    </v-timeline-item>
                    <v-timeline-item dot-color="primary" size="x-small">
                      <div class="text-caption font-weight-bold">3. Service Rotation</div>
                      <div class="text-[10px]">The external manager (Systemd/PM2) restores the service, which then unlinks the zip and resumes monitoring.</div>
                    </v-timeline-item>
                  </v-timeline>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="4">
        <!-- METRIC INTELLIGENCE -->
        <v-card class="glass-card mb-6" rounded="xl" elevation="0">
          <v-card-text class="pa-6">
            <div class="d-flex align-center mb-4">
              <v-avatar
                color="primary"
                variant="tonal"
                rounded="lg"
                size="32"
                class="mr-3"
              >
                <v-icon size="20">mdi-chart-scatter-plot</v-icon>
              </v-avatar>
              <h3 class="text-subtitle-1 font-weight-bold">Metric Coverage</h3>
            </div>
            <div class="text-caption text-medium-emphasis mb-4">
              Each pulse includes complex telemetry required for AI modeling:
            </div>

            <div class="metric-item d-flex align-center mb-3">
              <v-icon size="18" color="primary" class="mr-3"
                >mdi-cpu-64-bit</v-icon
              >
              <div class="flex-grow-1">
                <div class="text-body-2 font-weight-bold">Hardware Context</div>
                <div class="text-[10px] opacity-60">
                  CPU Architecture & Core Mapping
                </div>
              </div>
            </div>

            <div class="metric-item d-flex align-center mb-3">
              <v-icon size="18" color="primary" class="mr-3">mdi-memory</v-icon>
              <div class="flex-grow-1">
                <div class="text-body-2 font-weight-bold">Memory Health</div>
                <div class="text-[10px] opacity-60">
                  RSS, Cache, and Swap pressure
                </div>
              </div>
            </div>

            <div class="metric-item d-flex align-center mb-3">
              <v-icon size="18" color="primary" class="mr-3">mdi-lan</v-icon>
              <div class="flex-grow-1">
                <div class="text-body-2 font-weight-bold">Network Core</div>
                <div class="text-[10px] opacity-60">
                  Throughput & Active Socket Matrix
                </div>
              </div>
            </div>

            <div class="metric-item d-flex align-center">
              <v-icon size="18" color="primary" class="mr-3"
                >mdi-list-status</v-icon
              >
              <div class="flex-grow-1">
                <div class="text-body-2 font-weight-bold">Process Matrix</div>
                <div class="text-[10px] opacity-60">
                  PID Forensic Telemetry & Resource Map
                </div>
              </div>
            </div>
          </v-card-text>
        </v-card>

        <v-card
          class="premium-card mb-6 rounded-xl"
          rounded="xl"
          elevation="0"
          color="primary"
          variant="tonal"
        >
          <v-card-text class="pa-6">
            <div class="d-flex align-center mb-4">
              <v-icon size="32" class="mr-3">mdi-shield-crown-outline</v-icon>
              <h3 class="text-h6 font-weight-bold">Enterprise Guard</h3>
            </div>
            <p class="text-body-2 mb-4">
              The agent uses a secure read-only collection mechanism for minimum
              impact on system performance.
            </p>
            <ul
              class="text-caption font-weight-bold opacity-80 list-style-none pa-0"
            >
              <li class="mb-2">
                <v-icon size="14" class="mr-1">mdi-circle-medium</v-icon>
                High-Entropy Auth Tokens
              </li>
              <li class="mb-2">
                <v-icon size="14" class="mr-1">mdi-circle-medium</v-icon>
                Isolated Network Ports
              </li>
              <li>
                <v-icon size="14" class="mr-1">mdi-circle-medium</v-icon>
                HTTPS Metric Transmission
              </li>
            </ul>
          </v-card-text>
        </v-card>

        <v-card class="glass-card" rounded="xl" elevation="0">
          <v-card-text class="pa-6">
            <h3
              class="text-subtitle-1 font-weight-bold mb-4 d-flex align-center"
            >
              <v-icon size="20" class="mr-2" color="warning"
                >mdi-auto-fix</v-icon
              >
              Diagnostic Support
            </h3>
            <div class="text-body-2 text-medium-emphasis">
              <div class="diagnostic-case mb-4">
                <div class="font-weight-bold mb-1">Network Blockage?</div>
                <div class="text-caption">
                  Verify the configured <code>PORT</code> is open in your local
                  system firewall.
                </div>
              </div>
              <div class="diagnostic-case mb-4">
                <div class="font-weight-bold mb-1">AI Data Gap?</div>
                <div class="text-caption">
                  Ensure the agent is consistently running for at least 24 hours
                  for accurate training.
                </div>
              </div>
              <div class="diagnostic-case">
                <div class="font-weight-bold mb-1">Update Interruption?</div>
                <div class="text-caption">
                  Systemd ensures the agent resumes automatically if an update
                  restart or OS reboot occurs during deployment.
                </div>
              </div>
            </div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.agent-guide-container {
  max-width: 1200px;
  margin: 0 auto;
}

.letter-spacing-tight {
  letter-spacing: -0.8px !important;
}

.glass-card {
  background: rgba(var(--v-theme-surface), 0.6) !important;
  backdrop-filter: blur(20px) saturate(180%) !important;
  -webkit-backdrop-filter: blur(20px) saturate(180%) !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08) !important;
}

.premium-card {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0.05) 0%,
    rgba(var(--v-theme-surface), 0.9) 100%
  ) !important;
  backdrop-filter: blur(30px) saturate(200%);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
  position: relative;
}

.neural-pulse-line {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, currentColor, transparent);
  animation: pulseMove 4s infinite linear;
}

@keyframes pulseMove {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

.line-height-lg {
  line-height: 1.6;
}

.list-style-none {
  list-style: none;
}

.diagnostic-case {
  border-left: 2px solid rgba(var(--v-theme-warning), 0.3);
  padding-left: 12px;
}
</style>
