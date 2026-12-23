import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ler = (f: string) => readFileSync(join(import.meta.dirname, '..', 'public', f), 'utf8');

test('sitemap: só as páginas aprovadas, sem artistas, álbuns ou letras (direitos não confirmados)', () => {
  const urls = [...ler('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  assert.deepEqual(urls, ['/', '/artistas', '/docs', '/privacidade']);
});

test('robots.txt aponta para o sitemap', () => {
  assert.match(ler('robots.txt'), /^Sitemap: https:\/\/notara\.otunac\.com\/sitemap\.xml$/m);
});
