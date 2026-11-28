import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Database, ShieldCheck, LogOut, User as UserIcon, Clock, Key, AlertTriangle, ArrowLeft, ArrowRight } from 'lucide-react';
import { licenseApi, ActivationStatus } from '../services/license.service';
import { LicenseModal } from './LicenseModal';
import './Header.css';

export const Header: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, health } = useAuth();
  const [time, setTime] = useState<string>('');
  const [licenseStatus, setLicenseStatus] = useState<ActivationStatus | null>(null);
  const [showLicenseModal, setShowLicenseModal] = useState(false);

  const fetchLicense = async () => {
    try {
      const data = await licenseApi.getStatus();
      setLicenseStatus(data);
    } catch {
      // Ignore initial network/boot errors
    }
  };

  useEffect(() => {
    fetchLicense();
    const interval = setInterval(fetchLicense, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <header className="app-header">
        {/* Left: Back/Forward nav + Store identity & system tags */}
        <div className="header-left">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginRight: '6px' }}>
            <button
              type="button"
              onClick={() => {
                if (location.pathname !== '/dashboard') {
                  if (window.history.length > 1 && location.key !== 'default') {
                    navigate(-1);
                  } else {
                    navigate('/dashboard');
                  }
                }
              }}
              disabled={location.pathname === '/dashboard'}
              title="Back (Esc / Alt+←)"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid rgba(212, 175, 55, 0.25)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: location.pathname === '/dashboard' ? 'rgba(148, 163, 184, 0.35)' : '#e2e8f0',
                cursor: location.pathname === '/dashboard' ? 'not-allowed' : 'pointer',
              }}
            >
              <ArrowLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => navigate(1)}
              title="Forward / Continue (Alt+→)"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid rgba(212, 175, 55, 0.25)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: '#e2e8f0',
                cursor: 'pointer',
              }}
            >
              <ArrowRight size={14} />
            </button>
          </div>
          <h1 className="header-title">Jewel Suite Management</h1>
          <div className="system-status-pills">
            <span className="status-badge status-db">
              <Database size={13} />
              <span>SQLite WAL</span>
            </span>
            <span className="status-badge status-offline">
              <ShieldCheck size={13} />
              <span>100% Offline Ready</span>
            </span>
            {health?.database && (
              <span className="status-badge status-conn">
                <span>DB: {health.database}</span>
              </span>
            )}

            {/* License Status Badge */}
            <span
              className={`status-badge status-license cursor-pointer ${
                licenseStatus?.is_activated && !licenseStatus?.is_expired
                  ? 'border-emerald-500/40 text-emerald-300'
                  : licenseStatus?.is_expired
                  ? 'border-amber-500/40 text-amber-300 animate-pulse'
                  : 'border-rose-500/40 text-rose-300 animate-pulse'
              }`}
              onClick={() => setShowLicenseModal(true)}
              title="Click to view license details & terminal activation"
              style={{ cursor: 'pointer' }}
            >
              {licenseStatus?.is_activated && !licenseStatus?.is_expired ? (
                <>
                  <Key size={13} className="text-emerald-400" />
                  <span>Licensed ({licenseStatus.days_remaining}d)</span>
                </>
              ) : licenseStatus?.is_expired ? (
                <>
                  <AlertTriangle size={13} className="text-amber-400" />
                  <span>License Expired (Renew)</span>
                </>
              ) : (
                <>
                  <Key size={13} className="text-rose-400" />
                  <span>Unlicensed (Activate)</span>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Right: Clock, User profile pill, Logout */}
        <div className="header-right">
          <div className="header-clock font-mono">
            <Clock size={14} className="clock-icon" />
            <span>{time}</span>
          </div>

          <div
            className="user-profile-pill"
            onClick={() => navigate('/system/settings?tab=shop')}
            title="Open Shop Profile Settings"
            style={{ cursor: 'pointer' }}
          >
            <div className="user-avatar">
              <UserIcon size={14} />
            </div>
            <div className="user-details">
              <span className="user-name">{user?.username || 'Staff'}</span>
              <span className="user-role badge-gold">{user?.role || 'Admin'}</span>
            </div>
          </div>

          <button
            type="button"
            className="logout-btn"
            onClick={() => logout()}
            title="Sign out of local terminal"
          >
            <LogOut size={16} />
            <span>Exit</span>
          </button>
        </div>
      </header>

      <LicenseModal
        isOpen={showLicenseModal}
        onClose={() => setShowLicenseModal(false)}
        onActivated={(newStatus) => setLicenseStatus(newStatus)}
      />
    </>
  );
};
