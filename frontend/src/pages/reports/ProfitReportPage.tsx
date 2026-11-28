// frontend/src/pages/reports/ProfitReportPage.tsx
// Jewel Suite: Real Sarrafa Profit Analytics (Strictly from Badla + Wastage + Labour/Making — Tunch Independent)

import React, { useState, useEffect, useCallback } from 'react';
import { reportsApi, ProfitAnalysisData } from '../../services/reports';
import { formatCurrency, formatFineWeight, formatWeight } from '../../utils/precision';
import {
  TrendingUp,
  Hammer,
  Scale,
  ArrowUpRight,
  Receipt,
  RefreshCw,
  Sparkles,
  Info,
} from 'lucide-react';
import { ExportButtons } from '../../components/ExportButtons';
import { exportToExcelCsv, exportToPdf } from '../../utils/universalExport';
import './ProfitReportPage.css';

export const ProfitReportPage: React.FC = () => {
  const [loading, setLoading] = useState<boolean>(true);
  const [preset, setPreset] = useState<string>('this_month');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  const [profitData, setProfitData] = useState<ProfitAnalysisData | null>(null);

  const loadProfitData = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        preset: preset !== 'custom' ? preset : undefined,
        fromDate: preset === 'custom' ? fromDate : undefined,
        toDate: preset === 'custom' ? toDate : undefined,
        search: search.trim() || undefined,
      };
      const res = await reportsApi.getProfitAnalysis(params);
      setProfitData(res);
    } catch (err) {
      console.error('Failed to load real profit analytics:', err);
    } finally {
      setLoading(false);
    }
  }, [preset, fromDate, toDate, search]);

  useEffect(() => {
    loadProfitData();
  }, [loadProfitData]);

  const summary = profitData?.summary || {
    invoicesCount: 0,
    totalNetSales: 0,
    totalWastageBadlaWeight: 0,
    totalGoldProfitWeight: 0,
    totalSilverProfitWeight: 0,
    totalWastageBadlaProfit: 0,
    totalLabourProfit: 0,
    totalGrossProfit: 0,
    totalDiscount: 0,
    totalNetProfit: 0,
    marginPercent: 0,
  };

  const metalBreakdown = profitData?.metalBreakdown || [];
  const invoices = profitData?.invoices || [];

  return (
    <div className="profit-report-page-wrapper">
      {/* Header Banner */}
      <div className="profit-report-header">
        <div className="flex items-center gap-3">
          <div className="profit-report-header-icon">
            <TrendingUp size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="profit-report-title font-serif">Profit &amp; Margin Analysis</h1>
              <span className="profit-report-badge">BADLA • WASTAGE • LABOUR</span>
            </div>
            <p className="profit-report-subtitle">
              Real Jewellery Profit calculated strictly from Badla %, Wastage %, and Labour / Making Charges (Tunch Independent)
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <ExportButtons
            onExportPdf={() =>
              exportToPdf({
                title: 'Profit & Margin Analysis Report',
                subtitle: `Period: ${preset}${fromDate || toDate ? ` (${fromDate} to ${toDate})` : ''} | Bills: ${summary.invoicesCount}`,
                fileName: 'Profit_Analysis_Report',
                landscape: true,
                summary: [
                  { label: 'Net Sales (₹)', value: Number(summary.totalNetSales || 0).toFixed(2) },
                  { label: 'Badla/Waste Profit (₹)', value: Number(summary.totalWastageBadlaProfit || 0).toFixed(2) },
                  { label: 'Labour Profit (₹)', value: Number(summary.totalLabourProfit || 0).toFixed(2) },
                  { label: 'Discount (₹)', value: Number(summary.totalDiscount || 0).toFixed(2) },
                  { label: 'Net Profit (₹)', value: Number(summary.totalNetProfit || 0).toFixed(2) },
                  { label: 'Margin %', value: `${Number(summary.marginPercent || 0).toFixed(2)}%` },
                ],
                columns: [
                  { header: 'Invoice #' },
                  { header: 'Date' },
                  { header: 'Customer' },
                  { header: 'Net Sales (₹)', align: 'right' },
                  { header: 'Badla/Waste (₹)', align: 'right' },
                  { header: 'Labour (₹)', align: 'right' },
                  { header: 'Discount (₹)', align: 'right' },
                  { header: 'Net Profit (₹)', align: 'right' },
                ],
                rows: invoices.map((inv: any) => [
                  inv.invoiceNumber || inv.invoice_number || '-',
                  inv.invoiceDate || inv.invoice_date || '-',
                  inv.customerName || inv.customer_name || '-',
                  Number(inv.netSales ?? inv.taxableAmount ?? 0).toFixed(2),
                  Number(inv.wastageBadlaProfit ?? 0).toFixed(2),
                  Number(inv.labourProfit ?? 0).toFixed(2),
                  Number(inv.discount ?? 0).toFixed(2),
                  Number(inv.netProfit ?? 0).toFixed(2),
                ]),
              })
            }
            onExportExcel={() =>
              exportToExcelCsv({
                title: 'Profit & Margin Analysis Report',
                subtitle: `Period: ${preset}${fromDate || toDate ? ` (${fromDate} to ${toDate})` : ''} | Bills: ${summary.invoicesCount}`,
                fileName: 'Profit_Analysis_Report',
                summary: [
                  { label: 'Net Sales (₹)', value: Number(summary.totalNetSales || 0).toFixed(2) },
                  { label: 'Badla/Waste Profit (₹)', value: Number(summary.totalWastageBadlaProfit || 0).toFixed(2) },
                  { label: 'Labour Profit (₹)', value: Number(summary.totalLabourProfit || 0).toFixed(2) },
                  { label: 'Discount (₹)', value: Number(summary.totalDiscount || 0).toFixed(2) },
                  { label: 'Net Profit (₹)', value: Number(summary.totalNetProfit || 0).toFixed(2) },
                  { label: 'Margin %', value: `${Number(summary.marginPercent || 0).toFixed(2)}%` },
                ],
                columns: [
                  { header: 'Invoice #' },
                  { header: 'Date' },
                  { header: 'Customer' },
                  { header: 'Net Sales (₹)', align: 'right' },
                  { header: 'Badla/Waste (₹)', align: 'right' },
                  { header: 'Labour (₹)', align: 'right' },
                  { header: 'Discount (₹)', align: 'right' },
                  { header: 'Net Profit (₹)', align: 'right' },
                ],
                rows: invoices.map((inv: any) => [
                  inv.invoiceNumber || inv.invoice_number || '-',
                  inv.invoiceDate || inv.invoice_date || '-',
                  inv.customerName || inv.customer_name || '-',
                  Number(inv.netSales ?? inv.taxableAmount ?? 0).toFixed(2),
                  Number(inv.wastageBadlaProfit ?? 0).toFixed(2),
                  Number(inv.labourProfit ?? 0).toFixed(2),
                  Number(inv.discount ?? 0).toFixed(2),
                  Number(inv.netProfit ?? 0).toFixed(2),
                ]),
              })
            }
          />
          <button
            type="button"
            className="btn btn-outline profit-report-refresh-btn"
            onClick={loadProfitData}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            <span>Refresh Profit</span>
          </button>
        </div>
      </div>

      {/* Transparent Sarrafa Profit Formula Banner */}
      <div className="profit-formula-banner font-mono">
        <Info size={16} className="formula-icon" />
        <span>
          <strong>Profit Rule:</strong> Net Profit = <strong>Badla &amp; Wastage Profit (g / ₹)</strong> +{' '}
          <strong>Labour / Making Charge (₹)</strong> − <strong>Discount (₹)</strong> •{' '}
          <em>Tunch % is metal cost pass-through and never affects profit.</em>
        </span>
      </div>

      {/* Date Filter Bar */}
      <div className="profit-filter-bar">
        <div className="preset-tabs">
          {[
            { id: 'today', label: 'Today' },
            { id: 'this_week', label: 'This Week' },
            { id: 'this_month', label: 'This Month' },
            { id: 'this_year', label: 'This FY' },
            { id: 'all', label: 'All Time' },
            { id: 'custom', label: 'Custom' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`preset-btn ${preset === tab.id ? 'active' : ''}`}
              onClick={() => setPreset(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="custom-date-inputs">
            <input
              type="date"
              className="form-control"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
            <span className="text-muted">to</span>
            <input
              type="date"
              className="form-control"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Key Real Profit Cards Grid */}
      <div className="profit-cards-grid">
        {/* 1. Total Real Net Profit */}
        <div className="profit-metric-card emerald-card">
          <div className="metric-card-top">
            <div className="metric-icon-box emerald">
              <ArrowUpRight size={20} />
            </div>
            <span className="metric-tag emerald">NET PROFIT</span>
          </div>
          <span className="metric-label">Total Net Profit</span>
          <div className="metric-value font-mono text-emerald">
            {formatCurrency(summary.totalNetProfit)}
          </div>
          <span className="metric-sub text-emerald font-mono font-bold">
            {summary.totalDiscount > 0
              ? `Gross ${formatCurrency(summary.totalGrossProfit)} − Disc ${formatCurrency(summary.totalDiscount)}`
              : `Badla/Waste + Labour (${summary.invoicesCount} bills)`}
          </span>
        </div>

        {/* 2. Badla & Wastage Profit (₹) */}
        <div className="profit-metric-card gold-card">
          <div className="metric-card-top">
            <div className="metric-icon-box gold">
              <Sparkles size={20} />
            </div>
            <span className="metric-tag gold">BADLA + WASTE</span>
          </div>
          <span className="metric-label">Badla &amp; Wastage Profit (₹)</span>
          <div className="metric-value font-mono text-gold">
            {formatCurrency(summary.totalWastageBadlaProfit)}
          </div>
          <span className="metric-sub text-muted font-mono">
            Total Weight Gain: {formatFineWeight(summary.totalWastageBadlaWeight)} g
          </span>
        </div>

        {/* 3. Labour / Making Charge Profit */}
        <div className="profit-metric-card amber-card">
          <div className="metric-card-top">
            <div className="metric-icon-box amber">
              <Hammer size={20} />
            </div>
            <span className="metric-tag amber">LABOUR / MAKING</span>
          </div>
          <span className="metric-label">Labour &amp; Making Profit</span>
          <div className="metric-value font-mono text-amber">
            {formatCurrency(summary.totalLabourProfit)}
          </div>
          <span className="metric-sub text-muted font-mono">
            Direct making &amp; crafting charges
          </span>
        </div>

        {/* 4. Metal Profit in Grams (Gold + Silver) */}
        <div className="profit-metric-card purple-card">
          <div className="metric-card-top">
            <div className="metric-icon-box purple">
              <Scale size={20} />
            </div>
            <span className="metric-tag purple">METAL GAIN (g)</span>
          </div>
          <span className="metric-label">Pure Metal Profit (Badla + Waste)</span>
          <div className="metric-value font-mono text-purple" style={{ fontSize: '1.18rem', lineHeight: 1.35 }}>
            <div>Au: {formatFineWeight(summary.totalGoldProfitWeight)} g</div>
            <div style={{ fontSize: '0.92rem', color: '#0369A1' }}>
              Ag: {formatFineWeight(summary.totalSilverProfitWeight)} g
            </div>
          </div>
          <span className="metric-sub text-muted font-mono">
            Independent of Tunch %
          </span>
        </div>

        {/* 5. Total Sales Turnover (Reference) */}
        <div className="profit-metric-card blue-card">
          <div className="metric-card-top">
            <div className="metric-icon-box blue">
              <Receipt size={20} />
            </div>
            <span className="metric-tag blue">TURNOVER</span>
          </div>
          <span className="metric-label">Total Billed Sales</span>
          <div className="metric-value font-mono">
            {formatCurrency(summary.totalNetSales)}
          </div>
          <span className="metric-sub text-muted font-mono">
            {summary.invoicesCount} Finalized Bills
          </span>
        </div>
      </div>

      {/* Metal-wise Profit Breakdown Strip (Gold vs Silver) */}
      {metalBreakdown.length > 0 && (
        <div className="profit-metal-strip">
          {metalBreakdown.map((m) => {
            const isGold = m.metalCode === 'GOLD' || m.metalName.toUpperCase().includes('GOLD');
            return (
              <div key={m.metalId} className={`profit-metal-card ${isGold ? 'is-gold' : 'is-silver'}`}>
                <div className="pm-head">
                  <span className="pm-name font-serif">{m.metalName} Profit Summary</span>
                  <span className="pm-rate font-mono">
                    {m.currentRate > 0 ? `Live ₹${m.currentRate.toLocaleString('en-IN')}/g` : 'Rate ₹0/g'}
                  </span>
                </div>
                <div className="pm-grid font-mono">
                  <div className="pm-cell">
                    <span className="pm-lbl">Badla + Waste Wt</span>
                    <span className="pm-val">{formatFineWeight(m.wastageBadlaWeight)} g</span>
                  </div>
                  <div className="pm-cell">
                    <span className="pm-lbl">Badla + Waste (₹)</span>
                    <span className="pm-val text-gold">{formatCurrency(m.wastageBadlaProfit)}</span>
                  </div>
                  <div className="pm-cell">
                    <span className="pm-lbl">Labour / Making</span>
                    <span className="pm-val text-amber">{formatCurrency(m.labourProfit)}</span>
                  </div>
                  <div className="pm-cell">
                    <span className="pm-lbl">Total {m.metalName} Profit</span>
                    <span className="pm-val text-emerald font-bold">{formatCurrency(m.totalProfit)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Invoice-by-Invoice Real Profit Register Table */}
      <div className="profit-table-card">
        <div className="table-card-header flex-between">
          <div>
            <h3 className="card-title font-serif" style={{ margin: 0 }}>
              Invoice-wise Profit Breakdown (Badla + Wastage + Labour)
            </h3>
            <p className="card-desc" style={{ margin: '0.2rem 0 0' }}>
              Exact profit per finalized bill — calculated from Badla %, Wastage %, and Labour Charges only
            </p>
          </div>

          <div className="table-search-box">
            <input
              type="text"
              className="form-control"
              placeholder="Search invoice or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="table-responsive">
          <table className="profit-register-table">
            <thead>
              <tr>
                <th>Invoice No</th>
                <th>Date</th>
                <th>Customer</th>
                <th className="text-right">Net Wt (g)</th>
                <th className="text-right">Badla + Waste (g)</th>
                <th className="text-right">Badla / Waste Profit</th>
                <th className="text-right">Labour / Making</th>
                <th className="text-right">Discount</th>
                <th className="text-right">Net Profit (₹)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={10} className="text-center py-6 text-muted">
                    No finalized sales invoices found for the selected period.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="font-mono font-bold text-gold">
                      <div>{inv.invoiceNumber}</div>
                      {inv.isWholesale && <span className="profit-ws-pill">WHOLESALE</span>}
                    </td>
                    <td className="text-muted font-mono">{inv.invoiceDate}</td>
                    <td className="font-medium">{inv.customerName}</td>
                    <td className="text-right font-mono text-muted">{formatWeight(inv.netWeight)} g</td>
                    <td className="text-right font-mono font-bold">
                      <span className={inv.wastageBadlaWeight >= 0 ? 'text-gold' : 'text-rose-600'}>
                        {inv.wastageBadlaWeight > 0 ? '+' : ''}
                        {formatFineWeight(inv.wastageBadlaWeight)} g
                      </span>
                      {inv.wastageBadlaPercent !== 0 && (
                        <div className="text-[11px] text-muted">({inv.wastageBadlaPercent}%)</div>
                      )}
                    </td>
                    <td className="text-right font-mono font-semibold text-gold">
                      {formatCurrency(inv.wastageBadlaProfit)}
                    </td>
                    <td className="text-right font-mono font-semibold text-amber">
                      {formatCurrency(inv.labourProfit)}
                    </td>
                    <td className="text-right font-mono text-muted">
                      {inv.discountAmount > 0 ? `−${formatCurrency(inv.discountAmount)}` : '₹0.00'}
                    </td>
                    <td className="text-right font-mono text-emerald font-bold">
                      {formatCurrency(inv.netProfit)}
                    </td>
                    <td>
                      <span className={`status-pill ${inv.balanceAmount <= 0 ? 'paid' : 'partial'}`}>
                        {inv.isWholesale && inv.billAmount === 0
                          ? 'FINE-TO-FINE'
                          : inv.balanceAmount <= 0
                            ? 'PAID'
                            : `DUE ${formatCurrency(inv.balanceAmount)}`}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
