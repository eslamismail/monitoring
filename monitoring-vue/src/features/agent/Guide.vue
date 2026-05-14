<script setup lang="ts">
import { ref } from "vue";
import { useSettingsStore } from "@stores/settings";
import axios from "@utils/axios";
import PageHeader from "@common/PageHeader.vue";

const settingsStore = useSettingsStore();
const isDownloading = ref(false);
const copiedKey = ref<string | null>(null);

const downloadAgent = async () => {
  if (isDownloading.value) return;
  isDownloading.value = true;
  try {
    const response = (await axios.get("/agent-download", {
      responseType: "blob",
    })) as unknown as Blob;
    const url = window.URL.createObjectURL(new Blob([response]));
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "monitorapp-collector.zip");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } finally {
    isDownloading.value = false;
  }
};

const copy = (text: string, key: string) => {
  navigator.clipboard.writeText(text);
  copiedKey.value = key;
  setTimeout(() => (copiedKey.value = null), 1800);
};

const token = crypto.randomUUID().replace(/-/g, "").toUpperCase();
const envScript = `PORT=3001
AUTH_TOKEN=${token}
`;

const pm2Script = `npm install -g pm2
pm2 start src/index.js --name monitorapp-collector
pm2 save
pm2 startup`;

const systemdScript = `[Unit]
Description=${settingsStore.appName} Node Agent
After=network.target

[Service]
Type=simple
User=pulseagent
WorkingDirectory=/opt/monitorapp-collector
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=5
EnvironmentFile=/opt/monitorapp-collector/.env
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target`;

const systemdStartScript = `systemctl daemon-reload
systemctl enable monitorapp-collector
systemctl start monitorapp-collector`;

const nssmScript = `nssm install monitorapp-collector
nssm set monitorapp-collector Application "C:\\Program Files\\nodejs\\node.exe"
nssm set monitorapp-collector AppParameters "C:\\monitorapp-collector\\src\\index.js"
nssm set monitorapp-collector AppDirectory "C:\\monitorapp-collector"
nssm start monitorapp-collector`;

const troubleshootingSteps = [
  {
    problem: `Device shows Offline in ${settingsStore.appName}`,
    cause: "Agent not running, wrong IP, or firewall blocking the port.",
    fix: `Run curl http://{agent-ip}:{PORT}/health from the ${settingsStore.appName} server. If it fails, check the agent process and firewall rules.`,
  },
  {
    problem: "401 Unauthorized errors in backend logs",
    cause:
      "AUTH_TOKEN mismatch between .env and the device's Agent Token field.",
    fix: "Re-check both values. They are case-sensitive and must be identical.",
  },
  {
    problem: "Agent crashes on startup",
    cause: "Missing .env file or wrong Node.js version.",
    fix: "Confirm .env exists and run node --version to verify >= 18.",
  },
  {
    problem: 'AI Insights shows "Insufficient Data"',
    cause: "Fewer than 5 polling cycles have completed.",
    fix: "Ensure the agent has been running continuously. Wait for at least 5 metric records — visible in Metrics History.",
  },
  {
    problem: "Remote update fails silently",
    cause: "Agent running with npm start instead of PM2/systemd.",
    fix: "After update extraction the agent exits. Without a service manager it will not restart.",
  },
];
</script>

<template>
  <div>
    <!-- ── Header ─────────────────────────────────────────────── -->
    <PageHeader
      title="Node Agent Guide"
      subtitle="Install, configure, and run the monitoring agent on any host."
    >
      <template #actions>
        <v-btn
          color="primary"
          prepend-icon="mdi-download-outline"
          :loading="isDownloading"
          :disabled="isDownloading"
          @click="downloadAgent"
        >
          Download Agent
        </v-btn>
      </template>
    </PageHeader>

    <!-- ── What the agent collects ───────────────────────────── -->
    <v-row class="mt-6 mb-2">
      <v-col
        v-for="m in [
          {
            icon: 'mdi-cpu-64-bit',
            color: 'primary',
            title: 'CPU',
            desc: 'Per-core usage % + aggregate, model name, core count, clock speed',
          },
          {
            icon: 'mdi-memory',
            color: 'secondary',
            title: 'Memory',
            desc: 'Physical RAM used/total, swap pressure, RSS breakdown',
          },
          {
            icon: 'mdi-harddisk',
            color: 'success',
            title: 'Disk',
            desc: 'Per-mount-point used/total bytes, filesystem type',
          },
          {
            icon: 'mdi-lan',
            color: 'info',
            title: 'Network',
            desc: 'Per-interface TX/RX bytes/s, error counters, operational status',
          },
          {
            icon: 'mdi-format-list-bulleted',
            color: 'warning',
            title: 'Processes',
            desc: 'Full running process list: PID, name, CPU%, RAM%',
          },
          {
            icon: 'mdi-information-outline',
            color: 'error',
            title: 'System',
            desc: 'OS name, version, architecture, uptime in seconds',
          },
        ]"
        :key="m.title"
        cols="12"
        sm="6"
        md="4"
        lg="2"
      >
        <div class="border rounded-xl pa-4 h-100 text-center">
          <v-icon :color="m.color" size="24" class="mb-2">{{ m.icon }}</v-icon>
          <div class="text-subtitle-2 font-weight-bold mb-1">{{ m.title }}</div>
          <div
            class="text-caption text-medium-emphasis"
            style="font-size: 0.72rem; line-height: 1.4"
          >
            {{ m.desc }}
          </div>
        </div>
      </v-col>
    </v-row>

    <v-row class="mt-4">
      <!-- ── Left: Installation ────────────────────────────────── -->
      <v-col cols="12" md="8">
        <!-- Installation steps -->
        <v-card rounded="xl" elevation="0" border class="mb-5">
          <v-card-title class="pa-5 pb-3 d-flex align-center ga-2">
            <v-icon color="primary" size="20">mdi-rocket-launch-outline</v-icon>
            Installation
          </v-card-title>
          <v-divider />
          <v-card-text class="pa-5">
            <v-timeline density="compact" align="start" truncate-line="both">
              <!-- Step 1 -->
              <v-timeline-item dot-color="primary" size="small">
                <div class="text-subtitle-2 font-weight-bold mb-1">
                  1. Extract the archive
                </div>
                <p class="text-body-2 text-medium-emphasis mb-2">
                  Unzip <code>monitorapp-collector.zip</code> to a permanent
                  directory on the target host.
                </p>
                <div
                  class="d-flex flex-wrap ga-2 text-caption text-medium-emphasis"
                >
                  <v-chip
                    size="x-small"
                    variant="outlined"
                    prepend-icon="mdi-linux"
                    >Linux:
                    <code class="ml-1">/opt/monitorapp-collector</code></v-chip
                  >
                  <v-chip
                    size="x-small"
                    variant="outlined"
                    prepend-icon="mdi-microsoft-windows"
                    >Windows:
                    <code class="ml-1">C:\monitorapp-collector</code></v-chip
                  >
                </div>
              </v-timeline-item>

              <!-- Step 2 -->
              <v-timeline-item dot-color="primary" size="small">
                <div class="text-subtitle-2 font-weight-bold mb-1">
                  2. Verify Node.js ≥ 18
                </div>
                <p class="text-body-2 text-medium-emphasis mb-2">
                  The agent requires Node.js 18 LTS or later. Check the
                  installed version:
                </p>
                <div
                  class="code-block d-flex align-center justify-space-between rounded-lg pa-3 mb-1"
                >
                  <code class="text-body-2">node --version</code>
                  <v-btn
                    :icon="
                      copiedKey === 'node-v' ? 'mdi-check' : 'mdi-content-copy'
                    "
                    :color="copiedKey === 'node-v' ? 'success' : ''"
                    size="x-small"
                    variant="text"
                    @click="copy('node --version', 'node-v')"
                  />
                </div>
              </v-timeline-item>

              <!-- Step 3 -->
              <v-timeline-item dot-color="primary" size="small">
                <div class="text-subtitle-2 font-weight-bold mb-1">
                  3. Install dependencies
                </div>
                <p class="text-body-2 text-medium-emphasis mb-2">
                  Run inside the extracted agent directory:
                </p>
                <div
                  class="code-block d-flex align-center justify-space-between rounded-lg pa-3"
                >
                  <code class="text-body-2">npm install</code>
                  <v-btn
                    :icon="
                      copiedKey === 'npm-i' ? 'mdi-check' : 'mdi-content-copy'
                    "
                    :color="copiedKey === 'npm-i' ? 'success' : ''"
                    size="x-small"
                    variant="text"
                    @click="copy('npm install', 'npm-i')"
                  />
                </div>
              </v-timeline-item>

              <!-- Step 4 -->
              <v-timeline-item dot-color="primary" size="small">
                <div class="text-subtitle-2 font-weight-bold mb-1">
                  4. Configure <code>.env</code>
                </div>
                <p class="text-body-2 text-medium-emphasis mb-3">
                  Copy <code>.env.example</code> to <code>.env</code> and fill
                  in the values:
                </p>
                <div class="code-block rounded-lg mb-3 overflow-hidden">
                  <div
                    class="code-block__header d-flex align-center justify-space-between px-4 py-2"
                  >
                    <div class="d-flex align-center ga-2">
                      <v-icon size="14" color="medium-emphasis"
                        >mdi-file-cog-outline</v-icon
                      >
                      <span class="text-caption font-weight-medium">.env</span>
                    </div>
                    <v-btn
                      :icon="
                        copiedKey === 'env' ? 'mdi-check' : 'mdi-content-copy'
                      "
                      :color="copiedKey === 'env' ? 'success' : ''"
                      size="x-small"
                      variant="text"
                      @click="copy(envScript, 'env')"
                    />
                  </div>
                  <pre
                    class="pa-4 text-caption ma-0 overflow-x-auto"
                  ><span class="code-comment"># Port the agent HTTP server listens on</span>
PORT=3001

<span class="code-comment"># Must match the token set in MonitorApp when adding this device</span>
AUTH_TOKEN={{token}}
</pre>
                </div>
                <v-alert
                  type="warning"
                  variant="tonal"
                  density="compact"
                  rounded="lg"
                >
                  The <strong>AUTH_TOKEN</strong> must exactly match the token
                  you enter in the <em>Agent Token</em> field when adding the
                  device in {{ settingsStore.appName }}. Mismatched tokens return
                  <code>401 Unauthorized</code>.
                </v-alert>
              </v-timeline-item>

              <!-- Step 5 -->
              <v-timeline-item dot-color="success" size="small">
                <div class="text-subtitle-2 font-weight-bold mb-1">
                  5. Start the agent
                </div>
                <p class="text-body-2 text-medium-emphasis mb-2">
                  For a quick test run (foreground):
                </p>
                <div
                  class="code-block d-flex align-center justify-space-between rounded-lg pa-3 mb-3"
                >
                  <code class="text-body-2">npm start</code>
                  <v-btn
                    :icon="
                      copiedKey === 'start' ? 'mdi-check' : 'mdi-content-copy'
                    "
                    :color="copiedKey === 'start' ? 'success' : ''"
                    size="x-small"
                    variant="text"
                    @click="copy('npm start', 'start')"
                  />
                </div>
                <p class="text-body-2 text-medium-emphasis mb-0">
                  The agent binds to <code>0.0.0.0:PORT</code> and is
                  immediately reachable. For persistent background operation see
                  the <strong>Deployment</strong> section below.
                </p>
              </v-timeline-item>
            </v-timeline>
          </v-card-text>
        </v-card>

        <!-- Deployment strategies -->
        <v-card rounded="xl" elevation="0" border class="mb-5">
          <v-card-title class="pa-5 pb-3 d-flex align-center ga-2">
            <v-icon color="primary" size="20">mdi-server-network</v-icon>
            Deployment Strategies
          </v-card-title>
          <v-divider />
          <v-card-text class="pa-5 pt-4">
            <p class="text-body-2 text-medium-emphasis mb-4">
              Run the agent as a managed background service so it survives
              terminal disconnections and system reboots. Choose the method that
              suits your OS and tooling.
            </p>

            <v-expansion-panels
              variant="accordion"
              class="border rounded-xl"
              elevation="0"
            >
              <!-- PM2 -->
              <v-expansion-panel elevation="0">
                <v-expansion-panel-title class="py-3">
                  <div class="d-flex align-center ga-3">
                    <v-icon color="success" size="18">mdi-infinity</v-icon>
                    <span class="text-subtitle-2 font-weight-bold">PM2</span>
                    <v-chip size="x-small" color="success" variant="tonal"
                      >Recommended</v-chip
                    >
                  </div>
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 text-medium-emphasis mb-4">
                    PM2 restarts the agent automatically on crash and can
                    persist the process list across system reboots with a single
                    command.
                  </p>
                  <div class="code-block rounded-lg mb-3">
                    <div
                      class="code-block__header d-flex align-center justify-space-between px-4 py-2"
                    >
                      <span class="text-caption font-weight-medium">bash</span>
                      <v-btn
                        :icon="
                          copiedKey === 'pm2' ? 'mdi-check' : 'mdi-content-copy'
                        "
                        :color="copiedKey === 'pm2' ? 'success' : ''"
                        size="x-small"
                        variant="text"
                        @click="copy(pm2Script, 'pm2')"
                      />
                    </div>
                    <pre
                      class="pa-4 text-caption ma-0 overflow-x-auto"
                    ><span class="code-comment"># Install PM2 globally (once per machine)</span>
npm install -g pm2

<span class="code-comment"># Start the agent under PM2</span>
pm2 start src/index.js --name monitorapp-collector

<span class="code-comment"># Persist process list across reboots</span>
pm2 save
pm2 startup</pre>
                  </div>
                  <div
                    class="d-flex flex-wrap ga-2 text-caption text-medium-emphasis"
                  >
                    <span><code>pm2 status</code> — view agent status</span>
                    <v-divider vertical class="mx-1" />
                    <span
                      ><code>pm2 logs monitorapp-collector</code> — tail live
                      logs</span
                    >
                    <v-divider vertical class="mx-1" />
                    <span
                      ><code>pm2 restart monitorapp-collector</code> —
                      restart</span
                    >
                  </div>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <!-- systemd -->
              <v-expansion-panel elevation="0">
                <v-expansion-panel-title class="py-3">
                  <div class="d-flex align-center ga-3">
                    <v-icon color="info" size="18">mdi-linux</v-icon>
                    <span class="text-subtitle-2 font-weight-bold"
                      >systemd</span
                    >
                    <v-chip size="x-small" color="info" variant="tonal"
                      >Linux</v-chip
                    >
                  </div>
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 text-medium-emphasis mb-3">
                    Create a unit file at
                    <code>/etc/systemd/system/monitorapp-collector.service</code
                    >:
                  </p>
                  <div class="code-block rounded-lg mb-3 overflow-hidden">
                    <div
                      class="code-block__header d-flex align-center justify-space-between px-4 py-2"
                    >
                      <span class="text-caption font-weight-medium"
                        >monitorapp-collector.service</span
                      >
                      <v-btn
                        :icon="
                          copiedKey === 'systemd'
                            ? 'mdi-check'
                            : 'mdi-content-copy'
                        "
                        :color="copiedKey === 'systemd' ? 'success' : ''"
                        size="x-small"
                        variant="text"
                        @click="copy(systemdScript, 'systemd')"
                      />
                    </div>
                    <pre class="pa-4 text-caption ma-0 overflow-x-auto">
[Unit]
Description=MonitorApp Node Agent
After=network.target

[Service]
Type=simple
User=pulseagent
WorkingDirectory=/opt/monitorapp-collector
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=5
EnvironmentFile=/opt/monitorapp-collector/.env
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target</pre
                    >
                  </div>
                  <div class="code-block rounded-lg mb-2">
                    <div
                      class="code-block__header d-flex align-center justify-space-between px-4 py-2"
                    >
                      <span class="text-caption font-weight-medium"
                        >Enable &amp; start</span
                      >
                      <v-btn
                        :icon="
                          copiedKey === 'systemd-start'
                            ? 'mdi-check'
                            : 'mdi-content-copy'
                        "
                        :color="copiedKey === 'systemd-start' ? 'success' : ''"
                        size="x-small"
                        variant="text"
                        @click="copy(systemdStartScript, 'systemd-start')"
                      />
                    </div>
                    <pre class="pa-4 text-caption ma-0">
systemctl daemon-reload
systemctl enable monitorapp-collector
systemctl start monitorapp-collector</pre
                    >
                  </div>
                  <p class="text-caption text-medium-emphasis mt-2 mb-0">
                    View logs:
                    <code>journalctl -u monitorapp-collector -f</code>
                  </p>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <!-- Windows NSSM -->
              <v-expansion-panel elevation="0">
                <v-expansion-panel-title class="py-3">
                  <div class="d-flex align-center ga-3">
                    <v-icon color="primary" size="18"
                      >mdi-microsoft-windows</v-icon
                    >
                    <span class="text-subtitle-2 font-weight-bold"
                      >Windows Service (NSSM)</span
                    >
                    <v-chip size="x-small" color="primary" variant="tonal"
                      >Windows</v-chip
                    >
                  </div>
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 text-medium-emphasis mb-3">
                    <strong>NSSM</strong> (Non-Sucking Service Manager) wraps
                    any executable as a Windows Service. Download from
                    <a
                      href="https://nssm.cc/"
                      target="_blank"
                      class="text-primary text-decoration-none font-weight-bold"
                    >
                      nssm.cc <v-icon size="12">mdi-open-in-new</v-icon> </a
                    >, then run from an Administrator prompt:
                  </p>
                  <div class="code-block rounded-lg mb-3 overflow-hidden">
                    <div
                      class="code-block__header d-flex align-center justify-space-between px-4 py-2"
                    >
                      <span class="text-caption font-weight-medium"
                        >PowerShell (Admin)</span
                      >
                      <v-btn
                        :icon="
                          copiedKey === 'nssm'
                            ? 'mdi-check'
                            : 'mdi-content-copy'
                        "
                        :color="copiedKey === 'nssm' ? 'success' : ''"
                        size="x-small"
                        variant="text"
                        @click="copy(nssmScript, 'nssm')"
                      />
                    </div>
                    <pre class="pa-4 text-caption ma-0 overflow-x-auto">
nssm install monitorapp-collector
nssm set monitorapp-collector Application "C:\Program Files\nodejs\node.exe"
nssm set monitorapp-collector AppParameters "C:\monitorapp-collector\src\index.js"
nssm set monitorapp-collector AppDirectory "C:\monitorapp-collector"
nssm start monitorapp-collector</pre
                    >
                  </div>
                  <p class="text-caption text-medium-emphasis mb-0">
                    The service appears in <code>services.msc</code> and
                    auto-starts with Windows.
                  </p>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <!-- Remote update -->
              <v-expansion-panel elevation="0">
                <v-expansion-panel-title class="py-3">
                  <div class="d-flex align-center ga-3">
                    <v-icon color="warning" size="18">mdi-update</v-icon>
                    <span class="text-subtitle-2 font-weight-bold"
                      >Remote Update</span
                    >
                    <v-chip size="x-small" color="warning" variant="tonal"
                      >Auto</v-chip
                    >
                  </div>
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 text-medium-emphasis mb-3">
                    MonitorApp can push agent updates remotely without manual
                    SSH access. The update cycle runs in three phases:
                  </p>
                  <v-timeline
                    density="compact"
                    align="start"
                    truncate-line="start"
                    class="mb-2"
                  >
                    <v-timeline-item dot-color="primary" size="x-small">
                      <div class="text-caption font-weight-bold">1. Upload</div>
                      <div class="text-caption text-medium-emphasis">
                        The backend sends a <code>update.zip</code> to the
                        agent's <code>POST /update</code> endpoint. The file is
                        buffered in a <code>temp/</code> quarantine directory.
                      </div>
                    </v-timeline-item>
                    <v-timeline-item dot-color="primary" size="x-small">
                      <div class="text-caption font-weight-bold">
                        2. Extraction
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        The agent extracts the ZIP over the working directory
                        using
                        <code>adm-zip</code>, replacing changed files
                        atomically.
                      </div>
                    </v-timeline-item>
                    <v-timeline-item dot-color="success" size="x-small">
                      <div class="text-caption font-weight-bold">
                        3. Restart
                      </div>
                      <div class="text-caption text-medium-emphasis">
                        The process exits. PM2 or systemd detects the exit and
                        restarts the agent automatically. The ZIP is removed on
                        startup.
                      </div>
                    </v-timeline-item>
                  </v-timeline>
                  <v-alert
                    type="info"
                    variant="tonal"
                    density="compact"
                    rounded="lg"
                    class="mt-2"
                  >
                    Remote update requires the agent to be running under PM2 or
                    systemd so the service manager handles the restart. Running
                    with <code>npm start</code> alone will not auto-resume after
                    the update exit.
                  </v-alert>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </v-card-text>
        </v-card>

        <!-- API Endpoints reference -->
        <v-card rounded="xl" elevation="0" border>
          <v-card-title class="pa-5 pb-3 d-flex align-center ga-2">
            <v-icon color="primary" size="20">mdi-api</v-icon>
            Agent API Endpoints
          </v-card-title>
          <v-divider />
          <v-card-text class="pa-0">
            <v-table density="compact">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Endpoint</th>
                  <th>Description</th>
                  <th>Auth Required</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="ep in [
                    {
                      method: 'GET',
                      path: '/metrics',
                      desc: 'Returns full snapshot: CPU, RAM, Disk, Network, Processes, OS info',
                      auth: true,
                    },
                    {
                      method: 'GET',
                      path: '/health',
                      desc: 'Lightweight liveness check — returns { status: ok }',
                      auth: false,
                    },
                    {
                      method: 'POST',
                      path: '/update',
                      desc: 'Accepts a multipart ZIP file to trigger a remote agent update',
                      auth: true,
                    },
                  ]"
                  :key="ep.path"
                >
                  <td>
                    <v-chip
                      size="x-small"
                      :color="ep.method === 'GET' ? 'success' : 'warning'"
                      variant="tonal"
                      >{{ ep.method }}</v-chip
                    >
                  </td>
                  <td>
                    <code>{{ ep.path }}</code>
                  </td>
                  <td class="text-caption text-medium-emphasis">
                    {{ ep.desc }}
                  </td>
                  <td>
                    <v-icon :color="ep.auth ? 'warning' : 'success'" size="16">
                      {{
                        ep.auth ? "mdi-lock-outline" : "mdi-lock-open-outline"
                      }}
                    </v-icon>
                  </td>
                </tr>
              </tbody>
            </v-table>
            <div class="pa-4 text-caption text-medium-emphasis border-t">
              All authenticated endpoints require the
              <code>Authorization: Bearer &lt;AUTH_TOKEN&gt;</code>
              header. The backend sets this automatically when polling — you
              never call the agent API manually.
            </div>
          </v-card-text>
        </v-card>
      </v-col>

      <!-- ── Right: Reference sidebar ──────────────────────────── -->
      <v-col cols="12" md="4">
        <!-- Environment variables reference -->
        <v-card rounded="xl" elevation="0" border class="mb-5">
          <v-card-title
            class="pa-5 pb-3 d-flex align-center ga-2"
            style="font-size: 0.9rem"
          >
            <v-icon color="primary" size="18">mdi-file-cog-outline</v-icon>
            .env Reference
          </v-card-title>
          <v-divider />
          <v-list density="compact" class="pa-2">
            <v-list-item
              v-for="v in [
                {
                  key: 'PORT',
                  default: '3001',
                  req: true,
                  desc: 'TCP port the agent HTTP server listens on.',
                },
                {
                  key: 'AUTH_TOKEN',
                  default: '—',
                  req: true,
                  desc: 'Shared secret. Must match the token in MonitorApp device settings.',
                },
                {
                  key: 'AGENT_USE_HTTPS',
                  default: 'false',
                  req: false,
                  desc: 'Enable TLS. Requires SSL_CERT_PATH and SSL_KEY_PATH.',
                },
                {
                  key: 'SSL_CERT_PATH',
                  default: '—',
                  req: false,
                  desc: 'Path to PEM certificate file (HTTPS only).',
                },
                {
                  key: 'SSL_KEY_PATH',
                  default: '—',
                  req: false,
                  desc: 'Path to PEM private key file (HTTPS only).',
                },
              ]"
              :key="v.key"
              class="rounded-lg mb-1 px-3 py-2"
              style="min-height: auto"
            >
              <div class="d-flex align-center justify-space-between mb-1">
                <code style="font-size: 0.78rem">{{ v.key }}</code>
                <div class="d-flex align-center ga-1">
                  <v-chip
                    v-if="v.req"
                    size="x-small"
                    color="error"
                    variant="tonal"
                    >required</v-chip
                  >
                  <v-chip v-else size="x-small" variant="outlined"
                    >optional</v-chip
                  >
                  <v-chip
                    v-if="v.default !== '—'"
                    size="x-small"
                    variant="tonal"
                    >{{ v.default }}</v-chip
                  >
                </div>
              </div>
              <div class="text-caption text-medium-emphasis">{{ v.desc }}</div>
            </v-list-item>
          </v-list>
        </v-card>

        <!-- Security -->
        <v-card rounded="xl" elevation="0" border class="mb-5">
          <v-card-title
            class="pa-5 pb-3 d-flex align-center ga-2"
            style="font-size: 0.9rem"
          >
            <v-icon color="success" size="18">mdi-shield-check-outline</v-icon>
            Security Notes
          </v-card-title>
          <v-divider />
          <v-card-text class="pa-4">
            <v-list density="compact" class="bg-transparent pa-0">
              <v-list-item
                v-for="s in [
                  {
                    icon: 'mdi-key-variant',
                    color: 'warning',
                    text: 'Use a long random string (32+ chars) for AUTH_TOKEN. Avoid dictionary words.',
                  },
                  {
                    icon: 'mdi-firewall',
                    color: 'info',
                    text: 'Restrict the agent port in your firewall to only allow inbound connections from the MonitorApp server IP.',
                  },
                  {
                    icon: 'mdi-lock-check-outline',
                    color: 'success',
                    text: 'Enable HTTPS with a valid certificate in production environments.',
                  },
                  {
                    icon: 'mdi-account-lock-outline',
                    color: 'primary',
                    text: 'Run the agent process under a dedicated low-privilege OS user, not root.',
                  },
                  {
                    icon: 'mdi-eye-off-outline',
                    color: 'error',
                    text: 'The .env file contains secrets — set file permissions to 600 on Linux.',
                  },
                ]"
                :key="s.text"
                class="px-0 mb-3"
                style="min-height: auto"
              >
                <template #prepend>
                  <v-icon :color="s.color" size="16" class="mr-3 mt-1">{{
                    s.icon
                  }}</v-icon>
                </template>
                <v-list-item-title
                  class="text-caption text-wrap"
                  style="white-space: normal; line-height: 1.4"
                >
                  {{ s.text }}
                </v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card-text>
        </v-card>

        <!-- Troubleshooting -->
        <v-card rounded="xl" elevation="0" border>
          <v-card-title
            class="pa-5 pb-3 d-flex align-center ga-2"
            style="font-size: 0.9rem"
          >
            <v-icon color="warning" size="18">mdi-wrench-outline</v-icon>
            Troubleshooting
          </v-card-title>
          <v-divider />
          <v-card-text class="pa-4">
            <div
              v-for="t in troubleshootingSteps"
              :key="t.problem"
              class="mb-4"
            >
              <div class="d-flex align-start ga-2 mb-1">
                <v-icon color="error" size="14" class="mt-1 flex-shrink-0"
                  >mdi-alert-circle-outline</v-icon
                >
                <span class="text-caption font-weight-bold">{{
                  t.problem
                }}</span>
              </div>
              <div class="pl-5">
                <div class="text-caption text-medium-emphasis mb-1">
                  <strong>Cause:</strong> {{ t.cause }}
                </div>
                <div class="text-caption text-medium-emphasis">
                  <strong>Fix:</strong> {{ t.fix }}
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
.code-block {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.code-block__header {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.code-block pre,
.code-block code {
  font-family: "JetBrains Mono", "Fira Code", "Consolas", monospace;
  font-size: 0.8rem;
  line-height: 1.65;
}

.code-comment {
  color: rgba(var(--v-theme-on-surface), 0.4);
}
</style>
