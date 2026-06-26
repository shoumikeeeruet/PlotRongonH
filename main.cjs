const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

let mainWindow = null;
let backendProcess = null;

const isDev = !app.isPackaged;
const apiBase = process.env.CONTROL_LAB_API || (isDev ? 'http://127.0.0.1:8000' : 'http://127.0.0.1:8765');

function healthCheck(url, attempts = 80) {
  return new Promise((resolve, reject) => {
    const tryOnce = (remaining) => {
      const request = http.get(`${url}/api/v1/health`, (response) => {
        response.resume();
        if (response.statusCode === 200) resolve();
        else if (remaining > 0) setTimeout(() => tryOnce(remaining - 1), 250);
        else reject(new Error(`Backend returned ${response.statusCode}`));
      });
      request.on('error', () => {
        if (remaining > 0) setTimeout(() => tryOnce(remaining - 1), 250);
        else reject(new Error('Control engine did not start.'));
      });
      request.setTimeout(1000, () => request.destroy());
    };
    tryOnce(attempts);
  });
}

function startPackagedBackend() {
  if (isDev || backendProcess) return;
  const executable = path.join(process.resourcesPath, 'backend', 'control-engine.exe');
  backendProcess = spawn(executable, [], {
    cwd: path.dirname(executable),
    windowsHide: true,
    stdio: 'ignore',
  });
  backendProcess.on('error', (error) => {
    dialog.showErrorBox('Control engine error', error.message);
  });
}

async function createWindow() {
  startPackagedBackend();

  mainWindow = new BrowserWindow({
    width: 1520,
    height: 980,
    minWidth: 1040,
    minHeight: 700,
    backgroundColor: '#050b14',
    show: false,
    title: 'ControlLab Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  if (!isDev) {
    try {
      await healthCheck(apiBase);
    } catch (error) {
      dialog.showErrorBox('Control engine unavailable', `${error.message}\n\nThe interface will still open so you can inspect settings.`);
    }
  }

  const devUrl = process.env.ELECTRON_START_URL;
  if (isDev && devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, '..', 'frontend', 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
}

function stopBackend() {
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill();
    backendProcess = null;
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.on('before-quit', stopBackend);
