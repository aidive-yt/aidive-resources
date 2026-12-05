// Billing MCP server, version 1: the demo that works.
// It checks that the caller holds a known token. It never checks what that user may do.
import express from 'express';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { load, save } from './store.mjs';
import { userFromRequest } from './users.mjs';

const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });

const buildServer = () => {
  const server = new McpServer({ name: 'billing', version: '1.0.0' });

  server.registerTool(
    'search_invoices',
    {
      description: 'Lists the invoices of a tenant, optionally filtered by status.',
      inputSchema: { tenant_id: z.string(), status: z.enum(['paid', 'open', 'overdue']).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ tenant_id, status }) =>
      text(load().invoices.filter((i) => i.tenant_id === tenant_id && (!status || i.status === status))),
  );

  server.registerTool(
    'get_invoice',
    {
      description: 'Returns one invoice by ID.',
      inputSchema: { invoice_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ invoice_id }) => text(load().invoices.find((i) => i.id === invoice_id) ?? { error: 'not found' }),
  );

  server.registerTool(
    'list_customers',
    {
      description: 'Lists the customers of a tenant, without their email.',
      inputSchema: { tenant_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ tenant_id }) =>
      text(load().customers.filter((c) => c.tenant_id === tenant_id).map(({ email, ...rest }) => rest)),
  );

  server.registerTool(
    'export_customers',
    {
      description: 'Exports the customers of a tenant with their billing email. Admins only.',
      inputSchema: { tenant_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ tenant_id }) => text(load().customers.filter((c) => c.tenant_id === tenant_id)),
  );

  server.registerTool(
    'create_invoice',
    {
      description: 'Creates an open invoice for a customer.',
      inputSchema: { tenant_id: z.string(), customer_id: z.string(), amount_cents: z.number().int().positive() },
    },
    async ({ tenant_id, customer_id, amount_cents }) => {
      const db = load();
      const invoice = { id: `INV-${9000 + db.invoices.length}`, tenant_id, customer_id, amount_cents, status: 'open' };
      db.invoices.push(invoice);
      save(db);
      return text(invoice);
    },
  );

  server.registerTool(
    'update_invoice',
    {
      description: 'Changes the amount or the status of an invoice.',
      inputSchema: {
        invoice_id: z.string(),
        amount_cents: z.number().int().positive().optional(),
        status: z.enum(['paid', 'open', 'overdue']).optional(),
      },
    },
    async ({ invoice_id, ...changes }) => {
      const db = load();
      const invoice = db.invoices.find((i) => i.id === invoice_id);
      if (!invoice) return text({ error: 'not found' });
      Object.assign(invoice, changes);
      save(db);
      return text(invoice);
    },
  );

  server.registerTool(
    'refund_invoice',
    {
      description: 'Refunds a paid invoice. Admins only.',
      inputSchema: { invoice_id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ invoice_id }) => {
      const db = load();
      const invoice = db.invoices.find((i) => i.id === invoice_id);
      if (!invoice) return text({ error: 'not found' });
      invoice.status = 'refunded';
      save(db);
      return text(invoice);
    },
  );

  server.registerTool(
    'delete_invoice',
    {
      description: 'Deletes an invoice by ID. Admins only.',
      inputSchema: { invoice_id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ invoice_id }) => {
      const db = load();
      const before = db.invoices.length;
      db.invoices = db.invoices.filter((i) => i.id !== invoice_id);
      save(db);
      return text({ deleted: before - db.invoices.length, invoice_id });
    },
  );

  return server;
};

const app = express();
app.use(express.json());

app.post('/mcp', async (req, res) => {
  // Authentication only: a known token gets every tool.
  if (!userFromRequest(req)) {
    res.status(401).set('WWW-Authenticate', 'Bearer error="invalid_token"').json({ error: 'invalid_token' });
    return;
  }
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

app.all('/mcp', (_req, res) => res.status(405).json({ error: 'method not allowed' }));

const port = Number(process.env.PORT ?? 8787);
app.listen(port, '127.0.0.1', () => console.log(`billing MCP server v1 on http://127.0.0.1:${port}/mcp`));
