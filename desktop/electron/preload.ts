import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('wisepokerDesktop', {
  isElectron: true,
  openTableWindow: (tableId: string, tableName: string) =>
    ipcRenderer.invoke('open-table-window', { tableId, tableName }),
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),
})
