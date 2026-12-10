import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Títulos da importação (QA 2026-12-06, problema 1) ----------
import { cleanSongTitle, songTitleKey, gluedNumberStem, cleanAlbumTitle, albumTitleKey, mergeSpelling, titlePenalty } from '../src/services/titles.ts';

test('título: tira lixo de arquivo, número de faixa, "Artista - " e "(Official Video)"', () => {
  assert.equal(cleanSongTitle('Dream On.mp3', 'Aerosmith'), 'Dream On');
  assert.equal(cleanSongTitle('MP3 -15 - ABBA - Super Trouper - MP3', 'ABBA'), 'Super Trouper');
  assert.equal(cleanSongTitle('Easy On Me (Official Lyric Video).mp4', 'Adele'), 'Easy On Me');
  assert.equal(cleanSongTitle('Skyfall MP4', 'Adele'), 'Skyfall');
  assert.equal(cleanSongTitle('losing my religion-8be94c41', 'R E M'), 'losing my religion');
  assert.equal(cleanSongTitle('Soldier Side-JXFtLaWXIY0', 'System of a Down'), 'Soldier Side');
  assert.equal(cleanSongTitle('01 - Legião Urbana - Tempo Perdido', 'Legião Urbana'), 'Tempo Perdido');
  assert.equal(cleanSongTitle('Video Killed the Radio Star', 'The Buggles'), 'Video Killed the Radio Star');
  assert.equal(cleanSongTitle('3 X 4', 'Engenheiros do Hawaii'), '3 X 4');   // número que é título
  assert.equal(cleanSongTitle('Acid Queen [od24H4N0w9c].webm', 'Tina Turner'), 'Acid Queen');
  assert.equal(cleanSongTitle('LOSER -JP Ver.-', 'BIGBANG'), 'LOSER -JP Ver.-');
  assert.equal(cleanSongTitle('This Is Love _2004 Remaster_', 'George Harrison'), 'This Is Love _2004 Remaster_');
  assert.equal(cleanSongTitle("- 15 - I'll Be Alright Without You", 'Journey'), "I'll Be Alright Without You");
  assert.equal(cleanSongTitle('-01 - Desecration Smile', 'Red Hot Chili Peppers'), 'Desecration Smile');
  assert.equal(cleanSongTitle('07 Tempo Perdido', 'Legião Urbana'), 'Tempo Perdido');
});

test('título: número colado só some quando a música sem número existe ("TVC15" fica)', () => {
  assert.equal(cleanSongTitle('Eu Sei10', 'Legião Urbana'), 'Eu Sei10');   // a junção é feita comparando com o grupo
  assert.equal(cleanSongTitle('TVC15', 'David Bowie'), 'TVC15');
  assert.equal(gluedNumberStem(songTitleKey('Eu Sei10', 'Legião Urbana')), 'eu sei');
  assert.equal(gluedNumberStem('1999'), null);
  const keys = new Set(['eu sei', 'eu sei10']);
  assert.ok(titlePenalty('Eu Sei10', keys, 'Legião Urbana') > titlePenalty('Eu Sei', keys, 'Legião Urbana'));
  assert.equal(titlePenalty('TVC15', new Set(['tvc15']), 'David Bowie'), 0);
});

test('título: parêntese cortado (ID3v1, 30 caracteres) tem a mesma chave da versão completa', () => {
  const a = songTitleKey('Tédio (Com Um T Bem Grande Pra', 'Legião Urbana');
  assert.equal(a, songTitleKey('Tédio (com um T bem grande pra você)', 'Legião Urbana'));
  assert.equal(a, 'tedio');
  const keys = new Set([a]);
  assert.ok(titlePenalty('Tédio (Com Um T Bem Grande Pra', keys, 'x') > titlePenalty('Tédio (com um T bem grande pra você)', keys, 'x'));
});

test('álbum: sem "Artista_" e sem "_"; acento de uma grafia com a caixa da outra', () => {
  assert.equal(cleanAlbumTitle('Legião Urbana_Que país é este', 'Legião Urbana'), 'Que país é este');
  assert.equal(cleanAlbumTitle('ACDC _ The Best Collection CD1', 'AC/DC'), 'The Best Collection CD1');
  assert.equal(cleanAlbumTitle('Eagles_Greatest_Hits_Volume_2', 'Eagles'), 'Greatest Hits Volume 2');
  assert.equal(cleanAlbumTitle('Legião Urbana', 'Legião Urbana'), 'Legião Urbana');   // álbum homônimo fica
  assert.equal(cleanAlbumTitle('Legião Urbana - Raridades', 'Legião Urbana'), 'Legião Urbana - Raridades');
  assert.equal(albumTitleKey('Que país é este'), albumTitleKey('Que Pais E Este'));
  assert.equal(mergeSpelling('Que Pais E Este', 'Que país é este'), 'Que País É Este');
  assert.equal(mergeSpelling('Dois', 'Que país é este'), null);
});
