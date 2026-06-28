const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
const isPackaged = app.isPackaged;

const vueDistPath = path.join(__dirname, 'dist', 'index.html');
const userEnvPath = path.join(app.getPath('userData'), '.env');
const portableEnvPath = path.join(path.dirname(process.execPath), '.env');

// Parse .env file into key-value pairs
function parseEnvFile(filePath) {
  const envObj = {};
  if (!fs.existsSync(filePath)) return envObj;
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    content.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const match = trimmed.trim().match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        let value = match[2] || '';
        // remove wrapping quotes
        if (value.length > 0 && value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.length > 0 && value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        envObj[match[1]] = value.trim();
      }
    });
  } catch (err) {
    console.error('Failed to parse .env file:', err);
  }
  return envObj;
}

// Setup environment and load from local config
function setupEnvironment() {
  let envFileToRead = null;

  if (!isPackaged) {
    // In development mode, prioritize the project's local .env file
    const devEnvPath = path.resolve(__dirname, '.env');
    if (fs.existsSync(devEnvPath)) {
      envFileToRead = devEnvPath;
    }
  } else {
    // In production mode, check if a custom override .env exists next to the exe or in AppData
    if (fs.existsSync(portableEnvPath)) {
      envFileToRead = portableEnvPath;
    } else if (fs.existsSync(userEnvPath)) {
      envFileToRead = userEnvPath;
    }
    // We no longer auto-generate a localhost .env fallback. If no overrides are found,
    // the application naturally falls back to the production URLs compiled in the build.
  }

  if (envFileToRead) {
    console.log(`Loading environment configuration from: ${envFileToRead}`);
    const userEnv = parseEnvFile(envFileToRead);
    // Merge loaded config into process.env so it's accessible in preload.js
    for (const [key, value] of Object.entries(userEnv)) {
      process.env[key] = value;
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'MonitorApp Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  if (fs.existsSync(vueDistPath)) {
    mainWindow.loadFile(vueDistPath);
  } else {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupMenu() {
  const currentEnvPath = (isPackaged && fs.existsSync(portableEnvPath)) ? portableEnvPath : userEnvPath;
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Open Configuration File',
          accelerator: 'CmdOrCtrl+,',
          click: () => {
            if (fs.existsSync(currentEnvPath)) {
              shell.openPath(currentEnvPath);
            } else {
              shell.openPath(path.dirname(currentEnvPath));
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Exit',
          click: () => {
            app.quit();
          },
        },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectall' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forcereload' },
        { role: 'toggledevtools' },
        { type: 'separator' },
        { role: 'resetzoom' },
        { role: 'zoomin' },
        { role: 'zoomout' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(() => {
  setupEnvironment();
  setupMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
