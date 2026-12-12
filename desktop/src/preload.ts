import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('jewelDesktop', {
  isElectron: true,
  getHwid: () => ipcRenderer.invoke('jewel:get-hwid'),
  getLicenseStatus: () => ipcRenderer.invoke('jewel:get-license-status'),
  exportRequest: () => ipcRenderer.invoke('jewel:export-request'),
  importLicense: () => ipcRenderer.invoke('jewel:import-license'),
  print: () => ipcRenderer.invoke('jewel:print'),
  openExternal: (url: string) => ipcRenderer.invoke('jewel:open-external', url),
  exportWhatsAppPdf: (payload: { filename?: string; pageSize?: 'A4' | 'A5' | 'THERMAL' }) =>
    ipcRenderer.invoke('jewel:export-whatsapp-pdf', payload),
  revealFile: (filePath: string) => ipcRenderer.invoke('jewel:reveal-file', filePath),
});

