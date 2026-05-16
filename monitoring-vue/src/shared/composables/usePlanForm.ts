import { ref, reactive } from "vue";
import axios from "@utils/axios";

export function usePlanForm() {
  const loading = ref(false);
  const planId = ref<number | null>(null);

  const form = reactive({
    name: "",
    price: 0,
    max_devices: 0,
    retention_days: 0,
    billing_cycle: "monthly",
    is_active: true,
  });

  const featureForm = reactive({
    aiAlerts: "Basic AI Alerts",
    support: "Standard Support",
    dbMonitor: false,
    customOids: false,
    dockerSupport: false,
    customReporting: false,
  });

  const resetForm = () => {
    planId.value = null;
    Object.assign(form, {
      name: "",
      price: 0,
      max_devices: 0,
      retention_days: 0,
      billing_cycle: "monthly",
      is_active: true,
    });
    Object.assign(featureForm, {
      aiAlerts: "Basic AI Alerts",
      support: "Standard Support",
      dbMonitor: false,
      customOids: false,
      dockerSupport: false,
      customReporting: false,
    });
  };

  const populateForm = (plan: any) => {
    planId.value = plan.id;
    Object.assign(form, {
      name: plan.name,
      price: plan.price,
      max_devices: plan.max_devices,
      retention_days: plan.retention_days,
      billing_cycle: plan.billing_cycle,
      is_active: !!plan.is_active,
    });

    let features = plan.features;
    if (typeof features === "string") {
      try {
        features = JSON.parse(features);
      } catch {
        features = [];
      }
    }

    const featArr = Array.isArray(features) ? features : [];
    Object.assign(featureForm, {
      aiAlerts:
        featArr.find((f) => f.includes("AI") || f.includes("Alerts")) || "",
      support: featArr.find((f) => f.includes("Support")) || "",
      dbMonitor: featArr.includes("Database Monitoring"),
      customOids: featArr.includes("Custom OIDs"),
      dockerSupport: featArr.includes("Docker Support"),
      customReporting: featArr.includes("Custom Reporting"),
    });
  };

  const submit = async () => {
    loading.value = true;
    try {
      const features: string[] = [];
      features.push(`Up to ${form.max_devices} Servers`);
      features.push(`${form.retention_days} Days Data Retention`);

      if (featureForm.aiAlerts) features.push(featureForm.aiAlerts);
      if (featureForm.support) features.push(featureForm.support);

      if (featureForm.dbMonitor) features.push("Database Monitoring");
      if (featureForm.customOids) features.push("Custom OIDs");
      if (featureForm.dockerSupport) features.push("Docker Support");
      if (featureForm.customReporting) features.push("Custom Reporting");

      const payload = {
        ...form,
        features,
      };

      if (planId.value) {
        await axios.put(`/subscription-plans/${planId.value}`, payload);
      } else {
        await axios.post("/subscription-plans", payload);
      }
      return true;
    } catch (error) {
      console.error("Save failed", error);
      return false;
    } finally {
      loading.value = false;
    }
  };

  return {
    form,
    featureForm,
    loading,
    planId,
    resetForm,
    populateForm,
    submit,
  };
}
