<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import PlanCard from "@components/PlanCard.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import PlanDialog from "./partials/PlanDialog.vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "@stores/auth";
import axios from "@utils/axios";

const router = useRouter();
const authStore = useAuthStore();
const plans = ref<any[]>([]);
const currentPlan = ref<any>(null);
const loading = ref(false);
const upgradeDialog = ref(false);
const deleteDialog = ref(false);
const planDialog = ref(false);
const selectedPlan = ref<any>(null);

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

const parseFeatures = (plan: any) => {
  if (!plan) return [];
  if (Array.isArray(plan.features)) return plan.features;
  if (typeof plan.features === "string") {
    try {
      return JSON.parse(plan.features);
    } catch {
      return [];
    }
  }
  return [];
};

const hasFeature = (plan: any, featureName: string) => {
  const features = parseFeatures(plan);
  return features.some((f: string) =>
    f.toLowerCase().includes(featureName.toLowerCase()),
  )
    ? "Yes"
    : "No";
};

const getFeatureValue = (plan: any, keywords: string | string[]) => {
  const features = parseFeatures(plan);
  const searchTerms = Array.isArray(keywords) ? keywords : [keywords];

  const feature = features.find((f: string) =>
    searchTerms.some((term) => f.toLowerCase().includes(term.toLowerCase())),
  );
  return feature || "N/A";
};

const comparisonFeatures = computed(() => {
  if (!plans.value.length) return [];

  const featureKeys = [
    { name: "Max Devices", key: "max_devices", suffix: " Servers" },
    { name: "Data Retention", key: "retention_days", suffix: " Days" },
    { name: "AI Alerts", keywords: ["AI", "Alert", "Forensics", "Suite"] },
    { name: "Support", keywords: ["Support", "SLA"] },
    { name: "Custom OIDs", match: "Custom OIDs" },
    { name: "Docker Support", match: "Docker Support" },
    { name: "Webserver Monitoring", match: "Webservers" },
  ];

  return featureKeys.map((fKey) => {
    const row: any = { name: fKey.name };
    plans.value.forEach((plan) => {
      if (fKey.key) {
        row[plan.id] =
          (plan[fKey.key] === 0 ? "Unlimited*" : plan[fKey.key]) +
          (fKey.suffix || "");
      } else if (fKey.keywords) {
        row[plan.id] = getFeatureValue(plan, fKey.keywords);
      } else if (fKey.match) {
        row[plan.id] = hasFeature(plan, fKey.match);
      }
    });
    return row;
  });
});

const handleUpgrade = (plan: any) => {
  selectedPlan.value = plan;
  upgradeDialog.value = true;
};

const handleCreate = () => {
  selectedPlan.value = null;
  planDialog.value = true;
};

const handleEdit = (plan: any) => {
  selectedPlan.value = plan;
  planDialog.value = true;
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
    await authStore.fetchUser();
    await fetchCurrentSubscription();
    upgradeDialog.value = false;
    router.push({ name: "dashboard" });
  } catch (error) {
    console.error("Upgrade failed", error);
  } finally {
    loading.value = false;
  }
};
</script>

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
      <v-row v-if="plans.length > 0" justify="center" align="stretch">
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

      <!-- Empty State -->
      <v-row v-else justify="center" class="my-16">
        <v-col cols="12" md="6" class="text-center">
          <div class="pa-12 rounded-xl bg-surface border-dashed-2">
            <v-icon size="80" color="primary" class="mb-6 opacity-40"
              >mdi-package-variant-closed</v-icon
            >
            <h2 class="text-h4 font-weight-black mb-4">No Plans Available</h2>
            <p class="text-h6 text-medium-emphasis mb-8">
              It looks like there are no subscription plans configured yet.
              {{
                authStore.isAdmin
                  ? "Create your first plan to start offering subscriptions."
                  : "Please check back later or contact support."
              }}
            </p>
            <v-btn
              v-if="authStore.isAdmin"
              color="primary"
              size="x-large"
              rounded="xl"
              prepend-icon="mdi-plus"
              class="font-weight-black px-12"
              @click="handleCreate"
            >
              Create Your First Plan
            </v-btn>
          </div>
        </v-col>
      </v-row>

      <!-- Feature Comparison Matrix -->
      <div v-if="plans.length > 0" class="mt-16 mb-16">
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
                <th
                  v-for="plan in plans"
                  :key="plan.id"
                  class="text-center py-6 font-weight-black text-subtitle-1"
                  :class="{ 'text-primary': plan.slug === 'gold' }"
                >
                  {{ plan.name }}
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
                <td
                  v-for="plan in plans"
                  :key="plan.id"
                  class="text-center"
                  :class="{
                    'text-primary bg-primary-lighten-5 font-weight-bold':
                      plan.slug === 'gold',
                    'text-medium-emphasis': plan.slug !== 'gold',
                  }"
                >
                  {{ feature[plan.id] }}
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
    <PlanDialog v-model="planDialog" :plan="selectedPlan" @saved="fetchPlans" />
  </v-container>
</template>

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
