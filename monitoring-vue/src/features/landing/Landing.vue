<template>
  <div class="landing">
    <!-- NAV -->
    <nav class="nav" aria-label="Main navigation">
      <div class="nav__inner">
        <div class="nav__brand">
          <v-icon color="primary" size="26">mdi-pulse</v-icon>
          <span class="nav__name">{{ settingsStore.appName }}</span>
        </div>
        <div class="nav__links d-none d-md-flex">
          <a href="#features">Features</a>
          <a href="#how-it-works">How It Works</a>
          <a href="#pricing">Pricing</a>
          <a href="#tech">Tech Stack</a>
        </div>
        <div class="nav__actions">
          <v-btn
            variant="text"
            class="nav__login"
            @click="$router.push({ name: 'login' })"
            >Sign In</v-btn
          >
          <v-btn
            color="primary"
            class="rounded-pill px-5 btn-glow font-weight-bold"
            size="small"
            @click="$router.push({ name: 'register' })"
            >Get Started</v-btn
          >
        </div>
      </div>
    </nav>

    <main>
      <!-- HERO -->
      <section class="hero" aria-label="Hero">
        <div class="hero__grid-bg"></div>
        <div class="hero__glow hero__glow--1"></div>
        <div class="hero__glow hero__glow--2"></div>

        <div class="hero__content" v-fade-in>
          <div class="hero__badge">
            <v-icon size="14" color="primary" class="mr-1"
              >mdi-rocket-launch</v-icon
            >
            Next-Gen Infrastructure Monitor App
          </div>

          <h1 class="hero__title">
            Monitor <span class="hero__title--gradient">Everything.</span><br />
            Miss <span class="text-on-background">Nothing.</span>
          </h1>

          <p class="hero__subtitle">
            The all-in-one monitor app with real-time metrics, AI-powered
            anomaly detection, and full visibility across servers, databases &
            containers.
          </p>

          <div class="hero__ctas">
            <v-btn
              color="primary"
              size="x-large"
              class="rounded-pill px-8 btn-glow pulse-animation font-weight-bold"
              append-icon="mdi-arrow-right"
              @click="$router.push({ name: 'register' })"
            >
              Start Free
            </v-btn>
            <v-btn
              variant="outlined"
              size="x-large"
              class="rounded-pill px-8 font-weight-bold"
              prepend-icon="mdi-play-circle-outline"
              @click="$router.push({ name: 'login' })"
            >
              Live Demo
            </v-btn>
          </div>
        </div>

        <!-- Floating stat cards -->
        <div class="hero__stats" v-fade-in="{ delay: 300 }">
          <div
            class="stat-card"
            v-for="(s, i) in stats"
            :key="i"
            v-fade-in="{ delay: 400 + i * 150 }"
          >
            <v-icon :color="s.color" size="20" class="mb-1">{{
              s.icon
            }}</v-icon>
            <span class="stat-card__value">{{ s.value }}</span>
            <span class="stat-card__label">{{ s.label }}</span>
          </div>
        </div>
      </section>

      <!-- SOCIAL PROOF BAR -->
      <section class="proof" v-fade-in>
        <div class="proof__inner">
          <div class="proof__item" v-for="(p, i) in proofItems" :key="i">
            <span class="proof__num">{{ p.num }}</span>
            <span class="proof__label">{{ p.label }}</span>
          </div>
        </div>
      </section>

      <!-- FEATURES -->
      <section id="features" class="features" aria-label="Features">
        <div class="section-container">
          <div class="section-header" v-fade-in>
            <div class="section-badge">Core Capabilities</div>
            <h2 class="section-title">
              Everything you need to
              <span class="text-gradient">monitor your infrastructure</span>
            </h2>
            <p class="section-desc">
              A complete monitor app with enterprise-grade features for teams of
              any size.
            </p>
          </div>

          <div class="features__grid">
            <article
              class="feature-card"
              v-for="(f, i) in features"
              :key="i"
              v-fade-in="{ delay: i * 80 }"
            >
              <div class="feature-card__icon-wrap">
                <v-icon :icon="f.icon" size="24" color="white"></v-icon>
              </div>
              <h3 class="feature-card__title">{{ f.title }}</h3>
              <p class="feature-card__desc">{{ f.description }}</p>
              <div class="feature-card__tag">{{ f.highlight }}</div>
            </article>
          </div>
        </div>
      </section>

      <!-- PRICING -->
      <section id="pricing" class="pricing" aria-label="Pricing plans">
        <div class="section-container">
          <div class="section-header" v-fade-in>
            <div class="section-badge">Pricing</div>
            <h2 class="section-title">
              Choose your <span class="text-gradient">monitoring tier</span>
            </h2>
            <p class="section-desc">
              Transparent pricing that scales with your growth. No hidden fees.
            </p>
          </div>

          <v-row v-if="plans.length > 0" justify="center" class="mt-8">
            <v-col
              v-for="plan in plans"
              :key="plan.id"
              cols="12"
              sm="6"
              md="4"
              class="d-flex"
            >
              <PlanCard
                :plan="plan"
                :is-popular="plan.slug === 'gold'"
                class="flex-grow-1"
                @select="$router.push({ name: 'register' })"
              />
            </v-col>
          </v-row>

          <!-- Empty State / Custom Solutions -->
          <v-row v-else justify="center" class="mt-8">
            <v-col cols="12" md="8" class="text-center">
              <div class="pa-10 rounded-xl bg-surface border-dashed-2">
                <v-icon size="48" color="primary" class="mb-4"
                  >mdi-briefcase-outline</v-icon
                >
                <h3 class="text-h5 font-weight-black mb-2">
                  Tailored Solutions for Your Fleet
                </h3>
                <p class="text-body-1 text-medium-emphasis mb-6">
                  We are currently onboarding new clients with customized
                  infrastructure needs. Contact our sales team for a demo and
                  personalized quote.
                </p>
                <v-btn
                  color="primary"
                  size="large"
                  rounded="pill"
                  class="px-10 font-weight-bold btn-glow"
                  @click="$router.push({ name: 'login' })"
                >
                  Contact Sales
                </v-btn>
              </div>
            </v-col>
          </v-row>
        </div>
      </section>

      <!-- HOW IT WORKS -->
      <section id="how-it-works" class="steps" aria-label="How it works">
        <div class="section-container">
          <div class="section-header" v-fade-in>
            <div class="section-badge">Simple Setup</div>
            <h2 class="section-title">
              Up and running in <span class="text-gradient">3 steps</span>
            </h2>
          </div>

          <div class="steps__row">
            <div
              class="step-card"
              v-for="(step, i) in steps"
              :key="i"
              v-fade-in="{ delay: i * 150 }"
            >
              <div class="step-card__num">{{ i + 1 }}</div>
              <div class="step-card__icon-wrap">
                <v-icon :icon="step.icon" size="28" color="primary"></v-icon>
              </div>
              <h3 class="step-card__title">{{ step.title }}</h3>
              <p class="step-card__desc">{{ step.desc }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- TECH STACK -->
      <section id="tech" class="tech" aria-label="Technology stack">
        <div class="section-container">
          <div class="section-header" v-fade-in>
            <div class="section-badge">Technology</div>
            <h2 class="section-title">
              Built with <span class="text-gradient">modern protocols</span>
            </h2>
          </div>

          <div class="tech__grid" v-fade-in="{ delay: 100 }">
            <div class="tech-pill" v-for="(t, i) in techStack" :key="i">
              <v-icon :icon="t.icon" size="20" class="mr-2"></v-icon>
              {{ t.name }}
            </div>
          </div>
        </div>
      </section>

      <!-- FINAL CTA -->
      <section class="cta" aria-label="Call to action" v-fade-in>
        <div class="cta__inner">
          <h2 class="cta__title">Ready to gain full visibility?</h2>
          <p class="cta__desc">
            Start managing your infrastructure with AI-powered monitoring today.
          </p>
          <v-btn
            color="white"
            size="x-large"
            class="rounded-pill px-10 font-weight-bold cta__btn"
            append-icon="mdi-rocket-launch"
            @click="$router.push({ name: 'register' })"
          >
            Get Started Free
          </v-btn>
        </div>
      </section>
    </main>

    <!-- FOOTER -->
    <footer class="footer" aria-label="Footer">
      <div class="footer__inner">
        <div class="footer__brand">
          <v-icon color="primary" size="22" class="mr-2">mdi-pulse</v-icon>
          <span class="font-weight-bold">{{ settingsStore.appName }}</span>
        </div>
        <p class="footer__copy">© 2026 Eslam Ismail. All Rights Reserved.</p>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useSettingsStore } from "@stores/settings";
import axios from "@utils/axios";
import PlanCard from "@components/PlanCard.vue";

const settingsStore = useSettingsStore();
const plans = ref<any[]>([]);
const loadingPlans = ref(false);

const fetchPlans = async () => {
  loadingPlans.value = true;
  try {
    const res = (await axios.get("/subscription-plans")) as any;
    plans.value = res.data || res;
  } catch (err) {
    console.error("Failed to fetch plans", err);
  } finally {
    loadingPlans.value = false;
  }
};

onMounted(() => {
  settingsStore.fetchPublicSettings();
  fetchPlans();
});

const stats = [
  {
    value: "99.9%",
    label: "Uptime",
    icon: "mdi-check-decagram",
    color: "#4ade80",
  },
  {
    value: "<100ms",
    label: "Latency",
    icon: "mdi-lightning-bolt",
    color: "#facc15",
  },
  {
    value: "500+",
    label: "Devices",
    icon: "mdi-server-network",
    color: "#60a5fa",
  },
];

const proofItems = [
  { num: "10K+", label: "Metrics / sec" },
  { num: "24/7", label: "Monitoring" },
  { num: "50+", label: "Alert Rules" },
  { num: "99.9%", label: "Accuracy" },
];

const features = [
  {
    icon: "mdi-security-network",
    title: "Multi-Protocol Support",
    description:
      "Monitor any device — SNMP v2/v3, WinRM, and local agents — all from a single pane of glass.",
    highlight: "Zero Lock-in",
  },
  {
    icon: "mdi-brain",
    title: "AI Predictive Analytics",
    description:
      "LSTM neural networks predict failures before they happen with real-time anomaly scoring.",
    highlight: "Smart Forecasting",
  },
  {
    icon: "mdi-lightning-bolt",
    title: "Real-time Streaming",
    description:
      "WebSocket-powered live metrics with sub-second updates across your entire fleet.",
    highlight: "Live Updates",
  },
  {
    icon: "mdi-shield-alert",
    title: "Incident Engine",
    description:
      "Automated threshold alerts with incident creation, escalation, and forensic snapshots.",
    highlight: "Auto Response",
  },
  {
    icon: "mdi-database-search",
    title: "Database Monitoring",
    description:
      "Deep MySQL, SQL Server metrics — queries, connections, replication lag, and Docker instances.",
    highlight: "Deep Inspection",
  },
  {
    icon: "mdi-docker",
    title: "Docker Integration",
    description:
      "Full container lifecycle monitoring with logs, resource usage, and health checks.",
    highlight: "Container Ready",
  },
];

const steps = [
  {
    icon: "mdi-lan-connect",
    title: "Connect",
    desc: "Add devices via SNMP, WinRM, or install the lightweight agent.",
  },
  {
    icon: "mdi-chart-bell-curve-cumulative",
    title: "Monitor",
    desc: "Real-time dashboards with AI-powered anomaly detection.",
  },
  {
    icon: "mdi-bell-ring",
    title: "Respond",
    desc: "Instant alerts, auto-incidents, and forensic snapshots.",
  },
];

const techStack = [
  { icon: "mdi-server-network", name: "SNMP v2/v3" },
  { icon: "mdi-microsoft-windows", name: "WinRM" },
  { icon: "mdi-docker", name: "Docker" },
  { icon: "mdi-brain", name: "TensorFlow" },
  { icon: "mdi-language-python", name: "Python ML" },
  { icon: "mdi-nodejs", name: "Node.js" },
  { icon: "mdi-vuejs", name: "Vue 3" },
  { icon: "mdi-database", name: "MySQL / PostgreSQL" },
  { icon: "mdi-microsoft-sql-server", name: "SQL Server" },
];

const vFadeIn = {
  mounted: (el: HTMLElement, binding: any) => {
    const delay = binding.value?.delay || 0;
    el.style.opacity = "0";
    el.style.transform = "translateY(24px)";
    el.style.transition = `opacity 0.7s ease ${delay}ms, transform 0.7s ease ${delay}ms`;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          el.style.opacity = "1";
          el.style.transform = "translateY(0)";
          observer.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
  },
};
</script>

<style>
html {
  scroll-behavior: smooth;
}
</style>

<style scoped>
/* ─── BASE ────────────────────────────────────── */
.landing {
  min-height: 100vh;
  background: rgb(var(--v-theme-background));
  color: rgb(var(--v-theme-on-background));
  overflow-x: hidden;
}

.section-container {
  max-width: 1100px;
  margin: 0 auto;
  padding: 0 24px;
}
.section-header {
  text-align: center;
  margin-bottom: 56px;
}
.section-badge {
  display: inline-block;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
  border-radius: 999px;
  padding: 6px 18px;
  margin-bottom: 16px;
}
.section-title {
  font-size: clamp(1.6rem, 4vw, 2.4rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  margin-bottom: 12px;
}
.section-desc {
  color: rgba(var(--v-theme-on-surface), 0.5);
  max-width: 560px;
  margin: 0 auto;
  line-height: 1.7;
}
.border-dashed-2 {
  border: 2px dashed rgba(var(--v-theme-primary), 0.2) !important;
}
.text-gradient {
  background: linear-gradient(
    135deg,
    rgb(var(--v-theme-primary)),
    rgb(var(--v-theme-secondary))
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

/* ─── NAV ─────────────────────────────────────── */
.nav {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 100;
  backdrop-filter: blur(16px);
  background: rgba(var(--v-theme-background), 0.75);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.nav__inner {
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  padding: 12px 24px;
  gap: 24px;
}
.nav__brand {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nav__name {
  font-size: 1.1rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.nav__links {
  display: flex;
  gap: 28px;
  margin-left: 40px;
}
.nav__links a {
  color: rgba(var(--v-theme-on-surface), 0.5);
  text-decoration: none;
  font-size: 0.85rem;
  font-weight: 600;
  transition: color 0.2s;
}
.nav__links a:hover {
  color: rgb(var(--v-theme-primary));
}
.nav__actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}
.nav__login {
  text-transform: none !important;
  font-weight: 600 !important;
  letter-spacing: 0 !important;
}

/* ─── HERO ────────────────────────────────────── */
.hero {
  position: relative;
  min-height: 90vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 120px 24px 60px;
  overflow: hidden;
}
.hero__grid-bg {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(var(--v-theme-primary), 0.04) 1px, transparent 1px),
    linear-gradient(
      90deg,
      rgba(var(--v-theme-primary), 0.04) 1px,
      transparent 1px
    );
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse at center, black 20%, transparent 75%);
}
.hero__glow {
  position: absolute;
  width: 600px;
  height: 600px;
  border-radius: 50%;
  pointer-events: none;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-primary), 0.15),
    transparent 70%
  );
  animation: glow-float 8s ease-in-out infinite alternate;
}
.hero__glow--1 {
  top: -200px;
  left: -150px;
}
.hero__glow--2 {
  bottom: -200px;
  right: -150px;
  animation-delay: -4s;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-secondary), 0.12),
    transparent 70%
  );
}

@keyframes glow-float {
  0% {
    transform: translate(0, 0) scale(1);
  }
  100% {
    transform: translate(30px, 20px) scale(1.1);
  }
}

.hero__content {
  position: relative;
  z-index: 1;
  max-width: 720px;
}
.hero__badge {
  display: inline-flex;
  align-items: center;
  font-size: 0.78rem;
  font-weight: 600;
  background: rgba(var(--v-theme-surface), 0.6);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 999px;
  padding: 6px 16px;
  margin-bottom: 28px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.hero__title {
  font-size: clamp(2.2rem, 7vw, 4rem);
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1.1;
  margin-bottom: 20px;
}
.hero__title--gradient {
  background: linear-gradient(
    135deg,
    rgb(var(--v-theme-primary)),
    rgb(var(--v-theme-secondary))
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.hero__subtitle {
  font-size: 1.05rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
  max-width: 540px;
  margin: 0 auto 36px;
  line-height: 1.7;
}
.hero__ctas {
  display: flex;
  gap: 14px;
  justify-content: center;
  flex-wrap: wrap;
}

/* Floating stats */
.hero__stats {
  position: relative;
  z-index: 1;
  display: flex;
  gap: 20px;
  margin-top: 64px;
  flex-wrap: wrap;
  justify-content: center;
}
.stat-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  background: rgba(var(--v-theme-surface), 0.5);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 16px;
  padding: 20px 28px;
  min-width: 130px;
  transition:
    transform 0.3s,
    box-shadow 0.3s;
}
.stat-card:hover {
  transform: translateY(-6px);
  box-shadow: 0 12px 40px rgba(var(--v-theme-primary), 0.15);
}
.stat-card__value {
  font-size: 1.5rem;
  font-weight: 900;
  letter-spacing: -0.02em;
}
.stat-card__label {
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

/* ─── PROOF BAR ───────────────────────────────── */
.proof {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  padding: 32px 24px;
}
.proof__inner {
  max-width: 900px;
  margin: 0 auto;
  display: flex;
  justify-content: space-around;
  flex-wrap: wrap;
  gap: 24px;
}
.proof__item {
  text-align: center;
}
.proof__num {
  display: block;
  font-size: 1.6rem;
  font-weight: 900;
  letter-spacing: -0.02em;
  background: linear-gradient(
    135deg,
    rgb(var(--v-theme-primary)),
    rgb(var(--v-theme-secondary))
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.proof__label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

/* ─── FEATURES ────────────────────────────────── */
.features {
  padding: 100px 0;
}
.features__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
  gap: 20px;
}
.feature-card {
  background: rgba(var(--v-theme-surface), 0.5);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 18px;
  padding: 28px;
  transition: all 0.35s ease;
  position: relative;
  overflow: hidden;
}
.feature-card::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 18px;
  padding: 1px;
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0),
    rgba(var(--v-theme-primary), 0)
  );
  -webkit-mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  transition: background 0.35s;
}
.feature-card:hover::before {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0.5),
    rgba(var(--v-theme-secondary), 0.5)
  );
}
.feature-card:hover {
  transform: translateY(-6px);
  box-shadow: 0 16px 48px rgba(var(--v-theme-primary), 0.1);
  background: rgba(var(--v-theme-surface), 0.8);
}
.feature-card__icon-wrap {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0.85),
    rgba(var(--v-theme-secondary), 0.85)
  );
  margin-bottom: 16px;
}
.feature-card__title {
  font-size: 1.05rem;
  font-weight: 800;
  margin-bottom: 8px;
  letter-spacing: -0.01em;
}
.feature-card__desc {
  font-size: 0.88rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
  line-height: 1.65;
  margin-bottom: 16px;
}
.feature-card__tag {
  display: inline-block;
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
  border-radius: 999px;
  padding: 4px 12px;
}

/* ─── STEPS ───────────────────────────────────── */
.steps {
  padding: 100px 0;
  background: rgba(var(--v-theme-surface), 0.3);
}
.steps__row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 32px;
}
.step-card {
  text-align: center;
  padding: 32px 24px;
  position: relative;
}
.step-card__num {
  position: absolute;
  top: 8px;
  right: 24px;
  font-size: 3.5rem;
  font-weight: 900;
  color: rgba(var(--v-theme-primary), 0.07);
  line-height: 1;
}
.step-card__icon-wrap {
  width: 64px;
  height: 64px;
  border-radius: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.15);
  margin-bottom: 20px;
}
.step-card__title {
  font-size: 1.15rem;
  font-weight: 800;
  margin-bottom: 8px;
}
.step-card__desc {
  font-size: 0.88rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
  line-height: 1.65;
}

/* ─── PRICING ─────────────────────────────────── */
.pricing {
  padding: 100px 0;
}

/* ─── TECH ────────────────────────────────────── */
.tech {
  padding: 80px 0;
}
.tech__grid {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  justify-content: center;
}
.tech-pill {
  display: inline-flex;
  align-items: center;
  font-size: 0.88rem;
  font-weight: 600;
  background: rgba(var(--v-theme-surface), 0.6);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 999px;
  padding: 10px 22px;
  transition: all 0.3s;
}
.tech-pill:hover {
  background: rgba(var(--v-theme-primary), 0.1);
  border-color: rgba(var(--v-theme-primary), 0.3);
  transform: translateY(-3px);
}

/* ─── CTA ─────────────────────────────────────── */
.cta {
  padding: 60px 24px;
}
.cta__inner {
  max-width: 800px;
  margin: 0 auto;
  text-align: center;
  padding: 72px 40px;
  border-radius: 28px;
  background: linear-gradient(
    135deg,
    rgb(var(--v-theme-primary)),
    rgb(var(--v-theme-secondary))
  );
  position: relative;
  overflow: hidden;
}
.cta__inner::before {
  content: "";
  position: absolute;
  inset: 0;
  background-image: radial-gradient(
    rgba(255, 255, 255, 0.1) 1px,
    transparent 1px
  );
  background-size: 20px 20px;
}
.cta__title {
  font-size: clamp(1.5rem, 4vw, 2rem);
  font-weight: 900;
  color: #fff;
  margin-bottom: 12px;
  position: relative;
}
.cta__desc {
  color: rgba(255, 255, 255, 0.75);
  margin-bottom: 32px;
  position: relative;
}
.cta__btn {
  color: rgb(var(--v-theme-primary)) !important;
}

/* ─── FOOTER ──────────────────────────────────── */
.footer {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  padding: 28px 24px;
}
.footer__inner {
  max-width: 1100px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}
.footer__brand {
  display: flex;
  align-items: center;
}
.footer__copy {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

/* ─── ANIMATIONS ──────────────────────────────── */
.btn-glow {
  box-shadow: 0 0 24px rgba(var(--v-theme-primary), 0.35);
}
.pulse-animation {
  animation: pulse 2.5s ease-in-out infinite;
}
@keyframes pulse {
  0%,
  100% {
    box-shadow: 0 0 24px rgba(var(--v-theme-primary), 0.35);
  }
  50% {
    box-shadow: 0 0 40px rgba(var(--v-theme-primary), 0.55);
  }
}

/* ─── RESPONSIVE ──────────────────────────────── */
@media (max-width: 600px) {
  .hero {
    min-height: 80vh;
    padding: 100px 16px 40px;
  }
  .hero__stats {
    gap: 12px;
  }
  .stat-card {
    min-width: 100px;
    padding: 14px 18px;
  }
  .features__grid {
    grid-template-columns: 1fr;
  }
  .proof__inner {
    gap: 16px;
  }
}
</style>
