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
                <div class="text-body-2 text-medium-emphasis mb-2">
                  Duplicate the <code>.env.example</code> file and rename it to
                  <code>.env</code>. Update the following variables:
                </div>
                <ul class="text-body-2 text-medium-emphasis ml-4 mb-3">
                  <li>
                    <code>PORT</code>: The port the agent will run on (default
                    3001)
                  </li>
                  <li>
                    <code>CENTRAL_SERVER_URL</code>: Your central Adonis
                    monitoring server URL
                  </li>
                  <li>
                    <code>AGENT_AUTH_TOKEN</code>: The secure token matching the
                    device configuration in your dashboard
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
