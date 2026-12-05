-- Demo shop schema: customers, invoices, and an event log per invoice.
CREATE TABLE customers (
  id         integer PRIMARY KEY,
  email      text NOT NULL UNIQUE,
  status     text NOT NULL CHECK (status IN ('active', 'closed')),
  closed_at  date
);

CREATE TABLE invoices (
  id             integer PRIMARY KEY,
  customer_id    integer NOT NULL REFERENCES customers(id),
  amount_cents   integer NOT NULL CHECK (amount_cents > 0),
  due_at         date NOT NULL,
  status         text NOT NULL CHECK (status IN ('open', 'paid', 'cancelled')),
  cancel_reason  text
);

CREATE TABLE invoice_events (
  invoice_id  integer NOT NULL REFERENCES invoices(id),
  kind        text NOT NULL,
  note        text NOT NULL,
  at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (invoice_id, kind)
);
