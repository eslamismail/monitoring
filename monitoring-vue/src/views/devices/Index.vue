<script setup>
import { ref, watch, onMounted, onUnmounted, computed } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "../../components/PageHeader.vue";
import EmptyState from "../../components/EmptyState.vue";
import FilterBar from "../../components/FilterBar.vue";
import StatCard from "../../components/StatCard.vue";
import ConfirmDialog from "../../components/ConfirmDialog.vue";
import { useDeviceStatus } from "../../composables/useDeviceStatus";
import axios from "../../utils/axios";
import socket from "../../utils/socket";
import moment from "moment";

const router = useRouter();
const { getStatusColor, getStatusIcon } = useDeviceStatus();

const devices = ref({ data: [], total: 0, last_page: 1, current_page: 1 });
const groups = ref([]);
const search = ref("");
const status = ref(null);
const group = ref(null);
const viewMode = ref("table");
const loading = ref(false);

const deleteDialog = ref(false);
const deviceToDelete = ref(null);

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

const fetchData = async (page = 1) => {
  loading.value = true;
  try {
    const params = {
      page,
      search: search.value || undefined,
      status: status.value || undefined,
      group: group.value || undefined,
    };
    const [devRes, groupRes] = await Promise.all([
      axios.get("/devices", { params }),
      axios.get("/device-groups"),
    ]);
    // NestJS response might be slightly different than Laravel's LengthAwarePaginator
    // But I'll adapt it to match the expected structure
    devices.value = devRes.data.data
      ? devRes.data
      : {
          data: devRes.data,
          total: devRes.data.length,
          last_page: 1,
          current_page: 1,
        };
    groups.value = groupRes.data;
  } catch (err) {
    console.error("Failed to fetch devices:", err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchData();

  socket.on("metrics.updated", (event) => {
    if (event.device_id && event.status) {
      const idx = devices.value.data.findIndex((d) => d.id === event.device_id);
      if (idx !== -1) {
        devices.value.data[idx].status = event.status;
      }
    }
  });
});

onUnmounted(() => {
  socket.off("metrics.updated");
});

watch([status, group], () => fetchData());

const confirmDeleteDevice = (device) => {
  deviceToDelete.value = device;
  deleteDialog.value = true;
};

const deleteDevice = async () => {
  if (deviceToDelete.value) {
    try {
      await axios.delete(`/devices/${deviceToDelete.value.id}`);
      deleteDialog.value = false;
      deviceToDelete.value = null;
      fetchData();
    } catch (err) {
      console.error("Delete failed:", err);
    }
  }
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
          :value="devices?.meta?.total || devices?.total || 0"
          label="Total"
          color="primary"
      /></v-col>
      <v-col cols="6" sm="3"
        ><StatCard
          :value="devices.data.filter((d) => d.status === 'online').length"
          label="Online"
          color="success"
      /></v-col>
      <v-col cols="6" sm="3"
        ><StatCard
          :value="devices.data.filter((d) => d.status === 'warning').length"
          label="Warning"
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
          @keyup.enter="fetchData()"
          @click:clear="
            search = '';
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
        ><v-btn variant="tonal" :loading="loading" @click="fetchData()" icon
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
      <v-table hover>
        <thead>
          <tr>
            <th style="width: 50px">Status</th>
            <th>Device</th>
            <th class="d-none d-md-table-cell">IP Address</th>
            <th class="text-end">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="device in devices.data"
            :key="device.id"
            @click="
              router.push({
                name: 'devices.show',
                params: { id: device.id },
              })
            "
            style="cursor: pointer"
          >
            <td>
              <span :class="['status-dot', device.status]"></span>
            </td>
            <td>
              <div class="d-flex align-center py-2">
                <v-avatar
                  :color="getStatusColor(device.status)"
                  size="36"
                  variant="tonal"
                  class="mr-3"
                  ><v-icon size="16">mdi-server</v-icon></v-avatar
                >
                <div class="font-weight-medium">
                  {{ device.name }}
                </div>
              </div>
            </td>
            <td class="d-none d-md-table-cell">
              <code>{{ device.ip_address }}</code>
            </td>
            <td class="text-end" @click.stop>
              <v-btn
                icon
                size="x-small"
                variant="text"
                @click="
                  router.push({
                    name: 'devices.show',
                    params: { id: device.id },
                  })
                "
                ><v-icon>mdi-eye</v-icon></v-btn
              >
              <v-btn
                icon
                size="x-small"
                variant="text"
                color="error"
                @click="confirmDeleteDevice(device)"
                ><v-icon>mdi-delete</v-icon></v-btn
              >
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card>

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
</style>
