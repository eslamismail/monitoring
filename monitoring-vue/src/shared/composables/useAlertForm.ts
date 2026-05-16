import { ref, reactive, watch } from "vue";
import { alertService } from "@api";

interface AlertForm {
  name: string;
  metric_type: string;
  operator: string;
  threshold: number;
  severity: string;
  is_active: boolean;
  description: string;
}

export function useAlertForm() {
  const processing = ref(false);
  const errors = ref<Record<string, string[]>>({});
  const alertId = ref<number | null>(null);

  const form = reactive<AlertForm>({
    name: "",
    metric_type: "cpu",
    operator: "gt",
    threshold: 80,
    severity: "warning",
    is_active: true,
    description: "",
  });

  const resetForm = () => {
    Object.assign(form, {
      name: "",
      metric_type: "cpu",
      operator: "gt",
      threshold: 80,
      severity: "warning",
      is_active: true,
      description: "",
    });
    errors.value = {};
    alertId.value = null;
  };

  const populateForm = (alert: any) => {
    alertId.value = alert.id;
    Object.assign(form, {
      name: alert.name,
      metric_type: alert.metric_type,
      operator: alert.operator,
      threshold: alert.threshold,
      severity: alert.severity,
      is_active: Boolean(alert.is_active ?? alert.isActive),
      description: alert.description || "",
    });
    errors.value = {};
  };

  watch(
    () => form.metric_type,
    (newType) => {
      if (newType === "offline") {
        form.operator = "eq";
        form.threshold = 1;
      }
    },
  );

  const submit = async () => {
    processing.value = true;
    errors.value = {};
    try {
      if (alertId.value) {
        await alertService.update(alertId.value, form);
      } else {
        await alertService.create(form);
      }
      return true;
    } catch (err: any) {
      if (err.response?.status === 422) {
        errors.value = err.response.data.errors;
      }
      return false;
    } finally {
      processing.value = false;
    }
  };

  return {
    form,
    processing,
    errors,
    alertId,
    resetForm,
    populateForm,
    submit,
  };
}
