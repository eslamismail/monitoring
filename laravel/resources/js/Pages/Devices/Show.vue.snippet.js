onMounted(() => {
    // Subscribe to the device-specific channel for real-time updates
    if (window.Echo) {
        deviceChannel = window.Echo.private(`device.${props.device.id}`);

        deviceChannel.listen(".metrics.updated", (event) => {
            console.log("Device metrics updated:", event);
            isConnected.value = true;
            lastUpdated.value = new Date();

            // Update device status
            liveDevice.status = event.status;

            // Update metrics from the event
            if (event.metrics) {
                const timestamp = new Date().getTime();
                event.metrics.forEach((metric) => {
                    // Update history
                    if (metric.type === "cpu") {
                        history.cpu.push([timestamp, metric.value]);
                        if (history.cpu.length > 50) history.cpu.shift();
                    } else if (metric.type === "memory") {
                        history.memory.push([timestamp, metric.value]);
                        if (history.memory.length > 50) history.memory.shift();
                    } else if (metric.type === "disk") {
                        const id = metric.identifier || "root";
                        if (!history.disk[id]) history.disk[id] = [];
                        history.disk[id].push([timestamp, metric.value]);
                        if (history.disk[id].length > 50)
                            history.disk[id].shift();
                    }

                    const metadata = metric.metadata
                        ? typeof metric.metadata === "string"
                            ? JSON.parse(metric.metadata)
                            : metric.metadata
                        : {};

                    if (metric.type === "cpu") {
                        liveLatestMetrics.cpu = {
                            value: metric.value,
                            unit: metric.unit,
                        };
                    } else if (metric.type === "memory") {
                        liveLatestMetrics.memory = {
                            value: metric.value,
                            unit: metric.unit,
                            metadata: metadata,
                        };
                    } else if (metric.type === "disk") {
                        if (metric.identifier) {
                            // Initialize if it's not an object of disks yet
                            if (
                                !liveLatestMetrics.disk ||
                                liveLatestMetrics.disk.value !== undefined
                            ) {
                                liveLatestMetrics.disk = {};
                            }
                            liveLatestMetrics.disk[metric.identifier] = {
                                value: metric.value,
                                unit: metric.unit,
                                metadata: metadata,
                            };
                        } else {
                            liveLatestMetrics.disk = {
                                value: metric.value,
                                unit: metric.unit,
                                metadata: metadata,
                            };
                        }
                    } else if (metric.type === "uptime") {
                        liveLatestMetrics.uptime = {
                            value: metric.value,
                            unit: metric.unit,
                        };
                    } else if (
                        metric.type === "network_in" ||
                        metric.type === "network_out"
                    ) {
                        if (metric.identifier) {
                            if (!liveNetworkStats[metric.identifier]) {
                                liveNetworkStats[metric.identifier] = {};
                            }
                            const type =
                                metric.type === "network_in" ? "in" : "out";
                            liveNetworkStats[metric.identifier][type] = {
                                value: metric.value,
                                unit: metric.unit,
                                metadata: metadata,
                            };
                        }
                    }
                });
            }
        });

        deviceChannel.listen(".alert.triggered", (event) => {
            isConnected.value = true;
            lastUpdated.value = new Date();

            const newIncident = {
                id: event.incident_id,
                device_name: event.device_name,
                message: event.message,
                severity: event.severity,
                status: event.status,
                triggered_at: event.triggered_at,
            };

            liveIncidents.value.unshift(newIncident);
        });

        // Connection status monitoring
        window.Echo.connector.pusher.connection.bind("connected", () => {
            isConnected.value = true;
        });

        window.Echo.connector.pusher.connection.bind("disconnected", () => {
            isConnected.value = false;
        });
    }
});
