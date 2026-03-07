const autocannon = require("autocannon");

console.clear();

const url = process.env.TARGET_URL || "http://192.168.131.141:3000/cpu";
const connections = 81;
const duration = 15 * 60; // 15 minutes in seconds

console.log(`Starting stress test against ${url}`);
console.log(`Connections: ${connections}`);
console.log(`Duration: ${duration} seconds (${duration / 60} minutes)`);

const instance = autocannon(
  {
    url: url,
    connections: connections,
    duration: duration,
    headers: {
      "x-auth-token": `Bearer ${process.env.AUTH_TOKEN || "secure-token"}`,
    },
  },
  (err, result) => {
    if (err) {
      console.error("Error during stress test:", err);
    } else {
      console.log("Stress test completed.");
      console.log(autocannon.printResult(result));
    }
  },
);

// Track progress
autocannon.track(instance, { renderProgressBar: true });

process.on("SIGINT", () => {
  instance.stop();
});
