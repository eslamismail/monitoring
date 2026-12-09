<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from "vue";
import moment from "moment";
import { useRouter } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
import EmptyState from "@base/EmptyState.vue";
import FilterBar from "@common/FilterBar.vue";
import StatCard from "@common/StatCard.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { deviceService } from "@api";
import { useSocket } from "@composables/useSocket";
import { useAuthStore } from "@stores/auth";
import { formatUptime, formatDate, formatDateTime } from "@utils/format";
import type { Device, PaginatedResponse } from "@types";

const router = useRouter();
const authStore = useAuthStore();
const { on, syncDeviceRooms } = useSocket();
const { getEffectiveStatus, hasAcknowledgedIssues } = useDeviceStatus();

const currentTime = ref(moment());
let timer: any = null;

const devices = ref<PaginatedResponse<Device>>({
  data: [],
  meta: {
    total: 0,
    per_page: 15,
    current_page: 1,
    last_page: 1,
    first_page: 1,
    first_page_url: "",
    last_page_url: "",
    next_page_url: null,
    previous_page_url: null,
  },
});
const search = ref("");
const status = ref<string | null>(null);
const page = ref(1);
const viewMode = ref("table");
const loading = ref(false);
const deleteDialog = ref(false);
const deleteLoading = ref(false);
const deviceToDelete = ref<Device | null>(null);
const toggleLoading = ref<Record<number, boolean>>({});

const tableHeaders = [
  { title: "", key: "status_dot", width: "24px", sortable: false },
  { title: "Device", key: "name" },
  { title: "Status", key: "status", sortable: true },
  {
    title: "CPU",
    key: "spec.cpu_cores",
    align: "center" as const,
    class: "d-none d-sm-table-cell",
    cellClass: "d-none d-sm-table-cell",
  },
  {
    title: "RAM",
    key: "spec.ram_total_gb",
    align: "center" as const,
    class: "d-none d-sm-table-cell",
    cellClass: "d-none d-sm-table-cell",
  },
  {
    title: "Uptime",
    key: "uptime",
    align: "center" as const,
    class: "d-none d-md-table-cell",
    cellClass: "d-none d-md-table-cell",
  },
  {
    title: "OS",
    key: "spec.os_name",
    class: "d-none d-lg-table-cell",
    cellClass: "d-none d-lg-table-cell",
  },
  {
    title: "Polling",
    key: "polling_interval",
    align: "center" as const,
    class: "d-none d-xl-table-cell",
    cellClass: "d-none d-xl-table-cell",
  },
  {
    title: "IP Address",
    key: "ip_address",
    align: "end" as const,
    class: "d-none d-md-table-cell",
    cellClass: "d-none d-md-table-cell",
  },
  {
    title: "Added",
    key: "created_at",
    align: "end" as const,
    class: "d-none d-sm-table-cell",
    cellClass: "d-none d-sm-table-cell",
  },
  { title: "", key: "actions", align: "end" as const, sortable: false },
];

const statusOptions = [
  { title: "All Status", value: null },
  {
    title: "Online",
    value: "online",
    icon: "mdi-check-circle",
    color: "success",
  },
  { title: "Offline", value: "offline", icon: "mdi-power-off", color: "grey" },
  { title: "Warning", value: "warning", icon: "mdi-alert", color: "warning" },
  {
    title: "Critical",
    value: "critical",
    icon: "mdi-alert-octagon",
    color: "error",
  },
  {
    title: "Disabled",
    value: "disabled",
    icon: "mdi-cancel",
    color: "grey-darken-1",
  },
];

const getStatusColor = (status: string) => {
  const option = statusOptions.find((o) => o.value === status);
  return option ? option.color : "grey";
};

const getStatusIcon = (status: string) => {
  const option = statusOptions.find((o) => o.value === status);
  return option ? option.icon : "mdi-help-circle";
};

const getUptimeValue = (device: any) => {
  const uptimeData = device.uptime || device.$extras?.uptime;
  if (!uptimeData) return null;
  const baseValue = Number(uptimeData.value);
  const collectedAt = moment(uptimeData.collected_at).valueOf();
  const elapsed = Math.floor(
    (currentTime.value.valueOf() - collectedAt) / 1000,
  );
  return Math.max(0, baseValue + elapsed);
};

const fetchData = async (p = page.value) => {
  loading.value = true;
  page.value = p;
  try {
    const params = {
      page: page.value,
      search: search.value || undefined,
      status: status.value || undefined,
    };
    const devRes = await deviceService.getAll(params);
    devices.value = devRes;
  } catch (err) {
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchData();
  timer = setInterval(() => {
    currentTime.value = moment();
  }, 1000);
  on("dashboard.updated", (event: any) => {
    if (event.devices && Array.isArray(event.devices)) {
      const deviceMap = new Map(event.devices.map((d: any) => [d.id, d]));
      devices.value.data = devices.value.data.map((d) => {
        const updated = deviceMap.get(d.id);
        return updated ? { ...d, ...updated } : d;
      });
    }
  });
  // Per-device channel: status changes pushed by each device's own room
  on("device.updated", (event: any) => {
    const id = event?.device_id ?? event?.id;
    if (id == null || event.status === undefined) return;
    const idx = devices.value.data.findIndex((d) => String(d.id) === String(id));
    if (idx !== -1) devices.value.data[idx].status = event.status;
  });
  on("metrics.updated", (event: any) => {
    if (event.device_id && event.status) {
      const idx = devices.value.data.findIndex((d) => d.id === event.device_id);
      if (idx !== -1) devices.value.data[idx].status = event.status;
    }
  });
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});

// Subscribe to the channel of every device currently listed
watch(
  () => devices.value.data.map((d) => d.id),
  (ids) => syncDeviceRooms(ids),
  { immediate: true },
);
watch([status], () => {
  page.value = 1;
  fetchData();
});
watch(page, () => fetchData());

const confirmDeleteDevice = (device: Device) => {
  deviceToDelete.value = device;
  deleteDialog.value = true;
};
const deleteDevice = async () => {
  if (deviceToDelete.value) {
    deleteLoading.value = true;
    try {
      await deviceService.delete(deviceToDelete.value.id);
      deleteDialog.value = false;
      deviceToDelete.value = null;
      fetchData();
    } catch (err) {
    } finally {
      deleteLoading.value = false;
    }
  }
};
const handleRowClick = (_: any, { item }: { item: Device }) => {
  router.push({ name: "devices.show", params: { id: item.id } });
};

const toggleDeviceStatus = async (device: Device) => {
  toggleLoading.value[device.id] = true;
  try {
    const updated = await deviceService.toggleStatus(device.id);
    const idx = devices.value.data.findIndex((d) => d.id === device.id);
    if (idx !== -1) {
      devices.value.data[idx].status = updated.status;
    }
  } catch (err) {
  } finally {
    toggleLoading.value[device.id] = false;
  }
};
</script>

<template>
  <div>
    <PageHeader
      title="Devices"
      subtitle="Monitor and manage your SNMP-enabled infrastructure"
    >
      <template #actions>
        <v-btn-toggle
          v-model="viewMode"
          mandatory
          variant="outlined"
          divided
          density="comfortable"
          rounded="lg"
        >
          <v-btn value="table" size="small"
            ><v-icon>mdi-format-list-bulleted</v-icon></v-btn
          >
          <v-btn value="grid" size="small"
            ><v-icon>mdi-view-grid</v-icon></v-btn
          >
        </v-btn-toggle>
        <v-btn
          color="primary"
          prepend-icon="mdi-plus"
          rounded="lg"
          elevation="0"
          :disabled="!authStore.canAddDevice(devices.meta.total)"
          @click="router.push({ name: 'devices.create' })"
          >Add Device</v-btn
        >
      </template>
    </PageHeader>

    <!-- Stats row -->
    <v-row class="mb-5">
      <v-col cols="6" sm="4">
        <StatCard
          :value="devices.meta.total || 0"
          label="Total"
          icon="mdi-devices"
          color="primary"
          :loading="loading"
        />
      </v-col>
      <v-col cols="6" sm="4">
        <StatCard
          :value="devices.data.filter((d) => d.status === 'online').length"
          label="Online"
          icon="mdi-check-circle-outline"
          color="success"
          :loading="loading"
        />
      </v-col>
      <v-col cols="6" sm="4">
        <StatCard
          :value="
            devices.data.filter((d) =>
              ['critical', 'offline'].includes(d.status),
            ).length
          "
          label="Issues"
          icon="mdi-close-circle-outline"
          color="error"
          :loading="loading"
        />
      </v-col>
    </v-row>

    <!-- Filters -->
    <FilterBar>
      <v-col cols="12" md="8">
        <v-text-field
          v-model="search"
          label="Search devices..."
          prepend-inner-icon="mdi-magnify"
          clearable
          hide-details
          @keyup.enter="
            page = 1;
            fetchData();
          "
          @click:clear="
            search = '';
            page = 1;
            fetchData();
          "
        />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-select
          v-model="status"
          label="Status"
          :items="statusOptions"
          item-title="title"
          item-value="value"
          hide-details
        />
      </v-col>
      <v-col cols="12" md="1" class="d-flex justify-end d-none d-md-flex">
        <v-btn
          variant="tonal"
          :loading="loading"
          @click="
            page = 1;
            fetchData();
          "
          icon
          rounded="lg"
        >
          <v-icon>mdi-magnify</v-icon>
        </v-btn>
      </v-col>
    </FilterBar>

    <!-- Empty state -->
    <EmptyState
      v-if="!loading && !devices.data.length"
      icon="mdi-server-plus"
      title="No Devices Found"
      subtitle="Add your first device to start monitoring your infrastructure."
    >
      <template #action>
        <v-btn
          color="primary"
          size="large"
          prepend-icon="mdi-plus"
          rounded="lg"
          elevation="0"
          @click="router.push({ name: 'devices.create' })"
          >Add Device</v-btn
        >
      </template>
    </EmptyState>

    <!-- Table view -->
    <div v-else-if="viewMode === 'table'" class="devices-table-wrap">
      <v-data-table
        :loading="loading"
        :headers="tableHeaders"
        :items="devices.data"
        hover
        hide-default-footer
        @click:row="handleRowClick"
        class="devices-table"
      >
        <template v-slot:loading>
          <v-skeleton-loader type="table-row-divider@5" />
        </template>
        <template v-slot:item.status_dot="{ item }">
          <span
            class="device-dot"
            :class="`device-dot--${getEffectiveStatus(item)}`"
          ></span>
        </template>
        <template #item.name="{ item }">
          <div class="d-flex align-center py-2">
            <div
              class="device-avatar"
              :class="`device-avatar--${getEffectiveStatus(item)}`"
            >
              <v-icon size="14">mdi-server</v-icon>
            </div>
            <div class="ml-3 d-flex flex-column">
              <span class="device-name font-weight-bold">{{ item.name }}</span>
              <span class="device-ip text-caption text-grey">
                {{ item.ip_address }}
              </span>
            </div>
          </div>
        </template>

        <template #item.status="{ item }">
          <div class="d-flex align-center gap-1">
            <v-chip
              size="x-small"
              class="text-uppercase font-weight-black"
              :color="getStatusColor(getEffectiveStatus(item))"
              variant="flat"
              style="font-size: 0.65rem; height: 20px"
            >
              <v-icon start size="12">{{
                getStatusIcon(getEffectiveStatus(item))
              }}</v-icon>
              {{ getEffectiveStatus(item) }}
            </v-chip>
            <v-chip
              v-if="hasAcknowledgedIssues(item)"
              size="x-small"
              class="text-uppercase font-weight-black"
              color="warning"
              variant="tonal"
              style="font-size: 0.65rem; height: 20px"
              prepend-icon="mdi-eye-check"
            >
              ACK
            </v-chip>
          </div>
        </template>
        <template v-slot:item.ip_address="{ item }">
          <code class="device-ip">{{ item.ip_address }}</code>
        </template>
        <template v-slot:item.spec.cpu_cores="{ item }">
          <span v-if="item.spec?.cpu_cores" class="text-caption"
            >{{ item.spec.cpu_cores }} cores</span
          >
          <span v-else class="text-medium-emphasis">—</span>
        </template>
        <template v-slot:item.spec.ram_total_gb="{ item }">
          <span v-if="item.spec?.ram_total_gb" class="text-caption"
            >{{ item.spec.ram_total_gb }} GB</span
          >
          <span v-else class="text-medium-emphasis">—</span>
        </template>
        <template v-slot:item.uptime="{ item }">
          <v-chip size="small" label variant="tonal" color="info" rounded="lg">
            {{ formatUptime(getUptimeValue(item) || 0) }}
          </v-chip>
        </template>
        <template v-slot:item.spec.os_name="{ item }">
          <div class="d-flex align-center" v-if="item.spec?.os_name">
            <v-icon size="13" class="mr-1" color="medium-emphasis">
              {{
                (item.spec.os_name || "").toLowerCase().includes("windows")
                  ? "mdi-microsoft-windows"
                  : "mdi-linux"
              }}
            </v-icon>
            <span class="text-caption">{{ item.spec.os_name }}</span>
          </div>
          <span v-else class="text-medium-emphasis">—</span>
        </template>
        <template v-slot:item.polling_interval="{ item }">
          <v-chip
            size="x-small"
            label
            variant="tonal"
            color="secondary"
            rounded="lg"
          >
            {{ formatUptime(item.polling_interval || 0) }}
          </v-chip>
        </template>
        <template v-slot:item.created_at="{ item }">
          <span class="text-caption text-medium-emphasis">{{
            formatDateTime(item.created_at)
          }}</span>
        </template>
        <template v-slot:item.actions="{ item }">
          <div @click.stop class="d-flex gap-1">
            <v-btn
              icon
              size="small"
              variant="text"
              @click="
                router.push({ name: 'devices.show', params: { id: item.id } })
              "
            >
              <v-icon size="16">mdi-eye-outline</v-icon>
            </v-btn>
            <v-btn
              icon
              size="small"
              variant="text"
              :color="item.status === 'disabled' ? 'success' : 'warning'"
              :loading="toggleLoading[item.id]"
              @click="toggleDeviceStatus(item)"
              :title="
                item.status === 'disabled'
                  ? 'Enable Monitoring'
                  : 'Disable Monitoring'
              "
            >
              <v-icon size="16">{{
                item.status === "disabled"
                  ? "mdi-play-circle-outline"
                  : "mdi-pause-circle-outline"
              }}</v-icon>
            </v-btn>
            <v-btn
              icon
              size="small"
              variant="text"
              color="error"
              @click="confirmDeleteDevice(item)"
            >
              <v-icon size="16">mdi-delete-outline</v-icon>
            </v-btn>
          </div>
        </template>
        <template #bottom></template>
      </v-data-table>
    </div>

    <!-- Grid view -->
    <v-row v-else-if="viewMode === 'grid'" class="mt-2">
      <v-col
        v-for="device in devices.data"
        :key="device.id"
        cols="12"
        sm="6"
        md="4"
        lg="3"
      >
        <div
          class="device-card"
          @click="
            router.push({ name: 'devices.show', params: { id: device.id } })
          "
        >
          <div class="device-card__top">
            <div
              class="device-card__icon"
              :class="`device-card__icon--${getEffectiveStatus(device)}`"
            >
              <v-icon size="20">mdi-server</v-icon>
            </div>
            <div class="d-flex flex-column align-end gap-1">
              <div
                class="device-card__status-badge"
                :class="`device-card__status-badge--${getEffectiveStatus(device)}`"
              >
                {{ getEffectiveStatus(device) }}
              </div>
              <div
                v-if="hasAcknowledgedIssues(device)"
                class="device-card__status-badge device-card__status-badge--warning"
                style="font-size: 0.55rem; padding: 2px 6px"
              >
                <v-icon size="10" class="mr-1">mdi-eye-check</v-icon>ACK
              </div>
            </div>
          </div>
          <div class="device-card__name" :title="device.name">
            {{ device.name }}
          </div>
          <div class="device-card__ip">
            <v-icon size="12" class="mr-1">mdi-ip-network</v-icon
            >{{ device.ip_address }}
          </div>
          <div class="device-card__chips" v-if="device.spec">
            <span class="device-chip device-chip--info">
              <v-icon size="11">mdi-cpu-64-bit</v-icon>
              {{ device.spec.cpu_cores }}
            </span>
            <span class="device-chip device-chip--secondary">
              <v-icon size="11">mdi-memory</v-icon>
              {{ device.spec.ram_total_gb }}G
            </span>
            <span class="device-chip device-chip--info">
              <v-icon size="11">mdi-clock-outline</v-icon>
              {{ formatUptime(getUptimeValue(device) || 0) }}
            </span>
          </div>
          <div class="device-card__footer">
            <span class="device-card__date">{{
              formatDate(device.created_at)
            }}</span>
            <div class="d-flex gap-1" @click.stop>
              <v-btn
                v-if="device.latest_forensic_id"
                variant="flat"
                color="error"
                size="x-small"
                rounded="lg"
                @click.stop="
                  router.push({
                    name: 'incidents.forensic',
                    params: { id: device.latest_forensic_id },
                  })
                "
                class="pulse-btn"
              >
                <v-icon start size="11">mdi-magnify-scan</v-icon>Report
              </v-btn>
              <v-btn
                icon
                size="x-small"
                variant="tonal"
                :color="device.status === 'disabled' ? 'success' : 'warning'"
                :loading="toggleLoading[device.id]"
                @click.stop="toggleDeviceStatus(device)"
                :title="device.status === 'disabled' ? 'Enable' : 'Disable'"
              >
                <v-icon size="12">{{
                  device.status === "disabled"
                    ? "mdi-play-outline"
                    : "mdi-pause-outline"
                }}</v-icon>
              </v-btn>
              <v-btn
                icon
                size="x-small"
                variant="tonal"
                color="error"
                @click.stop="confirmDeleteDevice(device)"
              >
                <v-icon size="12">mdi-delete-outline</v-icon>
              </v-btn>
            </div>
          </div>
        </div>
      </v-col>
    </v-row>

    <!-- Pagination -->
    <div class="d-flex justify-center mt-6" v-if="devices.meta?.last_page > 1">
      <v-pagination
        v-model="page"
        :length="devices.meta?.last_page"
        total-visible="7"
        rounded="lg"
        variant="flat"
        density="comfortable"
      />
    </div>

    <ConfirmDialog
      v-model="deleteDialog"
      title="Delete Device?"
      :message="`Permanently delete ${deviceToDelete?.name}? This cannot be undone.`"
      confirm-text="Delete"
      confirm-color="error"
      :loading="deleteLoading"
      @confirm="deleteDevice"
    />
  </div>
</template>

<style scoped>
/* ─ Table ─ */
.devices-table-wrap {
  border-radius: 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  overflow: hidden;
}

.devices-table {
  background: rgba(var(--v-theme-on-surface), 0.02) !important;
  cursor: pointer;
}

.device-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.device-dot--online {
  background: #34d399;
  box-shadow: 0 0 6px rgba(52, 211, 153, 0.4);
}
.device-dot--offline {
  background: rgba(var(--v-theme-on-surface), 0.2);
}
.device-dot--warning {
  background: #fbbf24;
}
.device-dot--critical {
  background: #f87171;
}
.device-dot--unknown {
  background: rgba(var(--v-theme-on-surface), 0.15);
}
.device-dot--disabled {
  background: #64748b;
  box-shadow: none;
}

.device-avatar {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.device-avatar--online {
  background: rgba(52, 211, 153, 0.12);
  color: #34d399;
}
.device-avatar--offline {
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.3);
}
.device-avatar--warning {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.device-avatar--critical {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.device-avatar--unknown {
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.3);
}
.device-avatar--disabled {
  background: rgba(100, 116, 139, 0.12);
  color: #64748b;
}

.device-name {
  font-size: 0.875rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.device-ip {
  font-size: 0.78rem;
  background: rgba(var(--v-theme-on-surface), 0.05);
  padding: 2px 7px;
  border-radius: 6px;
  font-family: monospace;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* ─ Grid cards ─ */
.device-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  padding: 18px;
  cursor: pointer;
  transition: all 0.2s ease;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.device-card:hover {
  border-color: rgba(var(--v-theme-primary), 0.2);
  background: rgba(var(--v-theme-on-surface), 0.04);
  transform: translateY(-2px);
}

.device-card__top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.device-card__icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.device-card__icon--online {
  background: rgba(52, 211, 153, 0.12);
  color: #34d399;
}
.device-card__icon--offline {
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.3);
}
.device-card__icon--warning {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.device-card__icon--critical {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.device-card__icon--unknown {
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.3);
}
.device-card__icon--disabled {
  background: rgba(100, 116, 139, 0.12);
  color: #64748b;
}

.device-card__status-badge {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  padding: 3px 9px;
  border-radius: 100px;
  letter-spacing: 0.05em;
}

.device-card__status-badge--online {
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}
.device-card__status-badge--offline {
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.3);
}
.device-card__status-badge--warning {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}
.device-card__status-badge--critical {
  background: rgba(248, 113, 113, 0.1);
  color: #f87171;
}
.device-card__status-badge--unknown {
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.3);
}
.device-card__status-badge--disabled {
  background: rgba(100, 116, 139, 0.1);
  color: #64748b;
}

.device-card__name {
  font-size: 0.95rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.device-card__ip {
  display: flex;
  align-items: center;
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
  font-family: monospace;
}

.device-card__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.device-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 6px;
}

.device-chip--info {
  background: rgba(96, 165, 250, 0.1);
  color: #60a5fa;
}
.device-chip--secondary {
  background: rgba(167, 139, 250, 0.1);
  color: #a78bfa;
}

.device-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.device-card__date {
  font-size: 0.72rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

.pulse-btn {
  animation: pulse-red 2s infinite;
}

@keyframes pulse-red {
  0% {
    box-shadow: 0 0 0 0 rgba(248, 113, 113, 0.5);
  }
  70% {
    box-shadow: 0 0 0 6px rgba(248, 113, 113, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(248, 113, 113, 0);
  }
}
</style>
