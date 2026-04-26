<template>
  <div class="landing-page">
    <!-- Navbar -->
    <header
      class="d-flex align-center px-6 py-3 w-100 position-fixed z-index-2 header-blur"
    >
      <div class="d-flex align-center">
        <v-icon color="primary" size="28" class="mr-2">mdi-pulse</v-icon>
        <span class="text-h6 font-weight-bold text-on-background">
          {{ settingsStore.appName }}
        </span>
      </div>

      <v-spacer></v-spacer>

      <v-btn
        color="primary"
        class="rounded-pill px-6 btn-glow font-weight-bold"
        @click="$router.push({ name: 'login' })"
      >
        Sign In
      </v-btn>
    </header>

    <!-- Hero -->
    <v-container class="pt-12 mt-10 pb-16 z-index-1 max-width">
      <div class="text-center mb-12" v-fade-in>
        <div class="glass-pill px-4 py-1 d-inline-block mb-4">
          <v-icon start size="small" color="primary">mdi-rocket-launch</v-icon>
          Next Generation Infrastructure Monitoring
        </div>

        <h1 class="gradient-text mb-6">
          Monitor Everything.<br />
          <span class="text-on-background">Miss Nothing.</span>
        </h1>

        <p class="description-text mx-auto mb-10">
          Real-time insights, ML-driven anomaly detection, and full visibility
          across your infrastructure.
        </p>

        <v-btn
          color="primary"
          size="x-large"
          class="px-8 rounded-pill btn-glow pulse-animation font-weight-bold"
          append-icon="mdi-arrow-right"
          @click="$router.push({ name: 'login' })"
        >
          Access Dashboard
        </v-btn>
      </div>

      <!-- Features -->
      <v-row class="mt-10" align="stretch">
        <v-col
          v-for="(feature, index) in features"
          :key="index"
          cols="12"
          md="6"
          lg="4"
        >
          <v-card
            class="glass-card pa-6 hover-lift d-flex flex-column"
            v-fade-in="{ delay: index * 100 }"
          >
            <div class="d-flex align-center mb-4">
              <v-avatar size="50" class="glass-icon mr-3">
                <v-icon :icon="feature.icon" color="white"></v-icon>
              </v-avatar>
              <h3 class="text-h6 font-weight-bold m-0">
                {{ feature.title }}
              </h3>
            </div>

            <p class="text-medium-emphasis flex-grow-1">
              {{ feature.description }}
            </p>

            <div class="mt-4 border-t pt-3 text-caption font-weight-bold">
              {{ feature.highlight }}
            </div>
          </v-card>
        </v-col>
      </v-row>

      <!-- CTA -->
      <v-row justify="center" class="mt-16">
        <v-col cols="12" md="8">
          <v-card class="cta-card pa-10 text-center">
            <h2 class="text-h4 font-weight-bold mb-4">
              Ready to gain full visibility?
            </h2>

            <p class="text-medium-emphasis mb-6">
              Start managing your infrastructure with AI-powered insights.
            </p>

            <v-btn
              color="primary"
              size="x-large"
              class="px-8 rounded-pill btn-glow font-weight-bold"
              append-icon="mdi-rocket-launch"
              @click="$router.push({ name: 'login' })"
            >
              Get Started
            </v-btn>
          </v-card>
        </v-col>
      </v-row>
    </v-container>

    <!-- Background -->
    <div class="glow-bg"></div>
    <div class="glow-bg glow-bg-2"></div>
  </div>
</template>

<script setup lang="ts">
import { useSettingsStore } from "@stores/settings";

const settingsStore = useSettingsStore();

const features = [
  {
    icon: "mdi-security-network",
    title: "Multi-Protocol Support",
    description: "Monitor any device (SNMP, WinRM, Linux agents).",
    highlight: "Zero Lock-in",
  },
  {
    icon: "mdi-brain",
    title: "AI Predictive Analytics",
    description: "Predict issues before they happen using ML.",
    highlight: "Smart Forecasting",
  },
  {
    icon: "mdi-lightning-bolt",
    title: "Real-time Streaming",
    description: "Live metrics via WebSockets.",
    highlight: "Live Updates",
  },
  {
    icon: "mdi-shield-alert",
    title: "Incident Engine",
    description: "Automated alerts & incident creation.",
    highlight: "Auto Response",
  },
  {
    icon: "mdi-database-search",
    title: "Snapshots",
    description: "Capture system state for debugging.",
    highlight: "Deep Inspection",
  },
  {
    icon: "mdi-docker",
    title: "Docker Integration",
    description: "Monitor containers and logs.",
    highlight: "Container Ready",
  },
];

const vFadeIn = {
  mounted: (el: HTMLElement, binding: any) => {
    const delay = binding.value?.delay || 0;

    el.style.opacity = "0";
    el.style.transform = "translateY(30px)";
    el.style.transition = `all 0.8s ease ${delay}ms`;

    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        el.style.opacity = "1";
        el.style.transform = "translateY(0)";
        observer.disconnect();
      }
    });

    observer.observe(el);
  },
};
</script>

<style scoped>
.landing-page {
  min-height: 100vh;
  overflow: hidden;
  position: relative;
  background: rgb(var(--v-theme-background));
}

/* Header */
.header-blur {
  backdrop-filter: blur(10px);
  background: rgba(var(--v-theme-background), 0.7);
}

/* Layout */
.max-width {
  max-width: 1200px;
}

/* Typography */
.gradient-text {
  font-size: clamp(32px, 6vw, 64px);
  font-weight: 900;
  background: linear-gradient(
    135deg,
    rgb(var(--v-theme-primary)),
    rgb(var(--v-theme-secondary))
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.description-text {
  max-width: 700px;
  line-height: 1.6;
}

/* Glass */
.glass-pill {
  background: rgba(var(--v-theme-surface), 0.5);
  backdrop-filter: blur(10px);
  border-radius: 999px;
}

.glass-card {
  background: rgba(var(--v-theme-surface), 0.6);
  backdrop-filter: blur(12px);
  border-radius: 16px;
  transition: 0.3s;
}

.glass-card:hover {
  background: rgba(var(--v-theme-surface), 0.85);
}

.glass-icon {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0.8),
    rgba(var(--v-theme-secondary), 0.8)
  );
}

/* CTA */
.cta-card {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0.15),
    rgba(var(--v-theme-secondary), 0.15)
  );
  border-radius: 20px;
}

/* Effects */
.hover-lift:hover {
  transform: translateY(-8px);
}

.btn-glow {
  box-shadow: 0 0 20px rgba(var(--v-theme-primary), 0.4);
}

/* Background */
.glow-bg {
  position: absolute;
  width: 500px;
  height: 500px;
  max-width: 90vw;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-primary), 0.2),
    transparent 70%
  );
  top: -100px;
  left: -100px;
  border-radius: 50%;
}

.glow-bg-2 {
  bottom: -100px;
  right: -100px;
  left: auto;
  top: auto;
}
</style>
