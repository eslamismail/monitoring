<template>
  <v-card
    :variant="cardVariant"
    :color="cardColor"
    class="rounded-xl pa-0 d-flex flex-column h-100 transition-all plan-card overflow-visible"
    :elevation="cardElevation"
    border
  >
    <!-- Popular Badge -->
    <div v-if="isPopular" class="popular-tag">
      <div class="best-value-badge">
        <v-icon size="14" class="mr-1">mdi-star</v-icon>
        BEST VALUE
      </div>
    </div>

    <!-- Admin Actions -->
    <div v-if="showAdminActions" class="admin-actions-wrap">
      <v-btn
        icon="mdi-pencil"
        variant="tonal"
        size="x-small"
        color="primary"
        class="admin-btn"
        @click.stop="$emit('edit', plan)"
      ></v-btn>
      <v-btn
        icon="mdi-delete"
        variant="tonal"
        size="x-small"
        color="error"
        class="admin-btn"
        @click.stop="$emit('delete', plan)"
      ></v-btn>
    </div>

    <div class="pa-8 flex-grow-1 d-flex flex-column">
      <div class="mb-6">
        <h3
          class="text-h4 font-weight-bold mb-2"
          :class="cardTitleClass"
        >
          {{ plan.name }}
          <v-chip
            v-if="isCurrent"
            size="x-small"
            color="white"
            class="ml-2 font-weight-bold"
            variant="flat"
            style="color: rgb(var(--v-theme-primary)) !important"
          >
            ACTIVE
          </v-chip>
        </h3>
        <p
          class="text-body-2 mb-0"
          :class="cardDescriptionClass"
        >
          {{ planDescription }}
        </p>
      </div>

      <div class="d-flex align-baseline mb-6">
        <span
          class="text-h3 font-weight-black"
          :class="{ 'text-white': isHighlighted }"
        >
          ${{ priceWhole }}
        </span>
        <span
          class="text-h6 font-weight-medium opacity-70 ml-1"
          :class="{ 'text-white': isHighlighted }"
        >
          .{{ priceFraction }}
        </span>
        <span
          class="text-subtitle-1 ml-2"
          :class="billingCycleClass"
        >
          / {{ billingCycleLabel }}
        </span>
      </div>

      <v-divider
        class="mb-8"
        :thickness="1"
        :color="dividerColor"
        style="opacity: 0.15"
      ></v-divider>

      <v-list
        density="comfortable"
        class="bg-transparent flex-grow-1 pa-0 mb-8 overflow-visible"
      >
        <v-list-item
          v-for="(feature, index) in parsedFeatures"
          :key="index"
          class="pa-0 min-h-0 mb-4"
        >
          <template v-slot:prepend>
            <div class="feature-icon-wrap mr-3">
              <v-icon
                :color="featureIconColor"
                size="20"
              >
                mdi-check-circle
              </v-icon>
            </div>
          </template>
          <v-list-item-title
            class="text-body-1 font-weight-medium"
            :class="featureTitleClass"
          >
            {{ feature }}
          </v-list-item-title>
        </v-list-item>
      </v-list>

      <div class="mt-auto">
        <v-btn
          block
          :color="btnColor"
          variant="elevated"
          size="x-large"
          rounded="lg"
          class="font-weight-black text-uppercase tracking-wider action-btn"
          :class="btnClass"
          @click="$emit('select', plan)"
          :disabled="isCurrent"
          height="60"
          elevation="2"
        >
          {{ actionBtnLabel }}
        </v-btn>
      </div>
    </div>
  </v-card>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  plan: any;
  isPopular?: boolean;
  isCurrent?: boolean;
  disabled?: boolean;
}>();

defineEmits(["select", "edit", "delete"]);

const parsedFeatures = computed(() => {
  if (typeof props.plan.features === "string") {
    try {
      return JSON.parse(props.plan.features);
    } catch {
      return [];
    }
  }
  return props.plan.features || [];
});

// Computed properties to keep the HTML template clean and free of inline logic
const isHighlighted = computed(() => props.isPopular || props.isCurrent);
const showAdminActions = computed(() => props.disabled && !props.isCurrent);

const cardVariant = computed(() => isHighlighted.value ? "elevated" : "flat");
const cardColor = computed(() => isHighlighted.value ? "primary" : "white");
const cardElevation = computed(() => isHighlighted.value ? 12 : 1);

const cardTitleClass = computed(() => isHighlighted.value ? "text-white" : "text-primary");
const cardDescriptionClass = computed(() => isHighlighted.value ? "text-white opacity-80" : "text-medium-emphasis");
const planDescription = computed(() => props.plan.description || "Enterprise-grade monitoring for growing teams");

const priceWhole = computed(() => Math.floor(props.plan.price));
const priceFraction = computed(() => (props.plan.price % 1).toFixed(2).split(".")[1]);
const billingCycleLabel = computed(() => props.plan.billing_cycle === "monthly" ? "month" : "year");
const billingCycleClass = computed(() => isHighlighted.value ? "text-white opacity-70" : "text-medium-emphasis");

const dividerColor = computed(() => isHighlighted.value ? "white" : "primary");
const featureIconColor = computed(() => isHighlighted.value ? "white" : "success");
const featureTitleClass = computed(() => isHighlighted.value ? "text-white" : "text-high-emphasis");

const btnColor = computed(() => isHighlighted.value ? "white" : "primary");
const btnClass = computed(() => isHighlighted.value ? "text-primary" : "text-white");
const actionBtnLabel = computed(() => props.isCurrent ? "Active Plan" : "Select Plan");
</script>

<style scoped>
.plan-card {
  transition: all 0.4s cubic-bezier(0.165, 0.84, 0.44, 1);
  position: relative;
  overflow: visible !important;
}

.plan-card:hover {
  transform: translateY(-12px);
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.12) !important;
}

.popular-tag {
  position: absolute;
  top: -18px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  pointer-events: none;
}

.best-value-badge {
  background: #ffc107;
  color: #000;
  padding: 6px 16px;
  border-radius: 30px;
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 1px;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.2);
  display: flex;
  align-items: center;
  white-space: nowrap;
}

.admin-actions-wrap {
  position: absolute;
  top: 16px;
  right: 16px;
  display: flex;
  gap: 8px;
  z-index: 5;
  background: rgba(255, 255, 255, 0.15);
  backdrop-filter: blur(8px);
  border-radius: 12px;
  padding: 4px;
}

.plan-card:not(.v-card--variant-elevated) .admin-actions-wrap {
  background: rgba(0, 0, 0, 0.05);
}

.admin-btn {
  transition: transform 0.2s;
}

.admin-btn:hover {
  transform: scale(1.1);
}

.feature-icon-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
}

.action-btn {
  transition: all 0.3s;
}

.action-btn:hover:not(:disabled) {
  transform: scale(1.02);
  filter: brightness(1.1);
}

/* Custom styling for primary colored cards */
.plan-card.v-card--variant-elevated {
  background: linear-gradient(135deg, #4f46e5 0%, #312e81 100%) !important;
  border: none !important;
}

.tracking-wider {
  letter-spacing: 0.05em !important;
}
</style>
