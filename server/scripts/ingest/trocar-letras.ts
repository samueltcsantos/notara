// F1.7 — troca a letra pela versão de consenso (fala de show, idioma errado), SOMENTE via API REST.
// Entrada: CSVs gerados por work/consenso_letras.py (work/consenso/<artista>.csv). Só entram as linhas aprovadas:
//   coluna `aprovado` = s / sim / x / 1   ou   --tipo fala (aprova todas as linhas desse tipo, de forma explícita)
// Letra nova: work/lrclib.sqlite3 (somente leitura), versão `novo_lrclib_track_id`.
// Segurança: o servidor só troca se a letra atual ainda é a analisada (expectSourceId) e nunca perde a sincronizada.
// Uso:
//   node --import tsx scripts/ingest/trocar-letras.ts [--pasta ../work/consenso] [--tipo fala] [--api URL]   # simulação
//   node --import tsx scripts/ingest/trocar-letras.ts ... --aplicar                                         # grava
// Token: INGEST_API_TOKEN (ambiente ou server/.env). Nunca é impresso.
import '../../src/config/env.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const root = join(import.meta.dirname, '..', '..', '..');
const pasta = resolve(opt('pasta') ?? join(root, 'work', 'consenso'));
const tipo = opt('tipo');
const apply = args.includes('--aplicar');
const api = (opt('api') ?? process.env.NOTARA_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const token = process.env.INGEST_API_TOKEN ?? '';
if (apply && token.length < 24) { console.error('INGEST_API_TOKEN ausente (mín. 24 caracteres).'); process.exit(2); }
if (!existsSync(pasta)) { console.error(`Pasta não encontrada: ${pasta}`); process.exit(1); }

function parseCsv(t: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

const APROVADO = /^(s|sim|x|1|yes|y)$/i;
const linhas = readdirSync(pasta).filter((f) => f.endsWith('.csv') && !f.startsWith('_')).flatMap((f) => {
  const [head, ...data] = parseCsv(readFileSync(join(pasta, f), 'utf8').replace(/^﻿/, ''));
  return data.filter((r) => r.length === head!.length).map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]!])));
}).filter((r) => r.novo_lrclib_track_id && (APROVADO.test((r.aprovado ?? '').trim()) || (tipo && r.tipo === tipo)));
if (!linhas.length) { console.error('Nenhuma linha aprovada (coluna "aprovado" ou --tipo).'); process.exit(1); }

const dump = new DatabaseSync(join(root, 'work/lrclib.sqlite3'), { readOnly: true });
const lyricOf = dump.prepare(
  'SELECT l.id, l.plain_lyrics, l.synced_lyrics, t.duration FROM tracks t JOIN lyrics l ON l.id = t.last_lyrics_id WHERE t.id = ?');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  for (let attempt = 1; ; attempt++) {
    let res: Response | null = null;
    try {
      res = await fetch(`${api}/internal/ingest${path}`, {
        method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000),
      });
    } catch (e) { if (attempt >= 5) throw new Error(`rede ${path}: ${(e as Error).message}`); }
    if (res && res.status < 500) return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
    if (res && attempt >= 5) throw new Error(`${res.status} ${path}`);
    await sleep(Math.min(30_000, 1000 * 2 ** attempt));
  }
}

console.log({ modo: apply ? 'APLICAR' : 'simulação', linhas: linhas.length, tipo: tipo ?? '(coluna aprovado)', api });
const rep = { trocadas: 0, simuladas: 0, jaMudou: 0, semMusica: 0, semLetraNova: 0, erros: 0 };
for (const r of linhas) {
  const nome = `${r.artista} — ${r.titulo}`;
  try {
    const atual = lyricOf.get(+r.lrclib_track_id_atual!) as { id: number } | undefined;
    const nova = lyricOf.get(+r.novo_lrclib_track_id!) as { id: number; plain_lyrics: string | null; synced_lyrics: string | null; duration: number | null } | undefined;
    if (!atual || !nova || (!nova.plain_lyrics && !nova.synced_lyrics)) { rep.semLetraNova++; console.log('sem letra no dump:', nome); continue; }
    if (!apply) { rep.simuladas++; console.log(`[simulação] ${nome}: letra ${atual.id} -> ${nova.id} (${r.novo_album})`); continue; }
    const s = await call('GET', `/songs/by-source/lrclib/${encodeURIComponent(r.lrclib_track_id_atual!)}`);
    if (s.status === 404) { rep.semMusica++; console.log('música não está no catálogo (juntada ou removida):', nome); continue; }
    if (String(s.json.lyricsSourceId) !== String(atual.id)) { rep.jaMudou++; console.log('letra já mudou, pulando:', nome); continue; }
    const res = await call('POST', `/songs/${s.json.id as string}/lyrics`, {
      plain: nova.plain_lyrics ?? undefined, synced: nova.synced_lyrics ?? undefined, sourceName: 'lrclib', sourceId: String(nova.id),
      replace: true, expectSourceId: String(atual.id), durationSeconds: nova.duration ? Math.round(nova.duration) : undefined,
    });
    if (res.status === 409) { rep.jaMudou++; console.log('letra já mudou, pulando:', nome); continue; }
    if (res.status >= 400) throw new Error(`${res.status} ${res.json.message ?? res.json.error ?? ''}`);
    rep.trocadas++;
    console.log(`trocada: ${nome}`);
  } catch (e) { rep.erros++; console.error('erro em', nome, (e as Error).message); }
}
console.log('relatório', rep);
process.exit(rep.erros ? 1 : 0);
