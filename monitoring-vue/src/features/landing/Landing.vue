<template>
  <div class="landing-page">
    <!-- Navbar / Header -->
    <header
      class="d-flex align-center px-6 pt-4 pb-2 w-100 position-absolute z-index-2"
      style="top: 0; left: 0"
    >
      <div class="d-flex align-center">
        <v-icon color="primary" size="28" class="mr-2">mdi-pulse</v-icon>
        <span class="text-h6 font-weight-bold text-on-background"
          >MonitorApp</span
        >
      </div>
      <v-spacer></v-spacer>
      <v-btn
        color="primary"
        variant="flat"
        class="font-weight-bold rounded-pill px-6 btn-glow"
        @click="$router.push({ name: 'login' })"
      >
        Sign In
      </v-btn>
    </header>

    <!-- Hero Section -->
    <v-container class="pt-16 mt-10 pb-16 relative z-index-1">
      <div class="text-center mb-16" v-fade-in>
        <div
          class="mb-4 d-inline-block px-4 py-1 rounded-pill glass-pill text-subtitle-2 font-weight-medium text-primary"
        >
          <v-icon start size="small" color="primary">mdi-rocket-launch</v-icon>
          Next Generation Infrastructure Monitoring
        </div>
        <h1 class="text-h2 text-md-h1 font-weight-black mb-6 gradient-text">
          Monitor Everything. <br />
          <span class="text-on-background">Miss Nothing.</span>
        </h1>
        <p
          class="text-h6 text-medium-emphasis mb-10 font-weight-regular description-text mx-auto max-w-800"
        >
          Real-time insights, ML-driven anomaly detection, and comprehensive
          visibility across your entire device fleet and network infrastructure.
          Experience the ultimate control center.
        </p>

        <v-btn
          color="primary"
          size="x-large"
          elevation="8"
          class="px-8 rounded-pill btn-glow pulse-animation text-button font-weight-bold"
          append-icon="mdi-arrow-right"
          @click="$router.push({ name: 'login' })"
        >
          Access Dashboard
        </v-btn>
      </div>

      <v-row class="mt-16 pt-8">
        <!-- Feature Cards -->
        <v-col
          v-for="(feature, index) in features"
          :key="index"
          cols="12"
          md="6"
          lg="4"
        >
          <v-card
            class="glass-card h-100 pa-6 transition-swing hover-lift d-flex flex-column"
            elevation="0"
            v-fade-in="{ delay: index * 100 }"
          >
            <div class="d-flex align-center mb-6">
              <v-avatar
                :color="feature.color + '-darken-2'"
                size="56"
                class="rounded-lg mr-4 glass-icon"
              >
                <v-icon :icon="feature.icon" size="28" color="white"></v-icon>
              </v-avatar>
              <h3
                class="text-h6 font-weight-bold text-on-background m-0 leading-tight"
              >
                {{ feature.title }}
              </h3>
            </div>
            <p class="text-body-1 text-medium-emphasis flex-grow-1">
              {{ feature.description }}
            </p>
            <div class="mt-6 pt-4 border-t border-opacity-10">
              <div
                class="d-flex align-center text-caption font-weight-bold text-uppercase"
                :class="`text-${feature.color}`"
              >
                <v-icon size="small" class="mr-2"
                  >mdi-check-circle-outline</v-icon
                >
                {{ feature.highlight }}
              </div>
            </div>
          </v-card>
        </v-col>
      </v-row>

      <!-- Bottom CTA -->
      <v-row justify="center" class="mt-16 pt-8">
        <v-col cols="12" md="8" class="text-center">
          <v-card class="glass-card pa-10 text-center" elevation="0">
            <h2 class="text-h4 font-weight-bold mb-4">
              Ready to gain full visibility?
            </h2>
            <p class="text-body-1 text-medium-emphasis mb-8">
              Join the future of infrastructure monitoring. Start managing your
              devices with AI-powered insights today.
            </p>
            <v-btn
              color="primary"
              size="x-large"
              elevation="8"
              class="px-8 rounded-pill btn-glow text-button font-weight-bold"
              append-icon="mdi-rocket-launch"
              @click="$router.push({ name: 'login' })"
            >
              Get Started Now
            </v-btn>
          </v-card>
        </v-col>
      </v-row>
    </v-container>

    <!-- Background Elements -->
    <div class="glow-bg"></div>
    <div class="glow-bg glow-bg-2"></div>
  </div>
</template>

<script setup lang="ts">
const features = [
  {
    icon: "mdi-security-network",
    color: "primary",
    title: "Multi-Protocol Support",
    description:
      "Monitor any device regardless of OS. We support SNMP for network gear, WinRM for Windows servers, and a custom Node Agent for deep Linux metrics.",
    highlight: "Zero Lock-in",
  },
  {
    icon: "mdi-brain",
    color: "secondary",
    title: "AI Predictive Analytics",
    description:
      "Our engine learns the normal behavior of your servers over time. It predicts resource exhaustion before it happens using on-device Machine Learning models.",
    highlight: "Smart Forecasting",
  },
  {
    icon: "mdi-lightning-bolt",
    color: "warning",
    title: "Real-time Streaming",
    description:
      "No more refreshing the page. Metrics are pushed live to your dashboard via WebSockets with sub-second latency.",
    highlight: "Live Updates",
  },
  {
    icon: "mdi-shield-alert",
    color: "error",
    title: "Smart Incident Engine",
    description:
      "Set up customizable rules. When thresholds are breached, the system automatically creates incidents and notifies your team via email or sound alerts.",
    highlight: "Automated Response",
  },
  {
    icon: "mdi-database-search",
    color: "info",
    title: "Forensic Snapshots",
    description:
      "When an anomaly occurs, we capture a full snapshot of all running processes and memory states exactly at that second for root-cause analysis.",
    highlight: "Deep Inspection",
  },
  {
    icon: "mdi-docker",
    color: "success",
    title: "Docker Integration",
    description:
      "Full visibility into your containerized workloads. View live stats, read logs, and manage container lifecycles directly from the platform.",
    highlight: "Container Ready",
  },
];

// Custom directive for simple fade-in animation
const vFadeIn = {
  mounted: (el: HTMLElement, binding: any) => {
    const delay = binding.value?.delay || 0;
    el.style.opacity = "0";
    el.style.transform = "translateY(30px)";
    el.style.transition = `all 0.8s cubic-bezier(0.25, 0.8, 0.25, 1) ${delay}ms`;

    setTimeout(() => {
      el.style.opacity = "1";
      el.style.transform = "translateY(0)";
    }, 50);
  },
};
</script>

<style scoped>
.landing-page {
  min-height: 100vh;
  position: relative;
  overflow-x: hidden;
  background: rgb(var(--v-theme-background));
  color: rgba(var(--v-theme-on-background), 0.87);
}

.max-w-800 {
  max-width: 800px;
}

.leading-tight {
  line-height: 1.2 !important;
}

.border-t {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}

/* Dynamic glowing background blobs */
.glow-bg {
  position: absolute;
  width: 60vw;
  height: 60vw;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-primary), 0.15) 0%,
    rgba(var(--v-theme-background), 0) 70%
  );
  top: -20vw;
  left: -10vw;
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
  animation: float 15s ease-in-out infinite alternate;
}

.glow-bg-2 {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-secondary), 0.15) 0%,
    rgba(var(--v-theme-background), 0) 70%
  );
  top: auto;
  bottom: -10vw;
  left: auto;
  right: -10vw;
  animation-delay: -5s;
}

@keyframes float {
  0% {
    transform: translate(0, 0) scale(1);
  }
  50% {
    transform: translate(5%, 10%) scale(1.05);
  }
  100% {
    transform: translate(-5%, -5%) scale(0.95);
  }
}

.z-index-1 {
  position: relative;
  z-index: 1;
}

.z-index-2 {
  position: relative;
  z-index: 2;
}

/* Typography */
.gradient-text {
  background: linear-gradient(
    135deg,
    rgb(var(--v-theme-primary)) 0%,
    rgb(var(--v-theme-secondary)) 100%
  );
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  display: inline-block;
}

.description-text {
  line-height: 1.6;
}

/* Glassmorphism effects */
.glass-pill {
  background: rgba(var(--v-theme-surface), 0.5);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}

.glass-btn {
  background: rgba(var(--v-theme-surface), 0.3) !important;
  backdrop-filter: blur(5px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.2) !important;
  transition: all 0.3s ease !important;
  color: rgb(var(--v-theme-on-surface)) !important;
}

.glass-btn:hover {
  background: rgba(var(--v-theme-surface), 0.8) !important;
  border-color: rgba(var(--v-theme-on-surface), 0.4) !important;
  transform: translateY(-2px);
}

.glass-card {
  background: rgba(var(--v-theme-surface), 0.7) !important;
  backdrop-filter: blur(12px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05) !important;
  border-radius: 16px !important;
}

.glass-icon {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0.8),
    rgba(var(--v-theme-secondary), 0.8)
  ) !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}

/* Animations and hover effects */
.hover-lift {
  transition:
    transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1),
    box-shadow 0.3s ease;
}

.hover-lift:hover {
  transform: translateY(-8px);
  box-shadow:
    0 20px 40px -10px rgba(0, 0, 0, 0.2),
    0 0 20px rgba(var(--v-theme-primary), 0.2) !important;
  border-color: rgba(var(--v-theme-primary), 0.3) !important;
}

.btn-glow {
  box-shadow: 0 0 20px rgba(var(--v-theme-primary), 0.4) !important;
  transition: all 0.3s ease;
}

.btn-glow:hover {
  box-shadow: 0 0 30px rgba(var(--v-theme-primary), 0.6) !important;
  transform: translateY(-2px);
}

.pulse-animation {
  animation: subtle-pulse 3s infinite;
}

@keyframes subtle-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-primary), 0.4);
  }
  70% {
    box-shadow: 0 0 0 15px rgba(var(--v-theme-primary), 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-primary), 0);
  }
}
</style>
