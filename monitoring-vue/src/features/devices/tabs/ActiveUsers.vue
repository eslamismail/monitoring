<script setup>
import { ref, onMounted, inject } from "vue";
import axios from "@utils/axios";
import { formatRelativeTime } from "@utils/format";
import moment from "moment";

const { device, isPolling, pollNow } = inject("deviceContext");

const loading = ref(true);
const users = ref([]);

const fetchUsers = async () => {
  loading.value = true;
  try {
    const res = await axios.get(`/devices/${device.value.id}/active-users`);
    users.value = res.data || [];
  } catch (err) {
    console.error("Failed to fetch active users:", err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchUsers();
});

const headers = [
  { title: "IP Address", key: "ip_address", align: "start" },
  { title: "Last Access", key: "last_access", align: "start" },
  { title: "Status", key: "is_active", align: "center", width: "120px" },
];

const getStatusColor = (isActive) => (isActive ? "success" : "grey");
const getStatusLabel = (isActive) => (isActive ? "Active" : "Inactive");
</script>

<template>
  <div>
    <!-- ─── Toolbar ────────────────────────────────────── -->
    <div class="users-toolbar">
      <span class="users-toolbar__title">
        <v-icon size="15" class="mr-1">mdi-account-network-outline</v-icon>
        Tracked User Sessions
      </span>
      <div class="d-flex align-center gap-2">
        <v-btn
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="loading"
          @click="fetchUsers"
        >
          <v-icon start size="13">mdi-refresh</v-icon>Refresh List
        </v-btn>
        <v-btn
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="isPolling"
          @click="pollNow"
          color="primary"
        >
          <v-icon start size="13">mdi-sync</v-icon>Poll Device
        </v-btn>
      </div>
    </div>

    <!-- ─── table ──────────────────────────────────────── -->
    <div class="users-card">
      <v-data-table
        :headers="headers"
        :items="users"
        :loading="loading"
        hover
        class="users-table"
        no-data-text="No user sessions tracked yet. Poll the device to capture active connections."
      >
        <template v-slot:item.ip_address="{ item }">
          <span class="mono font-weight-bold">{{ item.ip_address }}</span>
        </template>

        <template v-slot:item.last_access="{ item }">
          <div class="d-flex flex-column">
            <span class="text-body-2">{{ formatRelativeTime(item.last_access) }}</span>
            <span class="text-caption text-medium-emphasis">
              {{ moment(item.last_access).format("YYYY-MM-DD HH:mm:ss") }}
            </span>
          </div>
        </template>

        <template v-slot:item.is_active="{ item }">
          <v-chip
            :color="getStatusColor(item.is_active)"
            size="x-small"
            variant="flat"
            class="font-weight-bold"
            rounded="lg"
          >
            {{ getStatusLabel(item.is_active) }}
          </v-chip>
        </template>
      </v-data-table>
    </div>

    <!-- Info Box -->
    <v-alert
      type="info"
      variant="tonal"
      density="compact"
      class="mt-4 rounded-lg"
      icon="mdi-information-outline"
    >
      <div class="text-caption">
        Active users are identified by unique remote IP addresses having established TCP connections on ports 80 (HTTP) or 443 (HTTPS) at the time of the last poll.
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
