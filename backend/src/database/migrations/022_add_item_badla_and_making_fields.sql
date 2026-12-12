-- Migration 022: Persist Badla %, Making Rate, Making Charge Type, and Pieces
-- cleanly on sales_invoice_items, purchase_bill_items, and exchange_items so Draft
-- save/reopen and printouts never merge Badla into Wastage or drop Making charges.

ALTER TABLE sales_invoice_items ADD COLUMN badla_percent REAL NOT NULL DEFAULT 0.0;
ALTER TABLE sales_invoice_items ADD COLUMN making_rate REAL NOT NULL DEFAULT 0.0;
ALTER TABLE sales_invoice_items ADD COLUMN making_charge_type TEXT NOT NULL DEFAULT 'PER_GRAM';
ALTER TABLE sales_invoice_items ADD COLUMN pieces INTEGER NOT NULL DEFAULT 1;

ALTER TABLE purchase_bill_items ADD COLUMN badla_percent REAL NOT NULL DEFAULT 0.0;
ALTER TABLE purchase_bill_items ADD COLUMN making_rate REAL NOT NULL DEFAULT 0.0;
ALTER TABLE purchase_bill_items ADD COLUMN making_charge_type TEXT NOT NULL DEFAULT 'PER_GRAM';
ALTER TABLE purchase_bill_items ADD COLUMN pieces INTEGER NOT NULL DEFAULT 1;

ALTER TABLE exchange_items ADD COLUMN badla_percent REAL NOT NULL DEFAULT 0.0;
ALTER TABLE exchange_items ADD COLUMN wastage_percent REAL NOT NULL DEFAULT 0.0;
ALTER TABLE exchange_items ADD COLUMN making_rate REAL NOT NULL DEFAULT 0.0;
ALTER TABLE exchange_items ADD COLUMN making_charge_type TEXT NOT NULL DEFAULT 'PERCENTAGE';
ALTER TABLE exchange_items ADD COLUMN pieces INTEGER NOT NULL DEFAULT 1;
