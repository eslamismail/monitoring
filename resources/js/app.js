import "../css/app.css";
import "./bootstrap";

import { createInertiaApp } from "@inertiajs/vue3";
import { resolvePageComponent } from "laravel-vite-plugin/inertia-helpers";
import { createApp, h } from "vue";
import { ZiggyVue } from "../../vendor/tightenco/ziggy";
import vuetify from "./plugins/vuetify";

import moment from "moment";

const appName = import.meta.env.VITE_APP_NAME || "SNMP Monitor";

import HighchartsVue from "highcharts-vue";
import Highcharts from "highcharts";
import accessibility from "highcharts/modules/accessibility";

if (typeof accessibility === "function") {
    accessibility(Highcharts);
} else if (typeof accessibility === "object" && accessibility.default) {
    accessibility.default(Highcharts);
}

createInertiaApp({
    title: (title) => `${title} - ${appName}`,
    resolve: (name) =>
        resolvePageComponent(
            `./Pages/${name}.vue`,
            import.meta.glob("./Pages/**/*.vue"),
        ),
    setup({ el, App, props, plugin }) {
        const app = createApp({ render: () => h(App, props) });

        // Add global moment property
        app.config.globalProperties.$moment = moment;

        app.use(plugin).use(ZiggyVue).use(vuetify).use(HighchartsVue).mount(el);
    },
    progress: {
        color: "#00ACC1",
    },
});
