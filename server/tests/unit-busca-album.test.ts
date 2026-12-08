import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Busca: disco de vários artistas aparece uma vez (QA 2026-12-06, problema 1) ----------
import { groupSharedAlbums } from '../src/services/search-group.ts';

test('busca: junta disco colaborativo, mas não títulos genéricos de artistas diferentes', () => {
  const hit = (title: string, slug: string, artist: string, artist_slug: string) => ({ title, slug, artist, artist_slug });
  const g = groupSharedAlbums([
    hit('Caetano E Chico Juntos E Ao Vivo', 'caetano-e-chico-juntos-e-ao-vivo', 'Chico Buarque', 'chico-buarque'),
    hit('Caetano E Chico Juntos E Ao Vivo', 'caetano-e-chico-juntos-e-ao-vivo', 'Caetano Veloso', 'caetano-veloso'),
    hit('Juntos', 'juntos', 'Ivan Lins', 'ivan-lins'),
    hit('Juntos por Chiapas', 'juntos-por-chiapas', 'Fito Páez', 'fito-paez'),
    hit('Juntos por Chiapas', 'juntos-por-chiapas', 'Charly García', 'charly-garcia'),
    hit('Juntos por Chiapas', 'juntos-por-chiapas', 'Café Tacvba', 'cafe-tacvba'),
    hit('Legião Urbana e Os Paralamas do Sucesso Juntos, 1988', 'legiao-urbana-e-os-paralamas-do-sucesso-juntos-1988', 'Legião Urbana', 'legiao-urbana'),
    hit('Legião Urbana e Os Paralamas do Sucesso Juntos, 1988', 'legiao-urbana-e-os-paralamas-do-sucesso-juntos-1988', 'Os Paralamas do Sucesso', 'os-paralamas-do-sucesso'),
    hit('Greatest Hits', 'greatest-hits', 'Queen', 'queen'),
    hit('Greatest Hits', 'greatest-hits', 'ABBA', 'abba'),
  ]);
  assert.deepEqual(g.map((a) => [a.title, a.artists.map((x) => x.slug).join('+')]), [
    ['Caetano E Chico Juntos E Ao Vivo', 'chico-buarque+caetano-veloso'],
    ['Juntos', 'ivan-lins'],
    ['Juntos por Chiapas', 'fito-paez+charly-garcia+cafe-tacvba'],
    ['Legião Urbana e Os Paralamas do Sucesso Juntos, 1988', 'legiao-urbana+os-paralamas-do-sucesso'],
    ['Greatest Hits', 'queen'],
    ['Greatest Hits', 'abba'],
  ]);
});
