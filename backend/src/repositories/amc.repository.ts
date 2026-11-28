// backend/src/repositories/amc.repository.ts
import {
  getHardwareProfile,
  loadActiveLicense,
  verifyCustomerLicense,
  OWNER_ROOT_PUBLIC_KEY_PEM,
} from '@jewel-suite/licensing';
import { AMCLicenseInfo, AMCStatus } from '../domain/settings.js';

export class AMCRepository {
  getLicense(): AMCLicenseInfo | null {
    const profile = getHardwareProfile();
    const activeLic = loadActiveLicense();

    if (activeLic) {
      const verification = verifyCustomerLicense(activeLic, {
        ownerPublicKeyPem: OWNER_ROOT_PUBLIC_KEY_PEM,
        hardwareProfile: profile,
      });

      const daysRemaining = verification.days_remaining;
      const issuedDate = activeLic.valid_from ? activeLic.valid_from.split('T')[0] : new Date().toISOString().split('T')[0];
      const expiryDate = activeLic.valid_until ? activeLic.valid_until.split('T')[0] : new Date().toISOString().split('T')[0];

      let calculatedStatus: AMCStatus = 'ACTIVE';
      let warningMessage: string | undefined;

      if (!verification.is_activated && verification.status === 'EXPIRED') {
        calculatedStatus = 'EXPIRED';
        warningMessage =
          'Customer license has expired. Please contact your software vendor to renew your license. All existing data is safe in read-only mode.';
      } else if (daysRemaining <= 15 && daysRemaining > 0) {
        calculatedStatus = 'EXPIRING_SOON';
        warningMessage = `License expires in ${daysRemaining} day(s). Renew soon to continue uninterrupted billing.`;
      } else if (!verification.is_activated) {
        calculatedStatus = 'EXPIRED';
        warningMessage = verification.message;
      }

      return {
        id: activeLic.license_id,
        license_key: activeLic.license_id,
        shop_id: activeLic.customer_id,
        device_id: profile.formatted_hwid,
        plan: `${activeLic.edition} EDITION`,
        issued_date: issuedDate,
        expiry_date: expiryDate,
        grace_period_days: 0,
        signature: activeLic.vendor_signature,
        status: calculatedStatus,
        days_remaining: daysRemaining,
        last_verified_at: new Date().toISOString(),
        is_valid: verification.is_activated,
        warning_message: warningMessage,
      };
    }

    // Fallback when unlicensed
    return {
      id: 'UNLICENSED',
      license_key: 'NO-ACTIVE-LICENSE',
      shop_id: 'UNLICENSED',
      device_id: profile.formatted_hwid,
      plan: 'UNLICENSED',
      issued_date: '—',
      expiry_date: '—',
      grace_period_days: 0,
      signature: '—',
      status: 'EXPIRED',
      days_remaining: 0,
      last_verified_at: new Date().toISOString(),
      is_valid: false,
      warning_message: 'This terminal does not have an active license installed.',
    };
  }

  updateVerificationTimestamp(): void {
    // Verification is real-time via Ed25519 signature verification
  }
}

export const amcRepository = new AMCRepository();
