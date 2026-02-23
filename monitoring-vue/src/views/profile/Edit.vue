<script setup>
import { ref, reactive, onMounted } from "vue";
import PageHeader from "../../components/PageHeader.vue";
import axios from "../../utils/axios";
import { useAuthStore } from "../../stores/auth";

const authStore = useAuthStore();
const processing = ref(false);
const errors = ref({});
const success = ref(false);

const form = reactive({
  name: "",
  email: "",
});

onMounted(() => {
  if (authStore.user) {
    form.name = authStore.user.name;
    form.email = authStore.user.email;
  }
});

const updateProfile = async () => {
  processing.value = true;
  errors.value = {};
  success.value = false;
  try {
    const response = await axios.patch("/profile", form);
    authStore.user = response.data;
    success.value = true;
  } catch (err) {
    if (err.response?.status === 422) errors.value = err.response.data.errors;
    else console.error("Update failed:", err);
  } finally {
    processing.value = false;
  }
};
</script>

<template>
  <div>
    <PageHeader title="Profile Settings" subtitle="Manage your account" />

    <v-row>
      <v-col cols="12" md="8">
        <v-card class="pa-6 border" variant="flat">
          <v-card-title class="px-0">Profile Information</v-card-title>
          <v-form @submit.prevent="updateProfile">
            <v-text-field
              v-model="form.name"
              label="Name"
              :error-messages="errors.name"
            />
            <v-text-field
              v-model="form.email"
              label="Email"
              type="email"
              :error-messages="errors.email"
            />

            <v-alert v-if="success" type="success" variant="tonal" class="mt-4"
              >Profile updated successfully!</v-alert
            >

            <div class="d-flex justify-end mt-6">
              <v-btn color="primary" type="submit" :loading="processing"
                >Save Changes</v-btn
              >
            </div>
          </v-form>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>
