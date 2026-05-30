<script setup lang="ts">
import { ref, watch, computed } from "vue";
import { userService } from "@shared/api/userService";
import type { User } from "@shared/types";
import axios from "@utils/axios";
import ConfirmDialog from "@base/ConfirmDialog.vue";

const props = defineProps<{
  modelValue: boolean;
  user: User | null;
}>();

const emit = defineEmits(["update:modelValue", "saved"]);

const availablePlans = ref<any[]>([]);
const loadingPlans = ref(false);
const saving = ref(false);
const cancelling = ref(false);
const confirmCancelDialog = ref(false);
const errorMsg = ref("");

const form = ref({
  plan_id: null as number | null,
  duration: "monthly" as "monthly" | "yearly",
});

const isEditing = computed(() => !!props.user?.subscription?.plan?.id);

const fetchPlans = async () => {
  try {
    loadingPlans.value = true;
    const { data } = await axios.get("/subscription-plans");
    availablePlans.value = data.data || data || [];
  } catch (err) {
    console.error("Failed to fetch plans", err);
  } finally {
    loadingPlans.value = false;
  }
};

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      errorMsg.value = "";
      if (availablePlans.value.length === 0) fetchPlans();
      if (props.user?.subscription?.plan) {
        form.value.plan_id = props.user.subscription.plan.id;
        form.value.duration = "monthly"; // default, or infer from dates
      } else {
        form.value.plan_id = null;
        form.value.duration = "monthly";
      }
    }
  },
);

const handleSave = async () => {
  if (!props.user || !form.value.plan_id) return;
  saving.value = true;
  errorMsg.value = "";
  try {
    await userService.updateSubscription(props.user.id, {
      plan_id: form.value.plan_id,
      duration: form.value.duration,
    });
    emit("saved");
    emit("update:modelValue", false);
  } catch (err: any) {
    errorMsg.value =
      err.response?.data?.message ||
      err.message ||
      "Failed to update subscription";
  } finally {
    saving.value = false;
  }
};

const handleCancel = () => {
  if (!props.user) return;
  confirmCancelDialog.value = true;
};

const doCancel = async () => {
  if (!props.user) return;
  cancelling.value = true;
  errorMsg.value = "";
  try {
    await userService.cancelSubscription(props.user.id);
    emit("saved");
    emit("update:modelValue", false);
  } catch (err: any) {
    errorMsg.value =
      err.response?.data?.message ||
      err.message ||
      "Failed to cancel subscription";
  } finally {
    cancelling.value = false;
    confirmCancelDialog.value = false;
  }
};
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    @update:model-value="emit('update:modelValue', $event)"
    max-width="500"
    persistent
  >
    <v-card rounded="xl">
      <v-card-title class="pa-5 pb-2">
        <v-icon class="mr-2" color="primary">mdi-star-circle-outline</v-icon>
        Manage Subscription
      </v-card-title>

      <v-card-text class="px-5 pt-2">
        <v-alert
          v-if="errorMsg"
          type="error"
          variant="tonal"
          density="compact"
          class="mb-4"
        >
          {{ errorMsg }}
        </v-alert>

        <div class="mb-4 text-body-2 text-medium-emphasis">
          Managing subscription for
          <span class="font-weight-bold text-high-emphasis">{{
            user?.name
          }}</span
          >.
        </div>

        <div class="text-subtitle-2 mb-2 font-weight-medium">Select Plan</div>
        <v-row dense class="mb-4">
          <v-col v-for="plan in availablePlans" :key="plan.id" cols="6">
            <v-card
              :color="form.plan_id === plan.id ? 'primary' : ''"
              :variant="form.plan_id === plan.id ? 'flat' : 'outlined'"
              class="cursor-pointer text-center py-3 rounded-lg border"
              elevation="0"
              @click="form.plan_id = plan.id"
            >
              <v-icon
                size="24"
                :color="form.plan_id === plan.id ? 'white' : 'primary'"
                class="mb-1"
                >mdi-package-variant</v-icon
              >
              <div class="font-weight-bold text-caption">{{ plan.name }}</div>
            </v-card>
          </v-col>
        </v-row>

        <div class="text-subtitle-2 mb-2 font-weight-medium">Duration</div>
        <v-btn-toggle
          v-model="form.duration"
          color="primary"
          mandatory
          class="w-100 rounded-lg border mb-2"
          variant="outlined"
        >
          <v-btn value="monthly" class="flex-grow-1"> Monthly </v-btn>
          <v-btn value="yearly" class="flex-grow-1"> Yearly </v-btn>
        </v-btn-toggle>
        <div class="text-caption text-medium-emphasis mb-2">
          The subscription will start immediately and end automatically based on
          the chosen duration.
        </div>
      </v-card-text>

      <v-card-actions
        class="pa-5 pt-0 d-flex justify-space-between align-center"
      >
        <div>
          <v-btn
            v-if="isEditing"
            color="error"
            variant="tonal"
            prepend-icon="mdi-cancel"
            :loading="cancelling"
            @click="handleCancel"
          >
            Cancel Plan
          </v-btn>
        </div>
        <div class="d-flex ga-2">
          <v-btn variant="text" @click="emit('update:modelValue', false)"
            >Close</v-btn
          >
          <v-btn
            color="primary"
            variant="flat"
            :loading="saving"
            :disabled="!form.plan_id"
            @click="handleSave"
          >
            Apply Plan
          </v-btn>
        </div>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- Confirm Cancel Dialog -->
  <ConfirmDialog
    v-model="confirmCancelDialog"
    title="Cancel Subscription?"
    message="Are you sure you want to cancel this user's subscription? This action cannot be undone."
    confirm-text="Cancel Plan"
    confirm-color="error"
    :loading="cancelling"
    @confirm="doCancel"
  />
</template>
