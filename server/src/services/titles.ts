// Limpeza de títulos vindos da importação (LRCLIB) e chave de identidade de música/álbum.
// Regras espelhadas de work/full_catalog.py (title_key/album_key), mais o que a QA de 2026-12-06 achou:
// extensão de arquivo ("Dream On.mp3"), sufixo de hash ("losing my religion-8be94c41"), parêntese cortado
// pelo limite de 30 caracteres do ID3v1 ("Tédio (Com Um T Bem Grande Pra") e número colado ("Eu Sei10").
// Funções puras: usadas na ingestão (services/ingest.ts) e na limpeza do catálogo (services/catalog-cleanup.ts).

const stripAccents = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '');

/** Minúsculas, sem acento, sem pontuação, espaços simples (equivale a norm() do full_catalog.py). */
export function normKey(s: string): string {
  return stripAccents((s ?? '').toLowerCase()).replace(/[^\p{L}\p{N}_\s]/gu, '').replace(/\s+/g, ' ').trim();
}

const W = (alts: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alts})(?![\\p{L}\\p{N}_])`, 'gu');
const DASHES = /[‐-―−]/g;
// Marcas de versão: não distinguem uma música de outra (mesma lista do full_catalog.py).
const NOISE = W('remaster(?:ed)?|\\d{4}|live|ao vivo|en vivo|radio edit|single|album version|version|versao|mono|stereo|demo|' +
  'acoustic|acustico|bonus track|deluxe|edit|remix|mix|original|explicit|instrumental|karaoke|from|ver');
const ARTICLES = '(?:o|a|os|as|the|el|la|los|las)';
const TRACKNO = /^\s*\d{1,3}(?:\s*[.\-_)]+\s*|\s+)/;        // chave: igual ao extrator
// Título exibido: só número com separador ("01 - ", "02. ") ou "07 " com zero à esquerda; "3 X 4" fica.
const TRACKNO_DISPLAY = /^\s*(?:\d{1,3}\s*[.\-_)]+\s*|0\d\s+)/;
const AUDIO_EXT = 'mp3|mp4|m4a|flac|wav|wma|ogg|aac|webm';

/** Tira o que é nome de arquivo e não título: extensão, "MP3" solto, hash e id de vídeo no fim. */
export function stripFileNoise(raw: string): string {
  let t = (raw ?? '').trim();
  for (let i = 0; i < 3; i++) {
    const before = t;
    t = t.replace(new RegExp(`\\s*[._]\\s*(?:${AUDIO_EXT})\\s*$`, 'i'), '')         // ".mp3", "_mp3"
      .replace(/^\s*mp[34](?![\p{L}\p{N}])[\s\-_]*/iu, '')                          // "MP3 -15 - ..."
      .replace(/[\s\-_]*(?<![\p{L}\p{N}])mp[34]\s*$/iu, '')                         // "Skyfall MP4"
      .replace(/-([0-9a-f]{8})$/i, (m, h: string) => (/\d/.test(h) && /[a-f]/i.test(h) ? '' : m)) // "-8be94c41"
      .replace(/(?:-|\s*\[)([A-Za-z0-9_-]{11})\]?$/, (m, id: string) =>             // id do YouTube: "-JXFtLaWXIY0", " [od24H4N0w9c]"
        (/\d/.test(id) && /[a-z]/.test(id) && /[A-Z]/.test(id) && (m.startsWith('-') || m.endsWith(']')) ? '' : m))
      // Pontas soltas: espaço, "_" único e "- " de numeração ("- 15 - ..."); "-JP Ver.-" e "_2004 Remaster_" ficam.
      .replace(/^-+(?=\s|\d)|^[\s_]+|\s+-+$/g, '')
      .replace(/_\s*$/, (m) => ((before.match(/_/g)?.length ?? 0) === 1 ? '' : m))
      .trim();
    if (t === before) break;
  }
  return t || (raw ?? '').trim();
}

// Parênteses que só dizem "vídeo oficial", "letra", "áudio"...: nunca fazem parte do título.
const VIDEO_WORDS = new Set(['official', 'oficial', 'music', 'musical', 'lyric', 'lyrics', 'letra', 'legendado', 'legenda', 'audio',
  'video', 'videoclipe', 'clipe', 'clip', 'hd', 'hq', '4k', 'visualizer', 'visualiser', 'com', 'with', 'em', 'in', 'full', 'version', 'versao']);
const VIDEO_CORE = /(?:^|\s)(?:video|videoclipe|audio|lyrics?|letra|clipe|clip|visuali[sz]er)(?:\s|$)/;
const isVideoNoise = (inner: string) => {
  const k = normKey(inner);
  return !!k && VIDEO_CORE.test(k) && k.split(' ').every((w) => VIDEO_WORDS.has(w));
};

function stripPrefixes(name: string, artistKeys: Set<string>, trackNo = TRACKNO): string {
  let t = name.replace(DASHES, '-').replace(/\//g, ' / ').replace(/\s+_\s+/g, ' - ');   // "Angra _ Bleeding Heart"
  t = t.replace(trackNo, '');
  let parts = t.split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  while (parts.length > 1 && (artistKeys.has(normKey(parts[0]!)) || /^\d{1,3}$/.test(parts[0]!))) parts = parts.slice(1);
  return parts.length ? parts.join(' - ') : t;
}

const artistKeySet = (artistName: string) => {
  const s = new Set([normKey(artistName)]);
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(artistName);
  if (m) { s.add(normKey(m[1]!)); s.add(normKey(m[2]!)); }
  s.delete('');
  return s;
};

/**
 * Título para exibir: sem lixo de arquivo, sem número de faixa, sem "Artista - " e sem "(Official Video)".
 * Não mexe em número colado nem em parêntese cortado: isso só se resolve comparando com as outras músicas
 * do artista (ver catalog-cleanup.ts), senão "TVC15" ou "KM0" seriam estragados.
 */
export function cleanSongTitle(raw: string, artistName: string): string {
  let t = stripPrefixes(stripFileNoise(raw), artistKeySet(artistName), TRACKNO_DISPLAY);
  t = t.replace(/\s*[([]([^)\]]*)[)\]]/g, (m, inner: string) => (isVideoNoise(inner) ? '' : m));
  t = t.replace(/\s+/g, ' ').trim();
  return t || (raw ?? '').trim();
}

/** Chave de identidade da música dentro do artista: mesma chave = mesma música (regras do title_key do extrator). */
export function songTitleKey(title: string, artistName: string): string {
  let t = stripPrefixes(stripFileNoise(title), artistKeySet(artistName));
  t = t.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  t = t.replace(/\s*[([][^)\]]*$/, ' ');                 // parêntese aberto e cortado: "Tédio (Com Um T Bem Grande Pra"
  t = t.split(/\s+-\s+/)[0]!;                               // "Título - Live From Brazil"
  const n = normKey(t);
  let k = n.replace(NOISE, ' ').replace(/\s+/g, ' ').trim() || n;
  const m = new RegExp(`^(.*?)\\s+(${ARTICLES})$`).exec(k);   // "Anjos, Os" -> "os anjos"
  if (m) k = `${m[2]} ${m[1]}`;
  return k.replace(new RegExp(`^${ARTICLES}\\s+`), '');
}

/** "eu sei10" -> "eu sei". Só serve para casar com uma música que já existe sem o número; null se não se aplica. */
export function gluedNumberStem(key: string): string | null {
  const m = /^(.*\p{L})\d{1,3}$/u.exec(key);
  return m && m[1]!.trim().length >= 2 ? m[1]!.trim() : null;
}

const hasUnclosedParen = (t: string) => (t.match(/[([]/g)?.length ?? 0) > (t.match(/[)\]]/g)?.length ?? 0);

/**
 * Penalidade de um título entre versões da MESMA música (menor = melhor): parêntese cortado, número colado
 * (quando a forma sem número existe no grupo), 30 caracteres exatos (corte do ID3v1), sem nenhum acento
 * quando outra versão tem.
 */
export function titlePenalty(title: string, groupKeys: Set<string>, artistName: string, groupHasAccent = false): number {
  let p = 0;
  if (hasUnclosedParen(title)) p += 8;
  const stem = gluedNumberStem(songTitleKey(title, artistName));
  if (stem && groupKeys.has(stem)) p += 8;
  if (title.length === 30) p += 2;
  if (groupHasAccent && stripAccents(title) === title) p += 1;
  return p;
}

export const hasAccent = (s: string) => stripAccents(s) !== s;

/**
 * Duas grafias do mesmo texto, uma com acento e outra com maiúsculas melhores ("Que Pais E Este" e
 * "Que país é este"): devolve os acentos de uma com a caixa da outra ("Que País É Este"). Se não forem
 * o mesmo texto letra a letra, devolve null (não adivinha).
 */
export function mergeSpelling(cased: string, accented: string): string | null {
  const a = [...cased.normalize('NFC')], b = [...accented.normalize('NFC')];
  if (a.length !== b.length) return null;
  let out = '';
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!, y = b[i]!;
    if (stripAccents(x).toLowerCase() !== stripAccents(y).toLowerCase()) return null;
    const isUpper = x !== x.toLowerCase();
    out += isUpper ? y.toUpperCase() : y.toLowerCase();
  }
  return out;
}

/** Título de álbum sem "Artista_" na frente e sem "_" no lugar de espaço ("Eagles_Greatest_Hits_Volume_2"). */
export function cleanAlbumTitle(raw: string, artistName: string): string {
  let t = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const keys = artistKeySet(artistName);
  const compact = (s: string) => normKey(s).replace(/[\s_]/g, '');
  const m = /^(.+?)\s*_\s*(.+)$/.exec(t);   // só "_": "Artista - Título" pode ser o nome real do disco
  if (m && (keys.has(normKey(m[1]!)) || [...keys].some((k) => k.replace(/\s/g, '') === compact(m[1]!)))) t = m[2]!;
  if (t.includes('_')) t = t.replace(/_+/g, ' ');
  return t.replace(/\s+/g, ' ').trim() || (raw ?? '').trim();
}

/** Chave do álbum dentro do artista (album_key do extrator). */
export function albumTitleKey(title: string): string {
  let k = normKey((title ?? '').replace(DASHES, '-').replace(/\//g, ' '));
  k = k.replace(/^(?:19|20)\d{2}\s+/, '');                  // "1997 Uma Outra Estação"
  const m = new RegExp(`^(.*?)\\s+(${ARTICLES})$`).exec(k);   // "Descobrimento do Brasil, O"
  if (m) k = `${m[2]} ${m[1]}`;
  return k.replace(/(?<![\p{L}\p{N}_])p(?![\p{L}\p{N}_])/gu, 'para');
}
