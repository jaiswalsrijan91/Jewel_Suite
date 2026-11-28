import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('jewelDesktop', {
  isElectron: true,
  getHwid: () => ipcRenderer.invoke('jewel:get-hwid'),
  getLicenseStatus: () => ipcRenderer.invoke('jewel:get-license-status'),
  exportRequest: () => ipcRenderer.invoke('jewel:export-request'),
  importLicense: () => ipcRenderer.invoke('jewel:import-license'),
  print: () => ipcRenderer.invoke('jewel:print'),
});

