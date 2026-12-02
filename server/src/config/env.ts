import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Carrega server/.env sem sobrescrever variáveis já definidas no ambiente.
// Nunca imprimir valores daqui: são credenciais.
const envFile = join(import.meta.dirname, '..', '..', '.env');
if (existsSync(envFile)) {
  for (const l of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, '');
  }
}

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variável de ambiente ausente: ${name}`);
  return v;
}
