import { ref, reactive } from "vue";
import { userService } from "@api";
import type { User } from "@shared/types";

export function useUserForm() {
  const saving = ref(false);
  const formError = ref("");
  const userToEdit = ref<User | null>(null);

  const form = reactive({
    name: "",
    email: "",
    password: "",
    role: "user",
    plan_id: null as number | null,
  });

  const resetForm = () => {
    Object.assign(form, {
      name: "",
      email: "",
      password: "",
      role: "user",
      plan_id: null,
    });
    formError.value = "";
    userToEdit.value = null;
  };

  const populateForm = (user: User) => {
    userToEdit.value = user;
    Object.assign(form, {
      name: user.name,
      email: user.email,
      password: "",
      role: user.roles?.[0]?.slug ?? "user",
      plan_id: user.subscription?.plan?.id ?? null,
    });
    formError.value = "";
  };

  const submit = async () => {
    saving.value = true;
    formError.value = "";
    try {
      if (userToEdit.value) {
        const payload: any = {
          name: form.name,
          email: form.email,
          role: form.role,
        };
        if (form.plan_id !== undefined) payload.plan_id = form.plan_id;
        if (form.password) payload.password = form.password;
        await userService.update(userToEdit.value.id, payload);
      } else {
        await userService.create({ ...form });
      }
      return true;
    } catch (err: any) {
      if (err.response?.status === 422) {
        const msgs = err.response?.data?.data;
        formError.value = Array.isArray(msgs)
          ? msgs[0]?.message
          : err.message || "Validation failed";
      } else {
        formError.value =
          err.response?.data?.message || err.message || "An error occurred";
      }
      return false;
    } finally {
      saving.value = false;
    }
  };

  return {
    form,
    saving,
    formError,
    userToEdit,
    resetForm,
    populateForm,
    submit,
  };
}
