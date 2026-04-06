const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'monitoring-vue', 'src', 'features', 'agent', 'Guide.vue');
let content = fs.readFileSync(filePath, 'utf8');
content = content.replace(/Pulse\.ai/g, 'monitorapp.app');
content = content.replace(/monitoring-node-agent\.zip/g, 'monitorapp-collector.zip');
content = content.replace(/pulse-agent/g, 'monitorapp-collector');
fs.writeFileSync(filePath, content);
console.log('Successfully updated Guide.vue');
