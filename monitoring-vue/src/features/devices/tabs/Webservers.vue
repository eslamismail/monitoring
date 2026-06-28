<script setup>
import { ref, onMounted, onUnmounted, inject, computed } from "vue";
import axios from "@utils/axios";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";

const { device } = inject("deviceContext");
const webservers = ref([]);
const loading = ref(true);
const actionLoading = ref(null);
const error = ref(null);
const searchQuery = ref("");
const confirmData = ref({
  show: false,
  action: null,
  server: null,
  loading: false,
});

const expandedDomains = ref({});
const toggleDomains = (name) => {
  expandedDomains.value[name] = !expandedDomains.value[name];
};

const copiedDomain = ref(null);
const copyDomain = async (domain) => {
  try {
    await navigator.clipboard.writeText(domain);
    copiedDomain.value = domain;
    setTimeout(() => {
      if (copiedDomain.value === domain) {
        copiedDomain.value = null;
      }
    }, 2000);
  } catch (err) {
    console.error("Failed to copy domain:", err);
  }
};

const { getMetricColor } = useDeviceStatus();
let pollInterval = null;

const fetchWebservers = async (showLoading = true) => {
  if (!device.value?.id) return;
  if (showLoading) loading.value = true;
  try {
    const res = await axios.get(`/devices/${device.value.id}/webservers`);
    // Backend wraps response in { status, data: [...] }
    webservers.value = res.data || [];
    error.value = null;
  } catch (err) {
    error.value =
      err.response?.data?.message || "Failed to fetch webserver metrics";
  } finally {
    if (showLoading) loading.value = false;
  }
};

const filteredWebservers = computed(() => {
  let result = webservers.value;
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase();
    result = result.filter(
      (w) =>
        w.displayName.toLowerCase().includes(q) ||
        w.name.toLowerCase().includes(q),
    );
  }
  return result;
});

const stats = computed(() => {
  const total = webservers.value.length;
  const running = webservers.value.filter((w) => w.status === "running").length;
  const stopped = webservers.value.filter((w) => w.status === "stopped").length;
  const notInstalled = webservers.value.filter(
    (w) => w.status === "not_installed",
  ).length;
  return {
    total,
    running,
    stopped,
    notInstalled,
  };
});

const getServerIcon = (name) => {
  if (name === "nginx") return "mdi-nginx";
  if (name === "apache") return "mdi-apache";
  if (name === "caddy") return "mdi-server-network";
  if (name === "iis") return "mdi-microsoft-windows";
  return "mdi-server";
};

const getStatusColorClass = (status) => {
  if (status === "running") return "resolved";
  if (status === "stopped") return "open";
  return "acknowledged";
};

const triggerAction = (server, action) => {
  confirmData.value = {
    show: true,
    action,
    server,
    loading: false,
  };
};

const executeAction = async () => {
  const { action, server } = confirmData.value;
  if (!server) return;

  confirmData.value.loading = true;
  actionLoading.value = server.name;
  const previousStatus = server.status;

  // Optimistic UI update
  server.status =
    action === "start" ? "running" : action === "stop" ? "stopped" : "running";

  try {
    await axios.post(
      `/devices/${device.value.id}/webservers/${server.name}/${action}`,
    );
    confirmData.value.show = false;
    // Delay slightly then fetch fresh stats
    setTimeout(() => fetchWebservers(false), 1500);
  } catch (err) {
    server.status = previousStatus;
    error.value = `Action ${action} failed: ${err.response?.data?.message || err.message}`;
    confirmData.value.show = false;
  } finally {
    actionLoading.value = null;
    confirmData.value.loading = false;
  }
};

onMounted(() => {
  fetchWebservers(true);
  // Auto-refresh every 15 seconds
  pollInterval = setInterval(() => {
    fetchWebservers(false);
  }, 15000);
});

onUnmounted(() => {
  if (pollInterval) clearInterval(pollInterval);
});
</script>

<template>
  <div class="webservers-tab">
    <!-- Toolbar -->
    <div class="ov-toolbar">
      <span class="ov-toolbar__title">
        <v-icon size="15" class="mr-1">mdi-server-network</v-icon>
        Web Server Monitoring
      </span>
      <div class="d-flex align-center gap-2">
        <v-btn
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="loading"
          @click="fetchWebservers(true)"
        >
          <v-icon start size="13">mdi-refresh</v-icon>Refresh
        </v-btn>
      </div>
    </div>

    <!-- Aggregate Stats -->
    <div class="metric-card mb-6">
      <div class="custom-grid">
        <div class="custom-tile">
          <div class="custom-tile__label">Total Tracked</div>
          <div class="custom-tile__value">{{ stats.total }}</div>
        </div>
        <div class="custom-tile">
          <div class="custom-tile__label">Active / Running</div>
          <div class="custom-tile__value text-success">{{ stats.running }}</div>
        </div>
        <div class="custom-tile">
          <div class="custom-tile__label">Inactive / Stopped</div>
          <div class="custom-tile__value text-error">{{ stats.stopped }}</div>
        </div>
        <div class="custom-tile">
          <div class="custom-tile__label">Not Installed</div>
          <div class="custom-tile__value text-medium-emphasis">
            {{ stats.notInstalled }}
          </div>
        </div>
      </div>
    </div>

    <!-- Search -->
    <v-text-field
      v-model="searchQuery"
      prepend-inner-icon="mdi-magnify"
      placeholder="Search webservers by name..."
      variant="outlined"
      density="comfortable"
      rounded="lg"
      class="mb-6 search-field"
      hide-details
    ></v-text-field>

    <!-- Error Banner -->
    <v-alert
      v-if="error"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-6 rounded-lg text-xs"
      closable
      @click:close="error = null"
    >
      {{ error }}
    </v-alert>

    <!-- Loading State -->
    <div
      v-if="loading && webservers.length === 0"
      class="d-flex justify-center my-12"
    >
      <v-progress-circular
        indeterminate
        color="primary"
        size="48"
      ></v-progress-circular>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="!loading && webservers.length === 0"
      class="metric-card__empty py-16"
    >
      <v-icon size="48" class="mb-4 opacity-20">mdi-server-network-off</v-icon>
      <div class="text-h6 font-weight-bold opacity-60">
        No Web Servers Monitored
      </div>
      <p class="text-caption opacity-40 max-w-xs mx-auto">
        We couldn't detect any compatible web servers (IIS, Apache, Nginx,
        Caddy) running on this server.
      </p>
    </div>

    <!-- Webservers Grid -->
    <v-row v-else class="webservers-grid">
      <v-col
        v-for="w in filteredWebservers"
        :key="w.name"
        cols="12"
        md="6"
        lg="4"
      >
        <div
          class="metric-card h-100 webserver-item relative"
          :class="{ 'webserver-item--inactive': w.status === 'not_installed' }"
        >
          <!-- Card Header -->
          <div class="metric-card__header d-flex align-center">
            <div
              class="metric-card__icon"
              :class="`metric-card__icon--${w.status === 'running' ? 'cpu' : 'memory'}`"
            >
              <v-icon size="16">{{ getServerIcon(w.name) }}</v-icon>
            </div>
            <div class="flex-grow-1 min-width-0">
              <div class="metric-card__label truncate">
                {{ w.name }}
              </div>
              <div class="metric-card__value text-truncate d-block">
                {{ w.displayName }}
              </div>
            </div>
            <span
              class="inc-row__badge ml-2"
              :class="`inc-row__badge--${getStatusColorClass(w.status)}`"
            >
              {{ w.status.replace("_", " ") }}
            </span>
          </div>

          <!-- Version Detail -->
          <div
            class="px-5 py-2 border-bottom d-flex align-center gap-2"
            style="background: rgba(var(--v-theme-on-surface), 0.015)"
          >
            <v-icon size="12" class="opacity-50"
              >mdi-information-outline</v-icon
            >
            <span
              style="
                font-size: 0.65rem;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                color: rgba(var(--v-theme-on-surface), 0.35);
              "
              >Version:</span
            >
            <span
              style="
                font-size: 0.75rem;
                font-weight: 600;
                color: rgba(var(--v-theme-on-surface), 0.7);
              "
              >{{ w.version || "—" }}</span
            >
          </div>

          <!-- Metrics (CPU & Memory) -->
          <div class="px-5 py-4 border-bottom" v-if="w.status === 'running'">
            <div class="mb-4">
              <div class="d-flex justify-space-between align-center mb-1">
                <span class="custom-tile__label mb-0">Total CPU Usage</span>
                <span
                  class="text-xs font-weight-bold"
                  :class="`text-${getMetricColor(w.cpu)}`"
                >
                  {{ w.cpu !== null ? w.cpu.toFixed(1) + "%" : "--" }}
                </span>
              </div>
              <div class="metric-card__bar">
                <div
                  class="metric-card__bar-fill"
                  :class="`metric-card__bar-fill--${getMetricColor(w.cpu)}`"
                  :style="{ width: `${Math.min(w.cpu || 0, 100)}%` }"
                ></div>
              </div>
            </div>

            <div class="mb-1">
              <div class="d-flex justify-space-between align-center mb-1">
                <span class="custom-tile__label mb-0">Memory Footprint</span>
                <span class="text-xs font-weight-bold text-primary">
                  {{ w.memory ? w.memory.toFixed(1) + " MB" : "--" }}
                </span>
              </div>
            </div>
          </div>
          <div
            class="px-5 py-8 border-bottom text-center text-caption opacity-40 font-italic"
            v-else
          >
            Server is not running. No resource metrics available.
          </div>

          <!-- Connection Ports & PIDs -->
          <div
            class="px-5 py-3 border-bottom d-flex flex-column gap-1"
            style="background: rgba(var(--v-theme-on-surface), 0.005)"
          >
            <div class="d-flex justify-space-between align-center">
              <span class="custom-tile__label mb-0" style="font-size: 0.6rem"
                >Active Port Bindings</span
              >
              <span class="text-xs font-weight-bold opacity-70">
                <v-chip
                  v-for="port in w.ports"
                  :key="port"
                  size="x-small"
                  variant="flat"
                  color="grey-lighten-3"
                  class="ml-1 px-2 font-weight-black"
                >
                  {{ port }}
                </v-chip>
                <span v-if="!w.ports || w.ports.length === 0">—</span>
              </span>
            </div>
            <div class="d-flex justify-space-between align-center mt-1">
              <span class="custom-tile__label mb-0" style="font-size: 0.6rem"
                >Process PIDs</span
              >
              <span
                class="text-xs font-mono font-weight-bold opacity-70 d-flex align-center gap-1 truncate max-w-xs"
                :title="w.pids?.join(', ')"
              >
                {{
                  w.pids && w.pids.length > 0
                    ? w.pids.slice(0, 3).join(", ") +
                      (w.pids.length > 3 ? "..." : "")
                    : "—"
                }}
              </span>
            </div>
          </div>

          <!-- Configured Domains (Collapsible) -->
          <div class="border-bottom">
            <button
              class="d-flex justify-space-between align-center px-5 py-3 w-100 text-left domain-toggle-btn"
              style="
                width: 100%;
                background: none;
                border: none;
                cursor: pointer;
                transition: background 0.2s;
              "
              @click="toggleDomains(w.name)"
            >
              <div class="d-flex align-center gap-2">
                <v-icon size="13" class="opacity-60">mdi-web</v-icon>
                <span class="domain-title">
                  Configured Domains ({{ w.domains ? w.domains.length : 0 }})
                </span>
              </div>
              <v-icon
                size="16"
                class="transition-transform"
                :class="{ 'rotate-180': expandedDomains[w.name] }"
              >
                mdi-chevron-down
              </v-icon>
            </button>

            <div
              v-show="expandedDomains[w.name]"
              class="px-5 pb-4 pt-1 domain-expanded-panel"
            >
              <div v-if="w.domains && w.domains.length > 0" class="domain-list">
                <v-chip
                  v-for="domain in w.domains"
                  :key="domain"
                  size="small"
                  variant="outlined"
                  class="domain-chip"
                  @click.stop="copyDomain(domain)"
                >
                  <span class="truncate-domain">{{ domain }}</span>
                  <v-icon size="10" class="ml-1 opacity-60">
                    {{
                      copiedDomain === domain ? "mdi-check" : "mdi-content-copy"
                    }}
                  </v-icon>
                </v-chip>
              </div>
              <div
                v-else
                class="text-caption opacity-40 font-italic text-center py-1"
              >
                No configured domains detected.
              </div>
            </div>
          </div>

          <!-- Action Controls Footer -->
          <div
            class="pa-4 pt-4 d-flex justify-space-between align-center border-top"
          >
            <span class="text-[10px] opacity-40 uppercase font-weight-black"
              >Controls</span
            >
            <div class="d-flex gap-1" v-if="w.status !== 'not_installed'">
              <v-btn
                size="x-small"
                variant="tonal"
                color="success"
                icon
                rounded="lg"
                :disabled="w.status === 'running'"
                @click="triggerAction(w, 'start')"
              >
                <v-icon size="14">mdi-play</v-icon>
              </v-btn>
              <v-btn
                size="x-small"
                variant="tonal"
                color="error"
                icon
                rounded="lg"
                :disabled="w.status !== 'running'"
                @click="triggerAction(w, 'stop')"
              >
                <v-icon size="14">mdi-stop</v-icon>
              </v-btn>
              <v-btn
                size="x-small"
                variant="tonal"
                color="warning"
                icon
                rounded="lg"
                :disabled="w.status !== 'running'"
                @click="triggerAction(w, 'restart')"
              >
                <v-icon size="14">mdi-restart</v-icon>
              </v-btn>
            </div>
            <span
              v-else
              style="font-size: 0.6rem"
              class="opacity-30 uppercase font-weight-bold"
              >Unavailable</span
            >
          </div>

          <!-- Action Loader Overlay -->
          <Transition name="fade">
            <div v-if="actionLoading === w.name" class="loader-overlay">
              <v-progress-circular
                indeterminate
                size="24"
                width="3"
                color="primary"
              ></v-progress-circular>
            </div>
          </Transition>
        </div>
      </v-col>
    </v-row>

    <!-- Confirm Action Dialog -->
    <ConfirmDialog
      v-model="confirmData.show"
      :title="`${confirmData.action?.toUpperCase()} Server?`"
      :message="`Are you sure you want to ${confirmData.action} ${confirmData.server?.displayName}?`"
      :confirm-text="confirmData.action"
      :confirm-color="
        confirmData.action === 'stop'
          ? 'error'
          : confirmData.action === 'start'
            ? 'success'
            : 'warning'
      "
      :loading="confirmData.loading"
      @confirm="executeAction"
    />
  </div>
</template>

<style scoped>
.webservers-tab {
  padding: 4px;
}

/* ─── Toolbar ─────────────────────────── */
.ov-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;
}
.ov-toolbar__title {
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  display: flex;
  align-items: center;
}

/* ─── Metric Card Styling ──────────────── */
.metric-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow: hidden;
  transition: all 0.2s ease;
  position: relative;
}

.metric-card__header {
  padding: 14px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.metric-card__icon {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-right: 12px;
}
.metric-card__icon--cpu {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}
.metric-card__icon--memory {
  background: rgba(167, 139, 250, 0.12);
  color: #a78bfa;
}

.metric-card__label {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.35);
  margin-bottom: 2px;
}
.metric-card__value {
  font-size: 0.95rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.metric-card__bar {
  height: 4px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 100px;
  overflow: hidden;
}
.metric-card__bar-fill {
  height: 100%;
  border-radius: 100px;
  transition: width 0.6s ease;
}
.metric-card__bar-fill--success {
  background: #10b981;
}
.metric-card__bar-fill--warning {
  background: #f59e0b;
}
.metric-card__bar-fill--error {
  background: #f87171;
}

.metric-card__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

/* ─── Grid Systems ────────────────────── */
.custom-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
@media (max-width: 960px) {
  .custom-grid {
    grid-template-columns: 1fr 1fr;
  }
}
@media (max-width: 480px) {
  .custom-grid {
    grid-template-columns: 1fr;
  }
}
.custom-tile {
  padding: 14px 16px;
  background: rgba(var(--v-theme-on-surface), 0.015);
  text-align: center;
}
.custom-tile__label {
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.35);
  margin-bottom: 4px;
}
.custom-tile__value {
  font-size: 1.15rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.85);
}

.webserver-item {
  transition: opacity 0.3s;
}

.webserver-item--inactive {
  opacity: 0.55;
}

/* ─── Action Overlay ─────────────────── */
.loader-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(var(--v-theme-surface), 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 5;
  backdrop-filter: blur(2px);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.25s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Status Badge Styles */
.inc-row__badge {
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 7px;
  border-radius: 5px;
}
.inc-row__badge--resolved {
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
}
.inc-row__badge--open {
  background: rgba(244, 63, 94, 0.12);
  color: #f43f5e;
}
.inc-row__badge--acknowledged {
  background: rgba(245, 158, 11, 0.12);
  color: #f59e0b;
}

.border-bottom {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.border-top {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.gap-1 {
  gap: 4px;
}
.gap-2 {
  gap: 8px;
}

/* Domain Sections */
.domain-toggle-btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.03) !important;
}

.domain-title {
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.transition-transform {
  transition: transform 0.2s ease;
}

.rotate-180 {
  transform: rotate(180deg);
}

.domain-expanded-panel {
  background: rgba(var(--v-theme-on-surface), 0.005);
}

.domain-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.domain-chip {
  border-color: rgba(var(--v-theme-on-surface), 0.12) !important;
  font-weight: 600;
  max-width: 100%;
}

.domain-chip:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  cursor: pointer;
}

.truncate-domain {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
