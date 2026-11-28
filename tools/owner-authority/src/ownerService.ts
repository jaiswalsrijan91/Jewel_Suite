import fs from 'node:fs';
import path from 'node:path';
import {
  generateEd25519KeyPair,
  signObject,
  VendorCertificate,
  VendorCertificateData,
  DEFAULT_VENDOR_MAX_DAYS,
  DEFAULT_ALLOWED_EDITIONS,
} from '@jewel-suite/licensing';

const KEYS_DIR = path.resolve(process.cwd(), 'keys');
const PRIVATE_KEY_FILE = path.join(KEYS_DIR, 'owner_root_private.pem');
const PUBLIC_KEY_FILE = path.join(KEYS_DIR, 'owner_root_public.pem');
const VENDORS_REGISTRY_FILE = path.resolve(process.cwd(), 'data', 'vendors.json');

export interface OwnerKeys {
  privateKeyPem: string;
  publicKeyPem: string;
}

export function ensureOwnerKeys(): OwnerKeys {
  if (fs.existsSync(PRIVATE_KEY_FILE) && fs.existsSync(PUBLIC_KEY_FILE)) {
    return {
      privateKeyPem: fs.readFileSync(PRIVATE_KEY_FILE, 'utf-8').trim(),
      publicKeyPem: fs.readFileSync(PUBLIC_KEY_FILE, 'utf-8').trim(),
    };
  }

  if (!fs.existsSync(KEYS_DIR)) {
    fs.mkdirSync(KEYS_DIR, { recursive: true });
  }

  // Use the established production root key
  const defaultPriv = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIKN8Yld3gQEEfxJIv3OcICZo6STgCPByXSHFogIHcmIk
-----END PRIVATE KEY-----`;

  const defaultPub = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAvPvMBennd1EUGJ9ij0MBvI0+tnWttpwT8LD1Pry9TEI=
-----END PUBLIC KEY-----`;

  fs.writeFileSync(PRIVATE_KEY_FILE, defaultPriv, { mode: 0o600 });
  fs.writeFileSync(PUBLIC_KEY_FILE, defaultPub);

  return {
    privateKeyPem: defaultPriv,
    publicKeyPem: defaultPub,
  };
}

export interface IssueVendorInput {
  vendor_id: string;
  vendor_name: string;
  contact_email?: string;
  valid_days?: number; // default: 730 days (2 years)
  max_license_days?: number; // default: 365 days (1 year)
  allowed_editions?: string[];
  vendor_public_key?: string; // If omitted, keypair is generated automatically
}

export interface IssueVendorResult {
  certificate: VendorCertificate;
  certificate_path: string;
  vendor_private_key?: string; // Provided if generated
}

export function issueVendorCertificate(input: IssueVendorInput, outputDir?: string): IssueVendorResult {
  const keys = ensureOwnerKeys();

  let vendorPublicKey = input.vendor_public_key;
  let generatedPrivateKey: string | undefined;

  if (!vendorPublicKey) {
    const pair = generateEd25519KeyPair();
    vendorPublicKey = pair.publicKeyPem;
    generatedPrivateKey = pair.privateKeyPem;
  }

  const now = new Date();
  const validFrom = now.toISOString();
  const validDays = input.valid_days || 730;
  const expiryDate = new Date(now.getTime() + validDays * 24 * 60 * 60 * 1000);
  const validUntil = expiryDate.toISOString();

  const certData: VendorCertificateData = {
    format: 'JEWEL_SUITE_VENDOR_CERTIFICATE',
    version: 1,
    vendor_id: input.vendor_id.trim().toUpperCase(),
    vendor_name: input.vendor_name.trim(),
    contact_email: input.contact_email?.trim(),
    valid_from: validFrom,
    valid_until: validUntil,
    max_license_days: input.max_license_days || DEFAULT_VENDOR_MAX_DAYS,
    allowed_editions: input.allowed_editions || DEFAULT_ALLOWED_EDITIONS,
    vendor_public_key: vendorPublicKey.trim(),
  };

  const ownerSignature = signObject(certData as unknown as Record<string, unknown>, keys.privateKeyPem, 'owner_signature');
  const certificate: VendorCertificate = {
    ...certData,
    owner_signature: ownerSignature,
  };

  const targetDir = outputDir ? path.resolve(outputDir) : path.resolve(process.cwd(), 'issued_certificates');
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const certPath = path.join(targetDir, `vendor_auth_${certificate.vendor_id}.jsvac`);
  fs.writeFileSync(certPath, JSON.stringify(certificate, null, 2), 'utf-8');

  // If we generated the vendor's private key, save it alongside for the vendor
  if (generatedPrivateKey) {
    const privPath = path.join(targetDir, `vendor_${certificate.vendor_id}_private.pem`);
    fs.writeFileSync(privPath, generatedPrivateKey, { mode: 0o600 });
  }

  // Update registry
  recordVendorInRegistry(certificate);

  return {
    certificate,
    certificate_path: certPath,
    vendor_private_key: generatedPrivateKey,
  };
}

function recordVendorInRegistry(cert: VendorCertificate): void {
  try {
    const dataDir = path.dirname(VENDORS_REGISTRY_FILE);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    let list: VendorCertificate[] = [];
    if (fs.existsSync(VENDORS_REGISTRY_FILE)) {
      list = JSON.parse(fs.readFileSync(VENDORS_REGISTRY_FILE, 'utf-8'));
    }

    list = list.filter((v) => v.vendor_id !== cert.vendor_id);
    list.push(cert);
    fs.writeFileSync(VENDORS_REGISTRY_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Owner Authority] Warning: could not write to vendors registry:', err);
  }
}

export function listRegisteredVendors(): VendorCertificate[] {
  try {
    if (fs.existsSync(VENDORS_REGISTRY_FILE)) {
      return JSON.parse(fs.readFileSync(VENDORS_REGISTRY_FILE, 'utf-8'));
    }
  } catch {}
  return [];
}
