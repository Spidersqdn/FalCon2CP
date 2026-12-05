'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('DESKTOP', {
  isDesktop: true,
  isUnlocked: (passHash) => ipcRenderer.sendSync('desktop:isUnlocked', passHash || ''),
  setUnlocked: (passHash) => ipcRenderer.invoke('desktop:setUnlocked', passHash || ''),
  getMaps: () => ipcRenderer.invoke('desktop:getMaps'),
  importMap: () => ipcRenderer.invoke('desktop:importMap'),
  deleteMap: (url) => ipcRenderer.invoke('desktop:deleteMap', url),
  openMapsFolder: () => ipcRenderer.invoke('desktop:openMapsFolder'),
  getAppInfo: () => ipcRenderer.invoke('desktop:getAppInfo'),
  checkOnlineUpdate: () => ipcRenderer.invoke('desktop:checkOnlineUpdate'),
  importUpdateZip: () => ipcRenderer.invoke('desktop:importUpdateZip'),
  resetUpdate: () => ipcRenderer.invoke('desktop:resetUpdate')
});
