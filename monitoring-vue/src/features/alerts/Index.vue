<script setup lang="ts">
import { ref, onMounted, watch } from "vue";
import PageHeader from "@common/PageHeader.vue";
import EmptyState from "@base/EmptyState.vue";
import FilterBar from "@common/FilterBar.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import AlertDialog from "./partials/AlertDialog.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { useFormatters } from "@composables/useFormatters";
import { alertService } from "@api";
import { useAuthStore } from "@stores/auth";

const authStore = useAuthStore();

const { getSeverityColor, getSeverityIcon } = useDeviceStatus();
const { getOperatorLabel } = useFormatters();

const alerts = ref<any[]>([]);
const loading = ref(false);
const filterSeverity = ref(null);
const filterMetricType = ref(null);

const alertDialog = ref(false);
const deleteDialog = ref(false);
const deleteLoading = ref(false);
const alertToDelete = ref<any>(null);
const alertToEdit = ref<any>(null);

const fetchData = async () => {
  loading.value = true;
  try {
    const alertsRes = await alertService.getAll({
      severity: filterSeverity.value,
      metric_type: filterMetricType.value,
    });
    const rawAlerts = (alertsRes as any).data || alertsRes;
    alerts.value = rawAlerts.map((a: any) => ({
      ...a,
      is_active: Boolean(a.is_active ?? a.isActive),
    }));
  } catch (err: any) {
  } finally {
    loading.value = false;
  }
};

onMounted(() => fetchData());
watch([filterSeverity, filterMetricType], () => fetchData());

const toggleAlert = async (alert: any) => {
  try {
    await alertService.toggle(alert.id, alert.is_active);
  } catch (err: any) {
    alert.is_active = !alert.is_active;
  }
};

const confirmDeleteAlert = (alert: any) => {
  alertToDelete.value = alert;
  deleteDialog.value = true;
};
const deleteAlert = async () => {
  if (!alertToDelete.value) return;
  deleteLoading.value = true;
  try {
    await alertService.delete(alertToDelete.value.id);
    alerts.value = alerts.value.filter(
      (a: any) => a.id !== alertToDelete.value.id,
    );
    deleteDialog.value = false;
  } catch (err: any) {
  } finally {
    deleteLoading.value = false;
  }
};

const openCreate = () => {
  alertToEdit.value = null;
  alertDialog.value = true;
};

const openEdit = (alert: any) => {
  alertToEdit.value = alert;
  alertDialog.value = true;
};
</script>

<template>
  <div>
    <PageHeader
      title="Alerts"
      subtitle="Configure monitoring thresholds and notification rules"
    >
      <template #actions>
        <v-btn
          color="primary"
          prepend-icon="mdi-plus"
          rounded="lg"
          elevation="0"
          @click="openCreate"
          >Create Alert</v-btn
        >
      </template>
    </PageHeader>

    <FilterBar>
      <v-col cols="12" sm="6">
        <v-select
          v-model="filterSeverity"
          label="Severity"
          :items="['critical', 'warning', 'info']"
          clearable
          hide-details
        />
      </v-col>
      <v-col cols="12" sm="6">
        <v-select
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
        />
      </v-col>
    </FilterBar>

    <!-- Loading skeleton -->
    <v-row v-if="loading" class="mt-4">
      <v-col v-for="n in 6" :key="n" cols="12" md="6" lg="4">
        <v-skeleton-loader type="card" class="rounded-xl" />
      </v-col>
    </v-row>

    <EmptyState
      v-else-if="alerts.length === 0"
      title="No Alerts Configured"
      subtitle="Create your first alert to start receiving notifications when thresholds are breached."
      icon="mdi-bell-off-outline"
    />

    <v-row v-else class="mt-4">
      <v-col v-for="alert in alerts" :key="alert.id" cols="12" md="6" lg="4">
        <div
          class="alert-card"
          :class="{ 'alert-card--inactive': !alert.is_active }"
        >
          <!-- Card header -->
          <div class="alert-card__header">
            <div
              class="alert-card__icon-wrap"
              :class="`alert-card__icon-wrap--${alert.severity}`"
            >
              <v-icon size="18" :color="getSeverityColor(alert.severity)">{{
                getSeverityIcon(alert.severity)
              }}</v-icon>
            </div>
            <div class="alert-card__info">
              <div class="alert-card__name">{{ alert.name }}</div>
              <div class="alert-card__scope">
                {{
                  alert.user && authStore.isAdmin
                    ? `User: ${alert.user.name || alert.user.email}`
                    : "Global — All Devices"
                }}
              </div>
            </div>
            <v-switch
              v-model="alert.is_active"
              @change="toggleAlert(alert)"
              @click.stop
              color="success"
              hide-details
              density="compact"
              class="flex-shrink-0"
              :disabled="
                (alert.metric_type === 'ai_anomaly' || !alert.user_id) &&
                !authStore.isAdmin
              "
            />
          </div>

          <!-- Rule display -->
          <div class="alert-card__rule">
            <span class="alert-card__metric">{{ alert.metric_type }}</span>
            <span class="alert-card__operator">{{
              getOperatorLabel(alert.operator)
            }}</span>
            <span class="alert-card__threshold">
              {{
                alert.metric_type === "uptime"
                  ? alert.threshold >= 60
                    ? (alert.threshold / 60).toFixed(1) + "h"
                    : alert.threshold + "m"
                  : alert.metric_type === "offline"
                    ? alert.threshold
                    : alert.threshold + "%"
              }}
            </span>
            <span
              class="alert-card__severity-tag"
              :class="`alert-card__severity-tag--${alert.severity}`"
            >
              {{ alert.severity }}
            </span>
          </div>

          <!-- Actions -->
          <div class="alert-card__footer">
            <button
              class="alert-card__edit-btn"
              @click="openEdit(alert)"
              :disabled="
                (alert.metric_type === 'ai_anomaly' || !alert.user_id) &&
                !authStore.isAdmin
              "
            >
              <v-icon size="14" class="mr-1">mdi-pencil-outline</v-icon>
              {{
                alert.metric_type === "ai_anomaly" || !alert.user_id
                  ? "System Managed"
                  : "Edit"
              }}
            </button>

            <button
              class="alert-card__delete-btn"
              @click="confirmDeleteAlert(alert)"
              v-if="alert.metric_type !== 'ai_anomaly' && alert.user_id"
            >
              <v-icon size="14">mdi-delete-outline</v-icon>
            </button>
          </div>
        </div>
      </v-col>
    </v-row>

    <AlertDialog
      v-model="alertDialog"
      :alert="alertToEdit"
      @saved="fetchData"
    />

    <ConfirmDialog
      v-model="deleteDialog"
      title="Delete Alert?"
      :message="`Delete alert '${alertToDelete?.name}'? This cannot be undone.`"
      confirm-text="Delete"
      confirm-color="error"
      :loading="deleteLoading"
      @confirm="deleteAlert"
    />
  </div>
</template>

<style scoped>
.alert-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  padding: 18px;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 14px;
  transition: border-color 0.15s;
}

.alert-card:hover {
  border-color: rgba(var(--v-theme-primary), 0.15);
}

.alert-card--inactive {
  opacity: 0.5;
}

/* Header */
.alert-card__header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.alert-card__icon-wrap {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.alert-card__icon-wrap--critical {
  background: rgba(248, 113, 113, 0.12);
}
.alert-card__icon-wrap--warning {
  background: rgba(251, 191, 36, 0.12);
}
.alert-card__icon-wrap--info {
  background: rgba(96, 165, 250, 0.12);
}

.alert-card__info {
  flex: 1;
  min-width: 0;
}

.alert-card__name {
  font-size: 0.9rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 2px;
}

.alert-card__scope {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
}

/* Rule */
.alert-card__rule {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 10px 12px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border-radius: 10px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}

.alert-card__metric {
  font-size: 0.8rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.8);
  font-family: monospace;
}

.alert-card__operator {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.alert-card__threshold {
  font-size: 0.8rem;
  font-weight: 700;
  color: rgb(var(--v-theme-primary));
  font-variant-numeric: tabular-nums;
}

.alert-card__severity-tag {
  margin-left: auto;
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 8px;
  border-radius: 6px;
}

.alert-card__severity-tag--critical {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.alert-card__severity-tag--warning {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.alert-card__severity-tag--info {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}

/* Footer */
.alert-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.alert-card__edit-btn {
  display: flex;
  align-items: center;
  background: transparent;
  border: none;
  cursor: pointer;
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.5);
  padding: 5px 10px;
  border-radius: 8px;
  transition: all 0.15s;
}

.alert-card__edit-btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.85);
}

.alert-card__delete-btn {
  display: flex;
  align-items: center;
  background: transparent;
  border: none;
  cursor: pointer;
  color: rgba(var(--v-theme-error), 0.6);
  padding: 5px 8px;
  border-radius: 8px;
  transition: all 0.15s;
}

.alert-card__delete-btn:hover {
  background: rgba(var(--v-theme-error), 0.08);
  color: rgb(var(--v-theme-error));
}
</style>
