import { execSync } from 'node:child_process';
import os from 'node:os';
import { HardwareProfile } from './types.js';
import { sha256 } from './crypto.js';

let cachedProfile: HardwareProfile | null = null;
let mockHardwareOverride: Partial<HardwareProfile> | null = null;

/**
 * Safely executes a Windows PowerShell command and returns trimmed stdout.
 */
function runPowerShell(cmd: string): string {
  try {
    const stdout = execSync(`powershell.exe -NoProfile -NonInteractive -Command "${cmd}"`, {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    return (stdout || '').trim();
  } catch {
    return '';
  }
}

/**
 * Extracts Motherboard UUID via CIM/WMI.
 */
function getMotherboardUuid(): string {
  if (process.platform !== 'win32') return 'NON_WINDOWS_MB_UUID';
  const out = runPowerShell('(Get-CimInstance Win32_ComputerSystemProduct).UUID');
  return out && out.length > 5 ? out.toUpperCase() : 'UNKNOWN_MOTHERBOARD_UUID';
}

/**
 * Extracts CPU Processor ID via CIM/WMI.
 */
function getCpuId(): string {
  if (process.platform !== 'win32') return os.cpus()[0]?.model || 'NON_WINDOWS_CPU_ID';
  const out = runPowerShell('(Get-CimInstance Win32_Processor | Select-Object -First 1).ProcessorId');
  return out && out.length > 3 ? out.toUpperCase() : 'UNKNOWN_CPU_PROCESSOR_ID';
}

/**
 * Extracts Windows Cryptography Machine GUID from Registry.
 */
function getMachineGuid(): string {
  if (process.platform !== 'win32') return 'NON_WINDOWS_MACHINE_GUID';
  const out = runPowerShell('(Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Cryptography" -Name MachineGuid -ErrorAction SilentlyContinue).MachineGuid');
  return out && out.length > 5 ? out.toUpperCase() : 'UNKNOWN_MACHINE_GUID';
}

/**
 * Extracts System Primary Disk (C:) Volume Serial Number.
 */
function getSystemDiskSerial(): string {
  if (process.platform !== 'win32') return 'NON_WINDOWS_DISK_SERIAL';
  const out = runPowerShell('(Get-CimInstance Win32_LogicalDisk -Filter "DeviceID=\'C:\'").VolumeSerialNumber');
  return out && out.length > 2 ? out.toUpperCase() : 'UNKNOWN_DISK_SERIAL';
}

/**
 * Formats a SHA-256 hex string into standard readable HWID:
 * JS-HWID-XXXX-XXXX-XXXX-XXXX
 */
export function formatHwid(hashHex: string): string {
  const clean = hashHex.replace(/[^A-Fa-f0-9]/g, '').slice(0, 16).toUpperCase();
  const chunks = clean.match(/.{1,4}/g) || ['0000', '0000', '0000', '0000'];
  return `JS-HWID-${chunks.join('-')}`;
}

/**
 * Retrieves the composite hardware profile of the current computer.
 * Result is cached in memory for high-performance repeated checks.
 */
export function getHardwareProfile(forceRefresh = false): HardwareProfile {
  if (mockHardwareOverride) {
    const mb = mockHardwareOverride.motherboard_uuid || 'MOCK_MB_UUID';
    const cpu = mockHardwareOverride.cpu_id || 'MOCK_CPU_ID';
    const guid = mockHardwareOverride.machine_guid || 'MOCK_MACHINE_GUID';
    const disk = mockHardwareOverride.system_disk_serial || 'MOCK_DISK_SERIAL';
    const raw = `v1|${mb}|${cpu}|${guid}|${disk}`;
    const hash = sha256(raw);
    return {
      motherboard_uuid: mb,
      cpu_id: cpu,
      machine_guid: guid,
      system_disk_serial: disk,
      fingerprint: hash,
      formatted_hwid: formatHwid(hash),
    };
  }

  if (cachedProfile && !forceRefresh) {
    return cachedProfile;
  }

  const mb = getMotherboardUuid();
  const cpu = getCpuId();
  const guid = getMachineGuid();
  const disk = getSystemDiskSerial();

  const raw = `v1|${mb}|${cpu}|${guid}|${disk}`;
  const hash = sha256(raw);

  cachedProfile = {
    motherboard_uuid: mb,
    cpu_id: cpu,
    machine_guid: guid,
    system_disk_serial: disk,
    fingerprint: hash,
    formatted_hwid: formatHwid(hash),
  };

  return cachedProfile;
}

/**
 * Testing helper to simulate running on different physical computers.
 */
export function setMockHardware(profile: Partial<HardwareProfile> | null): void {
  mockHardwareOverride = profile;
  cachedProfile = null;
}

/**
 * Verifies if a given license fingerprint matches the current machine's fingerprint.
 * Compares both the formatted HWID (e.g. JS-HWID-XXXX-...) and full hash.
 */
export function isHardwareMatch(licenseHwid: string, currentProfile?: HardwareProfile): boolean {
  const profile = currentProfile || getHardwareProfile();
  if (!licenseHwid || !licenseHwid.trim()) return false;

  const target = licenseHwid.trim().toUpperCase();
  return target === profile.formatted_hwid || target === profile.fingerprint.toUpperCase();
}

