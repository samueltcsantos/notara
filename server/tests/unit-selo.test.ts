import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selo, seloColor, seloSize } from '../src/views/selo.ts';

test('selo: cor fixa por artista, nome menor quanto maior, nome escapado', () => {
  assert.equal(seloColor('legiao-urbana'), seloColor('legiao-urbana'));
  assert.ok(seloColor('queen') >= 0 && seloColor('queen') < 6);
  assert.equal(seloSize('ABBA'), 1);
  assert.ok(seloSize('Engenheiros do Hawaii') > seloSize('Gal Costa'));
  assert.equal(seloSize('Donaudampfschifffahrtsgesellschaft'), 6);
  assert.ok(selo({ name: '<b>', slug: 'b' }, '1 música').includes('&lt;b&gt;'));
});

test('selo: com foto usa a imagem; sem foto usa o furo', () => {
  assert.ok(selo({ name: 'X', slug: 'x', has_photo: true, photo_v: 'abc' }, '').includes('/media/artistas/x/foto?v=abc'));
  assert.ok(selo({ name: 'X', slug: 'x' }, '').includes('selo-hole'));
});
