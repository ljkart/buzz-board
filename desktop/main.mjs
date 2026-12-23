// Buzz Board as a desktop app: one window, a menu bar icon, and the local server running inside it.
// Nothing here knows about stories. The window shows the same pages the browser does, from the same server.

import { app, BrowserWindow, Menu, Notification, Tray, dialog, nativeImage, nativeTheme, shell, utilityProcess } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const PORT = Number(process.env.BUZZ_BOARD_PORT ?? 8791)
const ORIGIN = `http://127.0.0.1:${PORT}`
const isMac = process.platform === 'darwin'

/** @type {BrowserWindow | null} */
let window = null
/** @type {Tray | null} */
let tray = null
/** @type {import('electron').UtilityProcess | null} */
let server = null
let quitting = false
/** The newest edition this app has seen, so a newer one can be announced. */
let lastEdition = null
/** The last lines the server wrote, kept to explain a failed start. */
const serverLog = []

// A second launch brings the first one forward. Two would run two servers on the same data.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)
  app.whenReady().then(start)
}

async function start() {
  app.setName('Buzz Board')
  // The installed app carries its own icon. Run from the project folder, it borrows the web one.
  if (isMac && app.dock && !app.isPackaged) {
    const icon = nativeImage.createFromPath(path.join(root, 'public', 'icon-512.png'))
    if (!icon.isEmpty()) app.dock.setIcon(icon)
  }
  buildMenu()
  buildTray()

  if (!existsSync(path.join(root, 'dist', 'index.html'))) {
    dialog.showErrorBox(
      'Buzz Board has not been built',
      app.isPackaged ? 'This copy of the app is incomplete. Install it again.' : 'Run “npm run build” in the project folder, then open the app again.',
    )
    return app.quit()
  }

  // A server already running here, from `npm run serve`, is used as it is. Otherwise the app runs its own.
  const running = await status()
  if (running && !running.pages) {
    dialog.showErrorBox(
      'Buzz Board’s server is already running',
      `Something is already answering on port ${PORT}, started from a terminal. Stop it there (Ctrl+C), then open the app again.`,
    )
    return app.quit()
  }
  if (!running) {
    startServer()
    if (!(await serverIsUp())) {
      dialog.showErrorBox('Buzz Board could not start', `Its local server did not answer.\n\n${serverLog.slice(-8).join('\n')}`)
      return app.quit()
    }
  }

  showWindow()
  lastEdition = (await status())?.updatedAt ?? null
  setInterval(announceNewEdition, 60_000)
}

// ---------- The local server ----------

function startServer() {
  server = utilityProcess.fork(path.join(root, 'server', 'main.ts'), ['serve'], {
    serviceName: 'Buzz Board server',
    stdio: 'pipe',
    env: { ...process.env, BUZZ_BOARD_PORT: String(PORT), BUZZ_BOARD_STATIC: path.join(root, 'dist') },
  })
  const keep = (chunk) => {
    for (const line of String(chunk).split('\n')) {
      if (!line.trim()) continue
      serverLog.push(line)
      if (serverLog.length > 200) serverLog.shift()
      console.log(`[server] ${line}`)
    }
  }
  server.stdout?.on('data', keep)
  server.stderr?.on('data', keep)
  server.on('exit', (code) => {
    server = null
    if (quitting) return
    dialog.showErrorBox('Buzz Board’s server stopped', `It ended with code ${code}.\n\n${serverLog.slice(-8).join('\n')}`)
    app.quit()
  })
}

/** What the server says about itself, or null when nothing answers. `pages` is true when it also serves the app's pages. */
async function status() {
  try {
    const response = await fetch(`${ORIGIN}/api/status`, { signal: AbortSignal.timeout(1500) })
    if (!response.ok) return null
    const body = await response.json()
    const page = await fetch(`${ORIGIN}/`, { signal: AbortSignal.timeout(1500) }).catch(() => null)
    return { updatedAt: body.updatedAt ?? null, pages: page?.ok === true && (page.headers.get('content-type') ?? '').includes('text/html') }
  } catch {
    return null
  }
}

async function serverIsUp() {
  for (let tries = 0; tries < 60; tries++) {
    if (!server) return false
    if (await status()) return true
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return false
}

// ---------- The window ----------

function showWindow() {
  if (window && !window.isDestroyed()) {
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    return
  }
  window = new BrowserWindow({
    width: 1280,
    height: 880,
    minWidth: 360,
    minHeight: 520,
    title: 'Buzz Board',
    // The paper colour, so the window never flashes white before the page draws.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#12110c' : '#f8f6ee',
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  window.once('ready-to-show', () => window?.show())

  // Stories link out to the web. Those open in the reader's own browser, never inside this window.
  const outside = (url) => {
    try {
      const target = new URL(url)
      if (target.origin === ORIGIN) return false
      if (target.protocol === 'https:' || target.protocol === 'http:') void shell.openExternal(target.href)
    } catch {
      // Not an address: nothing to open.
    }
    return true
  }
  window.webContents.setWindowOpenHandler(({ url }) => {
    outside(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (outside(url)) event.preventDefault()
  })

  // Closing the window keeps the app in the menu bar, so editions keep being made.
  window.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    window?.hide()
  })
  void window.loadURL(`${ORIGIN}/`)
}

// ---------- Menu bar ----------

function buildTray() {
  const icon = nativeImage.createFromPath(path.join(here, 'trayTemplate.png'))
  icon.setTemplateImage(true)
  tray = new Tray(icon)
  tray.setToolTip('Buzz Board')
  const loginItem = () => app.getLoginItemSettings().openAtLogin
  const menu = () =>
    Menu.buildFromTemplate([
      { label: 'Open Buzz Board', click: showWindow },
      { type: 'separator' },
      {
        label: 'Open at login',
        type: 'checkbox',
        checked: loginItem(),
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked })
          tray?.setContextMenu(menu())
        },
      },
      { type: 'separator' },
      { label: 'Quit Buzz Board', click: quit },
    ])
  tray.setContextMenu(menu())
  if (!isMac) tray.on('click', showWindow)
}

function buildMenu() {
  /** @type {import('electron').MenuItemConstructorOptions[]} */
  const template = [
    ...(isMac
      ? [
          {
            label: 'Buzz Board',
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { label: 'Quit Buzz Board', accelerator: 'Cmd+Q', click: quit },
            ],
          },
        ]
      : []),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'History',
      submenu: [
        { label: 'Back', accelerator: isMac ? 'Cmd+[' : 'Alt+Left', click: () => window?.webContents.navigationHistory.goBack() },
        { label: 'Forward', accelerator: isMac ? 'Cmd+]' : 'Alt+Right', click: () => window?.webContents.navigationHistory.goForward() },
      ],
    },
    { role: 'windowMenu' },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---------- A new edition ----------

async function announceNewEdition() {
  const now = (await status())?.updatedAt ?? null
  if (!now || now === lastEdition) return
  const first = lastEdition === null
  lastEdition = now
  // With the window in front the page says so itself.
  if (first || window?.isFocused() || !Notification.isSupported()) return
  const note = new Notification({ title: 'A new edition is ready', body: 'Open Buzz Board to read it.' })
  note.on('click', () => {
    showWindow()
    window?.webContents.reload()
  })
  note.show()
}

// ---------- Leaving ----------

function quit() {
  quitting = true
  app.quit()
}

app.on('before-quit', () => {
  quitting = true
  // The server ends its own background Chrome when asked to stop.
  server?.kill()
})

// With every window closed the app stays in the menu bar. It ends from Quit.
app.on('window-all-closed', () => undefined)
app.on('activate', showWindow)
