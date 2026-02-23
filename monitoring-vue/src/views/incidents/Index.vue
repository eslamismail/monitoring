<script setup>
import { ref, onMounted, watch } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "../../components/PageHeader.vue";
import StatCard from "../../components/StatCard.vue";
import EmptyState from "../../components/EmptyState.vue";
import FilterBar from "../../components/FilterBar.vue";
import { useDeviceStatus } from "../../composables/useDeviceStatus";
import axios from "../../utils/axios";
import socket from "../../utils/socket";
import moment from "moment";

const router = useRouter();
const {
  getSeverityColor,
  getSeverityIcon,
  getIncidentStatusColor,
  getIncidentStatusIcon,
} = useDeviceStatus();

const incidents = ref({ data: [], total: 0, last_page: 1, current_page: 1 });
const stats = ref({ open: 0, acknowledged: 0, resolved: 0 });
const loading = ref(false);
const filterStatus = ref("open");
const filterSeverity = ref(null);
const selected = ref([]);

const fetchData = async (page = 1) => {
  loading.value = true;
  try {
    const params = {
      page,
      status: filterStatus.value || undefined,
      severity: filterSeverity.value || undefined,
    };
    const [incRes, statsRes] = await Promise.all([
      axios.get("/incidents", { params }),
      axios.get("/incidents/stats"),
    ]);
    incidents.value = incRes.data;
    stats.value = {
      open: statsRes.data.open,
      acknowledged: statsRes.data.acknowledged,
      resolved: statsRes.data.resolved_24h,
    };
  } catch (err) {
    console.error("Failed to fetch incidents:", err);
  } finally {
    loading.value = false;
  }
};

import { onUnmounted } from "vue";

onMounted(() => {
  fetchData();

  socket.on("alert.triggered", (event) => {
    // Only add to the list if we are viewing page 1 and open incidents
    if (filterStatus.value === "open" && incidents.value.current_page === 1) {
      incidents.value.data.unshift({
        id: event.incident_id,
        device_name: event.device_name,
        message: event.message,
        severity: event.severity,
        status: "open",
        triggered_at: event.updated_at || new Date().toISOString(),
      });
      // Pop the last one if we exceed the page items
      if (incidents.value.data.length > 15) {
        incidents.value.data.pop();
      }
    }
    stats.value.open++;
  });
});

onUnmounted(() => {
  socket.off("alert.triggered");
});

watch([filterStatus, filterSeverity], () => fetchData(1));

const acknowledgeIncident = async (id) => {
  try {
    await axios.post(`/incidents/${id}/acknowledge`);
    fetchData(incidents.value.current_page);
  } catch (err) {
    console.error("Acknowledge failed:", err);
  }
};

const resolveIncident = async (id) => {
  try {
    await axios.post(`/incidents/${id}/resolve`);
    fetchData(incidents.value.current_page);
  } catch (err) {
    console.error("Resolve failed:", err);
  }
};

const onPageChange = (page) => fetchData(page);
</script>

<template>
  <div>
    <PageHeader title="Incidents" subtitle="Manage monitoring alerts" />

    <v-row class="mb-4">
      <v-col cols="4"
        ><StatCard
          :value="stats.open"
          label="Open"
          color="error"
          clickable
          @click="filterStatus = 'open'"
      /></v-col>
      <v-col cols="4"
        ><StatCard
          :value="stats.acknowledged"
          label="Acknowledged"
          color="warning"
          clickable
          @click="filterStatus = 'acknowledged'"
      /></v-col>
      <v-col cols="4"
        ><StatCard
          :value="stats.resolved"
          label="Resolved"
          color="success"
          clickable
          @click="filterStatus = 'resolved'"
      /></v-col>
    </v-row>

    <FilterBar>
      <v-col cols="6">
        <v-select
          v-model="filterStatus"
          label="Status"
          :items="['open', 'acknowledged', 'resolved']"
          clearable
          hide-details
        />
      </v-col>
      <v-col cols="6">
        <v-select
          v-model="filterSeverity"
          label="Severity"
          :items="['critical', 'warning', 'info']"
          clearable
          hide-details
        />
      </v-col>
    </FilterBar>

    <EmptyState
      v-if="incidents.data.length === 0"
      title="No Incidents"
      subtitle="All systems normal"
      icon="mdi-check-circle"
      icon-color="success"
    />

    <v-card v-else class="mt-4">
      <v-table hover>
        <thead>
          <tr>
            <th>Severity</th>
            <th>Device</th>
            <th>Message</th>
            <th>Status</th>
            <th>Triggered</th>
            <th class="text-end">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="inc in incidents.data"
            :key="inc.id"
            @click="
              router.push({
                name: 'incidents.show',
                params: { id: inc.id },
              })
            "
            style="cursor: pointer"
          >
            <td>
              <v-chip :color="getSeverityColor(inc.severity)" size="small">
                <v-icon start size="14">{{
                  getSeverityIcon(inc.severity)
                }}</v-icon
                >{{ inc.severity }}
              </v-chip>
            </td>
            <td>{{ inc.device_name }}</td>
            <td>{{ inc.message }}</td>
            <td>
              <v-chip
                :color="getIncidentStatusColor(inc.status)"
                size="small"
                variant="tonal"
              >
                <v-icon start size="14">{{
                  getIncidentStatusIcon(inc.status)
                }}</v-icon
                >{{ inc.status }}
              </v-chip>
            </td>
            <td>
              <span class="text-caption">{{
                moment(inc.triggered_at).fromNow()
              }}</span>
            </td>
            <td class="text-end" @click.stop>
              <v-btn
                v-if="inc.status === 'open'"
                icon
                variant="text"
                color="warning"
                @click="acknowledgeIncident(inc.id)"
                ><v-icon>mdi-eye</v-icon></v-btn
              >
              <v-btn
                v-if="inc.status !== 'resolved'"
                icon
                variant="text"
                color="success"
                @click="resolveIncident(inc.id)"
                ><v-icon>mdi-check</v-icon></v-btn
              >
            </td>
          </tr>
        </tbody>
      </v-table>
      <v-divider v-if="incidents.last_page > 1" />
      <div v-if="incidents.last_page > 1" class="pa-4 d-flex justify-center">
        <v-pagination
          v-model="incidents.current_page"
          :length="incidents.last_page"
          @update:model-value="onPageChange"
          total-visible="7"
        />
      </div>
    </v-card>
  </div>
</template>
