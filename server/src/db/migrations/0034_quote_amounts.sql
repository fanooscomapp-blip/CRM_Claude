-- Quotes: a unit price that comes out of "total ÷ quantity" needs more than two decimals to give the total back
-- exactly, and a discount can be a fixed amount instead of a percentage, on a line or on the whole quote.
-- Where an amount is set, discount_pct keeps the percentage it works out to (for display and for the approval rule).
ALTER TABLE quote_items ALTER COLUMN unit_price TYPE numeric(16,4);
ALTER TABLE quote_items ADD COLUMN discount_amount numeric(14,2) CHECK (discount_amount >= 0);
ALTER TABLE quotes ADD COLUMN discount_amount numeric(14,2) CHECK (discount_amount >= 0);
