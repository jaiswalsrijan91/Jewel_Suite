/**
 * Jewel Suite Offline Licensing Protocol Types
 * Specification Version: 1.0.0
 */

export interface DeviceRequest {
  format: 'JEWEL_SUITE_DEVICE_REQUEST';
  version: 1;
  fingerprint: string; // e.g. "JS-HWID-A1B2-C3D4-E5F6-7890"
  machine_name: string;
  os_platform: string;
  os_release: string;
  cpu_model: string;
  requested_at: string; // ISO 8601
}

export interface VendorCertificateData {
  format: 'JEWEL_SUITE_VENDOR_CERTIFICATE';
  version: 1;
  vendor_id: string; // e.g. "VND-2026-001"
  vendor_name: string;
  contact_email?: string;
  valid_from: string; // ISO 8601
  valid_until: string; // ISO 8601
  max_license_days: number; // e.g. 365 or 730
  allowed_editions: string[]; // e.g. ["RETAIL", "WHOLESALE", "ENTERPRISE"]
  vendor_public_key: string; // PEM format (Ed25519)
}

export interface VendorCertificate extends VendorCertificateData {
  owner_signature: string; // Base64 encoded Ed25519 signature
}

export interface CustomerLicenseData {
  format: 'JEWEL_SUITE_CUSTOMER_LICENSE';
  version: 1;
  license_id: string; // e.g. "LIC-2026-9921"
  customer_id: string; // e.g. "CUST-0001"
  business_name: string;
  contact_person?: string;
  contact_phone?: string;
  hardware_fingerprint: string; // Must match target machine HWID exactly
  valid_from: string; // ISO 8601
  valid_until: string; // ISO 8601
  edition: string; // e.g. "ENTERPRISE"
  issued_at: string; // ISO 8601
  vendor_certificate: VendorCertificate;
}

export interface CustomerLicense extends CustomerLicenseData {
  vendor_signature: string; // Base64 encoded Ed25519 signature
}

export type ActivationStatusCode =
  | 'ACTIVE'
  | 'EXPIRED'
  | 'UNLICENSED'
  | 'HARDWARE_MISMATCH'
  | 'INVALID_SIGNATURE'
  | 'VENDOR_CERT_INVALID'
  | 'TAMPERED';

export interface ActivationStatus {
  is_activated: boolean;
  is_expired: boolean;
  is_hardware_matched: boolean;
  status: ActivationStatusCode;
  license: CustomerLicense | null;
  hardware_fingerprint: string;
  days_remaining: number;
  message: string;
  activated_at?: string;
}

export interface HardwareProfile {
  motherboard_uuid: string;
  cpu_id: string;
  machine_guid: string;
  system_disk_serial: string;
  fingerprint: string;
  formatted_hwid: string;
}

