import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  generateEd25519KeyPair,
  signObject,
  verifyObjectSignature,
  canonicalizeJson,
} from '../src/crypto.js';
import {
  getHardwareProfile,
  setMockHardware,
  isHardwareMatch,
} from '../src/fingerprint.js';
import { verifyCustomerLicense } from '../src/verifier.js';
import {
  VendorCertificate,
  CustomerLicense,
} from '../src/types.js';

describe('Jewel Suite Cryptographic Licensing & Hardware Binding Tests', () => {
  beforeEach(() => {
    setMockHardware(null);
  });

  afterEach(() => {
    setMockHardware(null);
  });

  describe('1. Canonical JSON & Asymmetric Cryptography (Ed25519)', () => {
    it('should produce identical canonical strings regardless of key ordering', () => {
      const obj1 = { z: 1, a: 2, m: { y: 'hello', x: 'world' } };
      const obj2 = { a: 2, m: { x: 'world', y: 'hello' }, z: 1 };
      expect(canonicalizeJson(obj1)).toBe(canonicalizeJson(obj2));
    });

    it('should generate valid Ed25519 keypair and sign/verify payloads', () => {
      const { publicKeyPem, privateKeyPem } = generateEd25519KeyPair();
      const payload = { license_id: 'LIC-001', customer: 'Srijan Jewellers' };

      const signature = signObject(payload, privateKeyPem);
      expect(signature).toBeDefined();
      expect(typeof signature).toBe('string');

      const isValid = verifyObjectSignature(payload, signature, publicKeyPem);
      expect(isValid).toBe(true);

      // Tampered payload must fail
      const tampered = { ...payload, customer: 'Attacker' };
      const isTamperedValid = verifyObjectSignature(tampered, signature, publicKeyPem);
      expect(isTamperedValid).toBe(false);
    });
  });

  describe('2. Multi-Component Hardware Fingerprinting', () => {
    it('should generate a formatted HWID matching JS-HWID-XXXX-XXXX-XXXX-XXXX', () => {
      const profile = getHardwareProfile(true);
      expect(profile.formatted_hwid).toMatch(/^JS-HWID-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
      expect(profile.fingerprint).toBeDefined();
    });

    it('should correctly match matching hardware and reject foreign hardware', () => {
      setMockHardware({
        motherboard_uuid: 'MB-1111',
        cpu_id: 'CPU-1111',
        machine_guid: 'GUID-1111',
        system_disk_serial: 'DISK-1111',
      });

      const computerA = getHardwareProfile(true);

      expect(isHardwareMatch(computerA.formatted_hwid, computerA)).toBe(true);
      expect(isHardwareMatch('JS-HWID-9999-9999-9999-9999', computerA)).toBe(false);
    });
  });

  describe('3. Complete Trust Chain & One License = One Machine Enforcement', () => {
    it('should successfully activate valid license on Computer A', () => {
      // 1. Owner Setup
      const ownerKeys = generateEd25519KeyPair();

      // 2. Vendor Setup
      const vendorKeys = generateEd25519KeyPair();
      const vendorCertData = {
        format: 'JEWEL_SUITE_VENDOR_CERTIFICATE' as const,
        version: 1 as const,
        vendor_id: 'VND-001',
        vendor_name: 'Apex Jewellery Tech',
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_until: '2028-12-31T23:59:59.000Z',
        max_license_days: 730,
        allowed_editions: ['RETAIL', 'ENTERPRISE'],
        vendor_public_key: vendorKeys.publicKeyPem,
      };
      const vendorCert: VendorCertificate = {
        ...vendorCertData,
        owner_signature: signObject(vendorCertData, ownerKeys.privateKeyPem),
      };

      // 3. Customer Computer A Request
      setMockHardware({
        motherboard_uuid: 'MB-COMP-A',
        cpu_id: 'CPU-COMP-A',
        machine_guid: 'GUID-COMP-A',
        system_disk_serial: 'DISK-COMP-A',
      });
      const computerA = getHardwareProfile(true);

      // 4. Vendor generates License for Computer A
      const customerLicenseData = {
        format: 'JEWEL_SUITE_CUSTOMER_LICENSE' as const,
        version: 1 as const,
        license_id: 'LIC-2026-001',
        customer_id: 'CUST-0001',
        business_name: 'Shree Jewellers',
        hardware_fingerprint: computerA.formatted_hwid,
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_until: '2027-01-01T23:59:59.000Z',
        edition: 'ENTERPRISE',
        issued_at: '2026-01-01T12:00:00.000Z',
        vendor_certificate: vendorCert,
      };
      const customerLicense: CustomerLicense = {
        ...customerLicenseData,
        vendor_signature: signObject(customerLicenseData, vendorKeys.privateKeyPem),
      };

      // 5. Verification on Computer A
      const resultA = verifyCustomerLicense(customerLicense, {
        ownerPublicKeyPem: ownerKeys.publicKeyPem,
        now: new Date('2026-06-01T00:00:00.000Z'),
        hardwareProfile: computerA,
      });

      expect(resultA.is_activated).toBe(true);
      expect(resultA.status).toBe('ACTIVE');
      expect(resultA.is_hardware_matched).toBe(true);
      expect(resultA.days_remaining).toBeGreaterThan(100);

      // 6. Copying License to Computer B MUST FAIL (ONE MACHINE = ONE LICENSE)
      setMockHardware({
        motherboard_uuid: 'MB-COMP-B',
        cpu_id: 'CPU-COMP-B',
        machine_guid: 'GUID-COMP-B',
        system_disk_serial: 'DISK-COMP-B',
      });
      const computerB = getHardwareProfile(true);

      const resultB = verifyCustomerLicense(customerLicense, {
        ownerPublicKeyPem: ownerKeys.publicKeyPem,
        now: new Date('2026-06-01T00:00:00.000Z'),
        hardwareProfile: computerB,
      });

      expect(resultB.is_activated).toBe(false);
      expect(resultB.status).toBe('HARDWARE_MISMATCH');
      expect(resultB.is_hardware_matched).toBe(false);
      expect(resultB.message).toContain('Hardware Mismatch');
    });

    it('should reject tampered license data (e.g. modified validity date or customer name)', () => {
      const ownerKeys = generateEd25519KeyPair();
      const vendorKeys = generateEd25519KeyPair();

      const vendorCertData = {
        format: 'JEWEL_SUITE_VENDOR_CERTIFICATE' as const,
        version: 1 as const,
        vendor_id: 'VND-001',
        vendor_name: 'Apex Jewellery Tech',
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_until: '2028-12-31T23:59:59.000Z',
        max_license_days: 730,
        allowed_editions: ['RETAIL', 'ENTERPRISE'],
        vendor_public_key: vendorKeys.publicKeyPem,
      };
      const vendorCert: VendorCertificate = {
        ...vendorCertData,
        owner_signature: signObject(vendorCertData, ownerKeys.privateKeyPem),
      };

      setMockHardware({ motherboard_uuid: 'MB-TEST' });
      const hwProfile = getHardwareProfile(true);

      const customerLicenseData = {
        format: 'JEWEL_SUITE_CUSTOMER_LICENSE' as const,
        version: 1 as const,
        license_id: 'LIC-2026-001',
        customer_id: 'CUST-0001',
        business_name: 'Legit Jewellers',
        hardware_fingerprint: hwProfile.formatted_hwid,
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_until: '2027-01-01T23:59:59.000Z',
        edition: 'ENTERPRISE',
        issued_at: '2026-01-01T12:00:00.000Z',
        vendor_certificate: vendorCert,
      };
      const customerLicense: CustomerLicense = {
        ...customerLicenseData,
        vendor_signature: signObject(customerLicenseData, vendorKeys.privateKeyPem),
      };

      // Attacker tries to modify valid_until to 2030
      const tamperedLicense: CustomerLicense = {
        ...customerLicense,
        valid_until: '2030-01-01T23:59:59.000Z',
      };

      const result = verifyCustomerLicense(tamperedLicense, {
        ownerPublicKeyPem: ownerKeys.publicKeyPem,
        now: new Date('2026-06-01T00:00:00.000Z'),
        hardwareProfile: hwProfile,
      });

      expect(result.is_activated).toBe(false);
      expect(result.status).toBe('INVALID_SIGNATURE');
    });

    it('should detect expired license and set EXPIRED status while preserving data', () => {
      const ownerKeys = generateEd25519KeyPair();
      const vendorKeys = generateEd25519KeyPair();

      const vendorCertData = {
        format: 'JEWEL_SUITE_VENDOR_CERTIFICATE' as const,
        version: 1 as const,
        vendor_id: 'VND-001',
        vendor_name: 'Apex Jewellery Tech',
        valid_from: '2025-01-01T00:00:00.000Z',
        valid_until: '2028-12-31T23:59:59.000Z',
        max_license_days: 730,
        allowed_editions: ['RETAIL', 'ENTERPRISE'],
        vendor_public_key: vendorKeys.publicKeyPem,
      };
      const vendorCert: VendorCertificate = {
        ...vendorCertData,
        owner_signature: signObject(vendorCertData, ownerKeys.privateKeyPem),
      };

      setMockHardware({ motherboard_uuid: 'MB-EXP' });
      const hwProfile = getHardwareProfile(true);

      const customerLicenseData = {
        format: 'JEWEL_SUITE_CUSTOMER_LICENSE' as const,
        version: 1 as const,
        license_id: 'LIC-EXP',
        customer_id: 'CUST-EXP',
        business_name: 'Expired Store',
        hardware_fingerprint: hwProfile.formatted_hwid,
        valid_from: '2025-01-01T00:00:00.000Z',
        valid_until: '2026-01-01T23:59:59.000Z',
        edition: 'ENTERPRISE',
        issued_at: '2025-01-01T12:00:00.000Z',
        vendor_certificate: vendorCert,
      };
      const customerLicense: CustomerLicense = {
        ...customerLicenseData,
        vendor_signature: signObject(customerLicenseData, vendorKeys.privateKeyPem),
      };

      // Current time is past valid_until (2026-06-01)
      const result = verifyCustomerLicense(customerLicense, {
        ownerPublicKeyPem: ownerKeys.publicKeyPem,
        now: new Date('2026-06-01T00:00:00.000Z'),
        hardwareProfile: hwProfile,
      });

      expect(result.is_activated).toBe(false);
      expect(result.is_expired).toBe(true);
      expect(result.status).toBe('EXPIRED');
      expect(result.days_remaining).toBe(0);
      expect(result.message).toContain('safe read-only mode');
    });

    it('should reject vendor issuing a license longer than permitted max duration', () => {
      const ownerKeys = generateEd25519KeyPair();
      const vendorKeys = generateEd25519KeyPair();

      // Vendor is only permitted up to 365 days
      const vendorCertData = {
        format: 'JEWEL_SUITE_VENDOR_CERTIFICATE' as const,
        version: 1 as const,
        vendor_id: 'VND-001',
        vendor_name: 'Apex Jewellery Tech',
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_until: '2028-12-31T23:59:59.000Z',
        max_license_days: 365,
        allowed_editions: ['RETAIL', 'ENTERPRISE'],
        vendor_public_key: vendorKeys.publicKeyPem,
      };
      const vendorCert: VendorCertificate = {
        ...vendorCertData,
        owner_signature: signObject(vendorCertData, ownerKeys.privateKeyPem),
      };

      setMockHardware({ motherboard_uuid: 'MB-LIMIT' });
      const hwProfile = getHardwareProfile(true);

      // Rogue vendor attempts to issue a 3-year (1095 days) license
      const customerLicenseData = {
        format: 'JEWEL_SUITE_CUSTOMER_LICENSE' as const,
        version: 1 as const,
        license_id: 'LIC-OVERLIMIT',
        customer_id: 'CUST-OVERLIMIT',
        business_name: 'Overlimit Store',
        hardware_fingerprint: hwProfile.formatted_hwid,
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_until: '2029-01-01T23:59:59.000Z', // 3 years!
        edition: 'ENTERPRISE',
        issued_at: '2026-01-01T12:00:00.000Z',
        vendor_certificate: vendorCert,
      };
      const customerLicense: CustomerLicense = {
        ...customerLicenseData,
        vendor_signature: signObject(customerLicenseData, vendorKeys.privateKeyPem),
      };

      const result = verifyCustomerLicense(customerLicense, {
        ownerPublicKeyPem: ownerKeys.publicKeyPem,
        now: new Date('2026-06-01T00:00:00.000Z'),
        hardwareProfile: hwProfile,
      });

      expect(result.is_activated).toBe(false);
      expect(result.status).toBe('VENDOR_CERT_INVALID');
      expect(result.message).toContain('exceeds vendor permitted limit');
    });
  });
});

