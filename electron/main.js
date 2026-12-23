// Desktop app: runs the Battle Tower server inside Electron and shows the page in its own window.
// `npm run app` starts it from the source folder; `npm run dist` builds the Windows installer and
// portable exe into dist/.
import { app, BrowserWindow, dialog, Menu, shell } from 'electron';

// A fixed port, because the page keeps runs, teams and settings in localStorage, which belongs to
// the page's address: a different port would start the player over with no saves.
const PORT = 38419;
const ORIGIN = `http://127.0.0.1:${PORT}`;

// Battle music starts from the player's own clicks anyway; this only spares the window any
// autoplay surprises.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;

// The page is laid out for about a 1440 x 840 window. On a bigger screen the whole page is scaled
// up to fill the window, like browser zoom (sprites, text and panels all grow), and Ctrl +/- adjust
// from there. Recomputed whenever the window is resized.
const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 840;
const MAX_AUTO_ZOOM = 1.6;
let userZoomSteps = 0;

function applyZoom() {
  if (!mainWindow) return;
  const { width, height } = mainWindow.getContentBounds();
  const fit = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
  const auto = Math.max(1, Math.min(MAX_AUTO_ZOOM, Math.floor(fit * 20) / 20));
  mainWindow.webContents.setZoomFactor(auto * 1.1 ** userZoomSteps);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#111a23',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
    applyZoom();
  });
  mainWindow.on('resize', applyZoom);
  mainWindow.on('closed', () => { mainWindow = null; });

  const { webContents } = mainWindow;
  // Links that leave the game open in the player's own browser, never inside the app window.
  webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(`${ORIGIN}/`)) shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    shell.openExternal(url);
  });
  // With no menu bar, the usual shortcuts are handled here.
  webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    const key = input.key.toLowerCase();
    let handled = true;
    if (key === 'f11') mainWindow.setFullScreen(!mainWindow.isFullScreen());
    else if (key === 'escape' && mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
    else if (key === 'f5' || (ctrl && key === 'r')) webContents.reload();
    else if (key === 'f12' || (ctrl && input.shift && key === 'i')) webContents.toggleDevTools();
    else if (ctrl && (key === '=' || key === '+')) { userZoomSteps = Math.min(6, userZoomSteps + 1); applyZoom(); }
    else if (ctrl && key === '-') { userZoomSteps = Math.max(-6, userZoomSteps - 1); applyZoom(); }
    else if (ctrl && key === '0') { userZoomSteps = 0; applyZoom(); }
    else handled = false;
    if (handled) event.preventDefault();
  });

  // Page zoom is reset on each load; keep the window's.
  webContents.on('did-finish-load', applyZoom);
  mainWindow.loadURL(`${ORIGIN}/`);
}

// The trainer AI plays exactly as on the website: same search, budget and settings (server.js
// defaults), so the desktop app makes the same decisions.

async function start() {
  process.env.PORT = String(PORT);
  try {
    const { serverReady } = await import('../server.js');
    await serverReady;
  } catch (error) {
    const reason = error?.code === 'EADDRINUSE'
      ? `Port ${PORT} is already in use by another program. Close it and start Battle Tower again.`
      : String(error?.stack || error);
    dialog.showErrorBox('Battle Tower could not start', reason);
    app.exit(1);
    return;
  }
  createWindow();
}

// One copy at a time: a second launch just brings the open window forward, since both would
// need the same port.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.on('window-all-closed', () => app.quit());
  Menu.setApplicationMenu(null);
  app.whenReady().then(start);
}
