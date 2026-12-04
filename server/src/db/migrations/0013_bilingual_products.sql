-- Products in two languages with their own feature list; quotes pick a language, split lines into
-- one-time fees and yearly subscription, and keep the product features they were sent with.
ALTER TABLE products
  ADD COLUMN name_en text,
  ADD COLUMN description_en text,
  ADD COLUMN features jsonb NOT NULL DEFAULT '[]',   -- [{name, name_en, description, description_en}]
  ADD COLUMN billing text NOT NULL DEFAULT 'recurring' CHECK (billing IN ('recurring', 'one_time'));

ALTER TABLE quotes
  ADD COLUMN lang text NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar', 'en')),
  ADD COLUMN snapshot jsonb;                          -- product features frozen when the quote left draft

ALTER TABLE quote_items
  ADD COLUMN billing text NOT NULL DEFAULT 'recurring' CHECK (billing IN ('recurring', 'one_time')),
  ADD COLUMN unit text;
