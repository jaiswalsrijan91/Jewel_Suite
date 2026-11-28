-- 017_add_purchase_metal_payment_columns.sql
-- Jewel Suite: Add metal_weight and metal_rate to purchase_bill_payments for Metal-to-Metal supplier settlements.

ALTER TABLE purchase_bill_payments ADD COLUMN metal_weight REAL DEFAULT NULL;
ALTER TABLE purchase_bill_payments ADD COLUMN metal_rate REAL DEFAULT NULL;

