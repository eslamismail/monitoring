<script setup lang="ts">
import { ref, onMounted } from "vue";
import { ipLookupService, IpInfo } from "@api/ipLookupService";

const ip = ref("");
const loading = ref(false);
const result = ref<IpInfo | null>(null);
const searchHistory = ref<string[]>([]);

const lookupIp = async () => {
  if (!ip.value) return;

  loading.value = true;
  result.value = null;

  try {
    const data = await ipLookupService.lookup(ip.value);
    result.value = data;

    // Add to history if successful and not already there
    if (data.status === "success") {
      // Remove if exists to move to front, then unshift
      const newHistory = searchHistory.value.filter((h) => h !== ip.value);
      newHistory.unshift(ip.value);

      // Keep only top 5 unique
      searchHistory.value = newHistory.slice(0, 5);

      localStorage.setItem(
        "ip_lookup_history",
        JSON.stringify(searchHistory.value),
      );
    }
  } catch (error: any) {
    // Error is already handled globally by axios interceptor
  } finally {
    loading.value = false;
  }
};

const useHistoryItem = (item: string) => {
  ip.value = item;
  lookupIp();
};

onMounted(() => {
  const history = localStorage.getItem("ip_lookup_history");
  if (history) {
    const parsed = JSON.parse(history);
    if (Array.isArray(parsed)) {
      searchHistory.value = [...new Set(parsed)];
    }
  }
});

const getFlagEmoji = (countryCode?: string) => {
  if (!countryCode) return "";
  const codePoints = countryCode
    .toUpperCase()
    .split("")
    .map((char) => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
};
</script>

<template>
  <div class="ip-lookup">
    <div class="page-header mb-6">
      <h1 class="text-h4 font-weight-bold mb-2">IP Lookup</h1>
      <p class="text-medium-emphasis">
        Identify the geographical location, ISP, and other details of any IP
        address.
      </p>
    </div>

    <v-row>
      <v-col cols="12" md="8">
        <!-- Search Card -->
        <v-card class="search-card mb-6" elevation="0">
          <v-card-text class="pa-6">
            <v-form @submit.prevent="lookupIp">
              <div class="search-container">
                <v-text-field
                  v-model="ip"
                  label="Enter IP Address"
                  placeholder="e.g., 8.8.8.8"
                  variant="outlined"
                  hide-details
                  prepend-inner-icon="mdi-ip-network"
                  clearable
                  @click:clear="result = null"
                  :loading="loading"
                  class="search-input"
                  rounded="lg"
                ></v-text-field>
                <v-btn
                  color="primary"
                  size="large"
                  class="search-btn ml-4"
                  elevation="0"
                  :loading="loading"
                  @click="lookupIp"
                  rounded="lg"
                >
                  <v-icon left class="mr-2">mdi-magnify</v-icon>
                  Lookup
                </v-btn>
              </div>
            </v-form>

            <div
              v-if="searchHistory.length > 0"
              class="mt-4 d-flex align-center flex-wrap gap-2"
            >
              <span class="text-caption text-medium-emphasis mr-2"
                >Recent:</span
              >
              <v-chip
                v-for="item in searchHistory"
                :key="item"
                size="small"
                variant="tonal"
                class="cursor-pointer"
                @click="useHistoryItem(item)"
              >
                {{ item }}
              </v-chip>
            </div>
          </v-card-text>
        </v-card>

        <!-- Result Card -->
        <transition name="fade-up">
          <v-card
            v-if="result && result.status === 'success'"
            class="result-card"
            elevation="0"
          >
            <v-toolbar color="transparent" density="comfortable">
              <v-toolbar-title class="text-h6 font-weight-bold">
                <v-icon color="primary" class="mr-2"
                  >mdi-information-outline</v-icon
                >
                Information for {{ result.query }}
              </v-toolbar-title>
              <v-spacer></v-spacer>
              <v-chip color="success" size="small" variant="flat" class="mr-4">
                Active
              </v-chip>
            </v-toolbar>

            <v-divider></v-divider>

            <v-card-text class="pa-6">
              <v-row>
                <!-- Location Group -->
                <v-col cols="12">
                  <div class="section-title mb-4">
                    <v-icon color="primary" size="20" class="mr-2"
                      >mdi-map-marker-radius</v-icon
                    >
                    Geographic Location
                  </div>
                  <v-row>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">Continent</div>
                        <div class="info-value">
                          {{ result.continent }} ({{ result.continentCode }})
                        </div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">Country</div>
                        <div class="info-value d-flex align-center">
                          <span class="text-h6 mr-2">{{
                            getFlagEmoji(result.countryCode)
                          }}</span>
                          {{ result.country }} ({{ result.countryCode }})
                        </div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">Region / State</div>
                        <div class="info-value">
                          {{ result.regionName }} ({{ result.region }})
                        </div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">City</div>
                        <div class="info-value">
                          {{ result.city }}
                          {{ result.district ? `- ${result.district}` : "" }}
                        </div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">Postal Code</div>
                        <div class="info-value">{{ result.zip || "N/A" }}</div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">Timezone</div>
                        <div class="info-value">
                          {{ result.timezone }} (UTC
                          {{
                            result.offset !== undefined
                              ? (result.offset >= 0 ? "+" : "") +
                                result.offset / 3600
                              : "N/A"
                          }})
                        </div>
                      </div>
                    </v-col>
                  </v-row>
                </v-col>

                <v-col cols="12"><v-divider class="my-4"></v-divider></v-col>

                <!-- Network Group -->
                <v-col cols="12">
                  <div class="section-title mb-4">
                    <v-icon color="primary" size="20" class="mr-2"
                      >mdi-access-point-network</v-icon
                    >
                    Network & Infrastructure
                  </div>
                  <v-row>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">ISP</div>
                        <div class="info-value">{{ result.isp }}</div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">Organization</div>
                        <div class="info-value">{{ result.org || "N/A" }}</div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">AS / ASN</div>
                        <div class="info-value text-caption font-weight-bold">
                          {{ result.as }}
                        </div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="8">
                      <div class="info-group">
                        <div class="info-label">Reverse DNS</div>
                        <div class="info-value text-truncate">
                          {{ result.reverse || "N/A" }}
                        </div>
                      </div>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                      <div class="info-group">
                        <div class="info-label">Currency</div>
                        <div class="info-value">{{ result.currency }}</div>
                      </div>
                    </v-col>
                  </v-row>
                </v-col>

                <v-col cols="12"><v-divider class="my-4"></v-divider></v-col>

                <!-- Security & Properties -->
                <v-col cols="12">
                  <div class="section-title mb-4">
                    <v-icon color="primary" size="20" class="mr-2"
                      >mdi-shield-search</v-icon
                    >
                    Security & Properties
                  </div>
                  <v-row>
                    <v-col cols="12" sm="4">
                      <v-card
                        variant="tonal"
                        :color="result.mobile ? 'warning' : 'grey'"
                        class="pa-3 rounded-lg text-center"
                      >
                        <v-icon class="mb-1">{{
                          result.mobile
                            ? "mdi-cellphone-check"
                            : "mdi-cellphone-off"
                        }}</v-icon>
                        <div class="text-caption font-weight-bold">
                          Mobile Connection
                        </div>
                        <div class="text-h6">
                          {{ result.mobile ? "Yes" : "No" }}
                        </div>
                      </v-card>
                    </v-col>
                    <v-col cols="12" sm="4">
                      <v-card
                        variant="tonal"
                        :color="result.proxy ? 'error' : 'success'"
                        class="pa-3 rounded-lg text-center"
                      >
                        <v-icon class="mb-1">{{
                          result.proxy ? "mdi-vpn" : "mdi-shield-check"
                        }}</v-icon>
                        <div class="text-caption font-weight-bold">
                          Proxy / VPN / Tor
                        </div>
                        <div class="text-h6">
                          {{ result.proxy ? "Yes" : "No" }}
                        </div>
                      </v-card>
                    </v-col>
                    <v-col cols="12" sm="4">
                      <v-card
                        variant="tonal"
                        :color="result.hosting ? 'info' : 'grey'"
                        class="pa-3 rounded-lg text-center"
                      >
                        <v-icon class="mb-1">{{
                          result.hosting ? "mdi-server" : "mdi-home"
                        }}</v-icon>
                        <div class="text-caption font-weight-bold">
                          Data Center / Hosting
                        </div>
                        <div class="text-h6">
                          {{ result.hosting ? "Yes" : "No" }}
                        </div>
                      </v-card>
                    </v-col>
                  </v-row>
                </v-col>

                <v-col cols="12"><v-divider class="my-4"></v-divider></v-col>

                <!-- Map / Location Preview -->
                <v-col cols="12">
                  <div class="section-title mb-4">
                    <v-icon color="primary" size="20" class="mr-2"
                      >mdi-map-search</v-icon
                    >
                    Precise Location
                  </div>
                  <div class="location-preview">
                    <div class="preview-overlay text-center">
                      <div class="text-h6 font-weight-bold white--text mb-2">
                        {{ result?.lat }}, {{ result?.lon }}
                      </div>
                      <v-btn
                        variant="flat"
                        color="white"
                        size="large"
                        prepend-icon="mdi-open-in-new"
                        :href="`https://www.google.com/maps?q=${result?.lat},${result?.lon}`"
                        target="_blank"
                        rounded="pill"
                      >
                        View on Google Maps
                      </v-btn>
                    </div>
                    <div class="preview-bg">
                      <div
                        class="pulse-marker"
                        :style="{ left: '50%', top: '50%' }"
                      ></div>
                      <v-icon size="80" color="primary" class="bg-icon">
                        mdi-map-marker-radius
                      </v-icon>
                    </div>
                  </div>
                </v-col>
              </v-row>
            </v-card-text>
          </v-card>
        </transition>

        <!-- Empty State -->
        <v-card
          v-if="!result && !loading"
          class="empty-card d-flex flex-column align-center justify-center pa-12"
          elevation="0"
          variant="outlined"
        >
          <v-icon size="64" color="medium-emphasis" class="mb-4"
            >mdi-ip-network-outline</v-icon
          >
          <div class="text-h6 text-medium-emphasis">No data to display</div>
          <p class="text-body-2 text-disabled">
            Enter an IP address above to begin your search
          </p>
        </v-card>
      </v-col>

      <v-col cols="12" md="4">
        <!-- Sidebar Info -->
        <v-card class="info-sidebar mb-6" elevation="0">
          <v-card-text>
            <h3 class="text-subtitle-1 font-weight-bold mb-3">
              About IP Lookup
            </h3>
            <p class="text-body-2 text-medium-emphasis mb-4">
              This tool allows you to trace the origin of an IP address. It's
              useful for:
            </p>
            <ul class="info-list">
              <li>
                <v-icon size="14" color="primary" class="mr-2"
                  >mdi-check-circle</v-icon
                >
                Identifying suspicious connections
              </li>
              <li>
                <v-icon size="14" color="primary" class="mr-2"
                  >mdi-check-circle</v-icon
                >
                Verifying user locations
              </li>
              <li>
                <v-icon size="14" color="primary" class="mr-2"
                  >mdi-check-circle</v-icon
                >
                Troubleshooting network routes
              </li>
            </ul>
          </v-card-text>
        </v-card>

        <v-card class="bg-primary-lighten-5" elevation="0" rounded="xl">
          <v-card-text class="pa-6">
            <div class="d-flex align-center mb-4">
              <v-icon color="primary" class="mr-2">mdi-shield-check</v-icon>
              <span class="text-subtitle-2 font-weight-bold text-primary"
                >Privacy Note</span
              >
            </div>
            <p class="text-caption text-primary mb-0" style="opacity: 0.8">
              All lookups are performed through our secure backend. We do not
              store your lookup queries permanently.
            </p>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.ip-lookup {
  max-width: 1200px;
  margin: 0 auto;
}

.search-card {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 20px;
  background: rgb(var(--v-theme-surface));
}

.search-container {
  display: flex;
  align-items: center;
}

.result-card {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 24px;
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}

.section-title {
  font-size: 0.9rem;
  font-weight: 800;
  color: rgb(var(--v-theme-primary));
  text-transform: uppercase;
  letter-spacing: 0.05em;
  display: flex;
  align-items: center;
}

.info-group {
  margin-bottom: 8px;
}

.info-label {
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-bottom: 4px;
  display: flex;
  align-items: center;
}

.info-value {
  font-size: 1.1rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.location-preview {
  height: 200px;
  border-radius: 16px;
  background: rgba(var(--v-theme-primary), 0.05);
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.preview-bg {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1;
}

.bg-icon {
  opacity: 0.1;
}

.preview-overlay {
  position: relative;
  z-index: 2;
}

.pulse-marker {
  position: absolute;
  width: 20px;
  height: 20px;
  background: rgb(var(--v-theme-primary));
  border-radius: 50%;
  box-shadow: 0 0 0 rgba(var(--v-theme-primary), 0.4);
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-primary), 0.7);
  }
  70% {
    box-shadow: 0 0 0 20px rgba(var(--v-theme-primary), 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-primary), 0);
  }
}

.info-sidebar {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 20px;
}

.info-list {
  list-style: none;
  padding: 0;
}

.info-list li {
  margin-bottom: 12px;
  font-size: 0.875rem;
  display: flex;
  align-items: flex-start;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.empty-card {
  border: 2px dashed rgba(var(--v-theme-on-surface), 0.1) !important;
  border-radius: 24px;
}

.fade-up-enter-active,
.fade-up-leave-active {
  transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}

.fade-up-enter-from,
.fade-up-leave-to {
  opacity: 0;
  transform: translateY(20px);
}

.gap-2 {
  gap: 8px;
}
</style>
