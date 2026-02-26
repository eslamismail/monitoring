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
const { getStatusColor } = useDeviceStatus();

const devices = ref({ data: [], total: 0, last_page: 1, current_page: 1 });
const groups = ref([]);
const search = ref("");
const status = ref(null);
const group = ref(null);
const page = ref(1);
const viewMode = ref("table");
const loading = ref(false);

const deleteDialog = ref(false);
const deviceToDelete = ref(null);

const tableHeaders = [
  { title: "Status", key: "status", width: "50px", sortable: false },
  { title: "Device", key: "name" },
  {
    title: "IP Address",
    key: "ip_address",
    align: "end",
    class: "d-none d-md-table-cell",
  },
  { title: "Actions", key: "actions", align: "end", sortable: false },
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

const fetchData = async (p = page.value) => {
  loading.value = true;
  page.value = p; // Ensure state is matching
  try {
    const params = {
      page: page.value,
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

watch([status, group], () => {
  page.value = 1;
  fetchData();
});
watch(page, () => fetchData());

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
        @click:row="
          (e, item) =>
            router.push({ name: 'devices.show', params: { id: item.item.id } })
        "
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
          <code>{{ item.ip_address }}</code>
        </template>
        <template v-slot:item.actions="{ item }">
          <div @click.stop>
            <v-btn
              icon
              size="x-small"
              variant="text"
              @click="
                router.push({
                  name: 'devices.show',
                  params: { id: item.id },
                })
              "
              ><v-icon>mdi-eye</v-icon></v-btn
            >
            <v-btn
              icon
              size="x-small"
              variant="text"
              color="error"
              @click="confirmDeleteDevice(item)"
              ><v-icon>mdi-delete</v-icon></v-btn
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
              {{ device.ip_address }}
            </div>

            <v-divider class="my-3"></v-divider>
          </v-card-text>
          <v-divider></v-divider>
          <v-card-actions class="px-4 py-3 bg-surface-light">
            <v-spacer></v-spacer>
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
              icon="mdi-delete"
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
</style>
