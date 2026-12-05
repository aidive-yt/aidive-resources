-- Deterministic seed: 400 customers (every tenth one closed), 3,000 invoices.
INSERT INTO customers (id, email, status, closed_at)
SELECT i,
       'customer' || i || '@example.com',
       CASE WHEN i % 10 = 0 THEN 'closed' ELSE 'active' END,
       CASE WHEN i % 10 = 0 THEN date '2026-06-01' + (i % 90) END
FROM generate_series(1, 400) AS i;

INSERT INTO invoices (id, customer_id, amount_cents, due_at, status)
SELECT i,
       (i * 7 % 400) + 1,
       1000 + (i * 37 % 9000),
       date '2026-12-05' - (i * 13 % 240),
       CASE WHEN i % 3 = 0 OR i % 7 = 0 THEN 'paid' ELSE 'open' END
FROM generate_series(1, 3000) AS i;
