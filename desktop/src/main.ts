import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { spawn, ChildProcess } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  getHardwareProfile,
  getLicenseDirectory,
  loadActiveLicense,
  saveActiveLicense,
  removeActiveLicense,
  verifyCustomerLicense,
  OWNER_ROOT_PUBLIC_KEY_PEM,
  CustomerLicense,
} from '@jewel-suite/licensing';

// Use robust directory resolution compatible with both CJS bundle and ESM
const appDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
let backendServer: any = null;
const SERVER_PORT = 54321;
const SERVER_HOST = '127.0.0.1';

/**
 * Checks if a port is responding to HTTP GET /health.
 */
function isServerReady(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`http://${host}:${port}/health`, (res) => {
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

/**
 * Starts the internal backend Express server.
 */
async function startBackendServer(): Promise<number> {
  // If already running (e.g. during development), reuse
  const alreadyRunning = await isServerReady(SERVER_PORT, SERVER_HOST);
  if (alreadyRunning) {
    console.log(`[Desktop Main] Reusing existing backend on http://${SERVER_HOST}:${SERVER_PORT}`);
    return SERVER_PORT;
  }

  process.env.PORT = String(SERVER_PORT);
  process.env.HOST = SERVER_HOST;
  process.env.NODE_ENV = 'production';

  // Candidate paths for bundled portable node.exe
  const candidateNodePaths = [
    path.resolve((process as any).resourcesPath || '', 'bin/node.exe'),
    path.resolve(appDir, '../../node-v22.exe'),
    path.resolve(process.cwd(), 'node-v22.exe'),
  ];

  let nodeBinaryPath: string | null = null;
  for (const p of candidateNodePaths) {
    if (fs.existsSync(p)) {
      nodeBinaryPath = p;
      break;
    }
  }

  // Candidate paths to backend/dist/server.js
  const candidateServerPaths = [
    path.resolve((process as any).resourcesPath || '', 'backend/dist/server.js'),
    path.resolve(appDir, '../../backend/dist/server.js'),
    path.resolve(appDir, '../backend/dist/server.js'),
    path.resolve(process.cwd(), 'backend/dist/server.js'),
  ];

  let serverModulePath: string | null = null;
  for (const p of candidateServerPaths) {
    if (fs.existsSync(p)) {
      serverModulePath = p;
      break;
    }
  }

  if (!serverModulePath) {
    console.error('[Desktop Main Fatal] Could not find backend/dist/server.js in candidate paths:');
    candidateServerPaths.forEach((p) => console.error(`  - ${p}`));
    throw new Error('Backend server executable not found.');
  }

  // Prefer dedicated portable Node child process for zero ABI mismatch with native SQLite
  const executableToRun = nodeBinaryPath || 'node';
  console.log(`[Desktop Main] Spawning backend using: ${executableToRun}`);
  console.log(`[Desktop Main] Script path: ${serverModulePath}`);

  let stderrLog = '';
  let childExited = false;
  let exitCode: number | null = null;

  const env = {
    ...process.env,
    PORT: String(SERVER_PORT),
    HOST: SERVER_HOST,
    NODE_ENV: 'production',
    LOCALAPPDATA: process.env.LOCALAPPDATA || path.join(app.getPath('appData'), 'Local'),
  };

  backendProcess = spawn(executableToRun, [serverModulePath], {
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: path.dirname(serverModulePath),
  });

  backendProcess.stdout?.on('data', (chunk) => {
    console.log(`[Backend stdout] ${chunk.toString().trim()}`);
  });

  backendProcess.stderr?.on('data', (chunk) => {
    const text = chunk.toString().trim();
    stderrLog += text + '\n';
    console.error(`[Backend stderr] ${text}`);
  });

  backendProcess.on('exit', (code, sig) => {
    console.log(`[Backend exit] code=${code} sig=${sig}`);
    childExited = true;
    exitCode = code;
    backendProcess = null;
  });

  // Wait up to 30s for health endpoint to respond
  for (let i = 0; i < 60; i++) {
    if (childExited) {
      throw new Error(`Backend engine exited (code ${exitCode}):\n${stderrLog}`);
    }
    await new Promise((r) => setTimeout(r, 300));
    const ready = await isServerReady(SERVER_PORT, SERVER_HOST);
    if (ready) {
      console.log(`[Desktop Main] Backend server responded HTTP 200 on http://${SERVER_HOST}:${SERVER_PORT}`);
      return SERVER_PORT;
    }
  }

  throw new Error(`Backend server timed out starting on port ${SERVER_PORT}.\n${stderrLog}`);
}

/**
 * Sets up safe native IPC handlers for the frontend.
 */
function registerIpcHandlers() {
  ipcMain.handle('jewel:get-hwid', () => {
    return getHardwareProfile().formatted_hwid;
  });

  ipcMain.handle('jewel:get-license-status', () => {
    const profile = getHardwareProfile();
    const license = loadActiveLicense();
    if (!license) {
      return {
        is_activated: false,
        is_expired: false,
        is_hardware_matched: false,
        status: 'UNLICENSED',
        hardware_fingerprint: profile.formatted_hwid,
        days_remaining: 0,
        message: 'No license installed on this computer.',
      };
    }

    return verifyCustomerLicense(license, {
      ownerPublicKeyPem: OWNER_ROOT_PUBLIC_KEY_PEM,
      hardwareProfile: profile,
    });
  });

  ipcMain.handle('jewel:export-request', async () => {
    const profile = getHardwareProfile(true);
    const requestData = {
      format: 'JEWEL_SUITE_DEVICE_REQUEST',
      version: 1,
      fingerprint: profile.formatted_hwid,
      machine_name: process.env.COMPUTERNAME || 'WINDOWS-PC',
      os_platform: 'Windows',
      os_release: (process as any).getSystemVersion?.() || '10.0',
      cpu_model: 'Windows x64 Native CPU',
      requested_at: new Date().toISOString(),
    };

    if (!mainWindow) return { success: false };

    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Jewel Suite Device Request (.jsreq)',
      defaultPath: `jewel_suite_request_${profile.formatted_hwid}.jsreq`,
      filters: [{ name: 'Jewel Suite Device Request', extensions: ['jsreq'] }],
    });

    if (canceled || !filePath) return { success: false, canceled: true };

    fs.writeFileSync(filePath, JSON.stringify(requestData, null, 2), 'utf-8');
    return { success: true, filePath };
  });

  ipcMain.handle('jewel:import-license', async () => {
    if (!mainWindow) return { success: false };

    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Jewel Suite Customer License (.jslic)',
      filters: [{ name: 'Customer License Files', extensions: ['jslic', 'json'] }],
      properties: ['openFile'],
    });

    if (canceled || !filePaths[0]) return { success: false, canceled: true };

    try {
      const content = fs.readFileSync(filePaths[0], 'utf-8');
      const license: CustomerLicense = JSON.parse(content);
      const profile = getHardwareProfile(true);

      const verification = verifyCustomerLicense(license, {
        ownerPublicKeyPem: OWNER_ROOT_PUBLIC_KEY_PEM,
        hardwareProfile: profile,
      });

      if (!verification.is_activated && verification.status !== 'EXPIRED') {
        return { success: false, error: verification.message };
      }

      saveActiveLicense(license);
      return { success: true, status: verification };
    } catch (err: any) {
      return { success: false, error: err.message || 'Corrupt or invalid license file' };
    }
  });

  ipcMain.handle('jewel:print', () => {
    if (mainWindow) {
      mainWindow.webContents.print({ silent: false });
    }
  });
}

/**
 * Creates the primary application window.
 */
function createMainWindow(port: number) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    title: 'Jewel Suite ERP — Offline Jewellery Management & POS',
    icon: path.join(appDir, '../assets/icon.png'),
    backgroundColor: '#0c0e14',
    webPreferences: {
      preload: fs.existsSync(path.join(appDir, 'preload.cjs'))
        ? path.join(appDir, 'preload.cjs')
        : path.join(appDir, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
    show: false,
  });

  // Remove default menu bar for clean modern POS look
  mainWindow.removeMenu();

  mainWindow.loadURL(`http://${SERVER_HOST}:${port}`);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Electron Application Lifecycle
app.whenReady().then(async () => {
  try {
    // Detect fresh installation or re-installation using writable %LOCALAPPDATA% binding file
    // Normal close & reopen keeps the exact same exe creation time, so license stays 100% active.
    try {
      const exePath = app.getPath('exe');
      const exeStat = fs.statSync(exePath);
      const currentInstallSignature = `${exePath}|${Math.floor(exeStat.birthtimeMs)}`;
      const licDir = getLicenseDirectory();
      if (!fs.existsSync(licDir)) {
        fs.mkdirSync(licDir, { recursive: true });
      }
      const bindingFile = path.join(licDir, 'install_binding.txt');
      const previousSignature = fs.existsSync(bindingFile)
        ? fs.readFileSync(bindingFile, 'utf-8').trim()
        : '';

      if (previousSignature !== currentInstallSignature) {
        removeActiveLicense();
        fs.writeFileSync(bindingFile, currentInstallSignature, 'utf-8');
      }
    } catch {}

    registerIpcHandlers();
    const port = await startBackendServer();
    createMainWindow(port);
  } catch (err) {
    dialog.showErrorBox('Jewel Suite Startup Error', `Failed to initialize application:\n${String(err)}`);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (backendProcess) {
    try {
      backendProcess.kill();
    } catch {}
    backendProcess = null;
  }
  if (backendServer) {
    try {
      backendServer.close();
    } catch {}
    backendServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  if (backendProcess) {
    try {
      backendProcess.kill();
    } catch {}
    backendProcess = null;
  }
});
