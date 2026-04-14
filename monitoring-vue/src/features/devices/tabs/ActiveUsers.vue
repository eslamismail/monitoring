<script setup>
import { ref, onMounted, onUnmounted, inject, computed } from "vue";
import axios from "@utils/axios";
import { formatRelativeTime } from "@utils/format";
import moment from "moment";

const { device, isPolling, pollNow } = inject("deviceContext");
const socket = inject("socket");

const loading = ref(true);
const connections = ref([]);
const search = ref("");

const fetchConnections = async () => {
  loading.value = true;
  try {
    const res = await axios.get(`/devices/${device.value.id}/active-users`);
    connections.value = res.data || [];
  } catch (err) {
    console.error("Failed to fetch connections:", err);
  } finally {
    loading.value = false;
  }
};

const joinRoom = () => {
  if (socket?.value) {
    socket.value.emit("join", `device.${device.value.id}`);
    socket.value.on("connections.updated", (data) => {
      connections.value = data;
    });
  }
};

const leaveRoom = () => {
  if (socket?.value) {
    socket.value.emit("leave", `device.${device.value.id}`);
    socket.value.off("connections.updated");
  }
};

onMounted(() => {
  fetchConnections();
  joinRoom();
});

onUnmounted(() => {
  leaveRoom();
});

const filteredConnections = computed(() => {
  if (!search.value) return connections.value;
  const s = search.value.toLowerCase();
  return connections.value.filter(
    (c) =>
      String(c.ip_address).toLowerCase().includes(s) ||
      String(c.local_port).includes(s) ||
      String(c.process_name || "").toLowerCase().includes(s) ||
      String(c.state).toLowerCase().includes(s)
  );
});

const headers = [
  { title: "Remote IP", key: "ip_address", align: "start" },
  { title: "Target (Local) Port", key: "local_port", align: "start" },
  { title: "Remote Port", key: "remote_port", align: "start" },
  { title: "Protocol", key: "protocol", align: "start", width: "80px" },
  { title: "Process", key: "process_name", align: "start" },
  { title: "State", key: "state", align: "center" },
  { title: "Last Activity", key: "last_access", align: "end" },
];

const getStateColor = (state) => {
  const s = String(state).toUpperCase();
  if (s === "ESTABLISHED" || s === "LISTEN") return "success";
  if (s.includes("WAIT")) return "warning";
  if (s.includes("CLOSE") || s.includes("FIN")) return "error";
  return "grey";
};
</script>

<template>
  <div>
    <!-- ─── Toolbar ────────────────────────────────────── -->
    <div class="connections-toolbar">
      <div class="d-flex flex-column">
        <span class="connections-toolbar__title">
          <v-icon size="15" class="mr-1">mdi-lan-connect</v-icon>
          Live Network Forensics
        </span>
        <span class="text-caption text-medium-emphasis">
          Real-time monitoring of all active and listening connections
        </span>
      </div>
      
      <div class="d-flex align-center gap-2">
        <v-text-field
          v-model="search"
          prepend-inner-icon="mdi-magnify"
          placeholder="Filter by Port, IP or Process..."
          variant="solo-filled"
          density="compact"
          hide-details
          rounded="lg"
          flat
          class="search-field"
          style="width: 300px"
        />
        
        <v-btn
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="loading"
          @click="fetchConnections"
        >
          <v-icon start size="13">mdi-refresh</v-icon>Refresh
        </v-btn>
        <v-btn
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="isPolling"
          @click="pollNow"
          color="primary"
        >
          <v-icon start size="13">mdi-sync</v-icon>Force Poll
        </v-btn>
      </div>
    </div>

    <!-- ─── table ──────────────────────────────────────── -->
    <div class="connections-card">
      <v-data-table
        :headers="headers"
        :items="filteredConnections"
        :loading="loading"
        hover
        density="comfortable"
        class="connections-table"
        no-data-text="No live connections detected on this device."
      >
        <template v-slot:item.ip_address="{ item }">
          <span class="mono font-weight-bold text-primary">{{ item.ip_address }}</span>
        </template>

        <template v-slot:item.local_port="{ item }">
          <div class="d-flex align-center">
            <v-chip size="x-small" variant="tonal" color="secondary" class="font-weight-bold mr-2">
              {{ item.local_port }}
            </v-chip>
            <v-chip
              v-if="parseInt(item.local_port) === 443"
              size="x-small"
              color="success"
              variant="flat"
              class="font-weight-black"
              density="compact"
            >
              HTTPS
            </v-chip>
            <v-chip
              v-else-if="parseInt(item.local_port) === 80"
              size="x-small"
              color="warning"
              variant="flat"
              class="font-weight-black"
              density="compact"
            >
              HTTP
            </v-chip>
          </div>
        </template>

        <template v-slot:item.protocol="{ item }">
          <span class="text-caption font-weight-black text-uppercase">{{ item.protocol }}</span>
        </template>

        <template v-slot:item.process_name="{ item }">
          <span class="text-body-2">{{ item.process_name || 'unknown' }}</span>
        </template>

        <template v-slot:item.remote_port="{ item }">
          <v-chip size="x-small" variant="tonal" class="font-weight-bold">
            {{ item.remote_port }}
          </v-chip>
        </template>

        <template v-slot:item.state="{ item }">
          <v-chip
            :color="getStateColor(item.state)"
            size="x-small"
            variant="flat"
            class="font-weight-bold"
            rounded="sm"
          >
            {{ item.state }}
          </v-chip>
        </template>

        <template v-slot:item.last_access="{ item }">
          <span class="text-caption text-medium-emphasis">
            {{ formatRelativeTime(item.last_access) }}
          </span>
        </template>
      </v-data-table>
    </div>

    <!-- Security Alert -->
    <v-alert
      type="warning"
      variant="tonal"
      density="compact"
      class="mt-4 rounded-lg"
      icon="mdi-shield-search"
    >
      <div class="text-caption">
        Monitoring all network states including <b>LISTEN</b> and <b>ESTABLISHED</b>. 
        Use the search bar to isolate activity on sensitive ports like 22 (SSH), 3389 (RDP), or 8080.
      </div>
    </v-alert>
  </div>
</template>

<style scoped>
.users-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
.users-toolbar__title {
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  display: flex;
  align-items: center;
}

.users-card {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 12px;
  overflow: hidden;
}

.users-table :deep(thead) {
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.users-table :deep(th) {
  font-size: 0.72rem !important;
  font-weight: 700 !important;
  text-transform: uppercase !important;
  letter-spacing: 0.05em !important;
  color: rgba(var(--v-theme-on-surface), 0.5) !important;
}

.mono {
  font-family: "JetBrains Mono", "Fira Code", monospace;
  font-size: 0.85rem;
}

.gap-2 {
  gap: 8px;
}
</style>
