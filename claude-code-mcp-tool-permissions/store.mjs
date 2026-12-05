// The billing data: one JSON file read and written on every call.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../data/db.json', import.meta.url));

export const load = () => JSON.parse(readFileSync(file, 'utf8'));
export const save = (db) => writeFileSync(file, JSON.stringify(db, null, 2) + '\n');
