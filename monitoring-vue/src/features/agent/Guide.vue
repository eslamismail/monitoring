<script setup lang="ts">
const downloadAgent = () => {
  const link = document.createElement("a");
  link.href = "/agent-service.zip";
  link.download = "agent-service.zip";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

const copyCommand = (command: string) => {
  navigator.clipboard.writeText(command);
  // Optional: show a small toast or visual feedback here
};
</script>

<template>
  <div class="agent-guide-container">
    <div class="d-flex align-center justify-space-between mb-6">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1">Local Node Agent Guide</h1>
        <div class="text-subtitle-1 text-medium-emphasis">
          Install and configure the local agent to monitor servers securely
        </div>
      </div>
      <v-btn
        color="primary"
        prepend-icon="mdi-download"
        size="large"
        rounded="lg"
        @click="downloadAgent"
        elevation="2"
      >
        Download Agent
      </v-btn>
    </div>

    <v-row>
      <v-col cols="12" md="8">
        <v-card class="glass-card mb-6" rounded="xl" elevation="0">
          <v-card-text class="pa-6">
            <h2 class="text-h6 font-weight-bold mb-4 d-flex align-center">
              <v-icon color="primary" class="mr-2"
                >mdi-rocket-launch-outline</v-icon
              >
              Getting Started
            </h2>

            <v-timeline density="compact" align="start" truncate-line="both">
              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold">1. Download & Extract</div>
                <div class="text-body-2 text-medium-emphasis mb-2">
                  Click the download button above to get the
                  <code>agent-service.zip</code> file. Extract it to a secure
                  location on the target Windows or Linux server.
                </div>
              </v-timeline-item>

              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold">2. Prerequisites</div>
                <div class="text-body-2 text-medium-emphasis mb-2">
                  Ensure Node.js (version 18 or higher) is installed on the
                  target machine.
                  <a
                    href="https://nodejs.org/"
                    target="_blank"
                    class="text-primary text-decoration-none"
                    >Download Node.js here</a
                  >.
                </div>
              </v-timeline-item>

              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold">3. Install Dependencies</div>
                <div class="text-body-2 text-medium-emphasis mb-2">
                  Open a terminal or command prompt in the extracted folder and
                  run:
                </div>
                <v-card
                  variant="tonal"
                  class="bg-surface-variant rounded-lg mb-3"
                >
                  <div class="d-flex align-center pa-3">
                    <code class="text-body-2 flex-grow-1">npm install</code>
                    <v-btn
                      icon="mdi-content-copy"
                      size="x-small"
                      variant="text"
                      @click="copyCommand('npm install')"
                    ></v-btn>
                  </div>
                </v-card>
              </v-timeline-item>

              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold">4. Configuration (.env)</div>
                <div class="text-body-2 text-medium-emphasis mb-3">
                  Create a file named <code>.env</code> in the root directory
                  and paste the following configuration:
                </div>

                <v-card
                  variant="outlined"
                  class="rounded-lg mb-4 bg-grey-darken-4"
                >
                  <div
                    class="d-flex align-center pa-2 border-b border-white-opacity-10 justify-space-between"
                  >
                    <span class="text-caption text-grey-lighten-1 ml-2"
                      >.env</span
                    >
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
                    class="pa-4 text-white text-body-2 overflow-x-auto"
                  ><code># Network port the agent will listen on
PORT=3001

# Secure token used to authenticate requests from the central server
# This MUST match the token configured in the Dashboard device settings
AUTH_TOKEN=your_secure_token_here</code></pre>
                </v-card>

                <div class="text-body-2 text-medium-emphasis mb-2">
                  <strong>Variable Descriptions:</strong>
                </div>
                <ul class="text-body-2 text-medium-emphasis ml-4 mb-3">
                  <li class="mb-1">
                    <code>PORT</code>: The port the agent uses (Default: 3001).
                    Add this port to your firewall's inbound rules.
                  </li>
                  <li>
                    <code>AUTH_TOKEN</code>: A secret key to prevent
                    unauthorized access to your server metrics.
                  </li>
                </ul>
              </v-timeline-item>

              <v-timeline-item dot-color="primary" size="small">
                <div class="mb-1 font-weight-bold">5. Start the Service</div>
                <div class="text-body-2 text-medium-emphasis mb-2">
                  Run the agent service. For production, it's recommended to use
                  a process manager like PM2 or set it up as a Windows
                  Service/Systemd service.
                </div>
                <v-card
                  variant="tonal"
                  class="bg-surface-variant rounded-lg mb-2"
                >
                  <div class="d-flex align-center pa-3">
                    <code class="text-body-2 flex-grow-1">npm start</code>
                    <v-btn
                      icon="mdi-content-copy"
                      size="x-small"
                      variant="text"
                      @click="copyCommand('npm start')"
                    ></v-btn>
                  </div>
                </v-card>
              </v-timeline-item>
            </v-timeline>
          </v-card-text>
        </v-card>

        <v-card class="glass-card mb-6" rounded="xl" elevation="0">
          <v-card-text class="pa-6">
            <h2 class="text-h6 font-weight-bold mb-4 d-flex align-center">
              <v-icon color="primary" class="mr-2">mdi-server-network</v-icon>
              Running in Background (Production)
            </h2>
            <div class="text-body-2 text-medium-emphasis mb-4">
              To ensure the agent stays running after closing the terminal or
              server restart, use a process manager.
            </div>

            <v-expansion-panels variant="accordion">
              <v-expansion-panel elevation="0" class="bg-transparent">
                <v-expansion-panel-title class="font-weight-bold">
                  <v-icon color="success" class="mr-2"
                    >mdi-numeric-1-box</v-icon
                  >
                  Option 1: Using PM2 (Recommended)
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 mb-2">
                    PM2 is the easiest way to manage Node.js processes.
                  </p>
                  <v-card
                    variant="tonal"
                    class="bg-surface-variant rounded-lg mb-3"
                  >
                    <div class="pa-3">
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
                          >pm2 start src/index.js --name
                          "monitoring-agent"</code
                        >
                        <v-btn
                          icon="mdi-content-copy"
                          size="x-small"
                          variant="text"
                          @click="
                            copyCommand(
                              'pm2 start src/index.js --name monitoring-agent',
                            )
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

              <v-expansion-panel elevation="0" class="bg-transparent">
                <v-expansion-panel-title class="font-weight-bold">
                  <v-icon color="info" class="mr-2">mdi-numeric-2-box</v-icon>
                  Option 2: Using Systemd (Linux)
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 mb-2">
                    Create a service file at
                    <code>/etc/systemd/system/monitoring-agent.service</code>:
                  </p>
                  <v-card
                    variant="tonal"
                    class="bg-surface-variant rounded-lg mb-3"
                  >
                    <pre class="pa-3 text-caption overflow-x-auto">
[Unit]
Description=Monitoring Node Agent
After=network.target

[Service]
Type=simple
User=your-user
WorkingDirectory=/path/to/agent
ExecStart=/usr/bin/node src/index.js
Restart=on-failure

[Install]
WantedBy=multi-user.target</pre
                    >
                  </v-card>
                  <div
                    class="d-flex align-center mb-1 bg-surface pa-2 rounded-lg"
                  >
                    <code class="text-body-2 flex-grow-1"
                      >sudo systemctl enable --now monitoring-agent</code
                    >
                    <v-btn
                      icon="mdi-content-copy"
                      size="x-small"
                      variant="text"
                      @click="
                        copyCommand(
                          'sudo systemctl enable --now monitoring-agent',
                        )
                      "
                    ></v-btn>
                  </div>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel elevation="0" class="bg-transparent">
                <v-expansion-panel-title class="font-weight-bold">
                  <v-icon color="orange" class="mr-2">mdi-numeric-3-box</v-icon>
                  Option 3: Using Supervisor (Linux)
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 mb-2">
                    Create configuration at
                    <code>/etc/supervisor/conf.d/monitoring-agent.conf</code>:
                  </p>
                  <v-card
                    variant="tonal"
                    class="bg-surface-variant rounded-lg mb-3"
                  >
                    <pre class="pa-3 text-caption overflow-x-auto">
[program:monitoring-agent]
directory=/path/to/agent
command=node src/index.js
autostart=true
autorestart=true
user=your-user</pre
                    >
                  </v-card>
                  <div
                    class="d-flex align-center mb-1 bg-surface pa-2 rounded-lg"
                  >
                    <code class="text-body-2 flex-grow-1"
                      >sudo supervisorctl update && sudo supervisorctl start
                      monitoring-agent</code
                    >
                    <v-btn
                      icon="mdi-content-copy"
                      size="x-small"
                      variant="text"
                      @click="
                        copyCommand(
                          'sudo supervisorctl update && sudo supervisorctl start monitoring-agent',
                        )
                      "
                    ></v-btn>
                  </div>
                </v-expansion-panel-text>
              </v-expansion-panel>
              <v-expansion-panel elevation="0" class="bg-transparent">
                <v-expansion-panel-title class="font-weight-bold">
                  <v-icon color="blue-lighten-2" class="mr-2"
                    >mdi-microsoft-windows</v-icon
                  >
                  Option 4: Windows Service (NSSM)
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 mb-2">
                    Use
                    <a
                      href="https://nssm.cc/"
                      target="_blank"
                      class="text-primary text-decoration-none"
                      >NSSM</a
                    >
                    (Non-Sucking Service Manager) to run the agent as a Windows
                    service:
                  </p>
                  <v-card
                    variant="tonal"
                    class="bg-surface-variant rounded-lg mb-3"
                  >
                    <div class="pa-3">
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
                      <div class="text-caption text-medium-emphasis">
                        In the UI: Set Path to <code>node.exe</code>, Startup
                        directory to agent folder, and Arguments to
                        <code>src/index.js</code>
                      </div>
                    </div>
                  </v-card>
                  <div
                    class="d-flex align-center mb-1 bg-surface pa-2 rounded-lg"
                  >
                    <code class="text-body-2 flex-grow-1"
                      >nssm start monitoring-agent</code
                    >
                    <v-btn
                      icon="mdi-content-copy"
                      size="x-small"
                      variant="text"
                      @click="copyCommand('nssm start monitoring-agent')"
                    ></v-btn>
                  </div>
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel elevation="0" class="bg-transparent">
                <v-expansion-panel-title class="font-weight-bold">
                  <v-icon color="blue-darken-2" class="mr-2"
                    >mdi-clock-outline</v-icon
                  >
                  Option 5: Windows Task Scheduler
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <p class="text-body-2 mb-2">
                    Create a task to run the agent on system startup:
                  </p>
                  <v-card
                    variant="tonal"
                    class="bg-surface-variant rounded-lg mb-3"
                  >
                    <div class="pa-3 text-caption">
                      1. Open <strong>Task Scheduler</strong> > Create Basic
                      Task.<br />
                      2. Trigger:
                      <strong>When the computer starts</strong>.<br />
                      3. Action: <strong>Start a program</strong>.<br />
                      4. Program/script: <code>node.exe</code> (full path).<br />
                      5. Add arguments:
                      <code>C:\path\to\agent\src\index.js</code>.<br />
                      6. Finish and check "Open properties...".<br />
                      7. In Properties: select
                      <strong>Run whether user is logged on or not</strong>.
                    </div>
                  </v-card>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="4">
        <v-card
          class="glass-card mb-6"
          rounded="xl"
          elevation="0"
          color="primary"
          variant="tonal"
        >
          <v-card-text class="pa-6">
            <div class="d-flex align-center mb-4">
              <v-icon size="32" class="mr-3">mdi-shield-check-outline</v-icon>
              <h3 class="text-h6 font-weight-bold">Security Notes</h3>
            </div>
            <p class="text-body-2 mb-4">
              The local agent runs with elevated privileges on the host system
              to collect performance metrics.
            </p>
            <ul class="text-body-2 ml-4">
              <li class="mb-2">Always use a strong `AGENT_AUTH_TOKEN`</li>
              <li class="mb-2">
                Do not expose the agent port to the public internet without a
                reverse proxy/VPN
              </li>
              <li>
                Ensure the Central Server URL is using HTTPS in production
              </li>
            </ul>
          </v-card-text>
        </v-card>

        <v-card class="glass-card" rounded="xl" elevation="0">
          <v-card-text class="pa-6">
            <h3
              class="text-subtitle-1 font-weight-bold mb-3 d-flex align-center"
            >
              <v-icon size="20" class="mr-2" color="warning"
                >mdi-alert-circle-outline</v-icon
              >
              Troubleshooting
            </h3>
            <div class="text-body-2 text-medium-emphasis">
              <p class="mb-2">
                <strong>Port in use:</strong> Change the <code>PORT</code> in
                your .env file to an available port.
              </p>
              <p class="mb-2">
                <strong>Auth Errors:</strong> Verify the
                <code>x-auth-token</code> matches exactly between the backend
                Device config and the agent's .env file.
              </p>
              <p>
                <strong>No Metrics:</strong> Check the agent console logs for
                specific errors connecting to system processes.
              </p>
            </div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.glass-card {
  background: rgba(var(--v-theme-surface), 0.7) !important;
  backdrop-filter: blur(12px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}
</style>
