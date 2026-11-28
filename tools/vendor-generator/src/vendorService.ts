import fs from 'node:fs';
import path from 'node:path';
import {
  VendorCertificate,
  CustomerLicense,
  CustomerLicenseData,
  DeviceRequest,
  signObject,
  verifyObjectSignature,
  OWNER_ROOT_PUBLIC_KEY_PEM,
} from '@jewel-suite/licensing';

const ISSUANCES_FILE = path.resolve(process.cwd(), 'data', 'vendor_issuances.json');

export interface VendorLoadedAuth {
  certificate: VendorCertificate;
  privateKeyPem: string;
}

export function loadVendorAuthorization(
  certPath: string,
  privateKeyPath: string,
  ownerPublicKeyPem = OWNER_ROOT_PUBLIC_KEY_PEM
): VendorLoadedAuth {
  if (!fs.existsSync(certPath)) {
    throw new Error(`Vendor Certificate file not found: ${certPath}`);
  }
  if (!fs.existsSync(privateKeyPath)) {
    throw new Error(`Vendor Private Key file not found: ${privateKeyPath}`);
  }

  const certContent = fs.readFileSync(certPath, 'utf-8').replace(/^\uFEFF/, '');
  const cert: VendorCertificate = JSON.parse(certContent);

  if (cert.format !== 'JEWEL_SUITE_VENDOR_CERTIFICATE' || cert.version !== 1) {
    throw new Error('Invalid Vendor Authorization Certificate format.');
  }

  const isOwnerSignatureValid = verifyObjectSignature(
    cert as unknown as Record<string, unknown>,
    cert.owner_signature,
    ownerPublicKeyPem,
    'owner_signature'
  );

  if (!isOwnerSignatureValid) {
    throw new Error('Vendor Certificate signature verification failed (not signed by Owner Root Authority).');
  }

  const nowIso = new Date().toISOString();
  if (nowIso > cert.valid_until) {
    throw new Error(`Vendor Certificate has expired on ${cert.valid_until}. Please contact the Software Owner.`);
  }

  const privContent = fs.readFileSync(privateKeyPath, 'utf-8').trim();

  return {
    certificate: cert,
    privateKeyPem: privContent,
  };
}

export function parseDeviceRequest(reqPathOrContent: string): DeviceRequest {
  let content = reqPathOrContent;
  if (fs.existsSync(reqPathOrContent)) {
    content = fs.readFileSync(reqPathOrContent, 'utf-8');
  }
  content = content.replace(/^\uFEFF/, '').trim();

  const parsed = JSON.parse(content);
  if (!parsed || parsed.format !== 'JEWEL_SUITE_DEVICE_REQUEST' || !parsed.fingerprint) {
    throw new Error('Invalid Device Request format. Expected format: JEWEL_SUITE_DEVICE_REQUEST');
  }

  return parsed as DeviceRequest;
}

export interface GenerateLicenseInput {
  auth: VendorLoadedAuth;
  device_request: DeviceRequest;
  customer_id: string;
  business_name: string;
  contact_person?: string;
  contact_phone?: string;
  duration_days: number; // e.g. 365
  edition?: string; // default: 'PROFESSIONAL'
  license_id?: string;
}

export interface GenerateLicenseResult {
  license: CustomerLicense;
  license_path: string;
  receipt_path: string;
}

export function generateCustomerLicense(
  input: GenerateLicenseInput,
  outputDir = path.resolve(process.cwd(), 'issued_licenses')
): GenerateLicenseResult {
  const { auth, device_request, duration_days } = input;
  const cert = auth.certificate;

  // 1. Enforce duration limit
  if (duration_days > cert.max_license_days) {
    throw new Error(
      `Cannot issue license for ${duration_days} days. Vendor permission allows max ${cert.max_license_days} days.`
    );
  }

  const now = new Date();
  const validFrom = now.toISOString();
  const expiryDate = new Date(now.getTime() + duration_days * 24 * 60 * 60 * 1000);
  const validUntil = expiryDate.toISOString();

  // Enforce vendor certificate expiration
  if (validUntil > cert.valid_until) {
    throw new Error(
      `License expiry (${validUntil.split('T')[0]}) exceeds Vendor Certificate expiration (${cert.valid_until.split('T')[0]}).`
    );
  }

  const licenseId = input.license_id || `LIC-${now.getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

  const licenseData: CustomerLicenseData = {
    format: 'JEWEL_SUITE_CUSTOMER_LICENSE',
    version: 1,
    license_id: licenseId,
    customer_id: input.customer_id.trim().toUpperCase(),
    business_name: input.business_name.trim(),
    contact_person: input.contact_person?.trim(),
    contact_phone: input.contact_phone?.trim(),
    hardware_fingerprint: device_request.fingerprint.trim().toUpperCase(),
    valid_from: validFrom,
    valid_until: validUntil,
    edition: (input.edition || 'ENTERPRISE').toUpperCase(),
    issued_at: validFrom,
    vendor_certificate: cert,
  };

  const vendorSignature = signObject(
    licenseData as unknown as Record<string, unknown>,
    auth.privateKeyPem,
    'vendor_signature'
  );

  // Verify that the provided private key actually matches the Vendor Certificate's public key
  const isKeyPairMatched = verifyObjectSignature(
    licenseData as unknown as Record<string, unknown>,
    vendorSignature,
    cert.vendor_public_key,
    'vendor_signature'
  );
  if (!isKeyPairMatched) {
    throw new Error(
      `The selected Vendor Private Key (.pem) does not match the loaded Vendor Certificate (${cert.vendor_id}). Please select the matching private key for ${cert.vendor_id}.`
    );
  }

  const license: CustomerLicense = {
    ...licenseData,
    vendor_signature: vendorSignature,
  };

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const safeCustomerSlug = input.customer_id.replace(/[^A-Za-z0-9_-]/g, '_');
  const licensePath = path.join(outputDir, `license_${safeCustomerSlug}_${licenseId}.jslic`);
  fs.writeFileSync(licensePath, JSON.stringify(license, null, 2), 'utf-8');

  // Generate readable license receipt
  const receiptPath = path.join(outputDir, `receipt_${safeCustomerSlug}_${licenseId}.txt`);
  const receiptContent = `========================================================================
             JEWEL SUITE ERP — OFFICIAL LICENSE RECEIPT
========================================================================
Receipt Date:        ${now.toLocaleString()}
License ID:          ${license.license_id}
Customer ID:         ${license.customer_id}
Business Name:       ${license.business_name}
Authorized Edition:  ${license.edition}
Target Hardware ID:  ${license.hardware_fingerprint}

Validity Period:     ${license.valid_from.split('T')[0]} to ${license.valid_until.split('T')[0]} (${duration_days} Days)

Issuing Vendor:      [${cert.vendor_id}] ${cert.vendor_name}
Signature Chain:     Verified by Jewel Suite Owner Root Authority (Ed25519)

IMPORTANT NOTES:
1. This license file (.jslic) is locked specifically to Computer:
   ${license.hardware_fingerprint}
2. It cannot be used on another computer.
3. Keep a safe backup of your license file and database backups.
========================================================================`;

  fs.writeFileSync(receiptPath, receiptContent, 'utf-8');

  // Save issuance record locally
  recordIssuance(license);

  return {
    license,
    license_path: licensePath,
    receipt_path: receiptPath,
  };
}

function recordIssuance(license: CustomerLicense): void {
  try {
    const dir = path.dirname(ISSUANCES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    let list: CustomerLicense[] = [];
    if (fs.existsSync(ISSUANCES_FILE)) {
      list = JSON.parse(fs.readFileSync(ISSUANCES_FILE, 'utf-8'));
    }

    list = list.filter((l) => l.license_id !== license.license_id);
    list.push(license);
    fs.writeFileSync(ISSUANCES_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Vendor Generator] Warning: could not write issuance record:', err);
  }
}

export function listVendorIssuances(): CustomerLicense[] {
  try {
    if (fs.existsSync(ISSUANCES_FILE)) {
      return JSON.parse(fs.readFileSync(ISSUANCES_FILE, 'utf-8'));
    }
  } catch {}
  return [];
}

