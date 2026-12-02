import { app, BrowserWindow, ipcMain, shell } from 'electron'
import path from 'node:path'

const isDev = !app.isPackaged
const DEV_SERVER_URL = 'http://localhost:5174'

let mainWindow: BrowserWindow | null = null
const tableWindows = new Map<string, BrowserWindow>()

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#09090b',
    title: 'WisePoker Desktop',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDev) {
    mainWindow.loadURL(DEV_SERVER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function openTableWindow(tableId: string, tableName: string) {
  const existing = tableWindows.get(tableId)
  if (existing && !existing.isDestroyed()) {
    existing.focus()
    return
  }

  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#09090b',
    title: `${tableName} — WisePoker`,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDev) {
    win.loadURL(`${DEV_SERVER_URL}/#table/${tableId}`)
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'), {
      hash: `table/${tableId}`,
    })
  }

  tableWindows.set(tableId, win)
  win.on('closed', () => {
    tableWindows.delete(tableId)
  })
}

app.whenReady().then(() => {
  createMainWindow()

  ipcMain.handle('open-table-window', (_event, payload: { tableId: string; tableName: string }) => {
    openTableWindow(payload.tableId, payload.tableName)
  })

  ipcMain.handle('open-external', (_event, url: string) => {
    shell.openExternal(url)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
