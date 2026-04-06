const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'monitoring-vue', 'src', 'features', 'manual', 'Index.vue');
let content = fs.readFileSync(filePath, 'utf8');
content = content.replace(/Pulse\.ai/g, 'monitorapp.app');
fs.writeFileSync(filePath, content);
console.log('Successfully replaced Pulse.ai with monitorapp.app in Manual Index.vue');
