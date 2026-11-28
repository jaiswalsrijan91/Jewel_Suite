-- Migration 019: Add Exchange Amount, Independent Metal Diff Rate-Cut (Bhaav-Cut), and Net Payable columns to purchase_bills
-- Brings Purchase Bills to 100% parity with Sales Invoices (3 independent rates: Purchase Rate, Exchange Rate, Diff Rate-Cut Rate + +/- Excess Exchange).

ALTER TABLE purchase_bills ADD COLUMN exchange_amount REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN gold_rate_cut_weight REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN gold_rate_cut_rate REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN gold_rate_cut_amount REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN silver_rate_cut_weight REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN silver_rate_cut_rate REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN silver_rate_cut_amount REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN rate_cut_adjustment REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN net_payable REAL DEFAULT 0;

