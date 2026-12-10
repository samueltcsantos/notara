// Limpa títulos sujos e junta músicas/álbuns duplicados do catálogo já importado (services/catalog-cleanup.ts).
// Uso (na pasta server/, com DATABASE_URL do ambiente alvo):
//   npm run limpar:catalogo -- --artist legiao-urbana [--artist outro]     # simulação (nada é gravado)
//   npm run limpar:catalogo -- --todos [--relatorio ../work/limpeza.json]  # simulação de todos os artistas
//   npm run limpar:catalogo -- --todos --aplicar                            # grava (uma transação por artista)
// Sempre rodar a simulação antes e conferir o relatório. Em produção, só com aprovação do responsável.
import '../../src/config/env.ts';
import { writeFileSync } from 'node:fs';
import { pool } from '../../src/db/pool.ts';
import { cleanArtistBySlug, type CleanupReport } from '../../src/services/catalog-cleanup.ts';

const args = process.argv.slice(2);
const many = (n: string) => args.flatMap((a, i) => (a === `--${n}` && args[i + 1] ? [args[i + 1]!] : []));
const apply = args.includes('--aplicar');
const out = many('relatorio')[0];
let slugs = many('artist');
if (args.includes('--todos')) slugs = (await pool.query<{ slug: string }>('SELECT slug FROM artists ORDER BY name')).rows.map((r) => r.slug);
if (!slugs.length) { console.error('Informe --artist <slug> (pode repetir) ou --todos.'); process.exit(2); }

console.log({ modo: apply ? 'APLICAR' : 'simulação', artistas: slugs.length });
const reports: CleanupReport[] = [];
const tot = { musicasAntes: 0, musicasRemovidas: 0, musicasRenomeadas: 0, letrasMovidas: 0, albunsJuntados: 0, albunsRenomeados: 0, albunsVaziosApagados: 0, erros: 0 };
for (const slug of slugs) {
  try {
    const r = await cleanArtistBySlug(slug, apply);
    if (!r) { console.error('artista não encontrado:', slug); tot.erros++; continue; }
    reports.push(r);
    const removed = r.songsMerged.reduce((n, m) => n + m.removed.length, 0);
    tot.musicasAntes += r.songsBefore; tot.musicasRemovidas += removed; tot.musicasRenomeadas += r.songsRetitled.length;
    tot.letrasMovidas += r.songsMerged.filter((m) => m.lyricsFrom).length;
    tot.albunsJuntados += r.albumsMerged.reduce((n, m) => n + m.removed.length, 0);
    tot.albunsRenomeados += r.albumsRetitled.length; tot.albunsVaziosApagados += r.albumsDeletedEmpty.length;
    if (removed || r.songsRetitled.length || r.albumsMerged.length || r.albumsRetitled.length)
      console.log(`${slug}: ${removed} duplicatas, ${r.songsRetitled.length} títulos, ${r.albumsMerged.length} álbuns juntados, ${r.albumsRetitled.length} álbuns renomeados`);
  } catch (e) { tot.erros++; console.error('erro em', slug, (e as Error).message); }
}
if (out) writeFileSync(out, JSON.stringify({ geradoEm: new Date().toISOString(), modo: apply ? 'aplicado' : 'simulacao', total: tot, artistas: reports }, null, 1));
console.log('total', tot);
await pool.end();
process.exit(tot.erros ? 1 : 0);
