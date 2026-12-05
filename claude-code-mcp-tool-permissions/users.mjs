// Who holds which token. A real server reads this from its identity provider.
export const users = {
  tok_dana_analyst: { id: 'dana', role: 'analyst', tenant_id: 'acme', scopes: ['invoices:read', 'customers:read'] },
  tok_sam_admin: {
    id: 'sam',
    role: 'admin',
    tenant_id: 'acme',
    scopes: ['invoices:read', 'invoices:write', 'invoices:delete', 'customers:read', 'customers:export'],
  },
  tok_gina_admin: {
    id: 'gina',
    role: 'admin',
    tenant_id: 'globex',
    scopes: ['invoices:read', 'invoices:write', 'invoices:delete', 'customers:read', 'customers:export'],
  },
};

export const userFromRequest = (req) => {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return users[token] ?? null;
};
