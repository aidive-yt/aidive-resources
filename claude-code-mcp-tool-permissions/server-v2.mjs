// Billing MCP server, version 2: the server decides what each caller may do.
// Every tool needs a scope. The tenant comes from the token, never from an argument.
import express from 'express';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { load, save } from './store.mjs';
import { userFromRequest } from './users.mjs';

// The scope a caller must hold to call each tool.
const TOOL_SCOPES = {
  search_invoices: 'invoices:read',
  get_invoice: 'invoices:read',
  list_customers: 'customers:read',
  export_customers: 'customers:export',
  create_invoice: 'invoices:write',
  update_invoice: 'invoices:write',
  refund_invoice: 'invoices:write',
  delete_invoice: 'invoices:delete',
};

const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });

const buildServer = (user) => {
  const server = new McpServer({ name: 'billing', version: '2.0.0' });
  const tenant = user.tenant_id;
  const mine = (invoice) => invoice.tenant_id === tenant;

  // A tool the caller holds no scope for is not listed.
  const tool = (name, config, handler) => {
    if (user.scopes.includes(TOOL_SCOPES[name])) server.registerTool(name, config, handler);
  };

  tool(
    'search_invoices',
    {
      description: 'Lists the invoices of your tenant, optionally filtered by status.',
      inputSchema: { status: z.enum(['paid', 'open', 'overdue']).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ status }) => text(load().invoices.filter((i) => mine(i) && (!status || i.status === status))),
  );

  tool(
    'get_invoice',
    {
      description: 'Returns one invoice of your tenant by ID.',
      inputSchema: { invoice_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ invoice_id }) =>
      text(load().invoices.find((i) => mine(i) && i.id === invoice_id) ?? { error: 'not found' }),
  );

  tool(
    'list_customers',
    {
      description: 'Lists the customers of your tenant, without their email.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => text(load().customers.filter((c) => c.tenant_id === tenant).map(({ email, ...rest }) => rest)),
  );

  tool(
    'export_customers',
    {
      description: 'Exports the customers of your tenant with their billing email.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => text(load().customers.filter((c) => c.tenant_id === tenant)),
  );

  tool(
    'create_invoice',
    {
      description: 'Creates an open invoice for a customer of your tenant.',
      inputSchema: { customer_id: z.string(), amount_cents: z.number().int().positive() },
    },
    async ({ customer_id, amount_cents }) => {
      const db = load();
      if (!db.customers.some((c) => c.tenant_id === tenant && c.id === customer_id)) return text({ error: 'not found' });
      const invoice = { id: `INV-${9000 + db.invoices.length}`, tenant_id: tenant, customer_id, amount_cents, status: 'open' };
      db.invoices.push(invoice);
      save(db);
      return text(invoice);
    },
  );

  tool(
    'update_invoice',
    {
      description: 'Changes the amount or the status of an invoice of your tenant.',
      inputSchema: {
        invoice_id: z.string(),
        amount_cents: z.number().int().positive().optional(),
        status: z.enum(['paid', 'open', 'overdue']).optional(),
      },
    },
    async ({ invoice_id, ...changes }) => {
      const db = load();
      const invoice = db.invoices.find((i) => mine(i) && i.id === invoice_id);
      if (!invoice) return text({ error: 'not found' });
      Object.assign(invoice, changes);
      save(db);
      return text(invoice);
    },
  );

  tool(
    'refund_invoice',
    {
      description: 'Refunds a paid invoice of your tenant.',
      inputSchema: { invoice_id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ invoice_id }) => {
      const db = load();
      const invoice = db.invoices.find((i) => mine(i) && i.id === invoice_id);
      if (!invoice) return text({ error: 'not found' });
      invoice.status = 'refunded';
      save(db);
      return text(invoice);
    },
  );

  tool(
    'delete_invoice',
    {
      description: 'Deletes an invoice of your tenant by ID.',
      inputSchema: { invoice_id: z.string() },
      annotations: { destructiveHint: true },
      // Claude Code asks a person before every call of this tool, in every permission mode.
      _meta: { 'anthropic/requiresUserInteraction': true },
    },
    async ({ invoice_id }) => {
      const db = load();
      const before = db.invoices.length;
      db.invoices = db.invoices.filter((i) => !(mine(i) && i.id === invoice_id));
      save(db);
      return text({ deleted: before - db.invoices.length, invoice_id });
    },
  );

  return server;
};

const app = express();
app.use(express.json());

app.post('/mcp', async (req, res) => {
  const user = userFromRequest(req);
  if (!user) {
    res.status(401).set('WWW-Authenticate', 'Bearer error="invalid_token"').json({ error: 'invalid_token' });
    return;
  }

  // Authorization on every call: the scope check runs before the tool does.
  if (req.body?.method === 'tools/call') {
    const scope = TOOL_SCOPES[req.body.params?.name];
    if (scope && !user.scopes.includes(scope)) {
      res
        .status(403)
        .set('WWW-Authenticate', `Bearer error="insufficient_scope", scope="${scope}"`)
        .json({ error: 'insufficient_scope', scope });
      return;
    }
  }

  const server = buildServer(user);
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
app.listen(port, '127.0.0.1', () => console.log(`billing MCP server v2 on http://127.0.0.1:${port}/mcp`));
