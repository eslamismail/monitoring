<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";

import { incidentService } from "@api";
import { formatDateTime, formatRelativeTime } from "@utils/format";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import type { Incident } from "@types";

const route = useRoute();
const router = useRouter();
const { getSeverityColor, getIncidentStatusColor } = useDeviceStatus();

const incident = ref<Incident | null>(null);
const history = ref<Incident[]>([]);
const loading = ref(true);

const fetchData = async () => {
  try {
    const [incRes, histRes] = await Promise.all([
      incidentService.getById(route.params.id as string),
      incidentService.getHistory(route.params.id as string),
    ]);
    incident.value = incRes;
    history.value = histRes.data.filter(
      (h: Incident) => h.id !== incident.value?.id,
    );
  } catch (err: any) {
    console.error("Failed to fetch incident or history:", err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => fetchData());

const acknowledge = async () => {
  try {
    if (!incident.value) return;
    await incidentService.acknowledge(incident.value.id);
    fetchData();
  } catch (err: any) {
    console.error("Acknowledge failed:", err);
  }
};

const resolve = async () => {
  try {
    if (!incident.value) return;
    await incidentService.resolve(incident.value.id);
    fetchData();
  } catch (err: any) {
    console.error("Resolve failed:", err);
  }
};
</script>

<template>
  <div>
    <div v-if="loading" class="pa-6">
      <v-skeleton-loader type="list-item-avatar-two-line" class="bg-transparent mb-6"></v-skeleton-loader>
      <v-row>
        <v-col cols="12" md="8">
          <v-skeleton-loader type="article" class="bg-transparent mb-6"></v-skeleton-loader>
          <v-skeleton-loader type="table" class="bg-transparent"></v-skeleton-loader>
        </v-col>
        <v-col cols="12" md="4">
          <v-skeleton-loader type="card" class="bg-transparent mb-6"></v-skeleton-loader>
          <v-skeleton-loader type="actions" class="bg-transparent"></v-skeleton-loader>
        </v-col>
      </v-row>
    </div>
    <div v-else-if="incident">
      <div class="d-flex align-center mb-6">
        <v-btn
          icon
          variant="text"
          @click="router.push({ name: 'incidents.index' })"
          class="mr-3"
          ><v-icon>mdi-arrow-left</v-icon></v-btn
        >
        <div>
          <h1 class="text-h4 font-weight-bold">Incident #{{ incident.id }}</h1>
          <p class="text-medium-emphasis mb-0">
            {{ incident.message }}
          </p>
        </div>
        <v-spacer />
        <v-chip :color="getIncidentStatusColor(incident.status)" class="mr-2">{{
          incident.status
        }}</v-chip>
        <v-chip :color="getSeverityColor(incident.severity)">{{
          incident.severity
        }}</v-chip>
      </div>

      <v-row>
        <v-col cols="12" md="8">
          <v-card class="pa-4 border" variant="flat">
            <v-card-title class="px-0">Incident Details</v-card-title>
            <v-list>
              <v-list-item
                title="Triggered At"
                :subtitle="formatDateTime(incident.triggered_at)"
              />
              <v-list-item
                v-if="incident.acknowledged_at"
                title="Acknowledged At"
                :subtitle="formatDateTime(incident.acknowledged_at)"
              />
              <v-list-item
                v-if="incident.resolved_at"
                title="Resolved At"
                :subtitle="formatDateTime(incident.resolved_at)"
              />
              <v-list-item
                v-if="incident.triggered_value"
                title="Triggered Value"
                :subtitle="String(incident.triggered_value)"
              />
            </v-list>
          </v-card>

          <v-card
            class="mt-6 pa-4 border"
            variant="flat"
            v-if="history.length > 0"
          >
            <v-card-title class="px-0">Device Ticket History</v-card-title>
            <v-table density="compact">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Severity</th>
                  <th>Date</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="ticket in history"
                  :key="ticket.id"
                  @click="
                    router.push({
                      name: 'incidents.show',
                      params: { id: ticket.id },
                    })
                  "
                  style="cursor: pointer"
                  class="text-caption"
                >
                  <td>
                    <v-chip
                      :color="getIncidentStatusColor(ticket.status)"
                      size="x-small"
                      variant="tonal"
                    >
                      {{ ticket.status }}
                    </v-chip>
                  </td>
                  <td>
                    <v-chip
                      :color="getSeverityColor(ticket.severity)"
                      size="x-small"
                    >
                      {{ ticket.severity }}
                    </v-chip>
                  </td>
                  <td>{{ formatRelativeTime(ticket.triggered_at) }}</td>
                  <td class="text-truncate" style="max-width: 200px">
                    {{ ticket.message }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-col>

        <v-col cols="12" md="4">
          <v-card
            class="mb-4 pa-4 border"
            variant="flat"
            v-if="incident.device"
          >
            <v-card-title class="px-0">Device Info</v-card-title>
            <div class="d-flex align-center mt-2">
              <v-avatar color="primary" variant="tonal" class="mr-3"
                ><v-icon>mdi-server</v-icon></v-avatar
              >
              <div>
                <div class="font-weight-bold">
                  {{ incident.device.name }}
                </div>
                <div class="text-caption">
                  {{ incident.device.ip_address }}
                </div>
              </div>
            </div>
            <v-btn
              block
              variant="tonal"
              class="mt-4"
              @click="
                router.push({
                  name: 'devices.show',
                  params: { id: incident.device.id },
                })
              "
              >View Device</v-btn
            >
          </v-card>

          <v-card class="pa-4 border" variant="flat">
            <v-card-title class="px-0">Actions</v-card-title>
            <v-btn
              v-if="incident.status === 'open'"
              block
              color="warning"
              variant="tonal"
              class="mb-2"
              @click="acknowledge"
              >Acknowledge</v-btn
            >
            <v-btn
              v-if="incident.status !== 'resolved'"
              block
              color="success"
              variant="tonal"
              @click="resolve"
              >Resolve</v-btn
            >
          </v-card>
        </v-col>
      </v-row>
    </div>
  </div>
</template>
