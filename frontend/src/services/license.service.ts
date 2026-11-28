import { request } from './api';

export interface ActivationStatus {
  is_activated: boolean;
  is_expired: boolean;
  is_hardware_matched: boolean;
  status: 'ACTIVE' | 'EXPIRED' | 'UNLICENSED' | 'HARDWARE_MISMATCH' | 'INVALID_SIGNATURE' | 'VENDOR_CERT_INVALID' | 'TAMPERED';
  license: {
    format: string;
    version: number;
    license_id: string;
    customer_id: string;
    business_name: string;
    contact_person?: string;
    contact_phone?: string;
    hardware_fingerprint: string;
    valid_from: string;
    valid_until: string;
    edition: string;
    issued_at: string;
    vendor_certificate: {
      vendor_id: string;
      vendor_name: string;
      valid_until: string;
      max_license_days: number;
      allowed_editions: string[];
    };
  } | null;
  hardware_fingerprint: string;
  days_remaining: number;
  message: string;
  activated_at?: string;
}

export interface DeviceRequest {
  format: string;
  version: number;
  fingerprint: string;
  machine_name: string;
  os_platform: string;
  os_release: string;
  cpu_model: string;
  requested_at: string;
}

export const licenseApi = {
  async getStatus(): Promise<ActivationStatus> {
    return request<ActivationStatus>('/api/license/status');
  },

  async getDeviceRequest(): Promise<DeviceRequest> {
    return request<DeviceRequest>('/api/license/device-request');
  },

  async activate(licenseData: unknown): Promise<ActivationStatus> {
    return request<ActivationStatus>('/api/license/activate', {
      method: 'POST',
      body: JSON.stringify(licenseData),
    });
  },

  async deactivate(): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>('/api/license/deactivate', {
      method: 'POST',
    });
  },
};
