import os from 'node:os';
import {
  ActivationStatus,
  CustomerLicense,
  DeviceRequest,
  getHardwareProfile,
  loadActiveLicense,
  saveActiveLicense,
  removeActiveLicense,
  verifyCustomerLicense,
  OWNER_ROOT_PUBLIC_KEY_PEM,
} from '@jewel-suite/licensing';

export class LicenseService {
  private static cachedStatus: ActivationStatus | null = null;
  private static lastCheckTime = 0;
  private static readonly CACHE_TTL_MS = 10000; // 10 seconds

  /**
   * Retrieves the current system activation and licensing status.
   */
  public static getStatus(forceRefresh = false): ActivationStatus {
    const now = Date.now();
    if (!forceRefresh && this.cachedStatus && now - this.lastCheckTime < this.CACHE_TTL_MS) {
      return this.cachedStatus;
    }

    const profile = getHardwareProfile(forceRefresh);
    const activeLicense = loadActiveLicense();

    if (!activeLicense) {
      this.cachedStatus = {
        is_activated: false,
        is_expired: false,
        is_hardware_matched: false,
        status: 'UNLICENSED',
        license: null,
        hardware_fingerprint: profile.formatted_hwid,
        days_remaining: 0,
        message: 'Jewel Suite is not activated on this computer. Please import a valid license file.',
      };
      this.lastCheckTime = now;
      return this.cachedStatus;
    }

    const verification = verifyCustomerLicense(activeLicense, {
      ownerPublicKeyPem: OWNER_ROOT_PUBLIC_KEY_PEM,
      hardwareProfile: profile,
    });

    this.cachedStatus = verification;
    this.lastCheckTime = now;
    return verification;
  }

  /**
   * Generates a canonical Device Request (.jsreq) for this computer.
   */
  public static generateDeviceRequest(): DeviceRequest {
    const profile = getHardwareProfile(true);
    return {
      format: 'JEWEL_SUITE_DEVICE_REQUEST',
      version: 1,
      fingerprint: profile.formatted_hwid,
      machine_name: os.hostname(),
      os_platform: process.platform === 'win32' ? 'Windows' : os.platform(),
      os_release: os.release(),
      cpu_model: os.cpus()[0]?.model || 'Standard CPU',
      requested_at: new Date().toISOString(),
    };
  }

  /**
   * Activates the system with a Customer License.
   */
  public static activateLicense(licenseData: CustomerLicense): ActivationStatus {
    const profile = getHardwareProfile(true);

    const verification = verifyCustomerLicense(licenseData, {
      ownerPublicKeyPem: OWNER_ROOT_PUBLIC_KEY_PEM,
      hardwareProfile: profile,
    });

    if (!verification.is_activated && verification.status !== 'EXPIRED') {
      throw new Error(verification.message);
    }

    // Save license to disk
    saveActiveLicense(licenseData);
    this.cachedStatus = verification;
    this.lastCheckTime = Date.now();

    return verification;
  }

  /**
   * Deactivates the system.
   */
  public static deactivate(): void {
    removeActiveLicense();
    this.cachedStatus = null;
    this.lastCheckTime = 0;
  }
}

