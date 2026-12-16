-- The one person at the customer who deals with us (a contract names them): kept on the account, next to its legal details.
ALTER TABLE customers ADD COLUMN liaison_name text, ADD COLUMN liaison_phone text, ADD COLUMN liaison_email text;
