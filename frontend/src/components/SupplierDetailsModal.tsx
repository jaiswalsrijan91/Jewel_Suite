import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Phone,
  MapPin,
  Receipt,
  ArrowDownLeft,
  Scale,
  Coins,
  FileText,
  ExternalLink,
  Loader2,
  AlertTriangle,
  CheckCircle,
  Printer,
  Download,
} from 'lucide-react';
import { Supplier, LedgerEntry, PartyStatementSummary, PartyMetalBalanceSummary, PartyMetalLedgerRecord } from '../types';
import { financeApi } from '../services/finance';
import { settingsApi, ShopProfile } from '../services/settings';
import { printLedgerStatement, exportLedgerCsv } from '../utils/ledgerExport';
import { useNavigate } from 'react-router-dom';
import './CustomerDetailsModal.css';

interface SupplierDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier | null;
}

export const SupplierDetailsModal: React.FC<SupplierDetailsModalProps> = ({
  isOpen,
  onClose,
  supplier,
}) => {
  const navigate = useNavigate();
  const [statement, setStatement] = useState<PartyStatementSummary | null>(null);
  const [recentEntries, setRecentEntries] = useState<LedgerEntry[]>([]);
  const [metalBalances, setMetalBalances] = useState<PartyMetalBalanceSummary[]>([]);
  const [metalEntries, setMetalEntries] = useState<PartyMetalLedgerRecord[]>([]);
  const [shopProfile, setShopProfile] = useState<ShopProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'METAL_LEDGER' | 'PROFILE'>('LEDGER');

  useEffect(() => {
    if (!isOpen || !supplier) {
      setStatement(null);
      setRecentEntries([]);
      setMetalBalances([]);
      setMetalEntries([]);
      return;
    }

    setLoading(true);
    Promise.all([
      financeApi.getSupplierLedger(supplier.id, { pageSize: 20 }).catch(() => null),
      financeApi.getSupplierMetalBalances(supplier.id).catch(() => []),
      financeApi.getSupplierMetalLedger(supplier.id, { pageSize: 20 }).catch(() => null),
      settingsApi.getShopProfile().catch(() => null),
    ])
      .then(([ledgerRes, metalRes, metalLedgerRes, shopRes]) => {
        if (ledgerRes) {
          setStatement(ledgerRes.statement || null);
          setRecentEntries(ledgerRes.items || []);
        }
        if (metalRes && Array.isArray(metalRes)) {
          setMetalBalances(metalRes);
        }
        if (metalLedgerRes && Array.isArray(metalLedgerRes.items)) {
          setMetalEntries(metalLedgerRes.items);
        }
        if (shopRes) {
          setShopProfile(shopRes);
        }
      })
      .finally(() => {
        setLoading(false);
      });
  }, [isOpen, supplier]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !supplier) return null;

  // For Suppliers: positive current_balance = Payable / Cr (Shop owes Supplier), negative = Advance / Dr
  const netBalance =
    statement?.current_balance !== undefined
      ? Number(statement.current_balance)
      : supplier.current_balance !== undefined
      ? Number(supplier.current_balance)
      : supplier.opening_balance_type === 'CREDIT'
      ? Number(supplier.opening_balance || 0)
      : -Number(supplier.opening_balance || 0);

  const isPayableCr = netBalance > 0.005;
  const isAdvanceDr = netBalance < -0.005;

  const totalCredit =
    statement?.total_credit !== undefined
      ? Number(statement.total_credit)
      : isPayableCr
      ? netBalance
      : 0;

  const totalDebit =
    statement?.total_debit !== undefined
      ? Number(statement.total_debit)
      : isAdvanceDr
      ? Math.abs(netBalance)
      : 0;

  const goldBalance =
    metalBalances.find((m) => m.metal_code?.toUpperCase() === 'GOLD')?.balance_grams ??
    supplier.gold_balance_grams ??
    0;

  const silverBalance =
    metalBalances.find((m) => m.metal_code?.toUpperCase() === 'SILVER')?.balance_grams ??
    supplier.silver_balance_grams ??
    0;

  const getInitials = (name: string) => {
    const parts = (name || '').trim().split(/\s+/);
    if (parts.length === 0 || !parts[0]) return 'S';
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const handleOpenFullLedger = () => {
    onClose();
    navigate('/finance/ledger/supplier');
  };

  return (
    <div className="customer-modal-backdrop" onClick={onClose}>
      <div className="customer-modal-dialog" onClick={(e) => e.stopPropagation()}>
        {/* MODAL HEADER */}
        <div className="customer-modal-header">
          <div className="customer-modal-title-group">
            <div className="customer-header-avatar">{getInitials(supplier.name)}</div>
            <div>
              <div className="customer-modal-name-row">
                <h3 className="customer-modal-name">{supplier.name}</h3>
                {supplier.supplier_code && (
                  <span className="customer-modal-code font-mono">{supplier.supplier_code}</span>
                )}
                <span className="customer-modal-type wholesale">SUPPLIER</span>
              </div>
              <div className="customer-modal-sub-contact font-mono text-xs">
                {supplier.phone && (
                  <span className="contact-item">
                    <Phone size={12} className="inline-icon" /> {supplier.phone}
                  </span>
                )}
                {(supplier.city || supplier.address) && (
                  <span className="contact-item text-muted">
                    <MapPin size={12} className="inline-icon" /> {supplier.city ? `${supplier.city}, ` : ''}{supplier.address || ''}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button type="button" className="customer-modal-close-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* FINANCIAL KPI HIGHLIGHTS */}
        <div className="customer-modal-kpi-grid">
          {/* 1. Total Credited (All Purchase Bills / Payable) */}
          <div className="kpi-card debit-card">
            <div className="kpi-card-header">
              <span className="kpi-title">Total Jama / Credited (Purchases)</span>
              <Receipt size={16} className="text-rose" />
            </div>
            <div className="kpi-card-value text-rose font-mono">
              ₹{totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="kpi-card-caption text-muted">All purchase bills & Bhav-Cut payables</div>
          </div>

          {/* 2. Total Debited (Payments Paid to Supplier) */}
          <div className="kpi-card credit-card">
            <div className="kpi-card-header">
              <span className="kpi-title">Total Paid / Debited</span>
              <ArrowDownLeft size={16} className="text-emerald" />
            </div>
            <div className="kpi-card-value text-emerald font-mono">
              ₹{totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="kpi-card-caption text-muted">Total payments & exchange deductions</div>
          </div>

          {/* 3. Net Current Outstanding (Live Khata) */}
          <div className={`kpi-card balance-card ${isPayableCr ? 'is-due' : isAdvanceDr ? 'is-advance' : 'is-settled'}`}>
            <div className="kpi-card-header">
              <span className="kpi-title">Net Supplier Khata</span>
              <Scale size={16} className={isPayableCr ? 'text-rose' : isAdvanceDr ? 'text-emerald' : 'text-gold'} />
            </div>
            <div className="kpi-card-value font-mono">
              ₹{Math.abs(netBalance).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="kpi-balance-status">
              {isPayableCr ? (
                <span className="status-badge debit">
                  <AlertTriangle size={11} /> SHOP OWES SUPPLIER • JAMA / PAYABLE (CR)
                </span>
              ) : isAdvanceDr ? (
                <span className="status-badge credit">
                  <CheckCircle size={11} /> ADVANCE WITH SUPPLIER • BAAKI (DR)
                </span>
              ) : (
                <span className="status-badge settled">ACCOUNT FULLY SETTLED</span>
              )}
            </div>
          </div>

          {/* 4. Metal Position (Gold & Silver) */}
          <div className="kpi-card metal-card">
            <div className="kpi-card-header">
              <span className="kpi-title">Metal Khata</span>
              <Coins size={16} className="text-gold" />
            </div>
            <div className="kpi-metal-values font-mono">
              <div className="metal-row">
                <span className="metal-name">Gold:</span>
                <span className={`metal-amt ${goldBalance > 0 ? 'text-rose' : goldBalance < 0 ? 'text-emerald' : ''}`}>
                  {goldBalance > 0 ? `+${Number(goldBalance).toFixed(3)}g (Cr)` : goldBalance < 0 ? `${Number(goldBalance).toFixed(3)}g (Dr)` : '0.000g'}
                </span>
              </div>
              <div className="metal-row">
                <span className="metal-name">Silver:</span>
                <span className={`metal-amt ${silverBalance > 0 ? 'text-rose' : silverBalance < 0 ? 'text-emerald' : ''}`}>
                  {silverBalance > 0 ? `+${Number(silverBalance).toFixed(3)}g (Cr)` : silverBalance < 0 ? `${Number(silverBalance).toFixed(3)}g (Dr)` : '0.000g'}
                </span>
              </div>
            </div>
            <div className="kpi-card-caption text-muted">Weight balances</div>
          </div>
        </div>

        {/* TABS NAVIGATION */}
        <div className="customer-modal-tabs">
          <button
            type="button"
            className={`customer-tab-btn ${activeTab === 'LEDGER' ? 'active' : ''}`}
            onClick={() => setActiveTab('LEDGER')}
          >
            <FileText size={14} />
            <span>Money Khata (₹)</span>
          </button>
          <button
            type="button"
            className={`customer-tab-btn ${activeTab === 'METAL_LEDGER' ? 'active' : ''}`}
            onClick={() => setActiveTab('METAL_LEDGER')}
          >
            <Coins size={14} />
            <span>Metal Khata (g) ({metalEntries.length})</span>
          </button>
          <button
            type="button"
            className={`customer-tab-btn ${activeTab === 'PROFILE' ? 'active' : ''}`}
            onClick={() => setActiveTab('PROFILE')}
          >
            <User size={14} />
            <span>Opening Balances & Full Profile</span>
          </button>
        </div>

        {/* TAB BODY */}
        <div className="customer-modal-body">
          {loading ? (
            <div className="modal-loading-box">
              <Loader2 size={28} className="spin-icon text-gold" />
              <p>Fetching supplier khata and transaction ledger...</p>
            </div>
          ) : activeTab === 'LEDGER' ? (
            <div className="ledger-tab-content">
              <div className="ledger-table-header-info">
                <span className="table-caption">
                  Showing recent entries for <strong>{supplier.name}</strong>
                </span>
                <button type="button" className="open-full-ledger-link" onClick={handleOpenFullLedger}>
                  <span>Open Full Ledger Page</span>
                  <ExternalLink size={12} />
                </button>
              </div>

              <div className="ledger-table-wrapper">
                <table className="customer-mini-ledger-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Ref / Voucher</th>
                      <th>Particulars / Description</th>
                      <th>Payment Mode</th>
                      <th className="text-right">Credit / Payable (Billed ₹)</th>
                      <th className="text-right">Debit / Paid (₹)</th>
                      <th className="text-right">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentEntries.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-6 text-muted font-sans">
                          No past ledger transactions recorded for this supplier yet.
                        </td>
                      </tr>
                    ) : (
                      recentEntries.map((entry) => {
                        const isCreditEntry = entry.debit_credit === 'CREDIT';
                        return (
                          <tr key={entry.id}>
                            <td className="font-mono text-xs whitespace-nowrap">
                              {entry.created_at?.split('T')[0]?.split(' ')[0] || '—'}
                            </td>
                            <td className="font-mono text-xs">
                              <span className="voucher-pill">{entry.reference_number || '—'}</span>
                            </td>
                            <td className="particulars-cell">
                              <span className="entry-desc">{entry.description || entry.entry_type}</span>
                            </td>
                            <td className="font-mono text-xs">{entry.payment_method || '—'}</td>
                            <td className="text-right font-mono text-rose font-semibold">
                              {isCreditEntry ? `₹${Number(entry.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                            </td>
                            <td className="text-right font-mono text-emerald font-semibold">
                              {!isCreditEntry ? `₹${Number(entry.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                            </td>
                            <td className="text-right font-mono text-xs">
                              {entry.balance_after !== undefined ? (
                                <span className={entry.balance_after > 0 ? 'text-rose' : entry.balance_after < 0 ? 'text-emerald' : 'text-muted'}>
                                  ₹{Math.abs(Number(entry.balance_after)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}{' '}
                                  {entry.balance_after > 0 ? 'Payable (Cr)' : entry.balance_after < 0 ? 'Adv (Dr)' : ''}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : activeTab === 'METAL_LEDGER' ? (
            <div className="ledger-tab-content">
              <div className="ledger-table-header-info">
                <span className="table-caption">
                  Metal weight history (Fine-to-Fine, Bhav Cut & Metal Tenders) for <strong>{supplier.name}</strong>
                </span>
                <button type="button" className="open-full-ledger-link" onClick={handleOpenFullLedger}>
                  <span>Open Full Ledger Page</span>
                  <ExternalLink size={12} />
                </button>
              </div>
              <div className="ledger-table-wrapper">
                <table className="customer-mini-ledger-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Ref / Voucher</th>
                      <th>Metal</th>
                      <th>Particulars / Description</th>
                      <th className="text-right">Credit / Payable (g)</th>
                      <th className="text-right">Debit / Settled (g)</th>
                      <th className="text-right">Running Balance (g)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metalEntries.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-6 text-muted font-sans">
                          No metal khata transactions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      metalEntries.map((me) => {
                        const isCr = me.debit_credit === 'CREDIT';
                        return (
                          <tr key={me.id}>
                            <td className="font-mono text-xs whitespace-nowrap">
                              {me.created_at?.split('T')[0]?.split(' ')[0] || '—'}
                            </td>
                            <td className="font-mono text-xs">
                              <span className="voucher-pill">{me.reference_number || 'OPENING'}</span>
                            </td>
                            <td className="font-semibold text-xs">{me.metal_name || me.metal_code || 'Gold'}</td>
                            <td className="particulars-cell">
                              <span className="entry-desc">{me.description || me.entry_type}</span>
                            </td>
                            <td className="text-right font-mono text-rose font-semibold">
                              {isCr ? `+${Number(me.weight || 0).toFixed(3)}g` : '—'}
                            </td>
                            <td className="text-right font-mono text-emerald font-semibold">
                              {!isCr ? `−${Number(me.weight || 0).toFixed(3)}g` : '—'}
                            </td>
                            <td className="text-right font-mono text-xs">
                              <span className={me.balance_after > 0 ? 'text-rose' : me.balance_after < 0 ? 'text-emerald' : 'text-muted'}>
                                {me.balance_after > 0
                                  ? `+${Number(me.balance_after).toFixed(3)}g (Cr)`
                                  : me.balance_after < 0
                                  ? `${Number(me.balance_after).toFixed(3)}g (Dr)`
                                  : '0.000g'}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="profile-tab-content">
              <div className="profile-grid">
                <div className="profile-section-card">
                  <h4 className="section-card-title">
                    <User size={14} className="text-gold" />
                    <span>Contact & Location</span>
                  </h4>
                  <div className="profile-details-list font-mono text-xs">
                    <div className="detail-row">
                      <span className="detail-label">Supplier Name:</span>
                      <span className="detail-value font-sans font-semibold">{supplier.name}</span>
                    </div>
                    {supplier.contact_person && (
                      <div className="detail-row">
                        <span className="detail-label">Contact Person:</span>
                        <span className="detail-value">{supplier.contact_person}</span>
                      </div>
                    )}
                    <div className="detail-row">
                      <span className="detail-label">Primary Phone:</span>
                      <span className="detail-value">{supplier.phone || 'None provided'}</span>
                    </div>
                    {supplier.alternate_phone && (
                      <div className="detail-row">
                        <span className="detail-label">Alternate Phone:</span>
                        <span className="detail-value">{supplier.alternate_phone}</span>
                      </div>
                    )}
                    {supplier.email && (
                      <div className="detail-row">
                        <span className="detail-label">Email:</span>
                        <span className="detail-value">{supplier.email}</span>
                      </div>
                    )}
                    <div className="detail-row">
                      <span className="detail-label">Address:</span>
                      <span className="detail-value font-sans">{supplier.address || 'Counter Purchase'}</span>
                    </div>
                    <div className="detail-row">
                      <span className="detail-label">City, State, PIN:</span>
                      <span className="detail-value">
                        {[supplier.city, supplier.state, supplier.pincode].filter(Boolean).join(', ') || '—'}
                      </span>
                    </div>
                    {supplier.gstin && (
                      <div className="detail-row">
                        <span className="detail-label">GSTIN:</span>
                        <span className="detail-value text-gold font-semibold">{supplier.gstin}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="profile-section-card">
                  <h4 className="section-card-title">
                    <Scale size={14} className="text-gold" />
                    <span>Granular Opening Balance Records</span>
                  </h4>
                  <div className="profile-details-list font-mono text-xs">
                    <div className="detail-row">
                      <span className="detail-label">Net Opening Balance:</span>
                      <span className={`detail-value font-bold ${supplier.opening_balance_type === 'CREDIT' ? 'text-rose' : 'text-emerald'}`}>
                        ₹{Number(supplier.opening_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} ({supplier.opening_balance_type === 'CREDIT' ? 'Jama / Cr' : 'Baaki / Dr'})
                      </span>
                    </div>
                    <div className="detail-row">
                      <span className="detail-label">Cash Component:</span>
                      <span className="detail-value">
                        ₹{Number(supplier.opening_cash_balance || 0).toLocaleString('en-IN')} ({supplier.opening_cash_type === 'CREDIT' ? 'Jama / Cr' : 'Baaki / Dr'})
                      </span>
                    </div>
                    <div className="detail-row">
                      <span className="detail-label">Bank Component:</span>
                      <span className="detail-value">
                        ₹{Number(supplier.opening_bank_balance || 0).toLocaleString('en-IN')} ({supplier.opening_bank_type === 'CREDIT' ? 'Jama / Cr' : 'Baaki / Dr'})
                      </span>
                    </div>
                    <div className="detail-row">
                      <span className="detail-label">Gold Component:</span>
                      <span className="detail-value text-gold">
                        {Number(supplier.opening_gold_weight || 0).toFixed(3)}g ({supplier.opening_gold_type === 'CREDIT' ? 'Jama / Cr' : 'Baaki / Dr'})
                      </span>
                    </div>
                    <div className="detail-row">
                      <span className="detail-label">Silver Component:</span>
                      <span className="detail-value">
                        {Number(supplier.opening_silver_weight || 0).toFixed(3)}g ({supplier.opening_silver_type === 'CREDIT' ? 'Jama / Cr' : 'Baaki / Dr'})
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* MODAL FOOTER */}
        <div className="customer-modal-footer">
          <div className="footer-left-info font-mono text-xs">
            <span>Supplier ID: {supplier.id}</span>
          </div>
          <div className="footer-actions">
            <button
              type="button"
              className="btn-modal-close"
              onClick={() =>
                printLedgerStatement({
                  partyKind: 'SUPPLIER',
                  partyName: supplier.name,
                  partyCode: supplier.supplier_code,
                  partyPhone: supplier.phone,
                  partyAddress: [supplier.address, supplier.city].filter(Boolean).join(', '),
                  shopProfile,
                  statement,
                  currencyEntries: recentEntries,
                  metalBalances,
                  metalEntries,
                  activeTab: activeTab === 'METAL_LEDGER' ? 'METAL' : 'CURRENCY',
                })
              }
              title="Print or Save Khata Statement as PDF"
            >
              <Printer size={14} style={{ display: 'inline', marginRight: '4px' }} />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              className="btn-modal-close"
              onClick={() =>
                exportLedgerCsv({
                  partyKind: 'SUPPLIER',
                  partyName: supplier.name,
                  partyCode: supplier.supplier_code,
                  partyPhone: supplier.phone,
                  shopProfile,
                  statement,
                  currencyEntries: recentEntries,
                  metalBalances,
                  metalEntries,
                  activeTab: activeTab === 'METAL_LEDGER' ? 'METAL' : 'CURRENCY',
                })
              }
              title="Export Khata Statement to CSV"
            >
              <Download size={14} style={{ display: 'inline', marginRight: '4px' }} />
              <span>Export CSV</span>
            </button>
            <button type="button" className="btn-full-ledger" onClick={handleOpenFullLedger}>
              <ExternalLink size={14} />
              <span>Full Khata Ledger Screen</span>
            </button>
            <button type="button" className="btn-modal-close" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
