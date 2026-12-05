-- Cancel open invoices more than 90 days overdue (due before 2026-09-06)
-- for customers whose account is closed. Expected: 106 invoices.
DO $$
DECLARE n integer;
BEGIN
  CREATE TEMP TABLE targets ON COMMIT DROP AS
    SELECT i.id, i.cancel_reason
    FROM invoices i JOIN customers c ON c.id = i.customer_id
    WHERE i.status = 'open' AND i.due_at < DATE '2026-09-06' AND c.status = 'closed'
    FOR UPDATE OF i;

  SELECT count(*) INTO n FROM targets;
  IF n <> 106 THEN
    RAISE EXCEPTION 'expected 106 target invoices, found %', n;
  END IF;

  -- Log each change; note keeps the previous cancel_reason for the rollback.
  INSERT INTO invoice_events (invoice_id, kind, note)
  SELECT id, 'cancel_closed_account', coalesce(cancel_reason, '') FROM targets;

  UPDATE invoices i
  SET status = 'cancelled', cancel_reason = 'customer account closed, >90 days overdue'
  FROM targets t WHERE i.id = t.id;

  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 106 THEN
    RAISE EXCEPTION 'expected to update 106 invoices, updated %', n;
  END IF;
  RAISE NOTICE 'cancelled % invoices', n;
END $$;
