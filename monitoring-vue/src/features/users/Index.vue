<script setup lang="ts">
import { ref, reactive, computed, onMounted } from "vue";
import { userService } from "@api";
import { useAuthStore } from "@stores/auth";
import PageHeader from "@common/PageHeader.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import type { User } from "@shared/types";

const auth = useAuthStore();
const users = ref<User[]>([]);
const loading = ref(false);
const saving = ref(false);
const formError = ref("");

// ── Dialogs ─────────────────────────────────────────────────────────────────
const createDialog = ref(false);
const editDialog = ref(false);
const deleteDialog = ref(false);
const deleteLoading = ref(false);
const userToDelete = ref<User | null>(null);
const userToEdit = ref<User | null>(null);

// ── Forms ────────────────────────────────────────────────────────────────────
const createForm = reactive({
  name: "",
  email: "",
  password: "",
  role: "user",
});

const editForm = reactive({
  name: "",
  email: "",
  password: "",
  role: "user",
});

const roleOptions = [
  { title: "Administrator", value: "admin" },
  { title: "User", value: "user" },
];

const tableHeaders = [
  { title: "Name", key: "name" },
  { title: "Email", key: "email" },
  { title: "Roles", key: "roles", sortable: false },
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

const formatDate = (val?: string) =>
  val ? new Date(val).toLocaleDateString() : "—";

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
  Object.assign(createForm, {
    name: "",
    email: "",
    password: "",
    role: "user",
  });
  formError.value = "";
  createDialog.value = true;
};

const submitCreate = async () => {
  saving.value = true;
  formError.value = "";
  try {
    await userService.create({ ...createForm });
    createDialog.value = false;
    await fetchUsers();
  } catch (err: any) {
    if (err.response?.status === 422) {
      const msgs = err.response?.data?.data;
      formError.value = Array.isArray(msgs)
        ? msgs[0]?.message
        : err.message || "Validation failed";
    }
  } finally {
    saving.value = false;
  }
};

// ── Edit ──────────────────────────────────────────────────────────────────────
const openEdit = (user: User) => {
  userToEdit.value = user;
  Object.assign(editForm, {
    name: user.name,
    email: user.email,
    password: "",
    role: getRoleSlug(user),
  });
  formError.value = "";
  editDialog.value = true;
};

const submitEdit = async () => {
  if (!userToEdit.value) return;
  saving.value = true;
  formError.value = "";
  try {
    const payload: any = {
      name: editForm.name,
      email: editForm.email,
      role: editForm.role,
    };
    if (editForm.password) payload.password = editForm.password;
    await userService.update(userToEdit.value.id, payload);
    editDialog.value = false;
    await fetchUsers();
  } catch (err: any) {
    if (err.response?.status === 422) {
      const msgs = err.response?.data?.data;
      formError.value = Array.isArray(msgs)
        ? msgs[0]?.message
        : err.message || "Validation failed";
    }
  } finally {
    saving.value = false;
  }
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

        <!-- Joined date -->
        <template #item.created_at="{ item }">
          <span class="text-caption text-medium-emphasis">
            {{ formatDate((item as any).created_at) }}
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

    <!-- ── Create Dialog ───────────────────────────────────────────────────── -->
    <v-dialog v-model="createDialog" max-width="480" persistent>
      <v-card rounded="xl">
        <v-card-title class="pa-5 pb-2">
          <v-icon class="mr-2" color="primary">mdi-account-plus-outline</v-icon>
          Create User
        </v-card-title>

        <v-card-text class="px-5 pt-2">
          <v-alert
            v-if="formError"
            type="error"
            variant="tonal"
            density="compact"
            class="mb-4"
          >
            {{ formError }}
          </v-alert>

          <v-text-field
            v-model="createForm.name"
            label="Full Name"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-account-outline"
            class="mb-3"
          />
          <v-text-field
            v-model="createForm.email"
            label="Email"
            type="email"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-email-outline"
            class="mb-3"
          />
          <v-text-field
            v-model="createForm.password"
            label="Password"
            type="password"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-lock-outline"
            class="mb-3"
          />
          <v-select
            v-model="createForm.role"
            label="Role"
            :items="roleOptions"
            item-title="title"
            item-value="value"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-shield-account-outline"
          />
        </v-card-text>

        <v-card-actions class="pa-5 pt-0">
          <v-spacer />
          <v-btn variant="text" @click="createDialog = false">Cancel</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :loading="saving"
            @click="submitCreate"
          >
            Create
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ── Edit Dialog ─────────────────────────────────────────────────────── -->
    <v-dialog v-model="editDialog" max-width="480" persistent>
      <v-card rounded="xl">
        <v-card-title class="pa-5 pb-2">
          <v-icon class="mr-2" color="primary">mdi-account-edit-outline</v-icon>
          Edit User
        </v-card-title>

        <v-card-text class="px-5 pt-2">
          <v-alert
            v-if="formError"
            type="error"
            variant="tonal"
            density="compact"
            class="mb-4"
          >
            {{ formError }}
          </v-alert>

          <v-text-field
            v-model="editForm.name"
            label="Full Name"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-account-outline"
            class="mb-3"
          />
          <v-text-field
            v-model="editForm.email"
            label="Email"
            type="email"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-email-outline"
            class="mb-3"
          />
          <v-text-field
            v-model="editForm.password"
            label="New Password"
            type="password"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-lock-outline"
            hint="Leave blank to keep current password"
            persistent-hint
            class="mb-3"
          />
          <v-select
            v-model="editForm.role"
            label="Role"
            :items="roleOptions"
            item-title="title"
            item-value="value"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-shield-account-outline"
          />
        </v-card-text>

        <v-card-actions class="pa-5 pt-0">
          <v-spacer />
          <v-btn variant="text" @click="editDialog = false">Cancel</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :loading="saving"
            @click="submitEdit"
          >
            Save
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ── Delete Dialog ───────────────────────────────────────────────────── -->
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
