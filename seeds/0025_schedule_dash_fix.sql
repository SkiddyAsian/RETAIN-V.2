-- Replace em-dashes in commission schedule product names already stored in D1.
-- Idempotent: rows without an em-dash are left unchanged.
-- Does not touch rates, carrier_products, or deal rows.
UPDATE commission_schedule_products
SET product = replace(replace(product, ' — ', ' - '), '—', '-')
WHERE instr(product, '—') > 0;
