import fs from 'node:fs';
import path from 'node:path';
import { CustomerLicense } from './types.js';

/**
 * Resolves the persistent license directory.
 * In Windows Production: %LOCALAPPDATA%\JewelSuite\license
 * In Dev / Tests: ./data/license
 */
export function getLicenseDirectory(): string {
  if (process.env.JEWEL_LICENSE_DIR) {
    return path.resolve(process.env.JEWEL_LICENSE_DIR);
  }

  if (process.env.NODE_ENV === 'test') {
    return path.resolve(process.cwd(), 'tmp-test-license');
  }

  if (process.platform === 'win32' && (process.env.LOCALAPPDATA || process.env.USERPROFILE)) {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || 'C:\\', 'AppData', 'Local');
    return path.join(localAppData, 'JewelSuite', 'license');
  }

  return path.resolve(process.cwd(), 'data', 'license');
}

export function getLicenseFilePath(): string {
  return path.join(getLicenseDirectory(), 'active_license.jslic');
}

/**
 * Saves the active customer license to disk safely.
 */
export function saveActiveLicense(license: CustomerLicense): string {
  const dir = getLicenseDirectory();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const filePath = getLicenseFilePath();
  const jsonContent = JSON.stringify(license, null, 2);
  fs.writeFileSync(filePath, jsonContent, 'utf-8');
  return filePath;
}

/**
 * Loads the active customer license from disk.
 * Returns null if no license is installed or file is corrupt.
 */
export function loadActiveLicense(): CustomerLicense | null {
  try {
    const filePath = getLicenseFilePath();
    if (!fs.existsSync(filePath)) {
      return null;
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(content);
    if (parsed && parsed.format === 'JEWEL_SUITE_CUSTOMER_LICENSE') {
      return parsed as CustomerLicense;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Removes the active license file.
 */
export function removeActiveLicense(): void {
  try {
    const filePath = getLicenseFilePath();
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore error if already deleted
  }
}

