-- Step 1: cancel invoice 2. Step 2: log it, but the note is missing (NOT NULL).
UPDATE invoices SET status = 'cancelled' WHERE id = 2;
INSERT INTO invoice_events (invoice_id, kind) VALUES (2, 'manual_cancel');
