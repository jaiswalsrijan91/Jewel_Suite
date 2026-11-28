import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { bootstrapApp } from '../src/server.js';
import { LicenseService } from '../src/services/license.service.js';
import {
  setMockHardware,
  generateEd25519KeyPair,
  signObject,
  VendorCertificate,
  CustomerLicense,
  OWNER_ROOT_PUBLIC_KEY_PEM,
} from '@jewel-suite/licensing';
import express from 'express';

describe('Jewel Suite Offline License API & Enforcement Middleware Tests', () => {
  let app: express.Application;
  let adminToken: string;

  beforeEach(async () => {
    // Reset hardware and deactive
    setMockHardware(null);
    LicenseService.deactivate();

    app = await bootstrapApp();

    // Login as admin to get auth token
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });

    adminToken = loginRes.body.data?.token || '';
  }, 15000);

  afterEach(() => {
    setMockHardware(null);
    LicenseService.deactivate();
  });

  it('1. should return UNLICENSED when no license is installed', async () => {
    const res = await request(app).get('/api/license/status');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('UNLICENSED');
    expect(res.body.data.is_activated).toBe(false);
    expect(res.body.data.hardware_fingerprint).toMatch(/^JS-HWID-/);
  });

  it('2. should generate valid Device Request JSON', async () => {
    const res = await request(app).get('/api/license/device-request');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.format).toBe('JEWEL_SUITE_DEVICE_REQUEST');
    expect(res.body.data.fingerprint).toMatch(/^JS-HWID-/);
    expect(res.body.data.machine_name).toBeDefined();
  });

  it('3. should block write operations (e.g. POST /api/customers) when unlicensed', async () => {
    const res = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Blocked Customer',
        phone: '9876543210',
        customer_type: 'RETAIL',
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNLICENSED');
  });

  it('4. should ALWAYS allow safe read operations (GET) even when unlicensed', async () => {
    const res = await request(app)
      .get('/api/customers')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('5. should activate successfully with valid customer license and unlock writes', async () => {
    // Generate valid license for current machine
    const statusBefore = (await request(app).get('/api/license/status')).body.data;
    const currentHwid = statusBefore.hardware_fingerprint;

    // Use test owner & vendor keys
    const ownerPriv = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIKN8Yld3gQEEfxJIv3OcICZo6STgCPByXSHFogIHcmIk
-----END PRIVATE KEY-----`;

    const vendorKeys = generateEd25519KeyPair();
    const vendorCertData = {
      format: 'JEWEL_SUITE_VENDOR_CERTIFICATE' as const,
      version: 1 as const,
      vendor_id: 'VND-TEST',
      vendor_name: 'Test Tech',
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_until: '2029-01-01T23:59:59.000Z',
      max_license_days: 730,
      allowed_editions: ['STANDARD', 'PROFESSIONAL', 'ENTERPRISE'],
      vendor_public_key: vendorKeys.publicKeyPem,
    };
    const vendorCert: VendorCertificate = {
      ...vendorCertData,
      owner_signature: signObject(vendorCertData, ownerPriv),
    };

    const customerLicenseData = {
      format: 'JEWEL_SUITE_CUSTOMER_LICENSE' as const,
      version: 1 as const,
      license_id: 'LIC-2026-TEST',
      customer_id: 'CUST-0001',
      business_name: 'Test Jewellery Mart',
      hardware_fingerprint: currentHwid,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_until: '2028-01-01T23:59:59.000Z',
      edition: 'ENTERPRISE',
      issued_at: '2026-01-01T12:00:00.000Z',
      vendor_certificate: vendorCert,
    };
    const customerLicense: CustomerLicense = {
      ...customerLicenseData,
      vendor_signature: signObject(customerLicenseData, vendorKeys.privateKeyPem),
    };

    // Activate via API
    const actRes = await request(app)
      .post('/api/license/activate')
      .send(customerLicense);

    expect(actRes.status).toBe(200);
    expect(actRes.body.success).toBe(true);
    expect(actRes.body.data.status).toBe('ACTIVE');
    expect(actRes.body.data.is_activated).toBe(true);

    // Now write operation must succeed!
    const custRes = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Unlocked Customer',
        phone: '9876543211',
        customer_type: 'RETAIL',
      });

    expect(custRes.status).toBe(201);
    expect(custRes.body.success).toBe(true);
    expect(custRes.body.data.name).toBe('Unlocked Customer');
  }, 15000);

  it('6. should reject license generated for another computer (ONE MACHINE = ONE LICENSE)', async () => {
    const ownerPriv = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIKN8Yld3gQEEfxJIv3OcICZo6STgCPByXSHFogIHcmIk
-----END PRIVATE KEY-----`;

    const vendorKeys = generateEd25519KeyPair();
    const vendorCertData = {
      format: 'JEWEL_SUITE_VENDOR_CERTIFICATE' as const,
      version: 1 as const,
      vendor_id: 'VND-TEST',
      vendor_name: 'Test Tech',
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_until: '2029-01-01T23:59:59.000Z',
      max_license_days: 730,
      allowed_editions: ['STANDARD', 'PROFESSIONAL', 'ENTERPRISE'],
      vendor_public_key: vendorKeys.publicKeyPem,
    };
    const vendorCert: VendorCertificate = {
      ...vendorCertData,
      owner_signature: signObject(vendorCertData, ownerPriv),
    };

    // License generated for Computer A (different HWID)
    const foreignLicenseData = {
      format: 'JEWEL_SUITE_CUSTOMER_LICENSE' as const,
      version: 1 as const,
      license_id: 'LIC-FOREIGN',
      customer_id: 'CUST-FOREIGN',
      business_name: 'Foreign Store',
      hardware_fingerprint: 'JS-HWID-FFFF-FFFF-FFFF-FFFF',
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_until: '2028-01-01T23:59:59.000Z',
      edition: 'ENTERPRISE',
      issued_at: '2026-01-01T12:00:00.000Z',
      vendor_certificate: vendorCert,
    };
    const foreignLicense: CustomerLicense = {
      ...foreignLicenseData,
      vendor_signature: signObject(foreignLicenseData, vendorKeys.privateKeyPem),
    };

    const res = await request(app)
      .post('/api/license/activate')
      .send(foreignLicense);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ACTIVATION_FAILED');
    expect(res.body.error.message).toContain('Hardware Mismatch');
  });
});
