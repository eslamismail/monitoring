import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "@app/App.vue";
import router from "@app/router";
import vuetify from "@plugins/vuetify";
import VueGates from 'vue-gates';

const app = createApp(App);

// @ts-ignore
app.use(VueGates);

app.use(createPinia());
app.use(router);
app.use(vuetify);

app.mount("#app");
