/// <reference types="vite/client" />

interface WisepokerDesktopBridge {
  isElectron: boolean
  openTableWindow: (tableId: string, tableName: string) => Promise<void>
  openExternal: (url: string) => Promise<void>
}

interface Window {
  wisepokerDesktop?: WisepokerDesktopBridge
}
