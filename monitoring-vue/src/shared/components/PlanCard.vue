<template>
  <v-card
    :variant="isPopular || isCurrent ? 'elevated' : 'flat'"
    :color="isPopular || isCurrent ? 'primary' : 'white'"
    class="rounded-xl pa-0 d-flex flex-column h-100 transition-all plan-card overflow-visible"
    :elevation="isPopular || isCurrent ? 12 : 1"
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
    <div v-if="disabled && !isCurrent" class="admin-actions-wrap">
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
          :class="isPopular || isCurrent ? 'text-white' : 'text-primary'"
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
          :class="
            isPopular || isCurrent
              ? 'text-white opacity-80'
              : 'text-medium-emphasis'
          "
        >
          {{
            plan.description || "Enterprise-grade monitoring for growing teams"
          }}
        </p>
      </div>

      <div class="d-flex align-baseline mb-6">
        <span
          class="text-h3 font-weight-black"
          :class="{ 'text-white': isPopular || isCurrent }"
        >
          ${{ Math.floor(plan.price) }}
        </span>
        <span
          class="text-h6 font-weight-medium opacity-70 ml-1"
          :class="{ 'text-white': isPopular || isCurrent }"
        >
          .{{ (plan.price % 1).toFixed(2).split(".")[1] }}
        </span>
        <span
          class="text-subtitle-1 ml-2"
          :class="
            isPopular || isCurrent
              ? 'text-white opacity-70'
              : 'text-medium-emphasis'
          "
        >
          / {{ plan.billing_cycle === "monthly" ? "month" : "year" }}
        </span>
      </div>

      <v-divider
        class="mb-8"
        :thickness="1"
        :color="isPopular || isCurrent ? 'white' : 'primary'"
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
                :color="isPopular || isCurrent ? 'white' : 'success'"
                size="20"
              >
                mdi-check-circle
              </v-icon>
            </div>
          </template>
          <v-list-item-title
            class="text-body-1 font-weight-medium"
            :class="
              isPopular || isCurrent ? 'text-white' : 'text-high-emphasis'
            "
          >
            {{ feature }}
          </v-list-item-title>
        </v-list-item>
      </v-list>

      <div class="mt-auto">
        <v-btn
          block
          :color="isPopular || isCurrent ? 'white' : 'primary'"
          variant="elevated"
          size="x-large"
          rounded="lg"
          class="font-weight-black text-uppercase tracking-wider action-btn"
          :class="{
            'text-primary': isPopular || isCurrent,
            'text-white': !isPopular && !isCurrent,
          }"
          @click="$emit('select', plan)"
          :disabled="isCurrent"
          height="60"
          elevation="2"
        >
          {{ isCurrent ? "Active Plan" : "Select Plan" }}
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
