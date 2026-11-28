-- 020_add_exempt_invoice_sequence.sql
-- Separate sequential document numbering for Non-GST / Exempted Sales Bills (BILL-YYYY-000001)
-- keeps GST Tax Invoices (INV-YYYY-000001) strictly continuous and independent.

INSERT OR IGNORE INTO document_sequences (
  doc_type,
  prefix,
  starting_number,
  current_value,
  padding,
  financial_year_reset,
  financial_year
)
VALUES (
  'INVOICE_EXEMPT',
  'BILL',
  1,
  0,
  6,
  1,
  '2026-27'
);
