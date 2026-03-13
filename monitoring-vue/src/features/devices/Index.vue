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
import socket from "@utils/socket";
import { formatUptime, formatDate, formatDateTime } from "@utils/format";
import type { Device, DeviceGroup, PaginatedResponse } from "@types";

const router = useRouter();
const { getStatusColor } = useDeviceStatus();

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
const groups = ref<DeviceGroup[]>([]);
const search = ref("");
const status = ref<string | null>(null);
const group = ref<number | null>(null);
const page = ref(1);
const viewMode = ref("table");
const loading = ref(false);

const deleteDialog = ref(false);
const deviceToDelete = ref<Device | null>(null);

const tableHeaders = [
  { title: "ID", key: "id", width: "50px", sortable: false },
  { title: "Status", key: "status", width: "50px", sortable: false },
  { title: "Device", key: "name" },
  { title: "CPU", key: "spec.cpu_cores", align: "center" as const },
  { title: "RAM", key: "spec.ram_total_gb", align: "center" as const },
  { title: "Uptime", key: "uptime", align: "center" as const },
  { title: "OS", key: "spec.os_name" },
  { title: "Version", key: "spec.os_version" },
  { title: "Polling", key: "polling_interval", align: "center" as const },
  {
    title: "IP Address",
    key: "ip_address",
    align: "end" as const,
    class: "d-none d-md-table-cell",
  },
  { title: "Added", key: "created_at", align: "end" as const },
  { title: "Actions", key: "actions", align: "end" as const, sortable: false },
];

const statusOptions = [
  { title: "All Status", value: null },
  {
    title: "Online",
    value: "online",
    icon: "mdi-check-circle",
    color: "success",
  },
  {
    title: "Offline",
    value: "offline",
    icon: "mdi-power-off",
    color: "grey",
  },
  { title: "Warning", value: "warning", icon: "mdi-alert", color: "warning" },
  {
    title: "Critical",
    value: "critical",
    icon: "mdi-alert-octagon",
    color: "error",
  },
];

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
      group: group.value || undefined,
    };
    const [devRes, groupRes] = await Promise.all([
      deviceService.getAll(params),
      deviceService.getGroups(),
    ]);

    // Handle paginated response correctly
    devices.value = devRes;

    // Fix: groupRes might be the array or { data: Array } depending on API version
    groups.value = Array.isArray(groupRes)
      ? groupRes
      : (groupRes as any).data || [];
  } catch (err) {
    console.error("Failed to fetch devices:", err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchData();
  socket.emit("join", "dashboard");

  timer = setInterval(() => {
    currentTime.value = moment();
  }, 1000);

  socket.on("dashboard.updated", (event: any) => {
    if (event.devices && Array.isArray(event.devices)) {
      // Create a map for quick lookup
      const deviceMap = new Map(event.devices.map((d: any) => [d.id, d]));

      // Update current page data
      devices.value.data = devices.value.data.map((d) => {
        const updated = deviceMap.get(d.id);
        if (updated) {
          return { ...d, ...updated };
        }
        return d;
      });
    }
  });

  socket.on("metrics.updated", (event: any) => {
    if (event.device_id && event.status) {
      const idx = devices.value.data.findIndex((d) => d.id === event.device_id);
      if (idx !== -1) {
        devices.value.data[idx].status = event.status;
      }
    }
  });
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
  socket.off("dashboard.updated");
  socket.off("metrics.updated");
  socket.emit("leave", "dashboard");
});

watch([status, group], () => {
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
    try {
      await deviceService.delete(deviceToDelete.value.id);
      deleteDialog.value = false;
      deviceToDelete.value = null;
      fetchData();
    } catch (err) {
      console.error("Delete failed:", err);
    }
  }
};

const handleRowClick = (_: any, { item }: { item: Device }) => {
  router.push({ name: "devices.show", params: { id: item.id } });
};
</script>

<template>
  <div>
    <PageHeader
      title="Devices"
      subtitle="Manage and monitor your SNMP-enabled devices"
    >
      <template #actions>
        <v-btn-toggle
          v-model="viewMode"
          mandatory
          variant="outlined"
          divided
          density="comfortable"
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
          @click="router.push({ name: 'devices.create' })"
          >Add Device</v-btn
        >
      </template>
    </PageHeader>

    <v-row class="mb-4">
      <v-col cols="6" sm="3">
        <StatCard
          :value="devices.meta.total || 0"
          label="Total"
          icon="mdi-devices"
          color="primary"
      /></v-col>
      <v-col cols="6" sm="3"
        ><StatCard
          :value="devices.data.filter((d) => d.status === 'online').length"
          label="Online"
          icon="mdi-check-circle-outline"
          color="success"
      /></v-col>
      <v-col cols="6" sm="3"
        ><StatCard
          :value="devices.data.filter((d) => d.status === 'warning').length"
          label="Warning"
          icon="mdi-alert-outline"
          color="warning"
      /></v-col>
      <v-col cols="6" sm="3"
        ><StatCard
          :value="
            devices.data.filter((d) =>
              ['critical', 'offline'].includes(d.status),
            ).length
          "
          label="Issues"
          icon="mdi-close-circle-outline"
          color="error"
      /></v-col>
    </v-row>

    <FilterBar>
      <v-col cols="12" md="5">
        <v-text-field
          v-model="search"
          label="Search..."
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
      <v-col cols="12" sm="6" md="3">
        <v-select
          v-model="group"
          label="Group"
          :items="[{ name: 'All Groups', id: null }, ...groups]"
          item-title="name"
          item-value="id"
          hide-details
        />
      </v-col>
      <v-col cols="12" md="1" class="d-flex justify-end"
        ><v-btn
          variant="tonal"
          :loading="loading"
          @click="
            page = 1;
            fetchData();
          "
          icon
          ><v-icon>mdi-magnify</v-icon></v-btn
        ></v-col
      >
    </FilterBar>
    <EmptyState
      v-if="!devices.data.length"
      icon="mdi-server-plus"
      title="No Devices Found"
      subtitle="Add your first device to start monitoring."
    >
      <template #action>
        <v-btn
          color="primary"
          size="large"
          prepend-icon="mdi-plus"
          @click="router.push({ name: 'devices.create' })"
          >Add Device</v-btn
        >
      </template>
    </EmptyState>

    <v-card v-else-if="viewMode === 'table'">
      <v-data-table
        :headers="tableHeaders"
        :items="devices.data"
        hover
        hide-default-footer
        @click:row="handleRowClick"
        style="cursor: pointer"
      >
        <template v-slot:item.status="{ item }">
          <span :class="['status-dot', item.status]"></span>
        </template>
        <template v-slot:item.name="{ item }">
          <div class="d-flex align-center py-2">
            <v-avatar
              :color="getStatusColor(item.status)"
              size="36"
              variant="tonal"
              class="mr-3"
            >
              <v-icon size="16">mdi-server</v-icon>
            </v-avatar>
            <div class="font-weight-medium">
              {{ item.name }}
            </div>
          </div>
        </template>
        <template v-slot:item.ip_address="{ item }">
          <code>{{ item.ip_address || item.ipAddress }}</code>
        </template>
        <template v-slot:item.spec.cpu_cores="{ item }">
          <span
            v-if="item.spec?.cpu_cores || item.spec?.cpuCores"
            class="text-caption"
            >{{ item.spec.cpu_cores || item.spec.cpuCores }} Cores</span
          >
          <span v-else class="text-medium-emphasis">—</span>
        </template>
        <template v-slot:item.spec.ram_total_gb="{ item }">
          <span
            v-if="item.spec?.ram_total_gb || item.spec?.ramTotalGb"
            class="text-caption"
            >{{ item.spec.ram_total_gb || item.spec.ramTotalGb }} GB</span
          >
          <span v-else class="text-medium-emphasis">—</span>
        </template>
        <template v-slot:item.uptime="{ item }">
          <v-chip size="small" label variant="tonal" color="info">
            {{ formatUptime(getUptimeValue(item) || 0) }}
          </v-chip>
        </template>
        <template v-slot:item.spec.os_name="{ item }">
          <div
            class="d-flex align-center"
            v-if="item.spec?.os_name || item.spec?.osName"
          >
            <v-icon size="14" class="mr-1" color="medium-emphasis">{{
              (item.spec.os_name || item.spec.osName || "")
                .toLowerCase()
                .includes("windows")
                ? "mdi-microsoft-windows"
                : "mdi-linux"
            }}</v-icon>
            <span class="text-caption">{{
              item.spec.os_name || item.spec.osName
            }}</span>
          </div>
          <span v-else class="text-medium-emphasis">—</span>
        </template>
        <template v-slot:item.spec.os_version="{ item }">
          <span
            v-if="item.spec?.os_version || item.spec?.osVersion"
            class="text-caption"
            >{{ item.spec.os_version || item.spec.osVersion }}</span
          >
          <span v-else class="text-medium-emphasis">—</span>
        </template>
        <template v-slot:item.polling_interval="{ item }">
          <v-chip size="x-small" label variant="tonal" color="secondary">
            {{
              formatUptime(item.polling_interval || item.pollingInterval || 0)
            }}
          </v-chip>
        </template>
        <template v-slot:item.created_at="{ item }">
          <span class="text-caption text-medium-emphasis">
            {{ formatDateTime(item.created_at || item.createdAt) }}
          </span>
        </template>
        <template v-slot:item.actions="{ item }">
          <div @click.stop>
            <v-btn
              v-if="item.latest_forensic_id || item.$extras?.latest_forensic_id"
              icon
              size="small"
              variant="flat"
              color="error"
              class="pulse-button mr-1"
              @click="
                router.push({
                  name: 'incidents.forensic',
                  params: {
                    id:
                      item.latest_forensic_id ||
                      item.$extras?.latest_forensic_id,
                  },
                })
              "
            >
              <v-icon size="16">mdi-magnify-scan</v-icon>
              <v-tooltip activator="parent" location="top"
                >View Incident Report</v-tooltip
              >
            </v-btn>
            <v-btn
              icon
              size="small"
              variant="text"
              @click="
                router.push({
                  name: 'devices.show',
                  params: { id: item.id },
                })
              "
              ><v-icon>mdi-eye-outline</v-icon></v-btn
            >
            <v-btn
              icon
              size="small"
              variant="text"
              color="error"
              @click="confirmDeleteDevice(item)"
              ><v-icon>mdi-delete-outline</v-icon></v-btn
            >
          </div>
        </template>
        <template #bottom></template>
      </v-data-table>
    </v-card>

    <v-row v-else-if="viewMode === 'grid'">
      <v-col
        v-for="device in devices.data"
        :key="device.id"
        cols="12"
        sm="6"
        md="4"
        lg="3"
      >
        <v-card
          hover
          @click="
            router.push({
              name: 'devices.show',
              params: { id: device.id },
            })
          "
        >
          <v-card-text class="pa-4">
            <div class="d-flex justify-space-between align-start mb-2">
              <v-avatar
                :color="getStatusColor(device.status)"
                size="48"
                variant="tonal"
              >
                <v-icon size="24">mdi-server</v-icon>
              </v-avatar>
              <v-chip
                :color="getStatusColor(device.status)"
                size="small"
                variant="flat"
                class="text-uppercase font-weight-bold"
              >
                {{ device.status }}
              </v-chip>
            </div>

            <div
              class="text-h6 font-weight-bold mb-1 text-truncate"
              :title="device.name"
            >
              {{ device.name }}
            </div>
            <div class="text-body-2 text-medium-emphasis d-flex align-center">
              <v-icon size="14" class="mr-1">mdi-ip-network</v-icon>
              {{ device.ip_address || device.ipAddress }}
            </div>

            <div class="text-caption text-medium-emphasis mb-2">
              Added: {{ formatDate(device.created_at || device.createdAt) }}
            </div>

            <div v-if="device.spec" class="mt-2 d-flex flex-wrap gap-2">
              <v-chip
                size="x-small"
                variant="tonal"
                color="info"
                density="comfortable"
              >
                <v-icon start size="12">mdi-cpu-64-bit</v-icon>
                {{ device.spec.cpu_cores || device.spec.cpuCores }}
              </v-chip>
              <v-chip
                size="x-small"
                variant="tonal"
                color="secondary"
                density="comfortable"
              >
                <v-icon start size="12">mdi-memory</v-icon>
                {{ device.spec.ram_total_gb || device.spec.ramTotalGb }}G
              </v-chip>
              <v-chip
                size="x-small"
                variant="tonal"
                color="info"
                density="comfortable"
              >
                <v-icon start size="12">mdi-clock-outline</v-icon>
                {{ formatUptime(getUptimeValue(device) || 0) }}
              </v-chip>
              <v-chip
                v-if="device.spec.os_name || device.spec.osName"
                size="x-small"
                variant="tonal"
                color="orange"
                density="comfortable"
              >
                <v-icon start size="12">{{
                  (device.spec.os_name || device.spec.osName || "")
                    .toLowerCase()
                    .includes("windows")
                    ? "mdi-microsoft-windows"
                    : "mdi-linux"
                }}</v-icon>
                {{ device.spec.os_name || device.spec.osName }}
              </v-chip>
              <v-chip
                size="x-small"
                variant="tonal"
                color="secondary"
                density="comfortable"
              >
                <v-icon start size="12">mdi-refresh</v-icon>
                {{
                  formatUptime(
                    device.polling_interval || device.pollingInterval || 0,
                  )
                }}
              </v-chip>
            </div>
            <div v-else class="mt-2 text-caption text-medium-emphasis italic">
              No specs collected
            </div>

            <v-divider class="my-3"></v-divider>
          </v-card-text>
          <v-divider></v-divider>
          <v-card-actions class="px-4 py-3 bg-surface-light">
            <v-spacer></v-spacer>
            <v-btn
              v-if="
                device.latest_forensic_id || device.$extras?.latest_forensic_id
              "
              variant="flat"
              color="error"
              size="small"
              class="pulse-button mr-2"
              @click.stop="
                router.push({
                  name: 'incidents.forensic',
                  params: {
                    id:
                      device.latest_forensic_id ||
                      device.$extras?.latest_forensic_id,
                  },
                })
              "
            >
              <v-icon start>mdi-magnify-scan</v-icon>
              Report
            </v-btn>
            <v-btn
              variant="tonal"
              size="small"
              @click.stop="
                router.push({
                  name: 'devices.show',
                  params: { id: device.id },
                })
              "
            >
              View
            </v-btn>
            <v-btn
              variant="tonal"
              color="error"
              size="small"
              icon="mdi-delete-outline"
              @click.stop="confirmDeleteDevice(device)"
            >
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <div class="d-flex justify-center mt-6">
      <v-pagination
        v-model="page"
        :length="devices.meta?.last_page"
        total-visible="7"
      ></v-pagination>
    </div>

    <ConfirmDialog
      v-model="deleteDialog"
      title="Delete Device?"
      :message="`Delete ${deviceToDelete?.name}?`"
      confirm-text="Delete"
      confirm-color="error"
      @confirm="deleteDevice"
    />
  </div>
</template>

<style scoped>
.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
}
.online {
  background-color: #4caf50;
}
.offline {
  background-color: #9e9e9e;
}
.warning {
  background-color: #ffc107;
}
.critical {
  background-color: #f44336;
}
.pulse-button {
  animation: pulse-red 2s infinite;
}

@keyframes pulse-red {
  0% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(255, 82, 82, 0.7);
  }
  70% {
    transform: scale(1);
    box-shadow: 0 0 0 10px rgba(255, 82, 82, 0);
  }
  100% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(255, 82, 82, 0);
  }
}
</style>
