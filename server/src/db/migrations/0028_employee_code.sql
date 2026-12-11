-- A short code per employee (unique inside the company) that can be part of the quote number, and the number each
-- quote was issued under, kept as text so it never changes when the code, the person or the numbering does.
ALTER TABLE users ADD COLUMN code text CHECK (code ~ '^[A-Z0-9]{1,6}$');
CREATE UNIQUE INDEX users_code_key ON users (tenant_id, code) WHERE code IS NOT NULL;
ALTER TABLE quotes ADD COLUMN ref text;
