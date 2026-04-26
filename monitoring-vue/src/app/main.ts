import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "@fontsource-variable/outfit/index.css";
import "flag-icons/css/flag-icons.min.css";
import "./global.css";
import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "@app/App.vue";
import router from "@app/router";
import vuetify from "@plugins/vuetify";
import { notificationPlugin } from "@plugins/notification";

const app = createApp(App);

app.use(createPinia()); // 1. Pinia first (stores depend on it)
app.use(notificationPlugin); // 2. Notification plugin (uses Pinia store)
app.use(router);
app.use(vuetify);

app.mount("#app");
