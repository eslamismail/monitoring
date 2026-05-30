<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { userService } from "@api";
import { useAuthStore } from "@stores/auth";
import PageHeader from "@common/PageHeader.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import UserDialog from "./partials/UserDialog.vue";
import SubscriptionDialog from "./partials/SubscriptionDialog.vue";
import { formatDateTime } from "@shared/utils/format";
import type { User } from "@shared/types";

const auth = useAuthStore();
const users = ref<User[]>([]);
const loading = ref(false);

// ── Dialogs ─────────────────────────────────────────────────────────────────
const userDialog = ref(false);
const deleteDialog = ref(false);
const subscriptionDialog = ref(false);
const deleteLoading = ref(false);
const userToDelete = ref<User | null>(null);
const userToEdit = ref<User | null>(null);
const userToManage = ref<User | null>(null);

const tableHeaders = [
  { title: "Name", key: "name" },
  { title: "Email", key: "email" },
  { title: "Roles", key: "roles", sortable: false },
  { title: "Plan", key: "plan", sortable: false },
  { title: "Status", key: "status", sortable: false },
  { title: "Start Date", key: "start_date" },
  { title: "End Date", key: "end_date" },
  { title: "Joined", key: "created_at" },
  {
    title: "Actions",
    key: "actions",
    sortable: false,
    align: "end" as const,
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
const getRoleSlug = (user: User): string => user.roles?.[0]?.slug ?? "user";

const roleColor = (slug: string) => (slug === "admin" ? "primary" : "default");

const roleLabel = (user: User): string =>
  user.roles?.[0]?.title ?? user.roles?.[0]?.slug ?? "User";

// ── Current user guard ────────────────────────────────────────────────────────
const currentUserId = computed(() => auth.user?.id);

// ── Fetch ─────────────────────────────────────────────────────────────────────
const fetchUsers = async () => {
  loading.value = true;
  try {
    const res = await userService.getAll();
    users.value = Array.isArray(res) ? res : res.data;
  } finally {
    loading.value = false;
  }
};

onMounted(fetchUsers);

// ── Create ────────────────────────────────────────────────────────────────────
const openCreate = () => {
  userToEdit.value = null;
  userDialog.value = true;
};

// ── Edit ──────────────────────────────────────────────────────────────────────
const openEdit = (user: User) => {
  userToEdit.value = user;
  userDialog.value = true;
};

// ── Manage Subscription ────────────────────────────────────────────────────────
const openSubscription = (user: User) => {
  userToManage.value = user;
  subscriptionDialog.value = true;
};

// ── Delete ────────────────────────────────────────────────────────────────────
const confirmDelete = (user: User) => {
  userToDelete.value = user;
  deleteDialog.value = true;
};

const deleteUser = async () => {
  if (!userToDelete.value) return;
  deleteLoading.value = true;
  try {
    await userService.delete(userToDelete.value.id);
    deleteDialog.value = false;
    userToDelete.value = null;
    await fetchUsers();
  } catch {
    // ignore
  } finally {
    deleteLoading.value = false;
  }
};
</script>

<template>
  <div>
    <PageHeader
      title="Users Management"
      subtitle="Manage system administrators and operators"
    >
      <template #actions>
        <v-btn
          color="primary"
          prepend-icon="mdi-account-plus-outline"
          @click="openCreate"
        >
          New User
        </v-btn>
      </template>
    </PageHeader>

    <v-card class="mt-6" elevation="0" rounded="xl" border>
      <v-data-table
        :loading="loading"
        :headers="tableHeaders"
        :items="users"
        hover
        items-per-page="15"
      >
        <!-- Roles -->
        <template #item.roles="{ item }">
          <v-chip
            v-if="item.roles?.length"
            :color="roleColor(getRoleSlug(item))"
            size="small"
            label
          >
            {{ roleLabel(item) }}
          </v-chip>
          <span v-else class="text-caption text-medium-emphasis">No roles</span>
        </template>

        <!-- Plan -->
        <template #item.plan="{ item }">
          <v-chip
            v-if="item.subscription?.plan?.name"
            color="primary"
            size="small"
            variant="flat"
          >
            <v-icon start size="small">mdi-package-variant</v-icon>
            {{ item.subscription.plan.name }}
          </v-chip>
          <span v-else class="text-caption text-medium-emphasis">None</span>
        </template>

        <!-- Status -->
        <template #item.status="{ item }">
          <v-chip
            v-if="item.subscription?.status"
            :color="item.subscription.status === 'active' ? 'success' : 'error'"
            size="small"
            variant="tonal"
          >
            {{ item.subscription.status.toUpperCase() }}
          </v-chip>
          <span v-else class="text-caption text-medium-emphasis">-</span>
        </template>

        <!-- Start Date -->
        <template #item.start_date="{ item }">
          <span
            v-if="item.subscription?.start_date"
            class="text-caption text-high-emphasis"
          >
            {{ formatDateTime(item.subscription.start_date) }}
          </span>
          <span v-else class="text-caption text-medium-emphasis">-</span>
        </template>

        <!-- End Date -->
        <template #item.end_date="{ item }">
          <span
            v-if="item.subscription?.end_date"
            class="text-caption text-high-emphasis"
          >
            {{ formatDateTime(item.subscription.end_date) }}
          </span>
          <span v-else class="text-caption text-medium-emphasis">-</span>
        </template>

        <!-- Joined date -->
        <template #item.created_at="{ item }">
          <span class="text-caption text-medium-emphasis">
            {{ formatDateTime((item as any).created_at) }}
          </span>
        </template>

        <!-- Actions -->
        <template #item.actions="{ item }">
          <div class="d-flex justify-end ga-1">
            <v-btn
              icon
              size="small"
              variant="text"
              color="primary"
              @click="openEdit(item)"
            >
              <v-icon size="16">mdi-pencil-outline</v-icon>
              <v-tooltip activator="parent" location="top">Edit</v-tooltip>
            </v-btn>
            <v-btn
              v-if="
                !['admin', 'super_admin', 'superadmin'].includes(
                  getRoleSlug(item),
                )
              "
              icon
              size="small"
              variant="text"
              color="info"
              @click="openSubscription(item)"
            >
              <v-icon size="16">mdi-star-circle-outline</v-icon>
              <v-tooltip activator="parent" location="top"
                >Manage Subscription</v-tooltip
              >
            </v-btn>
            <v-btn
              icon
              size="small"
              variant="text"
              color="error"
              :disabled="item.id === currentUserId"
              @click="confirmDelete(item)"
            >
              <v-icon size="16">mdi-delete-outline</v-icon>
              <v-tooltip activator="parent" location="top">
                {{
                  item.id === currentUserId
                    ? "Cannot delete yourself"
                    : "Delete"
                }}
              </v-tooltip>
            </v-btn>
          </div>
        </template>
      </v-data-table>
    </v-card>

    <!-- User Dialog (Create/Edit) -->
    <UserDialog v-model="userDialog" :user="userToEdit" @saved="fetchUsers" />

    <!-- Subscription Dialog -->
    <SubscriptionDialog
      v-model="subscriptionDialog"
      :user="userToManage"
      @saved="fetchUsers"
    />

    <!-- Delete Dialog -->
    <ConfirmDialog
      v-model="deleteDialog"
      title="Delete User?"
      :message="`Permanently delete ${userToDelete?.name}? This cannot be undone.`"
      confirm-text="Delete"
      confirm-color="error"
      :loading="deleteLoading"
      @confirm="deleteUser"
    />
  </div>
</template>
