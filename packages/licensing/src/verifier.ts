import {
  CustomerLicense,
  VendorCertificate,
  ActivationStatus,
  HardwareProfile,
} from './types.js';
import { verifyObjectSignature } from './crypto.js';
import { getHardwareProfile, isHardwareMatch } from './fingerprint.js';

export interface VerifyOptions {
  ownerPublicKeyPem: string;
  now?: Date;
  hardwareProfile?: HardwareProfile;
}

/**
 * Validates the full Ed25519 trust chain:
 * 1. Owner Signature on Vendor Certificate
 * 2. Vendor Certificate Expiration
 * 3. Vendor Signature on Customer License
 * 4. Customer License Expiration
 * 5. Customer License Duration vs Vendor Permitted Limits
 * 6. Machine Hardware Fingerprint Binding
 */
export function verifyCustomerLicense(
  license: CustomerLicense,
  options: VerifyOptions
): ActivationStatus {
  const now = options.now || new Date();
  const profile = options.hardwareProfile || getHardwareProfile();
  const nowIso = now.toISOString();

  // 1. Basic format validation
  if (!license || license.format !== 'JEWEL_SUITE_CUSTOMER_LICENSE' || license.version !== 1) {
    return {
      is_activated: false,
      is_expired: false,
      is_hardware_matched: false,
      status: 'TAMPERED',
      license: null,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: 'Invalid license file format or version.',
    };
  }

  const vendorCert: VendorCertificate = license.vendor_certificate;
  if (!vendorCert || vendorCert.format !== 'JEWEL_SUITE_VENDOR_CERTIFICATE' || vendorCert.version !== 1) {
    return {
      is_activated: false,
      is_expired: false,
      is_hardware_matched: false,
      status: 'VENDOR_CERT_INVALID',
      license: null,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: 'Missing or corrupt Vendor Authorization Certificate in license file.',
    };
  }

  // 2. Validate Owner Signature on Vendor Certificate
  const isVendorCertValid = verifyObjectSignature(
    vendorCert as unknown as Record<string, unknown>,
    vendorCert.owner_signature,
    options.ownerPublicKeyPem,
    'owner_signature'
  );

  if (!isVendorCertValid) {
    return {
      is_activated: false,
      is_expired: false,
      is_hardware_matched: false,
      status: 'VENDOR_CERT_INVALID',
      license: null,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: 'Vendor Certificate signature verification failed (not issued by Owner Root Authority).',
    };
  }

  // 3. Validate Vendor Certificate Expiration
  if (nowIso < vendorCert.valid_from) {
    return {
      is_activated: false,
      is_expired: false,
      is_hardware_matched: false,
      status: 'VENDOR_CERT_INVALID',
      license: null,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: `Vendor authorization is not yet active (valid from ${vendorCert.valid_from}).`,
    };
  }

  if (nowIso > vendorCert.valid_until) {
    return {
      is_activated: false,
      is_expired: true,
      is_hardware_matched: false,
      status: 'VENDOR_CERT_INVALID',
      license: null,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: `Vendor authorization certificate expired on ${vendorCert.valid_until}.`,
    };
  }

  // 4. Validate Vendor Signature on Customer License
  const isCustomerLicenseValid = verifyObjectSignature(
    license as unknown as Record<string, unknown>,
    license.vendor_signature,
    vendorCert.vendor_public_key,
    'vendor_signature'
  );

  if (!isCustomerLicenseValid) {
    return {
      is_activated: false,
      is_expired: false,
      is_hardware_matched: false,
      status: 'INVALID_SIGNATURE',
      license: null,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: 'Customer license cryptographic signature is invalid or has been modified.',
    };
  }

  // 5. Validate Vendor Permissions (Max License Duration)
  const validFromMs = new Date(license.valid_from).getTime();
  const validUntilMs = new Date(license.valid_until).getTime();
  const licenseDurationDays = Math.ceil((validUntilMs - validFromMs) / (1000 * 60 * 60 * 24));

  if (licenseDurationDays > vendorCert.max_license_days + 1) { // 1 day buffer for timezone rounding
    return {
      is_activated: false,
      is_expired: false,
      is_hardware_matched: false,
      status: 'VENDOR_CERT_INVALID',
      license: null,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: `License duration (${licenseDurationDays} days) exceeds vendor permitted limit of ${vendorCert.max_license_days} days.`,
    };
  }

  // 6. Validate Hardware Binding (ONE MACHINE = ONE LICENSE)
  const hardwareMatches = isHardwareMatch(license.hardware_fingerprint, profile);
  if (!hardwareMatches) {
    return {
      is_activated: false,
      is_expired: false,
      is_hardware_matched: false,
      status: 'HARDWARE_MISMATCH',
      license,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: `Hardware Mismatch: This license is bound to Computer '${license.hardware_fingerprint}'. Current Computer is '${profile.formatted_hwid}'.`,
    };
  }

  // 7. Validate Customer License Expiration
  if (nowIso < license.valid_from) {
    return {
      is_activated: false,
      is_expired: false,
      is_hardware_matched: true,
      status: 'UNLICENSED',
      license,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: `License is not active yet (activates on ${license.valid_from}).`,
    };
  }

  const msRemaining = validUntilMs - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)));

  if (msRemaining <= 0) {
    return {
      is_activated: false,
      is_expired: true,
      is_hardware_matched: true,
      status: 'EXPIRED',
      license,
      hardware_fingerprint: profile.formatted_hwid,
      days_remaining: 0,
      message: `License expired on ${license.valid_until}. System in safe read-only mode. All customer records preserved.`,
    };
  }

  // All checks passed!
  return {
    is_activated: true,
    is_expired: false,
    is_hardware_matched: true,
    status: 'ACTIVE',
    license,
    hardware_fingerprint: profile.formatted_hwid,
    days_remaining: daysRemaining,
    message: `License is active for '${license.business_name}' (${license.edition} Edition, ${daysRemaining} day(s) remaining).`,
  };
}

