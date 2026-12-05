// Rebuilds data/db.json: two tenants, their customers and their invoices.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const statuses = ['paid', 'open', 'overdue'];
const tenants = {
  acme: { prefix: 1000, customers: ['Northwind Bikes', 'Pine Street Bakery', 'Harbor Dental', 'Quill Books', 'Mesa Robotics'], invoices: 12 },
  globex: { prefix: 2000, customers: ['Tidewater Labs', 'Brass Lantern Cafe', 'Orchard Fitness', 'Kestrel Print'], invoices: 9 },
};

const db = { customers: [], invoices: [] };
for (const [tenant, t] of Object.entries(tenants)) {
  t.customers.forEach((name, i) => {
    const slug = name.toLowerCase().replace(/[^a-z]+/g, '');
    db.customers.push({ id: `C-${t.prefix + i + 1}`, tenant_id: tenant, name, email: `billing@${slug}.example` });
  });
  for (let n = 1; n <= t.invoices; n++) {
    db.invoices.push({
      id: `INV-${t.prefix + n}`,
      tenant_id: tenant,
      customer_id: `C-${t.prefix + ((n - 1) % t.customers.length) + 1}`,
      amount_cents: 12000 + n * 1750,
      status: statuses[n % statuses.length],
    });
  }
}

const file = fileURLToPath(new URL('./db.json', import.meta.url));
writeFileSync(file, JSON.stringify(db, null, 2) + '\n');
console.log(`seeded ${db.invoices.length} invoices, ${db.customers.length} customers`);
