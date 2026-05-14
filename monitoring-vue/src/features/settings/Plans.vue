<template>
  <v-container fluid class="pa-0 plans-page">
    <!-- Hero Header -->
    <div class="hero-header pa-12 pb-16">
      <div
        class="d-flex align-center justify-space-between max-width-xl mx-auto"
      >
        <div class="hero-content">
          <v-chip
            color="primary"
            variant="tonal"
            size="small"
            class="mb-4 font-weight-black"
            >PRICING & PLANS</v-chip
          >
          <h1 class="text-h2 font-weight-black text-primary mb-4">
            Scale your <span class="text-gradient">Potential</span>
          </h1>
          <p class="text-h6 text-medium-emphasis mb-0" style="max-width: 600px">
            Choose a plan that grows with your infrastructure. Powerful AI
            insights, enterprise security, and dedicated support at every tier.
          </p>
        </div>

        <div v-if="authStore.isAdmin" class="hero-actions">
          <v-btn
            color="primary"
            prepend-icon="mdi-plus-circle"
            size="x-large"
            rounded="xl"
            elevation="12"
            class="font-weight-black px-8"
            @click="handleCreate"
          >
            Create New Plan
          </v-btn>
        </div>
      </div>
    </div>

    <!-- Pricing Cards Grid -->
    <v-container class="mt-n16 px-8 max-width-xl">
      <v-row justify="center" align="stretch">
        <v-col
          v-for="plan in plans"
          :key="plan.id"
          cols="12"
          sm="6"
          md="4"
          class="d-flex mb-6"
        >
          <PlanCard
            :plan="plan"
            :is-popular="plan.slug === 'gold'"
            :is-current="currentPlan?.id === plan.id"
            :disabled="authStore.isAdmin"
            @select="handleUpgrade"
            @edit="handleEdit"
            @delete="handleDelete"
            class="flex-grow-1"
          />
        </v-col>
      </v-row>

      <!-- Feature Comparison Matrix -->
      <div class="mt-16 mb-16">
        <div class="text-center mb-12">
          <h2 class="text-h4 font-weight-bold mb-2">Compare Features</h2>
          <p class="text-body-1 text-medium-emphasis">
            Find the perfect match for your infrastructure needs
          </p>
        </div>

        <v-card
          variant="flat"
          border
          class="rounded-xl overflow-hidden feature-matrix"
        >
          <v-table class="bg-transparent">
            <thead>
              <tr class="bg-grey-lighten-4">
                <th
                  class="text-left py-6 pl-8 font-weight-black text-subtitle-1"
                >
                  Feature Breakdown
                </th>
                <th class="text-center py-6 font-weight-black text-subtitle-1">
                  Silver
                </th>
                <th
                  class="text-center py-6 font-weight-black text-subtitle-1 text-primary"
                >
                  Gold
                </th>
                <th class="text-center py-6 font-weight-black text-subtitle-1">
                  On-Prem
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="feature in comparisonFeatures"
                :key="feature.name"
                class="matrix-row"
              >
                <td class="pl-8 py-4 font-weight-bold text-high-emphasis">
                  {{ feature.name }}
                </td>
                <td class="text-center text-medium-emphasis">
                  {{ feature.silver }}
                </td>
                <td
                  class="text-center font-weight-bold text-primary bg-primary-lighten-5"
                >
                  {{ feature.gold }}
                </td>
                <td class="text-center text-medium-emphasis">
                  {{ feature.onPrem }}
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
      </div>
    </v-container>

    <ConfirmDialog
      v-model="upgradeDialog"
      :title="`Upgrade to ${selectedPlan?.name}?`"
      :message="`Are you sure you want to upgrade to the ${selectedPlan?.name} plan? This will take effect immediately.`"
      confirm-text="Upgrade Now"
      confirm-color="primary"
      :loading="loading"
      @confirm="confirmUpgrade"
    />

    <ConfirmDialog
      v-model="deleteDialog"
      title="Delete Subscription Plan?"
      :message="`Are you sure you want to delete the ${selectedPlan?.name} plan? This action cannot be undone and will affect future subscriptions.`"
      confirm-text="Delete Plan"
      confirm-color="error"
      :loading="loading"
      @confirm="confirmDelete"
    />

    <!-- Edit/Create Plan Dialog -->
    <v-dialog v-model="editDialog" max-width="600px" persistent>
      <v-card rounded="xl" class="pa-4">
        <v-card-title class="text-h5 font-weight-bold">
          {{ selectedPlan ? "Edit" : "Create" }} Subscription Plan
        </v-card-title>
        <v-card-text>
          <v-form ref="form" v-model="formValid">
            <v-row>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="editForm.name"
                  label="Plan Name"
                  variant="outlined"
                  required
                ></v-text-field>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="editForm.price"
                  label="Price"
                  type="number"
                  prefix="$"
                  variant="outlined"
                  required
                ></v-text-field>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="editForm.max_devices"
                  label="Max Devices"
                  type="number"
                  variant="outlined"
                  required
                ></v-text-field>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="editForm.retention_days"
                  label="Retention Days"
                  type="number"
                  variant="outlined"
                  required
                ></v-text-field>
              </v-col>
              <v-col cols="12">
                <v-select
                  v-model="editForm.billing_cycle"
                  label="Billing Cycle"
                  :items="['monthly', 'annually']"
                  variant="outlined"
                  required
                ></v-select>
              </v-col>
              <v-col cols="12" sm="6">
                <v-select
                  v-model="featureForm.aiAlerts"
                  label="AI Alerts Level"
                  :items="[
                    'Basic AI Alerts',
                    'Advanced AI Alerts',
                    'Full AI Suite',
                  ]"
                  variant="outlined"
                  clearable
                ></v-select>
              </v-col>
              <v-col cols="12" sm="6">
                <v-select
                  v-model="featureForm.support"
                  label="Support Tier"
                  :items="[
                    'Standard Support',
                    'Priority Support',
                    '24/7 Dedicated Support',
                  ]"
                  variant="outlined"
                  clearable
                ></v-select>
              </v-col>
              <v-col cols="12">
                <p class="text-subtitle-2 mb-2">Additional Features</p>
                <v-row no-gutters>
                  <v-col cols="12" sm="6">
                    <v-checkbox
                      v-model="featureForm.dbMonitor"
                      label="Database Monitoring"
                      color="primary"
                      density="compact"
                      hide-details
                    ></v-checkbox>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <v-checkbox
                      v-model="featureForm.customOids"
                      label="Custom OIDs"
                      color="primary"
                      density="compact"
                      hide-details
                    ></v-checkbox>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <v-checkbox
                      v-model="featureForm.dockerSupport"
                      label="Docker Support"
                      color="primary"
                      density="compact"
                      hide-details
                    ></v-checkbox>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <v-checkbox
                      v-model="featureForm.customReporting"
                      label="Custom Reporting"
                      color="primary"
                      density="compact"
                      hide-details
                    ></v-checkbox>
                  </v-col>
                </v-row>
              </v-col>
              <v-col cols="12">
                <v-switch
                  v-model="editForm.is_active"
                  label="Plan Active"
                  color="primary"
                  inset
                  hide-details
                ></v-switch>
              </v-col>
            </v-row>
          </v-form>
        </v-card-text>
        <v-card-actions class="pa-4">
          <v-spacer></v-spacer>
          <v-btn variant="text" @click="editDialog = false">Cancel</v-btn>
          <v-btn
            color="primary"
            variant="elevated"
            rounded="lg"
            :loading="loading"
            @click="savePlan"
          >
            Save Changes
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import PlanCard from "@components/PlanCard.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "@stores/auth";
import axios from "@utils/axios";

const router = useRouter();
const authStore = useAuthStore();
const plans = ref<any[]>([]);
const currentPlan = ref<any>(null);

const getPlanBySlug = (slug: string) => plans.value.find((p) => p.slug === slug);

const hasFeature = (plan: any, featureName: string) => {
  if (!plan || !Array.isArray(plan.features)) return "No";
  return plan.features.some((f: string) =>
    f.toLowerCase().includes(featureName.toLowerCase())
  )
    ? "Yes"
    : "No";
};

const getFeatureValue = (plan: any, prefix: string) => {
  if (!plan || !Array.isArray(plan.features)) return "N/A";
  const feature = plan.features.find((f: string) =>
    f.toLowerCase().includes(prefix.toLowerCase())
  );
  return feature || "N/A";
};

const comparisonFeatures = computed(() => {
  const silver = getPlanBySlug("silver");
  const gold = getPlanBySlug("gold");
  const onPrem =
    getPlanBySlug("on-prem") ||
    getPlanBySlug("onprem") ||
    getPlanBySlug("enterprise");

  return [
    {
      name: "Max Devices",
      silver: silver ? `${silver.max_devices} Servers` : "3 Servers",
      gold: gold ? `${gold.max_devices} Servers` : "5 Servers",
      onPrem: onPrem
        ? onPrem.max_devices === 0
          ? "Unlimited*"
          : `${onPrem.max_devices} Servers`
        : "Unlimited*",
    },
    {
      name: "Data Retention",
      silver: silver ? `${silver.retention_days} Days` : "30 Days",
      gold: gold ? `${gold.retention_days} Days` : "60 Days",
      onPrem: onPrem ? `${onPrem.retention_days} Days` : "Custom (365+)",
    },
    {
      name: "AI Alerts",
      silver: getFeatureValue(silver, "AI Alerts"),
      gold: getFeatureValue(gold, "AI Alerts"),
      onPrem: getFeatureValue(onPrem, "AI Alerts"),
    },
    {
      name: "Support",
      silver: getFeatureValue(silver, "Support"),
      gold: getFeatureValue(gold, "Support"),
      onPrem: getFeatureValue(onPrem, "Support"),
    },
    {
      name: "Custom OIDs",
      silver: hasFeature(silver, "Custom OIDs"),
      gold: hasFeature(gold, "Custom OIDs"),
      onPrem: hasFeature(onPrem, "Custom OIDs"),
    },
    {
      name: "Docker Support",
      silver: hasFeature(silver, "Docker Support"),
      gold: hasFeature(gold, "Docker Support"),
      onPrem: hasFeature(onPrem, "Docker Support"),
    },
  ];
});

const loading = ref(false);
const upgradeDialog = ref(false);
const deleteDialog = ref(false);
const editDialog = ref(false);
const selectedPlan = ref<any>(null);

const formValid = ref(false);
const featureForm = ref({
  aiAlerts: "",
  support: "",
  dbMonitor: false,
  customOids: false,
  dockerSupport: false,
  customReporting: false,
});

const editForm = ref({
  id: null,
  name: "",
  price: 0,
  max_devices: 0,
  retention_days: 0,
  billing_cycle: "monthly",
  is_active: true,
  features: [] as string[],
});

const fetchPlans = async () => {
  try {
    const plansRes = (await axios.get("/subscription-plans")) as any;
    const rawPlans = plansRes.data || plansRes;
    plans.value = Array.isArray(rawPlans) ? [...rawPlans] : [];
  } catch (error) {
    console.error("Failed to fetch plans", error);
  }
};

const fetchCurrentSubscription = async () => {
  try {
    const currentRes = (await axios.get("/subscription/current")) as any;
    currentPlan.value =
      currentRes.data?.data || currentRes.data || currentRes || null;
  } catch (error) {
    console.log("Not logged in or no active subscription");
  }
};

onMounted(() => {
  fetchPlans();
  fetchCurrentSubscription();
});

const handleUpgrade = (plan: any) => {
  selectedPlan.value = plan;
  upgradeDialog.value = true;
};

const handleCreate = () => {
  selectedPlan.value = null;
  editForm.value = {
    id: null,
    name: "",
    price: 0,
    max_devices: 0,
    retention_days: 0,
    billing_cycle: "monthly",
    is_active: true,
    features: [],
  };
  featureForm.value = {
    aiAlerts: "Basic AI Alerts",
    support: "Standard Support",
    dbMonitor: false,
    customOids: false,
    dockerSupport: false,
    customReporting: false,
  };
  editDialog.value = true;
};

const handleEdit = (plan: any) => {
  selectedPlan.value = plan;
  editForm.value = {
    ...plan,
    is_active: !!plan.is_active, // Force boolean for v-switch
  };

  // Map features to structured form
  let features = plan.features;
  if (typeof features === "string") {
    try {
      features = JSON.parse(features);
    } catch {
      features = [];
    }
  }

  const featArr = Array.isArray(features) ? features : [];
  featureForm.value = {
    aiAlerts:
      featArr.find((f) => f.includes("AI") || f.includes("Alerts")) || "",
    support: featArr.find((f) => f.includes("Support")) || "",
    dbMonitor: featArr.includes("Database Monitoring"),
    customOids: featArr.includes("Custom OIDs"),
    dockerSupport: featArr.includes("Docker Support"),
    customReporting: featArr.includes("Custom Reporting"),
  };

  editDialog.value = true;
};

const savePlan = async () => {
  loading.value = true;
  try {
    // Reconstruct features array
    const features: string[] = [];

    // Add capacity labels
    features.push(`Up to ${editForm.value.max_devices} Servers`);
    features.push(`${editForm.value.retention_days} Days Data Retention`);

    // Add selected graded features
    if (featureForm.value.aiAlerts) features.push(featureForm.value.aiAlerts);
    if (featureForm.value.support) features.push(featureForm.value.support);

    // Add boolean features
    if (featureForm.value.dbMonitor) features.push("Database Monitoring");
    if (featureForm.value.customOids) features.push("Custom OIDs");
    if (featureForm.value.dockerSupport) features.push("Docker Support");
    if (featureForm.value.customReporting) features.push("Custom Reporting");

    const payload = {
      ...editForm.value,
      features,
    };

    if (selectedPlan.value?.id) {
      await axios.put(`/subscription-plans/${selectedPlan.value.id}`, payload);
    } else {
      await axios.post("/subscription-plans", payload);
    }

    await fetchPlans();
    editDialog.value = false;
  } catch (error) {
    console.error("Save failed", error);
  } finally {
    loading.value = false;
  }
};

const handleDelete = (plan: any) => {
  selectedPlan.value = plan;
  deleteDialog.value = true;
};

const confirmDelete = async () => {
  if (!selectedPlan.value) return;

  loading.value = true;
  try {
    await axios.delete(`/subscription-plans/${selectedPlan.value.id}`);
    await fetchPlans();
    deleteDialog.value = false;
  } catch (error) {
    console.error("Delete failed", error);
  } finally {
    loading.value = false;
  }
};

const confirmUpgrade = async () => {
  if (!selectedPlan.value) return;

  loading.value = true;
  try {
    await axios.post("/subscription/subscribe", {
      plan_id: selectedPlan.value.id,
    });
    // Refresh subscription status globally
    await authStore.fetchUser();
    // Also refresh local component state
    await fetchCurrentSubscription();
    upgradeDialog.value = false;

    // Navigate to dashboard
    router.push({ name: "dashboard" });
  } catch (error) {
    console.error("Upgrade failed", error);
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped>
.plans-page {
  background-color: #f8fafc;
  min-height: 100vh;
}

.hero-header {
  background: linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%);
  position: relative;
  overflow: hidden;
}

.hero-header::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 100%;
  background-image: radial-gradient(
    circle at 2px 2px,
    rgba(var(--v-theme-primary), 0.05) 1px,
    transparent 0
  );
  background-size: 40px 40px;
}

.max-width-xl {
  max-width: 1400px;
}

.text-gradient {
  background: linear-gradient(
    135deg,
    rgb(var(--v-theme-primary)) 0%,
    #1e3a8a 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.feature-matrix {
  background: white !important;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.03) !important;
}

.matrix-row {
  transition: background-color 0.2s;
}

.matrix-row:hover {
  background-color: rgba(var(--v-theme-primary), 0.01);
}

.bg-primary-lighten-5 {
  background-color: rgba(var(--v-theme-primary), 0.03);
}

/* Smooth scroll behavior */
html {
  scroll-behavior: smooth;
}
</style>
