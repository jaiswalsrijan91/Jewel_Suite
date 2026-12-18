import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { salesApi, SalesInvoice, SalesInvoiceDetails } from '../../services/sales';
import { settingsApi, ShopProfile, InvoiceColumnSettings, DEFAULT_INVOICE_COLUMN_SETTINGS, PrintSettings, BillFormat, resolveColumnProfile } from '../../services/settings';
import {
  BillPrintHeader,
  BillPrintFooter,
  BillCompactSideBySideHeader,
  BillFormatQuickSwitch,
} from '../../components/BillPrintHeader';
import {
  KhataVoucherTopSection,
  KhataVoucherBottomSection,
} from '../../components/KhataVoucherBillLayout';
import { PartyKhataSummaryBox } from '../../components/PartyKhataSummaryBox';
import { WhatsAppShareButton } from '../../components/WhatsAppShareButton';
import { buildSalesInvoiceWhatsAppText } from '../../utils/whatsappShare';
import {
  DEFAULT_PRINT_SETTINGS,
  getActiveBillPrintProfile,
  getPageSizeBadgeLabel,
  getPrintCopies,
  normalizePrintSettings,
  shouldShowCustomerSection,
  triggerConfiguredPrint,
} from '../../utils/printLayout';
import {
  formatWeight,
  formatFineWeight,
  formatMetalRate,
  formatCurrency,
  formatMakingRateLabel,
} from '../../utils/precision';
import { ExportButtons } from '../../components/ExportButtons';
import {
  exportToExcelCsv,
  exportToPdf,
  exportSalesInvoiceToExcel,
  printCurrentBillAsPdf,
  UniversalExportOptions,
} from '../../utils/universalExport';
import {
  Receipt,
  Search,
  Filter,
  Eye,
  Printer,
  Plus,
  RefreshCw,
  Calendar,
  AlertCircle,
  CheckCircle,
  XCircle,
  X,
  Edit3,
} from 'lucide-react';
import './InvoicesPage.css';

export const InvoicesPage: React.FC = () => {
  const navigate = useNavigate();

  // Data States
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(15);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Modals & Details
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoiceDetails | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [shopProfile, setShopProfile] = useState<ShopProfile | null>(null);
  const [printSettings, setPrintSettings] = useState<PrintSettings>(DEFAULT_PRINT_SETTINGS);
  const [allInvoiceColumns, setAllInvoiceColumns] = useState<InvoiceColumnSettings>(DEFAULT_INVOICE_COLUMN_SETTINGS);

  // Notification Toast
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  // Fetch Invoices from SQLite
  const loadInvoices = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await salesApi.list({
        page,
        pageSize,
        search: search.trim() || undefined,
        status: statusFilter,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      });

      setInvoices(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to load invoices from database');
    } finally {
      setIsLoading(false);
    }
  }, [page, pageSize, search, statusFilter, fromDate, toDate]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  useEffect(() => {
    settingsApi.getShopProfile().then(setShopProfile).catch(() => {});
    settingsApi.getInvoiceColumns().then(setAllInvoiceColumns).catch(() => {});
    settingsApi
      .getPrinting()
      .then((res) => setPrintSettings(normalizePrintSettings(res)))
      .catch(() => {});
  }, []);

  // View Invoice Details
  const handleViewInvoice = async (id: string) => {
    try {
      const [details, cols, printingRes] = await Promise.all([
        salesApi.getDetails(id),
        settingsApi.getInvoiceColumns().catch(() => null),
        settingsApi.getPrinting().catch(() => null),
      ]);
      if (cols) {
        setAllInvoiceColumns(cols);
      }
      if (printingRes) {
        setPrintSettings(normalizePrintSettings(printingRes));
      }
      setSelectedInvoice(details);
      setShowDetailModal(true);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to load invoice details');
    }
  };

  // Finalize Draft Invoice
  const handleFinalize = async (id: string) => {
    if (!window.confirm('Are you sure you want to finalize this invoice? Once finalized, stock will be deducted and ledger will be updated.')) {
      return;
    }
    try {
      await salesApi.finalize(id);
      showToast('success', 'Invoice finalized successfully');
      loadInvoices();
      if (selectedInvoice && selectedInvoice.id === id) {
        handleViewInvoice(id);
      }
    } catch (err: any) {
      showToast('error', err.message || 'Failed to finalize invoice');
    }
  };

  // Cancel Invoice
  const handleCancelInvoice = async (id: string) => {
    if (!window.confirm('Are you sure you want to cancel this invoice?')) {
      return;
    }
    try {
      await salesApi.cancel(id);
      showToast('success', 'Invoice cancelled');
      loadInvoices();
      if (selectedInvoice && selectedInvoice.id === id) {
        setShowDetailModal(false);
      }
    } catch (err: any) {
      showToast('error', err.message || 'Failed to cancel invoice');
    }
  };

  const handlePrint = () => {
    triggerConfiguredPrint(printSettings.page_size);
  };

  const buildRegisterExportOpts = (): UniversalExportOptions => {
    const totalTaxable = invoices.reduce((s, inv) => s + Number(inv.taxable_amount || 0), 0);
    const totalGst = invoices.reduce((s, inv) => s + Number(inv.gst_amount || 0), 0);
    const totalExch = invoices.reduce((s, inv) => s + Number(inv.exchange_amount || 0), 0);
    const totalNet = invoices.reduce((s, inv) => s + Number(inv.net_payable ?? inv.grand_total ?? 0), 0);
    const totalPaid = invoices.reduce((s, inv) => s + Number(inv.amount_paid || 0), 0);
    const totalBal = invoices.reduce((s, inv) => s + Number(inv.balance_amount || 0), 0);
    return {
      title: 'Sales Invoices Register',
      subtitle: `Showing ${invoices.length} of ${total} invoices${statusFilter !== 'ALL' ? ` | Status: ${statusFilter}` : ''}${fromDate || toDate ? ` | Period: ${fromDate || 'Start'} to ${toDate || 'Today'}` : ''}`,
      fileName: 'Sales_Invoices_Register',
      shopName: shopProfile?.name || 'Jewel Suite Store',
      landscape: true,
      summary: [
        { label: 'Bills', value: invoices.length },
        { label: 'Taxable (₹)', value: totalTaxable.toFixed(2) },
        { label: 'GST (₹)', value: totalGst.toFixed(2) },
        { label: 'Exchange (₹)', value: totalExch.toFixed(2) },
        { label: 'Net Payable (₹)', value: totalNet.toFixed(2) },
        { label: 'Paid (₹)', value: totalPaid.toFixed(2) },
        { label: 'Balance (₹)', value: totalBal.toFixed(2) },
      ],
      columns: [
        { header: 'Invoice #' },
        { header: 'Date' },
        { header: 'Customer' },
        { header: 'Type' },
        { header: 'Taxable (₹)', align: 'right' },
        { header: 'GST (₹)', align: 'right' },
        { header: 'Exchange (₹)', align: 'right' },
        { header: 'Net Payable (₹)', align: 'right' },
        { header: 'Paid (₹)', align: 'right' },
        { header: 'Balance (₹)', align: 'right' },
        { header: 'Status' },
      ],
      rows: invoices.map((inv) => [
        inv.invoice_number,
        inv.invoice_date,
        inv.customer_name || '-',
        inv.customer_type || 'RETAIL',
        Number(inv.taxable_amount || 0).toFixed(2),
        Number(inv.gst_amount || 0).toFixed(2),
        Number(inv.exchange_amount || 0).toFixed(2),
        Number(inv.net_payable ?? inv.grand_total ?? 0).toFixed(2),
        Number(inv.amount_paid || 0).toFixed(2),
        Number(inv.balance_amount || 0).toFixed(2),
        inv.status,
      ]),
      totalsRow: [
        'TOTAL',
        '',
        `${invoices.length} Bills`,
        '',
        totalTaxable.toFixed(2),
        totalGst.toFixed(2),
        totalExch.toFixed(2),
        totalNet.toFixed(2),
        totalPaid.toFixed(2),
        totalBal.toFixed(2),
        '',
      ],
    };
  };

  return (
    <div className="invoices-page-container">
      {/* Toast Notification */}
      {toast && (
        <div className={`invoices-toast ${toast.type}`}>
          {toast.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Page Header */}
      <div className="invoices-header">
        <div className="invoices-header-left">
          <div className="invoices-icon-box">
            <Receipt size={24} className="gold" />
          </div>
          <div>
            <h1 className="invoices-title font-serif">Retail & Wholesale Invoices</h1>
            <p className="invoices-subtitle">
              Official sales register tracking tax invoices, GST breakdowns, payments, and print history.
            </p>
          </div>
        </div>

        <div className="invoices-header-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={loadInvoices}
            disabled={isLoading}
          >
            <RefreshCw size={15} className={isLoading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>

          <ExportButtons
            onExportPdf={() => exportToPdf(buildRegisterExportOpts())}
            onExportExcel={() => exportToExcelCsv(buildRegisterExportOpts())}
            disabled={invoices.length === 0}
          />

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/billing/create')}
          >
            <Plus size={16} />
            <span>Create Invoice</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="invoices-filter-panel">
        <div className="search-input-wrapper">
          <Search size={16} className="search-icon" />
          <input
            type="text"
            className="search-input font-mono"
            placeholder="Search by Bill No, Customer, Phone..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          {search && (
            <button type="button" className="clear-search-btn" onClick={() => setSearch('')}>
              <X size={14} />
            </button>
          )}
        </div>

        <div className="filter-group">
          <Filter size={15} className="text-muted" />
          <select
            className="filter-select font-mono"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="FINALIZED">FINALIZED</option>
            <option value="DRAFT">DRAFT</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </div>

        <div className="filter-group date-group">
          <Calendar size={15} className="text-muted" />
          <input
            type="date"
            className="date-input font-mono"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            title="From Date"
          />
          <span className="text-muted">to</span>
          <input
            type="date"
            className="date-input font-mono"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            title="To Date"
          />
        </div>

        {(search || statusFilter !== 'ALL' || fromDate || toDate) && (
          <button
            type="button"
            className="btn btn-outline btn-xs"
            onClick={() => {
              setSearch('');
              setStatusFilter('ALL');
              setFromDate('');
              setToDate('');
              setPage(1);
            }}
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Invoices Table Card */}
      <div className="invoices-table-card">
        <div className="table-responsive">
          <table className="invoices-table">
            <thead>
              <tr>
                <th>Invoice No</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Phone</th>
                <th className="text-right">Taxable (₹)</th>
                <th className="text-right">GST (₹)</th>
                <th className="text-right">Exchange (₹)</th>
                <th className="text-right">Grand Total (₹)</th>
                <th className="text-right">Paid (₹)</th>
                <th className="text-right">Balance (₹)</th>
                <th className="text-center">Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={12} className="text-center py-8 text-muted">
                    <RefreshCw size={24} className="spin gold mx-auto mb-2" />
                    <span>Loading sales invoices from SQLite...</span>
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={12} className="text-center py-12">
                    <div className="empty-registry-state">
                      <Receipt size={40} className="text-muted mb-3 mx-auto opacity-50" />
                      <h4 className="text-base font-serif text-gold font-semibold">No Invoices Found</h4>
                      <p className="text-xs text-muted max-w-md mx-auto mt-1 mb-4">
                        There are currently no sales invoices matching your search or filters in the database.
                        Invoices generated via Retail Billing or Wholesale Counter will appear here.
                      </p>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => navigate('/billing/create')}
                      >
                        <Plus size={14} />
                        <span>Create First Invoice</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="invoice-row">
                    <td className="font-mono font-bold text-gold">{inv.invoice_number}</td>
                    <td className="font-mono text-xs">{inv.invoice_date}</td>
                    <td className="font-semibold text-main">{inv.customer_name || 'CASH CUSTOMER'}</td>
                    <td className="font-mono text-xs text-muted">{inv.customer_phone || '-'}</td>
                    <td className="font-mono text-right">{formatCurrency(inv.taxable_amount)}</td>
                    <td className="font-mono text-right">{formatCurrency(inv.gst_amount)}</td>
                    <td className="font-mono text-right text-amber-300">
                      {Number(inv.exchange_amount || 0) > 0 ? `-${formatCurrency(inv.exchange_amount)}` : '-'}
                    </td>
                    <td className="font-mono text-right font-bold text-main">
                      {inv.customer_type === 'WHOLESALE' || (Number(inv.grand_total) === 0 && Number(inv.taxable_amount) === 0 && Number(inv.net_payable || 0) === 0) ? (
                        <span className="badge-fine-wt">Fine-to-Fine</span>
                      ) : Number(inv.net_payable || 0) < 0 ? (
                        <span className="text-sky-400" title="Net Payable to Customer (Excess Exchange)">
                          {formatCurrency(inv.net_payable)}
                        </span>
                      ) : Number(inv.rate_cut_adjustment || 0) !== 0 ? (
                        <span title={`Grand Total: ${formatCurrency(inv.grand_total)} • Net Payable after Exchange & Rate-Cut`}>
                          {formatCurrency(inv.net_payable)}
                        </span>
                      ) : (
                        formatCurrency(inv.grand_total)
                      )}
                    </td>
                    <td className="font-mono text-right text-emerald-400">
                      {inv.customer_type === 'WHOLESALE' && Number(inv.amount_paid) === 0 ? '-' : formatCurrency(inv.amount_paid)}
                    </td>
                    <td className="font-mono text-right">
                      {inv.customer_type === 'WHOLESALE' && Number(inv.balance_amount) === 0 && Number(inv.net_payable || 0) === 0 ? (
                        <span className="badge-fine-wt">Fine Basis</span>
                      ) : Number(inv.net_payable || 0) < 0 ? (
                        (() => {
                          const remRefund = Math.max(0, Math.abs(Number(inv.net_payable)) - Number(inv.amount_paid || 0));
                          return remRefund > 0.01 ? (
                            <span className="text-sky-400 font-bold" title="Shop owes customer (Excess Exchange Refund Pending)">
                              -{formatCurrency(remRefund)} (JAMA)
                            </span>
                          ) : (
                            <span className="text-emerald-400 font-bold">₹0.00</span>
                          );
                        })()
                      ) : Number(inv.balance_amount || 0) > 0 ? (
                        <span className="text-rose-400 font-bold">
                          {formatCurrency(inv.balance_amount)}
                        </span>
                      ) : (
                        <span className="text-muted font-bold">₹0.00</span>
                      )}
                    </td>
                    <td className="text-center">
                      <span className={`status-pill ${inv.status.toLowerCase()}`}>
                        {inv.status}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="btn-action-icon"
                          title="View & Print Invoice"
                          onClick={() => handleViewInvoice(inv.id)}
                        >
                          <Eye size={15} />
                        </button>
                        {inv.status === 'DRAFT' && (
                          <>
                            <button
                              type="button"
                              className="btn-action-icon text-gold"
                              title="Edit / Reopen Draft Invoice"
                              onClick={() => navigate(`/billing/create?id=${inv.id}`)}
                            >
                              <Edit3 size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn-action-icon text-success"
                              title="Finalize Invoice"
                              onClick={() => handleFinalize(inv.id)}
                            >
                              <CheckCircle size={15} />
                            </button>
                          </>
                        )}
                        {inv.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            className="btn-action-icon text-danger"
                            title="Cancel Invoice"
                            onClick={() => handleCancelInvoice(inv.id)}
                          >
                            <XCircle size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {total > 0 && (
          <div className="invoices-pagination">
            <span className="text-xs text-muted">
              Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total} invoice(s)
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-outline btn-xs"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="font-mono text-xs text-gold px-2">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL 1: VIEW & PRINT INVOICE */}
      {showDetailModal && selectedInvoice && (() => {
        const isWholesaleModal =
          selectedInvoice.customer_type === 'WHOLESALE' ||
          ((selectedInvoice.items || []).length > 0 &&
            (selectedInvoice.items || []).every(
              (it) => Number(it.rate_per_gram ?? it.metal_rate ?? 0) === 0
            ));
        const isGstModal =
          !isWholesaleModal &&
          (Number(selectedInvoice.gst_rate || 0) > 0 || Number(selectedInvoice.gst_amount || 0) > 0);
        const printCopies = getPrintCopies(printSettings);
        const docBadge = isWholesaleModal
          ? 'WHOLESALE MEMO'
          : isGstModal
            ? 'TAX INVOICE (GST)'
            : 'SALES BILL (NON-GST)';
        const activePrintProfile = getActiveBillPrintProfile(printSettings, isGstModal);
        const showCustomerCard = shouldShowCustomerSection(printSettings, isGstModal);
        const invoiceColumns = resolveColumnProfile(allInvoiceColumns, isWholesaleModal ? 'wholesale' : 'retail');

        return (
          <div className="modal-backdrop print-modal-backdrop">
            <div className="modal-dialog print-modal-dialog">
              <div className="modal-header no-print">
                <div className="flex items-center gap-2">
                  <Receipt size={18} className="gold" />
                  <h3 className="modal-title font-serif">
                    {isWholesaleModal ? 'Wholesale Memo (Fine to Fine):' : isGstModal ? 'Tax Invoice:' : 'Bill:'} {selectedInvoice.invoice_number}
                  </h3>
                  <span className={`status-pill ${selectedInvoice.status.toLowerCase()}`}>
                    {isWholesaleModal ? 'WHOLESALE (FINE TO FINE)' : selectedInvoice.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <BillFormatQuickSwitch
                    value={printSettings.bill_format}
                    onChange={(nextFmt: BillFormat) => {
                      setPrintSettings((prev) => ({ ...prev, bill_format: nextFmt }));
                      settingsApi.updatePrinting({ bill_format: nextFmt }).catch(() => {});
                    }}
                  />
                  <ExportButtons
                    onExportPdf={() =>
                      printCurrentBillAsPdf(selectedInvoice.invoice_number || 'Invoice', printSettings.page_size)
                    }
                    onExportExcel={() => exportSalesInvoiceToExcel(selectedInvoice, shopProfile)}
                    pdfLabel="Export PDF"
                    excelLabel="Export Excel"
                  />
                  <WhatsAppShareButton
                    defaultPhone={selectedInvoice.customer_phone}
                    partyId={selectedInvoice.customer_id}
                    partyType="CUSTOMER"
                    partyName={selectedInvoice.customer_name}
                    shopName={shopProfile?.name}
                    documentNumber={selectedInvoice.invoice_number}
                    pageSize={printSettings.page_size}
                    buildMessage={() => buildSalesInvoiceWhatsAppText(selectedInvoice, shopProfile)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    title={`Print (${getPageSizeBadgeLabel(printSettings.page_size)}${printCopies.length > 1 ? ` • ${printCopies.length} Copies` : ''})`}
                    onClick={handlePrint}
                  >
                    <Printer size={15} />
                    <span>Print Bill</span>
                  </button>
                  <button type="button" className="close-btn" onClick={() => setShowDetailModal(false)}>
                    &times;
                  </button>
                </div>
              </div>

              {printCopies.map((copy, copyIdx) => {
              const isCompactBill = printSettings.bill_format === 'COMPACT';
              const isKhataSlip = printSettings.bill_format === 'KHATA_SLIP';
              const modalPayStatusNode = (() => {
                const netPay = Number(selectedInvoice.net_payable ?? selectedInvoice.grand_total ?? 0);
                const amtPaid = Number(selectedInvoice.amount_paid || 0);
                if (netPay < 0) {
                  const remRefund = Math.max(0, Math.abs(netPay) - amtPaid);
                  if (remRefund <= 0.01) return <span className="text-emerald-700">● REFUNDED IN FULL</span>;
                  if (amtPaid > 0) return <span className="text-amber-700">● PARTIALLY REFUNDED</span>;
                  return <span className="text-sky-700">● REFUND PAYABLE (SHOP OWES)</span>;
                }
                if (Number(selectedInvoice.balance_amount || 0) <= 0) {
                  return <span className="text-emerald-700">● PAID IN FULL</span>;
                }
                if (amtPaid > 0) {
                  return <span className="text-amber-700">● PARTIALLY PAID</span>;
                }
                return <span className="text-rose-700">● UNPAID / BALANCE DUE</span>;
              })();

              return (
              <div
                key={copy.key}
                className={`printable-tax-invoice${isCompactBill ? ' is-compact-bill-format' : ''}${isKhataSlip ? ' is-khata-slip-format' : ''}${copyIdx > 0 ? ' print-only-extra-copy' : ''}`}
              >
                {isKhataSlip ? (
                  <KhataVoucherTopSection
                    shopProfile={shopProfile}
                    printSettings={printSettings}
                    isGstBill={isGstModal}
                    copyLabel={copy.label}
                    documentBadge={docBadge}
                    partyName={selectedInvoice.customer_name || 'CASH CUSTOMER'}
                    partyPhone={selectedInvoice.customer_phone || 'Counter Cash Sale'}
                    partyAddress={selectedInvoice.customer_address || 'Counter Sale / In-Store'}
                    placeOfSupply={`${shopProfile?.state || 'Maharashtra'} (State Code: 27)`}
                    billNumberLabel="Invoice No"
                    billNumber={selectedInvoice.invoice_number}
                    billDateLabel="Invoice Dt"
                    billDate={selectedInvoice.invoice_date}
                    billStatus={selectedInvoice.status}
                    paymentStatusNode={modalPayStatusNode}
                  />
                ) : isCompactBill ? (
                  <BillCompactSideBySideHeader
                    shopProfile={shopProfile}
                    printSettings={printSettings}
                    isGstBill={isGstModal}
                    copyLabel={copy.label}
                    documentBadge={docBadge}
                    partyHeading="BILLED TO (CUSTOMER)"
                    partyName={selectedInvoice.customer_name || 'CASH CUSTOMER'}
                    partyPhone={selectedInvoice.customer_phone || 'Counter Cash Sale'}
                    partyAddress={selectedInvoice.customer_address || 'Counter Sale / In-Store'}
                    placeOfSupply={`${shopProfile?.state || 'Maharashtra'} (State Code: 27)`}
                    billHeading={
                      isWholesaleModal
                        ? 'WHOLESALE MEMO DETAILS'
                        : isGstModal
                          ? 'TAX INVOICE DETAILS'
                          : 'BILL DETAILS'
                    }
                    billNumber={selectedInvoice.invoice_number}
                    billDate={selectedInvoice.invoice_date}
                    billStatus={selectedInvoice.status}
                    paymentStatusNode={modalPayStatusNode}
                  />
                ) : (
                  <>
                    {/* Dynamic Shop Header obeying Laser & Thermal Print Settings (GST + Non-GST) */}
                    <BillPrintHeader
                      shopProfile={shopProfile}
                      printSettings={printSettings}
                      isGstBill={isGstModal}
                      copyLabel={copy.label}
                      documentBadge={docBadge}
                    />

                    {/* Metadata Grid (Customer & Invoice Info) */}
                    <div
                      className="tax-invoice-meta-grid"
                      style={!showCustomerCard ? { gridTemplateColumns: '1fr' } : undefined}
                    >
                      {/* Left: Customer Info */}
                      {showCustomerCard && (
                      <div className="invoice-meta-card">
                        <div className="invoice-meta-header">BILLED TO (CUSTOMER DETAILS)</div>
                        {activePrintProfile.show_customer_name && (
                          <div className="meta-customer-name">
                            {selectedInvoice.customer_name || 'CASH CUSTOMER'}
                          </div>
                        )}
                        {activePrintProfile.show_customer_phone && (
                          <div className="meta-info-row">
                            <span className="meta-info-label">Contact / Phone:</span>
                            <span className="meta-info-val font-mono">
                              {selectedInvoice.customer_phone || 'Counter Cash Sale'}
                            </span>
                          </div>
                        )}
                        {activePrintProfile.show_customer_address && (
                          <div className="meta-info-row">
                            <span className="meta-info-label">Address:</span>
                            <span className="meta-info-val">
                              {selectedInvoice.customer_address || 'Counter Sale / In-Store'}
                            </span>
                          </div>
                        )}
                        {activePrintProfile.show_place_of_supply && (
                          <div className="meta-info-row">
                            <span className="meta-info-label">Place of Supply:</span>
                            <span className="meta-info-val">
                              {shopProfile?.state || 'Maharashtra'} (State Code: 27)
                            </span>
                          </div>
                        )}
                      </div>
                      )}

                      {/* Right: Invoice Info */}
                      <div className="invoice-meta-card">
                        <div className="invoice-meta-header">
                          {isWholesaleModal
                            ? 'WHOLESALE MEMO DETAILS'
                            : (Number(selectedInvoice.gst_rate || 0) > 0 || Number(selectedInvoice.gst_amount || 0) > 0)
                            ? 'TAX INVOICE DETAILS'
                            : 'BILL DETAILS'}
                        </div>
                        <div className="meta-info-row">
                          <span className="meta-info-label">Invoice Number:</span>
                          <span className="invoice-number-highlight">
                            {selectedInvoice.invoice_number}
                          </span>
                        </div>
                        <div className="meta-info-row">
                          <span className="meta-info-label">Invoice Date:</span>
                          <span className="meta-info-val font-mono">
                            {selectedInvoice.invoice_date}
                          </span>
                        </div>
                        <div className="meta-info-row">
                          <span className="meta-info-label">Invoice Status:</span>
                          <span className={`invoice-status-tag ${selectedInvoice.status.toLowerCase()}`}>
                            {selectedInvoice.status}
                          </span>
                        </div>
                        <div className="meta-info-row">
                          <span className="meta-info-label">Payment Status:</span>
                          <span className="meta-info-val font-semibold">
                            {modalPayStatusNode}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* Items Table with Responsive Column Visibility (hidden on standalone 0-item Bhav Cut / Payment vouchers) */}
                {(() => {
                  if ((selectedInvoice.items || []).length === 0) return null;
                  const hasRealTags = (selectedInvoice.items || []).some(
                    (it) => it.tag_no && it.tag_no.trim() !== '' && !/^TAG-\d+-\d+$/i.test(it.tag_no.trim()) && !/^TAG-[A-Z0-9]+-\d+$/i.test(it.tag_no.trim())
                  );
                  const showPrintTagCol = invoiceColumns.show_tag_no && hasRealTags;
                  const hasBadlaWaste = (invoiceColumns.show_badla || invoiceColumns.show_wastage) && (selectedInvoice.items || []).some(
                    (it) => Number(it.badla_percent || 0) !== 0 || Number(it.wastage_percent || 0) !== 0
                  );
                  const printLeadColSpan = 1 + (showPrintTagCol ? 1 : 0) + 1; // # + (Tag) + Desc

                  return (
                    <div className="print-table-wrapper">
                      <table className="print-items-table">
                        <thead>
                          <tr>
                            <th style={{ width: '28px', textAlign: 'center' }}>#</th>
                            {showPrintTagCol && <th>Tag #</th>}
                            <th>Item Description</th>
                            <th className="text-right">Gross (g)</th>
                            {invoiceColumns.show_less_weight && <th className="text-right">Less (g)</th>}
                            {invoiceColumns.show_net_weight && <th className="text-right">Net (g)</th>}
                            {invoiceColumns.show_tunch && <th className="text-right">Tunch %</th>}
                            {invoiceColumns.show_fine_weight && <th className="text-right">Fine Wt</th>}
                            {hasBadlaWaste && <th className="text-right">Badla / Waste %</th>}
                            {!isWholesaleModal && <th className="text-right">Rate (₹/g)</th>}
                            {invoiceColumns.show_making_charge && <th className="text-right">{isWholesaleModal ? 'Labour Rate' : 'Making Rate'}</th>}
                            {!isWholesaleModal && <th className="text-right">Total (₹)</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {(selectedInvoice.items || []).map((it, idx) => {
                            const gross = Number(it.gross_weight || 0);
                            const less = Number(it.less_weight || 0);
                            const net = Number(it.net_weight || Math.max(0, gross - less));
                            const tunch = Number(it.tunch_percent || 0);
                            const pureFine = Number(it.fine_weight || (net * tunch) / 100);
                            const metalRate = Number(it.rate_per_gram ?? it.metal_rate ?? 0);
                            const wastagePercent = Number(it.wastage_percent ?? 0);
                            const badlaPercent = Number(it.badla_percent ?? 0);
                            const badlaWeight = (pureFine * badlaPercent) / 100;
                            const wasteWeight = (net * wastagePercent) / 100;
                            const calculatedAddition = badlaWeight + wasteWeight;
                            const wastageWeight = Number(it.wastage_weight ?? (calculatedAddition !== 0 ? calculatedAddition : 0));
                            const billableFine = Number(it.billable_weight ?? (calculatedAddition !== 0 ? Math.max(0, pureFine + wastageWeight) : pureFine));
                            const makingCharge = Number(it.making_charge ?? it.making_charges ?? 0);
                            const metalValue = Number(it.metal_value ?? (billableFine * metalRate));
                            const itemTotal = Number(it.item_amount ?? it.item_total ?? (metalValue + makingCharge));

                            return (
                              <tr key={it.id || idx}>
                                <td style={{ textAlign: 'center' }} className="font-mono">{idx + 1}</td>
                                {showPrintTagCol && <td className="font-mono text-xs font-semibold whitespace-nowrap">{it.tag_no || '-'}</td>}
                                <td>
                                  <div className="font-semibold leading-tight print-item-desc-main">{it.item_name || 'Jewellery Item'}</div>
                                  {it.metal_name && (
                                    <div className="text-[10px] text-muted print-item-metal-sub">{it.metal_name}</div>
                                  )}
                                  {it.huid && (
                                    <div className="text-[10px] text-muted font-mono print-item-huid-sub">HUID: {it.huid}</div>
                                  )}
                                </td>
                                <td className="text-right font-mono whitespace-nowrap">{formatWeight(gross, 3)}</td>
                                {invoiceColumns.show_less_weight && <td className="text-right font-mono text-muted whitespace-nowrap">{formatWeight(less, 3)}</td>}
                                {invoiceColumns.show_net_weight && <td className="text-right font-mono font-bold whitespace-nowrap">{formatWeight(net, 3)}</td>}
                                {invoiceColumns.show_tunch && <td className="text-right font-mono whitespace-nowrap">{tunch > 0 ? `${tunch.toFixed(2)}%` : '-'}</td>}
                                {invoiceColumns.show_fine_weight && (
                                  <td className="text-right font-mono whitespace-nowrap">
                                    <div className="font-semibold">{billableFine > 0 ? formatFineWeight(billableFine, 4) : '-'}</div>
                                  </td>
                                )}
                                {hasBadlaWaste && (
                                  <td className="text-right font-mono text-xs whitespace-nowrap">
                                    {badlaPercent !== 0 || wastagePercent !== 0 ? (
                                      <div className="font-semibold">
                                        {badlaPercent !== 0 && <div>B: {badlaPercent > 0 ? '+' : ''}{badlaPercent}%</div>}
                                        {wastagePercent !== 0 && <div>W: {wastagePercent > 0 ? '+' : ''}{wastagePercent}%</div>}
                                      </div>
                                    ) : (
                                      <span className="text-muted">-</span>
                                    )}
                                  </td>
                                )}
                                {!isWholesaleModal && (
                                  <td className="text-right font-mono whitespace-nowrap">{formatMetalRate(metalRate)}</td>
                                )}
                                {invoiceColumns.show_making_charge && (
                                  <td className="text-right font-mono font-semibold whitespace-nowrap">
                                    {formatMakingRateLabel({
                                      making_rate: it.making_rate,
                                      making_charge_type: it.making_charge_type,
                                      making_charge: makingCharge,
                                      pieces: it.pieces,
                                    })}
                                  </td>
                                )}
                                {!isWholesaleModal && (
                                  <td className="text-right font-mono font-bold whitespace-nowrap">
                                    {formatCurrency(itemTotal)}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="print-totals-row">
                            <td colSpan={printLeadColSpan} className="text-right font-bold uppercase whitespace-nowrap">
                              Totals ({selectedInvoice.items?.length || 0} item{selectedInvoice.items?.length === 1 ? '' : 's'}):
                            </td>
                            <td className="text-right font-mono font-bold whitespace-nowrap">
                              {formatWeight(
                                (selectedInvoice.items || []).reduce((acc, it) => acc + Number(it.gross_weight || 0), 0),
                                3
                              )}
                            </td>
                            {invoiceColumns.show_less_weight && (
                              <td className="text-right font-mono font-bold text-muted whitespace-nowrap">
                                {formatWeight(
                                  (selectedInvoice.items || []).reduce((acc, it) => acc + Number(it.less_weight || 0), 0),
                                  3
                                )}
                              </td>
                            )}
                            {invoiceColumns.show_net_weight && (
                              <td className="text-right font-mono font-bold text-amber-700 whitespace-nowrap">
                                {formatWeight(
                                  (selectedInvoice.items || []).reduce((acc, it) => acc + Number(it.net_weight || 0), 0),
                                  3
                                )}
                              </td>
                            )}
                            {invoiceColumns.show_tunch && <td></td>}
                            {invoiceColumns.show_fine_weight && (
                              <td className="text-right font-mono font-bold text-muted whitespace-nowrap">
                                <div>
                                  {formatFineWeight(
                                    (selectedInvoice.items || []).reduce((acc, it) => {
                                      const gross = Number(it.gross_weight || 0);
                                      const less = Number(it.less_weight || 0);
                                      const net = Number(it.net_weight || Math.max(0, gross - less));
                                      const tunch = Number(it.tunch_percent || 0);
                                      const pureFine = Number(it.fine_weight || (net * tunch) / 100);
                                      const badlaPercent = Number(it.badla_percent ?? 0);
                                      const wastagePercent = Number(it.wastage_percent ?? 0);
                                      const additionWeight = Number(it.wastage_weight ?? (((pureFine * badlaPercent) / 100) + ((net * wastagePercent) / 100)));
                                      return acc + Number(it.billable_weight ?? (additionWeight !== 0 ? Math.max(0, pureFine + additionWeight) : pureFine));
                                    }, 0),
                                    4
                                  )}
                                </div>
                              </td>
                            )}
                            {hasBadlaWaste && <td></td>}
                            {!isWholesaleModal && <td></td>}
                            {invoiceColumns.show_making_charge && (
                              <td className="text-right font-mono font-bold whitespace-nowrap">
                                {formatCurrency(
                                  (selectedInvoice.items || []).reduce((acc, it) => acc + Number(it.making_charge ?? it.making_charges ?? 0), 0)
                                )}
                              </td>
                            )}
                            {!isWholesaleModal && (
                              <td className="text-right font-mono font-bold text-base text-amber-800 whitespace-nowrap">
                                {formatCurrency(
                                  (selectedInvoice.items || []).reduce((acc, it) => {
                                    const metalRate = Number(it.rate_per_gram ?? it.metal_rate ?? 0);
                                    const makingCharge = Number(it.making_charge ?? it.making_charges ?? 0);
                                    const tunch = Number(it.tunch_percent || 0);
                                    const net = Number(it.net_weight || 0);
                                    const fine = Number(it.fine_weight || (net * tunch) / 100);
                                    const metalValue = Number(it.metal_value ?? (fine * metalRate));
                                    return acc + Number(it.item_amount ?? it.item_total ?? (metalValue + makingCharge));
                                  }, 0)
                                )}
                              </td>
                            )}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  );
                })()}

                {/* Customer Scrap / Old Metal Exchange Table (If any) */}
                {selectedInvoice.exchange && selectedInvoice.exchange.items && selectedInvoice.exchange.items.length > 0 && (() => {
                  const hasRealExchTags = (selectedInvoice.exchange.items || []).some(
                    (exIt: any) => exIt.tag_no && exIt.tag_no.trim() !== '' && !/^EXCH-\d+-\d+$/i.test(exIt.tag_no.trim()) && !/^EXCH-[A-Z0-9]+-\d+$/i.test(exIt.tag_no.trim())
                  );
                  const showPrintExchTagCol = invoiceColumns.show_tag_no && hasRealExchTags;
                  const printExchLeadColSpan = 1 + (showPrintExchTagCol ? 1 : 0) + 1 + 1; // # + (Tag) + Scrap Item + Metal & Purity

                  return (
                    <div className="tax-invoice-exchange-section">
                      <div className="exchange-section-title">
                        <span>Customer Old Scrap / Metal Exchange Return</span>
                        <span className="font-mono text-xs text-muted">
                          Exchange Ref: {selectedInvoice.exchange.exchange_number}
                        </span>
                      </div>
                      <div className="print-table-wrapper">
                        <table className="print-items-table">
                          <thead>
                            <tr>
                              <th style={{ width: '30px', textAlign: 'center' }}>#</th>
                              {showPrintExchTagCol && <th>Tag #</th>}
                              <th>Old Scrap Item</th>
                              <th>Metal</th>
                              <th className="text-right">Gross (g)</th>
                              {invoiceColumns.show_less_weight && <th className="text-right">Less (g)</th>}
                              {invoiceColumns.show_net_weight && <th className="text-right">Net (g)</th>}
                              {invoiceColumns.show_tunch && <th className="text-right">Tunch %</th>}
                              {invoiceColumns.show_fine_weight && <th className="text-right">Fine Wt</th>}
                              {invoiceColumns.show_making_charge && <th className="text-right">Deduct %</th>}
                              {!isWholesaleModal && <th className="text-right">Ex. Rate</th>}
                              {!isWholesaleModal && <th className="text-right">Credit / Jama Value (₹ - जमा)</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {selectedInvoice.exchange.items.map((exIt: any, exIdx: number) => (
                              <tr key={exIt.id || exIdx}>
                                <td style={{ textAlign: 'center' }} className="font-mono">{exIdx + 1}</td>
                                {showPrintExchTagCol && <td className="font-mono text-xs">{exIt.tag_no || '-'}</td>}
                                <td className="font-semibold">{exIt.item_name || 'Customer Scrap'}</td>
                                <td>{exIt.metal_name || 'Gold'}</td>
                                <td className="text-right font-mono">{formatWeight(exIt.gross_weight, 3)}</td>
                                {invoiceColumns.show_less_weight && <td className="text-right font-mono text-muted">{formatWeight(exIt.less_weight, 3)}</td>}
                                {invoiceColumns.show_net_weight && <td className="text-right font-mono font-bold">{formatWeight(exIt.net_weight, 3)}</td>}
                                {invoiceColumns.show_tunch && <td className="text-right font-mono">{Number(exIt.tunch_percent || 0).toFixed(2)}%</td>}
                                {invoiceColumns.show_fine_weight && <td className="text-right font-mono">{formatFineWeight(exIt.fine_weight, 4)}</td>}
                                {invoiceColumns.show_making_charge && <td className="text-right font-mono">{Number(exIt.deduction_percent || 0).toFixed(1)}%</td>}
                                {!isWholesaleModal && (
                                  <td className="text-right font-mono">{formatMetalRate(exIt.exchange_rate)}</td>
                                )}
                                {!isWholesaleModal && (
                                  <td className="text-right font-mono font-bold text-emerald-700">
                                    {formatCurrency(exIt.exchange_value)}
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="print-totals-row">
                              <td colSpan={printExchLeadColSpan} className="text-right font-bold uppercase">Total Old Metal Deducted:</td>
                              <td className="text-right font-mono font-bold">{formatWeight(selectedInvoice.exchange.total_gross_weight, 3)}</td>
                              {invoiceColumns.show_less_weight && <td className="text-right font-mono text-muted">{formatWeight(selectedInvoice.exchange.total_less_weight, 3)}</td>}
                              {invoiceColumns.show_net_weight && <td className="text-right font-mono font-bold">{formatWeight(selectedInvoice.exchange.total_net_weight, 3)}</td>}
                              {invoiceColumns.show_tunch && <td></td>}
                              {invoiceColumns.show_fine_weight && <td className="text-right font-mono font-bold">{formatFineWeight(selectedInvoice.exchange.total_fine_weight, 4)}</td>}
                              {invoiceColumns.show_making_charge && <td></td>}
                              {!isWholesaleModal && <td></td>}
                              {!isWholesaleModal && (
                                <td className="text-right font-mono font-bold text-emerald-700">
                                  − {formatCurrency(selectedInvoice.exchange.total_exchange_value)}
                                </td>
                              )}
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  );
                })()}

                {isKhataSlip ? (
                  <KhataVoucherBottomSection
                    partyType="CUSTOMER"
                    partyName={selectedInvoice.customer_name || 'CASH CUSTOMER'}
                    shopProfile={shopProfile}
                    printSettings={printSettings}
                    isGstBill={isGstModal}
                    isFineToFineMode={isWholesaleModal}
                    billDate={selectedInvoice.invoice_date}
                    createdAt={selectedInvoice.updated_at || selectedInvoice.created_at}
                    goldRateCutWeight={selectedInvoice.gold_rate_cut_weight}
                    goldRateCutRate={selectedInvoice.gold_rate_cut_rate}
                    goldRateCutAmount={selectedInvoice.gold_rate_cut_amount}
                    silverRateCutWeight={selectedInvoice.silver_rate_cut_weight}
                    silverRateCutRate={selectedInvoice.silver_rate_cut_rate}
                    silverRateCutAmount={selectedInvoice.silver_rate_cut_amount}
                    taxableAmount={selectedInvoice.taxable_amount}
                    gstRate={selectedInvoice.gst_rate}
                    gstAmount={selectedInvoice.gst_amount}
                    discountAmount={selectedInvoice.discount_amount}
                    exchangeAmount={selectedInvoice.exchange_amount}
                    saleFineTotal={(selectedInvoice.items || []).reduce((acc, it: any) => {
                      const gross = Number(it.gross_weight || 0);
                      const less = Number(it.less_weight || 0);
                      const net = Number(it.net_weight || Math.max(0, gross - less));
                      const tunch = Number(it.tunch_percent || 0);
                      const pf = Number(it.fine_weight || (net * tunch) / 100);
                      const b = Number(it.badla_percent ?? 0);
                      const w = Number(it.wastage_percent ?? 0);
                      const add = Number(it.wastage_weight ?? (((pf * b) / 100) + ((net * w) / 100)));
                      return acc + Number(it.billable_weight ?? (add !== 0 ? Math.max(0, pf + add) : pf));
                    }, 0)}
                    returnFineTotal={Number(selectedInvoice.exchange?.total_fine_weight || 0)}
                    roundOff={selectedInvoice.round_off}
                    netPayable={Number(selectedInvoice.net_payable ?? selectedInvoice.grand_total ?? 0)}
                    amountPaid={selectedInvoice.amount_paid}
                    isCashRefundFlow={Number(selectedInvoice.net_payable ?? selectedInvoice.grand_total ?? 0) < 0}
                    payments={selectedInvoice.payments}
                    previousBalance={selectedInvoice.previous_balance}
                    closingBalance={selectedInvoice.closing_balance}
                    previousGoldBalance={selectedInvoice.previous_gold_balance}
                    closingGoldBalance={selectedInvoice.closing_gold_balance}
                    previousSilverBalance={selectedInvoice.previous_silver_balance}
                    closingSilverBalance={selectedInvoice.closing_silver_balance}
                    notes={selectedInvoice.notes}
                    leftSignatureLabel="Customer Signature"
                  />
                ) : (
                  <>
                {/* Bottom Split Section: Payment Breakdown, Notes, Signatures & Ledger */}
                <div className="tax-invoice-bottom-grid">
                  {/* Left: Payment Tendered Breakdown & Signatures */}
                  <div className="print-payment-card">
                    <div className="print-card-header">PAYMENT MODES & TENDERED</div>
                    {selectedInvoice.payments && selectedInvoice.payments.length > 0 ? (
                      selectedInvoice.payments.map((p) => {
                        const metalLabel =
                          p.payment_mode === 'GOLD'
                            ? 'Gold Payment'
                            : p.payment_mode === 'SILVER'
                            ? 'Silver Payment'
                            : p.payment_mode === 'BANK'
                            ? 'Bank Transfer'
                            : p.payment_mode;

                        const isMetalPay = p.payment_mode === 'GOLD' || p.payment_mode === 'SILVER';
                        const rawMetalRate = Number(p.metal_rate || 0);
                        const parsedNoteRate =
                          isMetalPay && rawMetalRate <= 0 && p.notes
                            ? Number((p.notes.match(/@\s*₹?\s*([0-9,]+(?:\.[0-9]+)?)\s*\/g/i)?.[1] || '0').replace(/,/g, ''))
                            : 0;
                        const effectiveMetalRate = rawMetalRate > 0 ? rawMetalRate : parsedNoteRate;
                        const effectiveDisplayAmt =
                          isMetalPay && Number(p.amount || 0) === 0 && Number(p.metal_weight || 0) > 0 && effectiveMetalRate > 0
                            ? Math.round(Number(p.metal_weight) * effectiveMetalRate * 100) / 100
                            : Number(p.amount || 0);

                        const detailsParts: string[] = [];
                        if (p.metal_weight) {
                          if (effectiveMetalRate > 0) {
                            detailsParts.push(`${formatWeight(p.metal_weight, 3)}g @ ₹${formatMetalRate(effectiveMetalRate)}/g`);
                          } else {
                            detailsParts.push(`${formatWeight(p.metal_weight, 3)}g Fine`);
                          }
                        }
                        if (p.payer_name && p.payer_name !== selectedInvoice.customer_name) {
                          detailsParts.push(`Paid by: ${p.payer_name}`);
                        }
                        if (p.payer_bank) {
                          detailsParts.push(`from ${p.payer_bank}`);
                        }
                        if (p.received_in) {
                          detailsParts.push(`into ${p.received_in}`);
                        }
                        if (p.reference_number) {
                          detailsParts.push(`Ref: ${p.reference_number}`);
                        }

                        return (
                          <div key={p.id} className="print-payment-row">
                            <span className="font-semibold text-slate-700">
                              {metalLabel}
                              {detailsParts.length > 0 ? ` (${detailsParts.join(' • ')})` : ''}:
                            </span>
                            {(effectiveDisplayAmt > 0 || !isWholesaleModal) ? (
                              <strong className="font-mono text-slate-900">
                                {formatCurrency(effectiveDisplayAmt)}
                              </strong>
                            ) : isMetalPay && p.metal_weight ? (
                              <strong className="font-mono text-slate-900">
                                {formatWeight(p.metal_weight, 3)}g
                              </strong>
                            ) : null}
                          </div>
                        );
                      })
                    ) : Number(selectedInvoice.gold_rate_cut_rate || 0) <= 0 &&
                      Number(selectedInvoice.silver_rate_cut_rate || 0) <= 0 ? (
                      <div className="text-xs text-muted italic py-1">
                        No advance payment recorded (Full balance due on account)
                      </div>
                    ) : null}

                    {Number(selectedInvoice.gold_rate_cut_rate || 0) > 0 &&
                      Math.abs(Number(selectedInvoice.gold_rate_cut_weight || 0)) > 0.0005 && (
                        <div className="print-payment-row">
                          <span className="font-semibold text-amber-800">
                            Gold Bhav Cut ({formatWeight(Math.abs(Number(selectedInvoice.gold_rate_cut_weight || 0)), 3)}g @ ₹
                            {formatMetalRate(selectedInvoice.gold_rate_cut_rate)}/g → Baaki):
                          </span>
                          <strong className="font-mono text-amber-900">
                            {formatCurrency(selectedInvoice.gold_rate_cut_amount)}
                          </strong>
                        </div>
                      )}

                    {Number(selectedInvoice.silver_rate_cut_rate || 0) > 0 &&
                      Math.abs(Number(selectedInvoice.silver_rate_cut_weight || 0)) > 0.0005 && (
                        <div className="print-payment-row">
                          <span className="font-semibold text-slate-700">
                            Silver Bhav Cut ({formatWeight(Math.abs(Number(selectedInvoice.silver_rate_cut_weight || 0)), 3)}g @ ₹
                            {formatMetalRate(selectedInvoice.silver_rate_cut_rate)}/g → Baaki):
                          </span>
                          <strong className="font-mono text-slate-900">
                            {formatCurrency(selectedInvoice.silver_rate_cut_amount)}
                          </strong>
                        </div>
                      )}

                    {selectedInvoice.notes && (
                      <div className="print-notes-box">
                        <strong>Invoice Notes:</strong> {selectedInvoice.notes}
                      </div>
                    )}

                    {/* Party Khata Summary (Old Due + New Bill = Total - Paid = New Balance with Date) */}
                    {activePrintProfile.show_party_khata_summary && (() => {
                      const invItems = selectedInvoice.items || [];
                      const exItems = selectedInvoice.exchange?.items || [];
                      const isGoldName = (n?: string) => {
                        const u = (n || '').toUpperCase();
                        return !u.includes('SILVER') && !u.includes('DIAMOND') && !u.includes('PLATINUM');
                      };
                      const gSaleF = invItems
                        .filter((it: any) => isGoldName(it.metal_name))
                        .reduce((s: number, it: any) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
                      const sSaleF = invItems
                        .filter((it: any) => (it.metal_name || '').toUpperCase().includes('SILVER'))
                        .reduce((s: number, it: any) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
                      const gExAll = exItems
                        .filter((ex: any) => isGoldName(ex.metal_name))
                        .reduce((s: number, ex: any) => s + Number(ex.fine_weight || 0), 0);
                      const sExAll = exItems
                        .filter((ex: any) => (ex.metal_name || '').toUpperCase().includes('SILVER'))
                        .reduce((s: number, ex: any) => s + Number(ex.fine_weight || 0), 0);
                      const gCutRaw = Number(selectedInvoice.gold_rate_cut_rate || 0) > 0 ? Number(selectedInvoice.gold_rate_cut_weight || 0) : 0;
                      const sCutRaw = Number(selectedInvoice.silver_rate_cut_rate || 0) > 0 ? Number(selectedInvoice.silver_rate_cut_weight || 0) : 0;

                      const goldEx = isWholesaleModal ? gExAll : 0;
                      const silverEx = isWholesaleModal ? sExAll : 0;
                      const goldCutSettled = isWholesaleModal
                        ? gCutRaw
                        : (Number(selectedInvoice.gold_rate_cut_rate || 0) > 0 ? gCutRaw - (gSaleF - gExAll) : 0);
                      const silverCutSettled = isWholesaleModal
                        ? sCutRaw
                        : (Number(selectedInvoice.silver_rate_cut_rate || 0) > 0 ? sCutRaw - (sSaleF - sExAll) : 0);
                      const goldPay = (selectedInvoice.payments || [])
                        .filter((p) => p.payment_mode === 'GOLD' && (isWholesaleModal || Number(p.amount || 0) === 0))
                        .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
                      const silverPay = (selectedInvoice.payments || [])
                        .filter((p) => p.payment_mode === 'SILVER' && (isWholesaleModal || Number(p.amount || 0) === 0))
                        .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
                      return (
                        <PartyKhataSummaryBox
                          partyType="CUSTOMER"
                          billDate={selectedInvoice.invoice_date}
                          previousBalance={selectedInvoice.previous_balance}
                          closingBalance={selectedInvoice.closing_balance}
                          cashPaid={selectedInvoice.amount_paid}
                          isCashRefundFlow={Number(selectedInvoice.net_payable ?? selectedInvoice.grand_total ?? 0) < 0}
                          previousGoldBalance={selectedInvoice.previous_gold_balance}
                          closingGoldBalance={selectedInvoice.closing_gold_balance}
                          goldPaidOrExch={goldEx + goldPay + goldCutSettled}
                          previousSilverBalance={selectedInvoice.previous_silver_balance}
                          closingSilverBalance={selectedInvoice.closing_silver_balance}
                          silverPaidOrExch={silverEx + silverPay + silverCutSettled}
                        />
                      );
                    })()}

                    {/* Signature Boxes */}
                    <div className="tax-invoice-sign-grid">
                      <div className="sign-box">
                        <span>Customer Signature</span>
                      </div>
                      <div className="sign-box">
                        {activePrintProfile.show_shop_name ? (
                          <>
                            <span>For {shopProfile?.name || 'JEWEL SUITE STORE'}</span>
                            <span className="text-[10px] text-muted">(Authorized Signatory)</span>
                          </>
                        ) : (
                          <span>Authorized Signatory</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Calculation Ledger */}
                  {isWholesaleModal ? (
                    <div className="print-ledger-box wholesale-ledger">
                      <div className="ledger-row font-bold text-slate-800 border-b pb-1 mb-1">
                        <span>WHOLESALE FINE-TO-FINE SETTLEMENT</span>
                      </div>
                      {Math.abs(Number(selectedInvoice.previous_gold_balance || 0) + Number(selectedInvoice.previous_silver_balance || 0)) > 0.0005 && (
                        <div className="ledger-row text-amber-900">
                          <span>Old Metal Khata (Pichla):</span>
                          <strong className="font-mono font-bold">
                            {Number(selectedInvoice.previous_gold_balance || 0) + Number(selectedInvoice.previous_silver_balance || 0) > 0 ? '+' : '−'}
                            {formatFineWeight(
                              Math.abs(
                                Number(selectedInvoice.previous_gold_balance || 0) +
                                  Number(selectedInvoice.previous_silver_balance || 0)
                              ),
                              3
                            )}g
                          </strong>
                        </div>
                      )}
                      {(() => {
                        const saleFineSubtotal = (selectedInvoice.items || []).reduce((acc, it) => {
                          const gross = Number(it.gross_weight || 0);
                          const less = Number(it.less_weight || 0);
                          const net = Number(it.net_weight || Math.max(0, gross - less));
                          const tunch = Number(it.tunch_percent || 0);
                          const pureFine = Number(it.fine_weight || (net * tunch) / 100);
                          const badlaPercent = Number(it.badla_percent ?? 0);
                          const wastagePercent = Number(it.wastage_percent ?? 0);
                          const additionWeight = Number(it.wastage_weight ?? (((pureFine * badlaPercent) / 100) + ((net * wastagePercent) / 100)));
                          return acc + Number(it.billable_weight ?? (additionWeight !== 0 ? Math.max(0, pureFine + additionWeight) : pureFine));
                        }, 0);
                        const exchFineSubtotal = Number(selectedInvoice.exchange?.total_fine_weight || 0);
                        const netBillFineSubtotal = saleFineSubtotal - exchFineSubtotal;
                        return (
                          <>
                            {(selectedInvoice.items || []).length > 0 && (
                              <div className="ledger-row highlight">
                                <span>{exchFineSubtotal > 0 ? 'Sale Fine Wt:' : 'Total Billable Fine Wt:'}</span>
                                <strong className="font-mono font-bold text-amber-800">
                                  {formatFineWeight(saleFineSubtotal, 3)}g
                                </strong>
                              </div>
                            )}

                            {exchFineSubtotal > 0 && (
                              <>
                                <div className="ledger-row text-rose-600">
                                  <span>Less Old Metal Return / Exchange:</span>
                                  <span className="font-mono font-bold">
                                    −{formatFineWeight(exchFineSubtotal, 3)}g
                                  </span>
                                </div>
                                <div className="ledger-row highlight">
                                  <span>
                                    {netBillFineSubtotal >= -0.0005
                                      ? 'Total Billable Fine Wt (Net):'
                                      : 'Excess Return Fine (Jama):'}
                                  </span>
                                  <strong className="font-mono font-bold text-amber-900">
                                    {formatFineWeight(Math.abs(netBillFineSubtotal), 3)}g
                                  </strong>
                                </div>
                              </>
                            )}
                          </>
                        );
                      })()}

                      {selectedInvoice.payments && selectedInvoice.payments.some((p) => p.payment_mode === 'GOLD' || p.payment_mode === 'SILVER') && (
                        <div className="ledger-row text-emerald-700">
                          <span>Fine Metal Received (Payment):</span>
                          <span className="font-mono font-bold">
                            −{formatFineWeight(
                              selectedInvoice.payments
                                .filter((p) => p.payment_mode === 'GOLD' || p.payment_mode === 'SILVER')
                                .reduce((acc, p) => acc + Number(p.metal_weight || 0), 0),
                              4
                            )}g
                          </span>
                        </div>
                      )}

                      {/* Net Balance Fine */}
                      {(() => {
                        const totalBillableFine = (selectedInvoice.items || []).reduce((acc, it) => {
                          const gross = Number(it.gross_weight || 0);
                          const less = Number(it.less_weight || 0);
                          const net = Number(it.net_weight || Math.max(0, gross - less));
                          const tunch = Number(it.tunch_percent || 0);
                          const pureFine = Number(it.fine_weight || (net * tunch) / 100);
                          const badlaPercent = Number(it.badla_percent ?? 0);
                          const wastagePercent = Number(it.wastage_percent ?? 0);
                          const additionWeight = Number(it.wastage_weight ?? (((pureFine * badlaPercent) / 100) + ((net * wastagePercent) / 100)));
                          return acc + Number(it.billable_weight ?? (additionWeight !== 0 ? Math.max(0, pureFine + additionWeight) : pureFine));
                        }, 0);
                        const exchFine = Number(selectedInvoice.exchange?.total_fine_weight || 0);
                        const paidFine = (selectedInvoice.payments || [])
                          .filter((p) => p.payment_mode === 'GOLD' || p.payment_mode === 'SILVER')
                          .reduce((acc, p) => acc + Number(p.metal_weight || 0), 0);
                        const goldCutWt = Number(selectedInvoice.gold_rate_cut_weight || 0);
                        const goldCutRate = Number(selectedInvoice.gold_rate_cut_rate || 0);
                        const goldCutAmt = Number(selectedInvoice.gold_rate_cut_amount || 0);
                        const silverCutWt = Number(selectedInvoice.silver_rate_cut_weight || 0);
                        const silverCutRate = Number(selectedInvoice.silver_rate_cut_rate || 0);
                        const silverCutAmt = Number(selectedInvoice.silver_rate_cut_amount || 0);
                        const totalCutFine = (goldCutRate > 0 ? goldCutWt : 0) + (silverCutRate > 0 ? silverCutWt : 0);
                        const priorFineForModal =
                          Number(selectedInvoice.previous_gold_balance || 0) +
                          Number(selectedInvoice.previous_silver_balance || 0);
                        const balFine = priorFineForModal + totalBillableFine - exchFine - paidFine - totalCutFine;
                        const isSettled = Math.abs(balFine) <= 0.0005;
                        return (
                          <>
                            {goldCutRate > 0 && Math.abs(goldCutWt) > 0.0005 && (
                              <div className="ledger-row text-amber-800 font-semibold">
                                <span>
                                  Gold Bhav Cut ({goldCutWt > 0 ? '−' : '+'}
                                  {formatFineWeight(Math.abs(goldCutWt), 4)}g @ ₹{formatMetalRate(goldCutRate)}/g):
                                </span>
                                <strong className="font-mono text-right whitespace-nowrap">
                                  {formatCurrency(goldCutAmt)}
                                </strong>
                              </div>
                            )}
                            {silverCutRate > 0 && Math.abs(silverCutWt) > 0.0005 && (
                              <div className="ledger-row text-slate-700 font-semibold">
                                <span>
                                  Silver Bhav Cut ({silverCutWt > 0 ? '−' : '+'}
                                  {formatFineWeight(Math.abs(silverCutWt), 4)}g @ ₹{formatMetalRate(silverCutRate)}/g):
                                </span>
                                <strong className="font-mono text-right whitespace-nowrap">
                                  {formatCurrency(silverCutAmt)}
                                </strong>
                              </div>
                            )}
                            <div className={`ledger-row balance ${isSettled ? 'text-emerald-700' : 'text-amber-800'}`}>
                              <span>{isSettled ? 'Fine Balance:' : balFine > 0 ? 'Remaining Fine Balance Due:' : 'Shop Owes Fine:'}</span>
                              <strong className="font-mono text-base">
                                {isSettled ? '0.000g (SETTLED)' : `${formatFineWeight(Math.abs(balFine), 4)}g`}
                              </strong>
                            </div>
                          </>
                        );
                      })()}

                      {(() => {
                        const totalLabour = (selectedInvoice.items || []).reduce((acc, it) => acc + Number(it.making_charge || it.making_charges || 0), 0);
                        const netCurrencyPayable = Number(selectedInvoice.net_payable ?? selectedInvoice.grand_total ?? 0);
                        const cashBankReceived = Number(selectedInvoice.amount_paid || 0);
                        const remCurrencyDue = Math.max(0, netCurrencyPayable - cashBankReceived);
                        const advanceJama = Math.max(0, cashBankReceived - netCurrencyPayable);
                        const hasBhavCut =
                          (Number(selectedInvoice.gold_rate_cut_rate || 0) > 0 && Math.abs(Number(selectedInvoice.gold_rate_cut_weight || 0)) > 0.0005) ||
                          (Number(selectedInvoice.silver_rate_cut_rate || 0) > 0 && Math.abs(Number(selectedInvoice.silver_rate_cut_weight || 0)) > 0.0005);
                        if (totalLabour <= 0 && Math.abs(netCurrencyPayable) <= 0.005 && cashBankReceived <= 0) return null;
                        return (
                          <div className="mt-2 pt-2 border-t border-dashed">
                            {totalLabour > 0 && (
                              <div className="ledger-row text-xs">
                                <span>Total Labour / Making:</span>
                                <strong className="font-mono">{formatCurrency(totalLabour)}</strong>
                              </div>
                            )}
                            {Math.abs(netCurrencyPayable) > 0.005 && (
                              <div className="ledger-row grand-total text-xs">
                                <span>
                                  {netCurrencyPayable < 0
                                    ? 'Net Payable to Customer:'
                                    : hasBhavCut && totalLabour > 0
                                      ? 'Net Amount Payable (Bhav Cut + Labour):'
                                      : hasBhavCut
                                        ? 'Net Amount Payable (Bhav Cut):'
                                        : 'Net Amount Payable:'}
                                </span>
                                <strong className="font-mono">{formatCurrency(netCurrencyPayable)}</strong>
                              </div>
                            )}
                            {cashBankReceived > 0 && (
                              <div className="ledger-row highlight text-emerald-700 text-xs">
                                <span>Cash / Bank Received:</span>
                                <strong className="font-mono">{formatCurrency(cashBankReceived)}</strong>
                              </div>
                            )}
                            {remCurrencyDue > 0.005 && (
                              <div className="ledger-row text-xs text-rose-700 font-bold">
                                <span>Balance Remaining (Customer Baaki):</span>
                                <span className="font-mono">{formatCurrency(remCurrencyDue)}</span>
                              </div>
                            )}
                            {advanceJama > 0.005 && (
                              <div className="ledger-row text-xs text-emerald-700 font-bold">
                                <span>Customer Advance / Jama (जमा):</span>
                                <span className="font-mono">{formatCurrency(advanceJama)}</span>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="print-ledger-box">
                      {/* NET METAL SETTLEMENT & VALUE TALLY */}
                      {(() => {
                        const goldItems = (selectedInvoice.items || []).filter((it: any) =>
                          (it.metal_name || '').toUpperCase().includes('GOLD')
                        );
                        const silverItems = (selectedInvoice.items || []).filter((it: any) =>
                          (it.metal_name || '').toUpperCase().includes('SILVER')
                        );
                        const exchItems = selectedInvoice.exchange?.items || [];
                        const exchGold = exchItems.filter((ex: any) =>
                          (ex.metal_name || '').toUpperCase().includes('GOLD')
                        );
                        const exchSilver = exchItems.filter((ex: any) =>
                          (ex.metal_name || '').toUpperCase().includes('SILVER')
                        );

                        const hasGold = goldItems.length > 0 || exchGold.length > 0 || Number(selectedInvoice.gold_rate_cut_rate || 0) > 0;
                        const hasSilver = silverItems.length > 0 || exchSilver.length > 0 || Number(selectedInvoice.silver_rate_cut_rate || 0) > 0;
                        if (!hasGold && !hasSilver) return null;

                        const calcFine = (arr: any[]) =>
                          arr.reduce((acc, it) => {
                            const net = Number(it.net_weight || (Number(it.gross_weight || 0) - Number(it.less_weight || 0)));
                            const tunch = Number(it.tunch_percent || 0);
                            const pf = Number(it.fine_weight || (net * tunch) / 100);
                            const totalAdd = Number(it.badla_percent || 0) + Number(it.wastage_percent || 0);
                            const waste = Number(it.wastage_weight ?? ((pf * totalAdd) / 100));
                            return acc + Number(it.billable_weight ?? (totalAdd !== 0 ? pf + waste : pf));
                          }, 0);

                        const goldSaleF = calcFine(goldItems);
                        const goldRetF = calcFine(exchGold);
                        const goldBalF = goldSaleF - goldRetF;

                        const goldSaleA = goldItems.reduce((acc: number, it: any) => acc + Number(it.item_amount ?? it.item_total ?? 0), 0);
                        const goldRetA = exchGold.reduce((acc: number, ex: any) => acc + Number(ex.exchange_value ?? 0), 0);
                        const goldBalA = goldSaleA - goldRetA;
                        const goldSaleMetalA = goldItems.reduce((acc: number, it: any) => {
                          const r = Number(it.rate_per_gram ?? it.metal_rate ?? 0);
                          const bw = Number(it.billable_weight ?? it.fine_weight ?? 0);
                          return acc + Number(it.metal_value ?? (bw * r));
                        }, 0);
                        const savedGoldCutRate = Number(selectedInvoice.gold_rate_cut_rate || 0);
                        const savedGoldCutWt = Number(selectedInvoice.gold_rate_cut_weight || 0);
                        const savedGoldCutAmt = Number(selectedInvoice.gold_rate_cut_amount || 0);
                        const goldDiffMetalA = savedGoldCutRate > 0 ? savedGoldCutAmt : (goldSaleMetalA - goldRetA);
                        const goldDiffRate = savedGoldCutRate > 0 ? savedGoldCutRate : (Math.abs(goldBalF) > 0.0005 ? Math.abs(goldDiffMetalA / goldBalF) : 0);
                        const goldCutDispWt = savedGoldCutRate > 0 && Math.abs(savedGoldCutWt) > 0.0005 ? savedGoldCutWt : goldBalF;

                        const silverSaleF = calcFine(silverItems);
                        const silverRetF = calcFine(exchSilver);
                        const silverBalF = silverSaleF - silverRetF;

                        const silverSaleA = silverItems.reduce((acc: number, it: any) => acc + Number(it.item_amount ?? it.item_total ?? 0), 0);
                        const silverRetA = exchSilver.reduce((acc: number, ex: any) => acc + Number(ex.exchange_value ?? 0), 0);
                        const silverBalA = silverSaleA - silverRetA;
                        const silverSaleMetalA = silverItems.reduce((acc: number, it: any) => {
                          const r = Number(it.rate_per_gram ?? it.metal_rate ?? 0);
                          const bw = Number(it.billable_weight ?? it.fine_weight ?? 0);
                          return acc + Number(it.metal_value ?? (bw * r));
                        }, 0);
                        const savedSilverCutRate = Number(selectedInvoice.silver_rate_cut_rate || 0);
                        const savedSilverCutWt = Number(selectedInvoice.silver_rate_cut_weight || 0);
                        const savedSilverCutAmt = Number(selectedInvoice.silver_rate_cut_amount || 0);
                        const silverDiffMetalA = savedSilverCutRate > 0 ? savedSilverCutAmt : (silverSaleMetalA - silverRetA);
                        const silverDiffRate = savedSilverCutRate > 0 ? savedSilverCutRate : (Math.abs(silverBalF) > 0.0005 ? Math.abs(silverDiffMetalA / silverBalF) : 0);
                        const silverCutDispWt = savedSilverCutRate > 0 && Math.abs(savedSilverCutWt) > 0.0005 ? savedSilverCutWt : silverBalF;

                        return (
                          <div className="print-metal-tally-box mb-2" style={{ padding: '6px 8px', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#fffbeb' }}>
                            <div className="font-bold text-[10px] uppercase tracking-wider text-slate-700 pb-0.5 border-b mb-1">
                              Net Metal Difference & Rate Cut (भाव कटौती)
                            </div>
                            {hasGold && (
                              <div className="text-2xs font-mono leading-tight py-0.5">
                                {(goldItems.length > 0 || exchGold.length > 0) && (
                                  <>
                                    <strong>🟡 Gold Fine Diff:</strong> {formatFineWeight(goldSaleF, 4)}g − {formatFineWeight(goldRetF, 4)}g = <strong>{formatFineWeight(goldBalF, 4)}g</strong>
                                  </>
                                )}
                                {(savedGoldCutRate > 0 || goldRetF > 0) && Math.abs(goldCutDispWt) > 0.0005 && goldDiffRate > 0 ? (
                                  <>
                                    {(goldItems.length > 0 || exchGold.length > 0) && <br />}
                                    <span className="text-amber-900 font-semibold">
                                      {goldItems.length > 0 || exchGold.length > 0 ? '↳ Rate Cut on Diff:' : '🟡 Gold Bhav Cut (Khata):'}{' '}
                                      {formatFineWeight(goldCutDispWt, 3)}g @ ₹{formatMetalRate(goldDiffRate)}/g = <strong>{formatCurrency(goldDiffMetalA)}</strong>
                                    </span>
                                  </>
                                ) : (goldItems.length > 0 || exchGold.length > 0) ? (
                                  <>
                                    <br />
                                    <span className="text-muted">↳ Gold Amt: {formatCurrency(goldSaleA)} − {formatCurrency(goldRetA)} = <strong>{formatCurrency(goldBalA)}</strong></span>
                                  </>
                                ) : null}
                              </div>
                            )}
                            {hasSilver && (
                              <div className="text-2xs font-mono leading-tight py-0.5 mt-1 border-t border-dashed">
                                {(silverItems.length > 0 || exchSilver.length > 0) && (
                                  <>
                                    <strong>⚪ Silver Fine Diff:</strong> {formatFineWeight(silverSaleF, 4)}g − {formatFineWeight(silverRetF, 4)}g = <strong>{formatFineWeight(silverBalF, 4)}g</strong>
                                  </>
                                )}
                                {(savedSilverCutRate > 0 || silverRetF > 0) && Math.abs(silverCutDispWt) > 0.0005 && silverDiffRate > 0 ? (
                                  <>
                                    {(silverItems.length > 0 || exchSilver.length > 0) && <br />}
                                    <span className="text-slate-700 font-semibold">
                                      {silverItems.length > 0 || exchSilver.length > 0 ? '↳ Rate Cut on Diff:' : '⚪ Silver Bhav Cut (Khata):'}{' '}
                                      {formatFineWeight(silverCutDispWt, 3)}g @ ₹{formatMetalRate(silverDiffRate)}/g = <strong>{formatCurrency(silverDiffMetalA)}</strong>
                                    </span>
                                  </>
                                ) : (silverItems.length > 0 || exchSilver.length > 0) ? (
                                  <>
                                    <br />
                                    <span className="text-muted">↳ Silver Amt: {formatCurrency(silverSaleA)} − {formatCurrency(silverRetA)} = <strong>{formatCurrency(silverBalA)}</strong></span>
                                  </>
                                ) : null}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      <div className="ledger-row">
                        <span>Taxable Amount (Metal + Labour):</span>
                        <strong className="font-mono">{formatCurrency(selectedInvoice.taxable_amount)}</strong>
                      </div>

                      {Number(selectedInvoice.discount_amount || 0) > 0 && (
                        <div className="ledger-row text-rose-600">
                          <span>Discount Applied:</span>
                          <span className="font-mono">−{formatCurrency(selectedInvoice.discount_amount)}</span>
                        </div>
                      )}

                      {Number(selectedInvoice.gst_amount || 0) > 0 && (
                        <>
                          <div className="ledger-row text-xs text-muted">
                            <span>CGST ({((selectedInvoice.gst_rate || 3) / 2).toFixed(1)}%):</span>
                            <span className="font-mono">
                              {formatCurrency(Number(selectedInvoice.gst_amount || 0) / 2)}
                            </span>
                          </div>
                          <div className="ledger-row text-xs text-muted">
                            <span>SGST ({((selectedInvoice.gst_rate || 3) / 2).toFixed(1)}%):</span>
                            <span className="font-mono">
                              {formatCurrency(Number(selectedInvoice.gst_amount || 0) / 2)}
                            </span>
                          </div>
                        </>
                      )}

                      {Number(selectedInvoice.exchange_amount || 0) > 0 && (
                        <div className="ledger-row highlight text-emerald-700">
                          <span>Old Metal Exchange Deduction:</span>
                          <span className="font-mono">−{formatCurrency(selectedInvoice.exchange_amount)}</span>
                        </div>
                      )}

                      {Math.abs(Number(selectedInvoice.rate_cut_adjustment || 0)) > 0.005 && (
                        <div className="ledger-row highlight text-amber-800">
                          <span>
                            Rate-Cut Diff Adjustment
                            {Number(selectedInvoice.gold_rate_cut_rate || 0) > 0
                              ? ` (${formatFineWeight(selectedInvoice.gold_rate_cut_weight || 0, 3)}g @ ₹${formatMetalRate(selectedInvoice.gold_rate_cut_rate)}/g)`
                              : Number(selectedInvoice.silver_rate_cut_rate || 0) > 0
                              ? ` (${formatFineWeight(selectedInvoice.silver_rate_cut_weight || 0, 3)}g @ ₹${formatMetalRate(selectedInvoice.silver_rate_cut_rate)}/g)`
                              : ''}:
                          </span>
                          <span className="font-mono font-semibold">
                            {Number(selectedInvoice.rate_cut_adjustment || 0) > 0 ? '+' : ''}
                            {formatCurrency(selectedInvoice.rate_cut_adjustment)}
                          </span>
                        </div>
                      )}

                      {Number(selectedInvoice.round_off || 0) !== 0 && (
                        <div className="ledger-row text-xs text-muted">
                          <span>Round Off:</span>
                          <span className="font-mono">{formatCurrency(selectedInvoice.round_off)}</span>
                        </div>
                      )}

                      {(() => {
                        const netPay = Number(selectedInvoice.net_payable ?? selectedInvoice.grand_total ?? 0);
                        const amtPaid = Number(selectedInvoice.amount_paid || 0);
                        const isRefund = netPay < 0;
                        const remRefund = isRefund ? Math.max(0, Math.abs(netPay) - amtPaid) : 0;
                        const remDue = !isRefund ? Number(selectedInvoice.balance_amount || 0) : 0;
                        return (
                          <>
                            <div className="ledger-row grand-total">
                              <span>{isRefund ? 'Net Payable TO Customer (Excess Exchange):' : 'Net Amount Payable:'}</span>
                              <span className="font-mono">{formatCurrency(netPay)}</span>
                            </div>

                            <div className="ledger-row highlight text-emerald-700">
                              <span>{isRefund ? 'Refund Paid to Customer:' : 'Total Amount Received:'}</span>
                              <span className="font-mono">{formatCurrency(amtPaid)}</span>
                            </div>

                            <div className="ledger-row balance">
                              <span>{isRefund ? 'Remaining Refund Payable to Customer:' : 'Balance Remaining:'}</span>
                              <span
                                className={`font-mono ${
                                  (isRefund ? remRefund : remDue) > 0 ? 'text-rose-700 font-bold' : 'text-emerald-700'
                                }`}
                              >
                                {isRefund
                                  ? remRefund > 0
                                    ? `${formatCurrency(remRefund)} (SHOP OWES / JAMA)`
                                    : '₹0.00 (REFUNDED)'
                                  : remDue > 0
                                    ? formatCurrency(remDue)
                                    : '₹0.00 (PAID)'}
                              </span>
                            </div>

                            {!isRefund && amtPaid > netPay && (
                              <div className="ledger-row text-xs text-emerald-600 font-semibold pt-1 border-t">
                                <span>{netPay <= 0 ? 'Customer Advance / Jama (जमा):' : 'Excess Received / Advance (Jama):'}</span>
                                <span className="font-mono">{formatCurrency(amtPaid - netPay)}</span>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* Dynamic Footer Note & Terms from Print Settings */}
                <BillPrintFooter printSettings={printSettings} isGstBill={isGstModal} />
                  </>
                )}
              </div>
              );
              })}
            </div>
          </div>
        );
      })()}

    </div>
  );
};

export default InvoicesPage;

