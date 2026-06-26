const { contextBridge } = require('electron');

const isPackaged = !process.env.ELECTRON_START_URL;
contextBridge.exposeInMainWorld('controlLab', Object.freeze({
  desktop: true,
  apiBase: process.env.CONTROL_LAB_API || (isPackaged ? 'http://127.0.0.1:8765' : 'http://127.0.0.1:8000'),
  platform: process.platform,
}));
