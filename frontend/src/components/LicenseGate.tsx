import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Download,
  Upload,
  Copy,
  CheckCircle,
  AlertTriangle,
  Laptop,
  Lock,
  Eye,
  Gem,
  RefreshCw,
} from 'lucide-react';
import { licenseApi, ActivationStatus } from '../services/license.service';
import './LicenseModal.css';

interface LicenseGateProps {
  children: React.ReactNode;
}

export const LicenseGate: React.FC<LicenseGateProps> = ({ children }) => {
  const [status, setStatus] = useState<ActivationStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [activating, setActivating] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [allowReadOnlyExpired, setAllowReadOnlyExpired] = useState<boolean>(false);

  const checkLicense = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await licenseApi.getStatus();
      setStatus(res);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to verify hardware license status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkLicense();

    const handleLicenseChanged = () => {
      checkLicense();
    };
    window.addEventListener('jewel:license-changed', handleLicenseChanged);
    return () => window.removeEventListener('jewel:license-changed', handleLicenseChanged);
  }, []);

  const handleCopyHwid = () => {
    if (!status?.hardware_fingerprint) return;
    navigator.clipboard.writeText(status.hardware_fingerprint);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportRequest = async () => {
    try {
      setErrorMsg(null);
      setSuccessMsg(null);

      const desktopBridge = (window as any).jewelDesktop;
      if (desktopBridge && typeof desktopBridge.exportRequest === 'function') {
        const result = await desktopBridge.exportRequest();
        if (result?.success) {
          setSuccessMsg(`Device Request saved to: ${result.filePath}`);
        }
        return;
      }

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
      setSuccessMsg('Device Request (.jsreq) exported successfully. Send this file to your authorized vendor.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to export device request.');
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

        const rawContent = (event.target?.result as string) || '';
        const cleanContent = rawContent.replace(/^\uFEFF/, '').trim();
        const licenseData = JSON.parse(cleanContent);

        const activatedStatus = await licenseApi.activate(licenseData);
        setSuccessMsg('License verified and activated! Unlocking Jewel Suite ERP...');
        setStatus(activatedStatus);
      } catch (err: any) {
        setErrorMsg(err.message || 'License activation failed. Ensure the .jslic file matches this computer.');
      } finally {
        setActivating(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  if (loading && !status) {
    return (
      <div className="app-loading-screen flex flex-col items-center justify-center h-screen bg-app">
        <div className="loading-logo-box mb-4">
          <Gem size={40} className="text-gold animate-pulse" />
        </div>
        <span className="font-serif text-gold text-lg tracking-wider">JEWEL SUITE ERP</span>
        <span className="text-muted text-xs mt-1">Verifying hardware fingerprint & cryptographic license...</span>
      </div>
    );
  }

  const isActivated = Boolean(status?.is_activated && !status?.is_expired);
  const isExpired = Boolean(status?.is_expired && status?.is_hardware_matched);

  if (isActivated || (isExpired && allowReadOnlyExpired)) {
    return <>{children}</>;
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at top, #171c28 0%, #090b10 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        color: '#f8fafc',
      }}
    >
      <div
        className="license-modal-dialog"
        style={{
          width: '100%',
          maxWidth: '620px',
          background: '#11151f',
          border: '1px solid rgba(212, 175, 55, 0.35)',
          borderRadius: '14px',
          boxShadow: '0 25px 60px rgba(0, 0, 0, 0.75)',
          overflow: 'hidden',
        }}
      >
        {/* Top Banner */}
        <div
          style={{
            padding: '22px 26px',
            background: 'linear-gradient(135deg, rgba(212, 175, 55, 0.16) 0%, rgba(15, 23, 42, 0.9) 100%)',
            borderBottom: '1px solid rgba(212, 175, 55, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div className="flex items-center gap-3">
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '10px',
                background: 'rgba(212, 175, 55, 0.15)',
                border: '1px solid rgba(212, 175, 55, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Lock size={22} className="text-gold" />
            </div>
            <div>
              <h1 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#fef3c7', margin: 0 }}>
                Jewel Suite ERP — Offline License Activation Required
              </h1>
              <p style={{ fontSize: '0.78rem', color: '#94a3b8', margin: '2px 0 0 0' }}>
                Hardware-Locked Commercial Desktop Edition • 1 License = 1 Windows Computer
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={checkLicense}
            className="btn btn-outline btn-xs flex items-center gap-1"
            title="Re-check License"
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '24px 26px' }} className="space-y-4">
          {/* Status Banner */}
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '10px',
              background: isExpired ? 'rgba(245, 158, 11, 0.12)' : 'rgba(244, 63, 94, 0.12)',
              border: isExpired
                ? '1px solid rgba(245, 158, 11, 0.4)'
                : '1px solid rgba(244, 63, 94, 0.4)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '12px',
            }}
          >
            <ShieldAlert
              size={22}
              style={{ color: isExpired ? '#fbbf24' : '#fb7185', flexShrink: 0, marginTop: '2px' }}
            />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: isExpired ? '#fde68a' : '#fecdd3' }}>
                {status?.status === 'HARDWARE_MISMATCH'
                  ? 'Hardware Mismatch Detected — License Bound to Another PC'
                  : isExpired
                  ? 'Customer License Expired'
                  : 'This Computer Is Currently Unlicensed'}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginTop: '4px', lineHeight: 1.45 }}>
                {status?.message ||
                  'To unlock Jewel Suite ERP on this computer, export your Device Request (.jsreq) and import a valid Customer License (.jslic) issued by an authorized vendor.'}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="alert-box alert-error flex items-start gap-2 p-3 rounded bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
              <AlertTriangle size={16} className="text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="alert-box alert-success flex items-start gap-2 p-3 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs">
              <CheckCircle size={16} className="text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Hardware ID Card */}
          <div
            style={{
              padding: '16px',
              borderRadius: '10px',
              background: '#0b0e17',
              border: '1px solid rgba(148, 163, 184, 0.2)',
            }}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Laptop size={15} className="text-gold" />
                This Computer&apos;s Locked Hardware Fingerprint (HWID):
              </span>
              <button
                type="button"
                className="btn btn-outline btn-xs flex items-center gap-1 text-gold"
                onClick={handleCopyHwid}
              >
                {copied ? <CheckCircle size={12} /> : <Copy size={12} />}
                <span>{copied ? 'Copied!' : 'Copy HWID'}</span>
              </button>
            </div>
            <div
              style={{
                fontFamily: 'JetBrains Mono, monospace',
                fontSize: '1.05rem',
                fontWeight: 700,
                color: '#fbbf24',
                background: '#141926',
                padding: '10px 14px',
                borderRadius: '8px',
                border: '1px solid rgba(212, 175, 55, 0.3)',
                letterSpacing: '0.06em',
                textAlign: 'center',
                userSelect: 'all',
              }}
            >
              {status?.hardware_fingerprint || 'Extracting Hardware ID...'}
            </div>
          </div>

          {/* 2-Step Offline Activation Actions */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div
              style={{
                padding: '14px',
                borderRadius: '10px',
                background: 'rgba(30, 41, 59, 0.5)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                  Step 1 • Generate Request
                </div>
                <p style={{ fontSize: '0.76rem', color: '#cbd5e1', margin: '6px 0 12px 0', lineHeight: 1.4 }}>
                  Export this computer&apos;s hardware request file (<code>.jsreq</code>) and share it with your vendor.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportRequest}
                className="btn btn-outline w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold"
              >
                <Download size={15} />
                <span>Export Device Request (.jsreq)</span>
              </button>
            </div>

            <div
              style={{
                padding: '14px',
                borderRadius: '10px',
                background: 'rgba(212, 175, 55, 0.08)',
                border: '1px solid rgba(212, 175, 55, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#fbbf24', textTransform: 'uppercase' }}>
                  Step 2 • Activate License
                </div>
                <p style={{ fontSize: '0.76rem', color: '#cbd5e1', margin: '6px 0 12px 0', lineHeight: 1.4 }}>
                  Select the signed license file (<code>.jslic</code>) received from your vendor to unlock the ERP.
                </p>
              </div>
              <label className="btn btn-primary w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold cursor-pointer m-0">
                <Upload size={15} />
                <span>{activating ? 'Verifying Signature...' : 'Import License File (.jslic)'}</span>
                <input
                  type="file"
                  accept=".jslic,.json"
                  onChange={handleFileUpload}
                  disabled={activating}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>

          {/* Safe Read-Only Mode Button ONLY when a valid license on this PC has expired */}
          {isExpired && (
            <div className="pt-2 border-t border-border/30 flex items-center justify-between">
              <span className="text-xs text-amber-200/90">
                Need to view old invoices, khata, or export a backup before renewing?
              </span>
              <button
                type="button"
                onClick={() => setAllowReadOnlyExpired(true)}
                className="btn btn-outline btn-xs flex items-center gap-1.5 text-amber-300 border-amber-500/40"
              >
                <Eye size={13} />
                <span>Enter Safe Read-Only Mode</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 26px',
            background: '#090b10',
            borderTop: '1px solid rgba(148, 163, 184, 0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.72rem',
            color: '#64748b',
          }}
        >
          <span>Ed25519 Offline Cryptographic Verification</span>
          <span>Zero Cloud Dependency • Local SQLite WAL</span>
        </div>
      </div>
    </div>
  );
};
