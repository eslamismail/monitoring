<script setup lang="ts">
import { ref, onMounted, watch } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
import EmptyState from "@base/EmptyState.vue";
import FilterBar from "@common/FilterBar.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { useFormatters } from "@composables/useFormatters";
import { alertService, deviceService } from "@api";
import type { Device } from "@types";

const router = useRouter();
const { getSeverityColor, getSeverityIcon } = useDeviceStatus();
const { getOperatorLabel } = useFormatters();

const alerts = ref<any[]>([]);
const devices = ref<Device[]>([]);
const loading = ref(false);
const filterDevice = ref(null);
const filterSeverity = ref(null);
const filterMetricType = ref(null);

const deleteDialog = ref(false);
const alertToDelete = ref<any>(null);

const fetchData = async () => {
  loading.value = true;
  try {
    const [alertsRes, devicesRes] = await Promise.all([
      alertService.getAll({
        device: filterDevice.value,
        severity: filterSeverity.value,
        metric_type: filterMetricType.value,
      }),
      deviceService.getAll(),
    ]);
    const rawAlerts = (alertsRes as any).data || alertsRes;
    alerts.value = rawAlerts.map((a: any) => ({
      ...a,
      is_active: Boolean(a.is_active ?? a.isActive),
    }));
    devices.value = devicesRes.data;
  } catch (err: any) {
    console.error("Failed to fetch alerts:", err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => fetchData());
watch([filterDevice, filterSeverity, filterMetricType], () => fetchData());

const toggleAlert = async (alert: any) => {
  try {
    await alertService.toggle(alert.id, alert.is_active);
  } catch (err: any) {
    alert.is_active = !alert.is_active; // Revert on error
    console.error("Toggle failed:", err);
  }
};

const confirmDeleteAlert = (alert: any) => {
  alertToDelete.value = alert;
  deleteDialog.value = true;
};

const deleteAlert = async () => {
  if (!alertToDelete.value) return;
  try {
    if (!alertToDelete.value) return;
    await alertService.delete(alertToDelete.value.id);
    alerts.value = alerts.value.filter(
      (a: any) => a.id !== alertToDelete.value.id,
    );
    deleteDialog.value = false;
  } catch (err: any) {
    console.error("Delete failed:", err);
  }
};
</script>

<template>
  <div>
    <PageHeader title="Alerts" subtitle="Configure monitoring thresholds">
      <template #actions>
        <v-btn
          color="primary"
          @click="router.push({ name: 'alerts.create' })"
          prepend-icon="mdi-plus"
          >Create Alert</v-btn
        >
      </template>
    </PageHeader>

    <FilterBar>
      <v-col cols="12" sm="4"
        ><v-select
          v-model="filterDevice"
          label="Device"
          :items="devices"
          item-title="name"
          item-value="id"
          clearable
          hide-details
      /></v-col>
      <v-col cols="12" sm="4"
        ><v-select
          v-model="filterSeverity"
          label="Severity"
          :items="['critical', 'warning', 'info']"
          clearable
          hide-details
      /></v-col>
      <v-col cols="12" sm="4"
        ><v-select
          v-model="filterMetricType"
          label="Metric Type"
          :items="[
            { title: 'CPU', value: 'cpu' },
            { title: 'Memory', value: 'memory' },
            { title: 'Disk', value: 'disk' },
            { title: 'Uptime', value: 'uptime' },
            { title: 'Offline', value: 'offline' },
            { title: 'AI Anomaly', value: 'ai_anomaly' },
          ]"
          item-title="title"
          item-value="value"
          clearable
          hide-details
      /></v-col>
    </FilterBar>

    <EmptyState
      v-if="alerts.length === 0"
      title="No Alerts"
      subtitle="Create your first alert"
      icon="mdi-bell-off"
    />

    <v-row v-else class="mt-4">
      <v-col v-for="alert in alerts" :key="alert.id" cols="12" md="6" lg="4">
        <v-card :class="{ 'opacity-60': !alert.is_active }" height="100%">
          <v-card-text class="pa-5">
            <div class="d-flex align-start mb-4">
              <v-avatar
                :color="getSeverityColor(alert.severity)"
                size="40"
                variant="tonal"
                class="mr-3"
                ><v-icon>{{
                  getSeverityIcon(alert.severity)
                }}</v-icon></v-avatar
              >
              <div class="flex-grow-1">
                <div class="font-weight-bold text-truncate">
                  {{ alert.name }}
                </div>
                <div class="text-caption text-medium-emphasis">
                  {{ alert.device?.name || "All Devices" }}
                </div>
              </div>
              <v-switch
                v-model="alert.is_active"
                @change="toggleAlert(alert)"
                @click.stop
                color="success"
                hide-details
                density="compact"
              />
            </div>
            <v-chip
              :color="getSeverityColor(alert.severity)"
              size="x-small"
              class="mr-1"
              >{{ alert.severity }}</v-chip
            >
            <v-chip size="x-small" variant="outlined"
              >{{ alert.metric_type }}
              {{ getOperatorLabel(alert.operator) }}
              {{
                alert.metric_type === "uptime"
                  ? alert.threshold >= 60
                    ? (alert.threshold / 60).toFixed(1) + "h"
                    : alert.threshold + "m"
                  : alert.metric_type === "offline"
                    ? alert.threshold
                    : alert.threshold + "%"
              }}</v-chip
            >
          </v-card-text>
          <v-divider />
          <v-card-actions>
            <v-btn
              size="small"
              variant="text"
              @click="
                router.push({
                  name: 'alerts.edit',
                  params: { id: alert.id },
                })
              "
              prepend-icon="mdi-pencil-outline"
              >Edit</v-btn
            >
            <v-spacer />
            <v-btn
              size="small"
              icon
              variant="text"
              color="error"
              @click="confirmDeleteAlert(alert)"
              ><v-icon>mdi-delete-outline</v-icon></v-btn
            >
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <ConfirmDialog
      v-model="deleteDialog"
      title="Delete Alert?"
      @confirm="deleteAlert"
    />
  </div>
</template>
