-- Migration 018: Store independent Metal Difference Rate-Cut (Bhaav-Cut) columns on sales_invoices
-- Allows Sale Rate, Exchange Rate, and Diff Rate-Cut Rate to remain 3 independent rates on the bill & ledger.

ALTER TABLE sales_invoices ADD COLUMN gold_rate_cut_weight REAL DEFAULT 0;
ALTER TABLE sales_invoices ADD COLUMN gold_rate_cut_rate REAL DEFAULT 0;
ALTER TABLE sales_invoices ADD COLUMN gold_rate_cut_amount REAL DEFAULT 0;
ALTER TABLE sales_invoices ADD COLUMN silver_rate_cut_weight REAL DEFAULT 0;
ALTER TABLE sales_invoices ADD COLUMN silver_rate_cut_rate REAL DEFAULT 0;
ALTER TABLE sales_invoices ADD COLUMN silver_rate_cut_amount REAL DEFAULT 0;
ALTER TABLE sales_invoices ADD COLUMN rate_cut_adjustment REAL DEFAULT 0;

