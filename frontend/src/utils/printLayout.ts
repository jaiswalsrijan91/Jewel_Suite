import { BillFormat, BillPrintProfile, PageSize, PrintSettings } from '../services/settings';

export const DEFAULT_GST_PRINT_PROFILE: BillPrintProfile = {
  show_logo: true,
  show_shop_name: true,
  show_address: true,
  show_phone: true,
  show_gstin: true,
  show_pan: true,
  show_customer_name: true,
  show_customer_phone: true,
  show_customer_address: true,
  show_place_of_supply: true,
  show_party_khata_summary: true,
  show_footer_terms: true,
};

export const DEFAULT_NON_GST_PRINT_PROFILE: BillPrintProfile = {
  show_logo: false,
  show_shop_name: true,
  show_address: false,
  show_phone: true,
  show_gstin: false,
  show_pan: false,
  show_customer_name: true,
  show_customer_phone: true,
  show_customer_address: true,
  show_place_of_supply: false,
  show_party_khata_summary: true,
  show_footer_terms: true,
};

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  show_logo: true,
  show_shop_name: true,
  show_address: true,
  show_phone: true,
  show_gstin: true,
  show_pan: true,
  show_header_on_gst: true,
  show_header_on_non_gst: true,
  gst_profile: { ...DEFAULT_GST_PRINT_PROFILE },
  non_gst_profile: { ...DEFAULT_NON_GST_PRINT_PROFILE },
  invoice_footer:
    'Subject to local jurisdiction. Goods once sold will not be taken back without original bill.',
  terms_and_conditions:
    '1. All jewellery tested for gold purity.\n2. Making charges are non-refundable.\n3. Return / Exchange within 7 days with original invoice.',
  customer_copy: true,
  shop_copy: true,
  page_size: 'A4',
  bill_format: 'STANDARD',
};

export function normalizePrintSettings(raw?: Partial<PrintSettings> | null): PrintSettings {
  if (!raw) {
    return {
      ...DEFAULT_PRINT_SETTINGS,
      gst_profile: { ...DEFAULT_GST_PRINT_PROFILE },
      non_gst_profile: { ...DEFAULT_NON_GST_PRINT_PROFILE },
    };
  }
  const normalizedFormat: BillFormat =
    raw.bill_format === 'COMPACT'
      ? 'COMPACT'
      : raw.bill_format === 'KHATA_SLIP'
        ? 'KHATA_SLIP'
        : 'STANDARD';
  return {
    ...DEFAULT_PRINT_SETTINGS,
    ...raw,
    bill_format: normalizedFormat,
    gst_profile: {
      ...DEFAULT_GST_PRINT_PROFILE,
      ...(raw.gst_profile || {}),
    },
    non_gst_profile: {
      ...DEFAULT_NON_GST_PRINT_PROFILE,
      ...(raw.non_gst_profile || {}),
    },
  };
}

/**
 * Returns the active BillPrintProfile (GST vs Non-GST) for a given bill.
 */
export function getActiveBillPrintProfile(
  settings: PrintSettings | null | undefined,
  isGstBill: boolean
): BillPrintProfile {
  const s = normalizePrintSettings(settings);
  return isGstBill ? s.gst_profile! : s.non_gst_profile!;
}

export interface PrintCopyDescriptor {
  key: string;
  label: string;
}

/**
 * Returns the list of copies to print based on PrintSettings.
 * First item is shown on screen & printed first; any second item is print-only with a page break.
 */
export function getPrintCopies(settings?: PrintSettings | null): PrintCopyDescriptor[] {
  const s = normalizePrintSettings(settings);
  const copies: PrintCopyDescriptor[] = [];
  if (s.customer_copy) {
    copies.push({ key: 'customer', label: 'CUSTOMER COPY' });
  }
  if (s.shop_copy) {
    copies.push({ key: 'shop', label: 'SHOP COPY' });
  }
  if (copies.length === 0) {
    copies.push({ key: 'single', label: '' });
  }
  return copies;
}

/**
 * Determines whether the Shop Header block has at least one visible field enabled for this bill type.
 */
export function shouldShowShopHeader(
  settings: PrintSettings | null | undefined,
  isGstBill: boolean
): boolean {
  const p = getActiveBillPrintProfile(settings, isGstBill);
  return Boolean(
    p.show_logo ||
      p.show_shop_name ||
      p.show_address ||
      p.show_phone ||
      p.show_gstin ||
      p.show_pan
  );
}

/**
 * Determines whether the Customer/Party metadata card has at least one field enabled for this bill type.
 */
export function shouldShowCustomerSection(
  settings: PrintSettings | null | undefined,
  isGstBill: boolean
): boolean {
  const p = getActiveBillPrintProfile(settings, isGstBill);
  return Boolean(
    p.show_customer_name ||
      p.show_customer_phone ||
      p.show_customer_address ||
      p.show_place_of_supply
  );
}

/**
 * Injects dynamic @page size rule matching the configured Paper Size (A4 / A5 / THERMAL 80mm),
 * stages printable bill sheets directly under <body> so Chromium never clips Page 2 (Shop Copy)
 * due to #root overflow:hidden or modal display:flex, and invokes native window.print().
 */
export function triggerConfiguredPrint(pageSize: PageSize = 'A4'): void {
  const styleId = 'jewel-dynamic-print-page-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }

  let pageRule = '@page { size: A4 portrait; margin: 6mm 6mm; }';
  if (pageSize === 'A5') {
    pageRule = '@page { size: A5 portrait; margin: 4mm 4mm; }';
  } else if (pageSize === 'THERMAL') {
    pageRule = '@page { size: 80mm auto; margin: 2mm 2mm; }';
  }

  styleEl.textContent = `@media print { ${pageRule} }`;
  document.body.dataset.printSize = pageSize;

  // Stage printable sheets cleanly at top-level <body> so page-break-before: always works 100% reliably
  const existingRoot = document.getElementById('jewel-print-root');
  if (existingRoot) existingRoot.remove();

  const sheetNodes = Array.from(
    document.querySelectorAll(
      '.print-modal-backdrop .printable-tax-invoice, .print-modal-backdrop .printable-quotation-slip, .modal-backdrop .invoice-print-container'
    )
  );

  let printRoot: HTMLDivElement | null = null;
  if (sheetNodes.length > 0) {
    printRoot = document.createElement('div');
    printRoot.id = 'jewel-print-root';
    sheetNodes.forEach((node) => {
      printRoot!.appendChild(node.cloneNode(true));
    });
    document.body.appendChild(printRoot);
    document.body.classList.add('jewel-clean-print-mode');
  }

  const cleanup = () => {
    document.body.classList.remove('jewel-clean-print-mode');
    const root = document.getElementById('jewel-print-root');
    if (root) root.remove();
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  window.print();
}

export function getPageSizeBadgeLabel(pageSize: PageSize = 'A4'): string {
  if (pageSize === 'A5') return 'A5 Half-Page';
  if (pageSize === 'THERMAL') return '80mm Thermal';
  return 'A4 Laser';
}
