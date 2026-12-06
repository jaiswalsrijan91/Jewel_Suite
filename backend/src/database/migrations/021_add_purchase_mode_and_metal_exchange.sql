-- Migration 021: Add explicit purchase_mode ('RATE' | 'FINE_TO_FINE') and Fine-to-Fine metal exchange columns to purchase_bills
-- Allows each Purchase Bill to run cleanly in either:
--   1. RATE         (Bhaav Purchase: Fine Wt x Rate + Labour + GST -> Supplier Currency Khata)
--   2. FINE_TO_FINE (Metal Khata Purchase: Fine Wt -> Supplier Metal Khata, optional Labour -> Currency Khata)

ALTER TABLE purchase_bills ADD COLUMN purchase_mode TEXT NOT NULL DEFAULT 'RATE';
ALTER TABLE purchase_bills ADD COLUMN exchange_gold_fine REAL DEFAULT 0;
ALTER TABLE purchase_bills ADD COLUMN exchange_silver_fine REAL DEFAULT 0;
