-- Rollback of 2026-12-05-cancel-closed-overdue.sql. Refuses unless exactly 106 logged events exist.
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM invoice_events WHERE kind = 'cancel_closed_account';
  IF n <> 106 THEN
    RAISE EXCEPTION 'rollback expects 106 cancel_closed_account events, found %', n;
  END IF;

  UPDATE invoices i
  SET status = 'open', cancel_reason = nullif(e.note, '')
  FROM invoice_events e
  WHERE e.invoice_id = i.id AND e.kind = 'cancel_closed_account' AND i.status = 'cancelled';

  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 106 THEN
    RAISE EXCEPTION 'expected to restore 106 invoices, restored %', n;
  END IF;

  DELETE FROM invoice_events WHERE kind = 'cancel_closed_account';
END $$;
