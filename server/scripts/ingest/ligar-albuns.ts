// F3.4 — completa álbuns ligando músicas que JÁ existem a álbuns que JÁ existem do mesmo artista, SOMENTE via API REST.
// Entrada: CSVs de work/albuns_extras.py (work/albuns-extras/<artista>.csv: artista_slug, artista, album, titulo, rank).
// O servidor nunca cria música nem álbum; faixa nova entra no fim do álbum; reexecutar não duplica.
// Uso:
//   node --import tsx scripts/ingest/ligar-albuns.ts [--pasta ../work/albuns-extras] [--artista slug] [--api URL]   # simulação
//   node --import tsx scripts/ingest/ligar-albuns.ts ... --aplicar                                                 # grava
// A simulação também consulta o servidor (dryRun: transação desfeita). Token: INGEST_API_TOKEN (ambiente ou server/.env).
import '../../src/config/env.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const root = join(import.meta.dirname, '..', '..', '..');
const pasta = resolve(opt('pasta') ?? join(root, 'work', 'albuns-extras'));
const soArtista = opt('artista');
const apply = args.includes('--aplicar');
const api = (opt('api') ?? process.env.NOTARA_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const token = process.env.INGEST_API_TOKEN ?? '';
const CHUNK = 2000;
if (token.length < 24) { console.error('INGEST_API_TOKEN ausente (mín. 24 caracteres).'); process.exit(2); }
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

const porArtista = new Map<string, { nome: string; links: { album: string; title: string }[] }>();
for (const f of readdirSync(pasta).filter((x) => x.endsWith('.csv') && !x.startsWith('_'))) {
  const [head, ...data] = parseCsv(readFileSync(join(pasta, f), 'utf8').replace(/^﻿/, ''));
  const rows = data.filter((r) => r.length === head!.length).map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]!])));
  rows.sort((a, b) => +a.rank! - +b.rank!);
  for (const r of rows) {
    if (soArtista && r.artista_slug !== soArtista) continue;
    const e = porArtista.get(r.artista_slug!) ?? { nome: r.artista!, links: [] };
    e.links.push({ album: r.album!, title: r.titulo! });
    porArtista.set(r.artista_slug!, e);
  }
}
if (!porArtista.size) { console.error('Nenhuma linha encontrada.'); process.exit(1); }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function post(path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  for (let attempt = 1; ; attempt++) {
    let res: Response | null = null;
    try {
      res = await fetch(`${api}/internal/ingest${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(body), signal: AbortSignal.timeout(120_000),
      });
    } catch (e) { if (attempt >= 5) throw new Error(`rede ${path}: ${(e as Error).message}`); }
    if (res && res.status < 500) return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
    if (res && attempt >= 5) throw new Error(`${res.status} ${path}`);
    await sleep(Math.min(30_000, 1000 * 2 ** attempt));
  }
}

console.log({ modo: apply ? 'APLICAR' : 'simulação', artistas: porArtista.size, api });
const tot = { linked: 0, already: 0, noAlbum: 0, noSong: 0, artistasAusentes: 0, erros: 0 };
for (const [slug, { nome, links }] of porArtista) {
  const parc = { linked: 0, already: 0, noAlbum: 0, noSong: 0 };
  try {
    for (let i = 0; i < links.length; i += CHUNK) {
      const r = await post(`/artists/${encodeURIComponent(slug)}/album-links`, { links: links.slice(i, i + CHUNK), dryRun: !apply });
      if (r.status === 404) { tot.artistasAusentes++; console.log(`${nome}: artista não está no catálogo`); break; }
      if (r.status >= 400) throw new Error(`${r.status} ${r.json.message ?? r.json.error ?? ''}`);
      for (const k of Object.keys(parc) as (keyof typeof parc)[]) parc[k] += Number(r.json[k] ?? 0);
    }
    for (const k of Object.keys(parc) as (keyof typeof parc)[]) tot[k] += parc[k];
    console.log(`${nome}: ${apply ? 'ligadas' : 'a ligar'} ${parc.linked}, já no álbum ${parc.already}, sem álbum ${parc.noAlbum}, sem música ${parc.noSong}`);
  } catch (e) { tot.erros++; console.error('erro em', nome, (e as Error).message); }
}
console.log('relatório', tot);
process.exit(tot.erros ? 1 : 0);
