import React, { useState, useEffect } from 'react';
import {
  Key,
  ShieldCheck,
  AlertTriangle,
  Download,
  Upload,
  Copy,
  CheckCircle,
  X,
  Laptop,
  Calendar,
  Building,
  RefreshCw,
  Award,
  Lock,
  Sparkles,
} from 'lucide-react';
import { licenseApi, ActivationStatus } from '../services/license.service';

interface LicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onActivated?: (status: ActivationStatus) => void;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({ isOpen, onClose, onActivated }) => {
  const [status, setStatus] = useState<ActivationStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [activating, setActivating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchStatus = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const data = await licenseApi.getStatus();
      setStatus(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to fetch license status');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchStatus();
    }
  }, [isOpen]);

  const handleCopyHwid = () => {
    if (!status?.hardware_fingerprint) return;
    navigator.clipboard.writeText(status.hardware_fingerprint);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportRequest = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const req = await licenseApi.getDeviceRequest();
      const blob = new Blob([JSON.stringify(req, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jewel_suite_request_${req.fingerprint}.jsreq`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSuccessMsg('Device Request (.jsreq) downloaded successfully.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to export device request');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        setActivating(true);
        setErrorMsg(null);
        setSuccessMsg(null);

        const content = ((event.target?.result as string) || '').replace(/^\uFEFF/, '').trim();
        const licenseData = JSON.parse(content);

        const activatedStatus = await licenseApi.activate(licenseData);
        setSuccessMsg('License activated and verified successfully!');
        await fetchStatus();
        window.dispatchEvent(new Event('jewel:license-changed'));
        if (onActivated) {
          onActivated(activatedStatus);
        }
      } catch (err: any) {
        setErrorMsg(err.message || 'Activation failed. Please check the license file.');
      } finally {
        setActivating(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  if (!isOpen) return null;

  const isActivated = Boolean(status?.is_activated && !status?.is_expired);
  const isExpired = Boolean(status?.is_expired);

  const validFromDate = status?.license?.valid_from ? status.license.valid_from.split('T')[0] : '—';
  const validUntilDate = status?.license?.valid_until ? status.license.valid_until.split('T')[0] : '—';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(15, 23, 42, 0.52)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '650px',
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(212, 175, 55, 0.2)',
          overflow: 'hidden',
          color: '#0f172a',
        }}
      >
        {/* Top Clean Light Header */}
        <div
          style={{
            padding: '18px 24px',
            background: 'linear-gradient(135deg, #fffdf7 0%, #f8fafc 100%)',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: '#fef9c3',
                border: '1px solid #fde047',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#b45309',
              }}
            >
              <ShieldCheck size={22} />
            </div>
            <div>
              <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', letterSpacing: '0.1px' }}>
                Terminal License & Cryptographic Certificate
              </div>
              <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
                Ed25519 Offline Hardware-Bound Commercial License • 1 License = 1 PC
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              background: '#f1f5f9',
              border: '1px solid #cbd5e1',
              color: '#475569',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: '16px', backgroundColor: '#ffffff' }}>
          {/* Alerts */}
          {errorMsg && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: '#fff1f2',
                border: '1px solid #fecdd3',
                color: '#be123c',
                fontSize: '12.5px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <AlertTriangle size={16} style={{ color: '#e11d48', flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#047857',
                fontSize: '12.5px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <CheckCircle size={16} style={{ color: '#059669', flexShrink: 0 }} />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Status Hero Banner */}
          <div
            style={{
              padding: '18px 20px',
              borderRadius: '12px',
              background: isActivated
                ? 'linear-gradient(135deg, #ecfdf5 0%, #f8fafc 100%)'
                : isExpired
                ? 'linear-gradient(135deg, #fffbeb 0%, #f8fafc 100%)'
                : 'linear-gradient(135deg, #fff1f2 0%, #f8fafc 100%)',
              border: isActivated
                ? '1px solid #6ee7b7'
                : isExpired
                ? '1px solid #fcd34d'
                : '1px solid #fda4af',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '10px',
                    background: isActivated
                      ? '#d1fae5'
                      : isExpired
                      ? '#fef3c7'
                      : '#ffe4e6',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: isActivated ? '#059669' : isExpired ? '#d97706' : '#e11d48',
                    flexShrink: 0,
                  }}
                >
                  {isActivated ? <ShieldCheck size={24} /> : isExpired ? <AlertTriangle size={24} /> : <Key size={24} />}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        fontSize: '15px',
                        fontWeight: 800,
                        letterSpacing: '0.3px',
                        color: isActivated ? '#065f46' : isExpired ? '#92400e' : '#9f1239',
                      }}
                    >
                      {isActivated
                        ? 'LICENSE ACTIVE & VERIFIED'
                        : isExpired
                        ? 'LICENSE EXPIRED (READ-ONLY)'
                        : 'TERMINAL UNLICENSED'}
                    </span>
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '3px', fontWeight: 500 }}>
                    {status?.license
                      ? `Registered to ${status.license.business_name} (${status.license.customer_id})`
                      : status?.message || 'No active license installed'}
                  </div>
                </div>
              </div>

              {isActivated && (
                <div
                  style={{
                    padding: '8px 14px',
                    borderRadius: '10px',
                    background: '#ffffff',
                    border: '1px solid #6ee7b7',
                    boxShadow: '0 2px 6px rgba(5, 150, 105, 0.08)',
                    textAlign: 'center',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#059669', fontFamily: 'monospace', lineHeight: 1.1 }}>
                    {status?.days_remaining}
                  </div>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: '#047857', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                    Days Left
                  </div>
                </div>
              )}
            </div>

            {/* 2x2 Structured Certificate Details Grid */}
            {status?.license && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '10px',
                  marginTop: '16px',
                  paddingTop: '14px',
                  borderTop: '1px solid #cbd5e1',
                }}
              >
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '10.5px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
                    Licensed Jewellery Store
                  </div>
                  <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Building size={14} style={{ color: '#b45309', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {status.license.business_name}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '10.5px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
                    Authorized Edition
                  </div>
                  <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#b45309', display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'monospace' }}>
                    <Sparkles size={14} style={{ color: '#d97706', flexShrink: 0 }} />
                    <span>{status.license.edition} EDITION</span>
                  </div>
                </div>

                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '10.5px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
                    Validity Period
                  </div>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'monospace' }}>
                    <Calendar size={14} style={{ color: '#0284c7', flexShrink: 0 }} />
                    <span>{validFromDate} → {validUntilDate}</span>
                  </div>
                </div>

                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '10.5px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
                    Signing Authority
                  </div>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Award size={14} style={{ color: '#059669', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {status.license.vendor_certificate?.vendor_name || 'Official Authority'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Hardware Fingerprint Box */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Laptop size={14} style={{ color: '#b45309' }} />
                Bound Computer Hardware ID (HWID)
              </span>
              <button
                type="button"
                onClick={handleCopyHwid}
                style={{
                  background: copied ? '#ecfdf5' : '#ffffff',
                  border: copied ? '1px solid #6ee7b7' : '1px solid #cbd5e1',
                  color: copied ? '#059669' : '#334155',
                  borderRadius: '6px',
                  padding: '4px 10px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  cursor: 'pointer',
                }}
              >
                {copied ? <CheckCircle size={12} /> : <Copy size={12} />}
                <span>{copied ? 'Copied HWID!' : 'Copy HWID'}</span>
              </button>
            </div>

            <div
              style={{
                fontFamily: 'monospace',
                fontSize: '15px',
                fontWeight: 800,
                color: '#92400e',
                background: '#fffbeb',
                border: '1px solid #fde68a',
                borderRadius: '8px',
                padding: '10px 14px',
                letterSpacing: '1.2px',
                userSelect: 'all',
              }}
            >
              {status?.hardware_fingerprint || 'Extracting Hardware ID...'}
            </div>
          </div>

          {/* Renewal / Update License Actions */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '12px',
            }}
          >
            <button
              type="button"
              onClick={handleExportRequest}
              disabled={loading}
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '10px',
                padding: '12px 14px',
                color: '#0f172a',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  background: '#fef3c7',
                  border: '1px solid #fde68a',
                  color: '#b45309',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Download size={18} />
              </div>
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0f172a' }}>Export Request (.jsreq)</div>
                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>Save device ID file for renewal</div>
              </div>
            </button>

            <label
              style={{
                background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                border: '1px solid #b45309',
                borderRadius: '10px',
                padding: '12px 14px',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                cursor: 'pointer',
                textAlign: 'left',
                boxShadow: '0 4px 12px rgba(217, 119, 6, 0.25)',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.22)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Upload size={18} />
              </div>
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#ffffff' }}>
                  {activating ? 'Verifying...' : 'Import License (.jslic)'}
                </div>
                <div style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.9)', fontWeight: 500, marginTop: '2px' }}>
                  Load new or renewed license
                </div>
              </div>
              <input
                type="file"
                accept=".jslic,.json"
                style={{ display: 'none' }}
                onChange={handleFileUpload}
                disabled={activating}
              />
            </label>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 24px',
            background: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={fetchStatus}
              disabled={loading}
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                color: '#334155',
                borderRadius: '8px',
                padding: '7px 12px',
                fontSize: '12px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>

            {isActivated && (
              <button
                type="button"
                onClick={async () => {
                  await licenseApi.deactivate();
                  onClose();
                  window.dispatchEvent(new Event('jewel:license-changed'));
                }}
                style={{
                  background: '#fff1f2',
                  border: '1px solid #fecdd3',
                  color: '#be123c',
                  borderRadius: '8px',
                  padding: '7px 12px',
                  fontSize: '12px',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                }}
              >
                <Lock size={13} />
                <span>Deactivate / Lock Terminal</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#0f172a',
              border: '1px solid #0f172a',
              color: '#ffffff',
              borderRadius: '8px',
              padding: '7px 18px',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
