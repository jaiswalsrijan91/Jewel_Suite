import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Database,
  ShieldCheck,
  LogOut,
  User as UserIcon,
  Clock,
  Key,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  PanelLeftClose,
  PanelLeftOpen,
  Monitor,
} from 'lucide-react';
import { licenseApi, ActivationStatus } from '../services/license.service';
import { LicenseModal } from './LicenseModal';
import './Header.css';

interface HeaderProps {
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  uiScale?: string;
  onChangeUiScale?: (scale: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  sidebarCollapsed = false,
  onToggleSidebar,
  uiScale = 'AUTO',
  onChangeUiScale,
}) => {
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
        {/* Left: Sidebar toggle + Back/Forward nav + Store identity & system tags */}
        <div className="header-left">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginRight: '2px' }}>
            {onToggleSidebar && (
              <button
                type="button"
                className="header-nav-btn"
                onClick={onToggleSidebar}
                title={sidebarCollapsed ? 'Expand Sidebar (Ctrl+B)' : 'Collapse Sidebar for More Space (Ctrl+B)'}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              </button>
            )}
            <button
              type="button"
              className="header-nav-btn"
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
            >
              <ArrowLeft size={14} />
            </button>
            <button
              type="button"
              className="header-nav-btn"
              onClick={() => navigate(1)}
              title="Forward / Continue (Alt+→)"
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

        {/* Right: Display Scale, Clock, User profile pill, Logout */}
        <div className="header-right">
          {onChangeUiScale && (
            <div
              className="header-scale-control"
              title="Display Zoom / Resolution Scale (Auto adjusts for 1366×768, 1280×720, 1920×1080)"
            >
              <Monitor size={13} className="clock-icon" />
              <select
                className="header-scale-select"
                value={uiScale}
                onChange={(e) => onChangeUiScale(e.target.value)}
                aria-label="Display Scale"
              >
                <option value="AUTO">AUTO</option>
                <option value="75">75%</option>
                <option value="80">80%</option>
                <option value="85">85%</option>
                <option value="90">90%</option>
                <option value="95">95%</option>
                <option value="100">100%</option>
                <option value="110">110%</option>
              </select>
            </div>
          )}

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
