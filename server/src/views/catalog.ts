import { count, esc, fmtDur, page } from './layout.ts';
import { selo, seloMini } from './selo.ts';
import { t, htmlLang, type Key } from '../i18n/index.ts';
import { CONTACT_EMAIL } from '../config/billing.ts';
import type { LyricsContent } from '../services/lyrics.ts';
import { lrcDisplayOf, plainTextOf } from '../services/lyrics.ts';
import type { AlbumPage, AlbumRow, ArtistListItem, ArtistPage, LetterCount } from '../services/artists.ts';
import { ALBUMS_PER_PAGE, ARTISTS_PER_PAGE } from '../services/artists.ts';
import type { SearchResult } from '../services/search.ts';
import { groupSharedAlbums } from '../services/search-group.ts';

const ALBUM_TYPES = ['album', 'ep', 'single', 'compilation', 'live', 'soundtrack'];
export const albumType = (type: string): string | null => (ALBUM_TYPES.includes(type) ? t(`album.type.${type}` as Key) : null);

const icon = (paths: string) =>
  `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const ICON_COPY = icon('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>');
const ICON_DOWN = icon('<path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>');
const ICON_CHEVRON = icon('<path d="M6 9l6 6 6-6"/>');

/** Letra com uma barra compacta: formato (só quando há tempos), tamanho do texto, copiar e baixar. */
export function lyricsPanel(songId: string, content: LyricsContent): string {
  const plain = plainTextOf(content);
  const lrc = lrcDisplayOf(content);
  const id = esc(songId);
  const tabs = lrc ? `<div class="tabs" role="tablist" aria-label="${esc(t('lyrics.format'))}">
      <button type="button" role="tab" id="t-${id}-texto" aria-controls="p-${id}-texto" aria-selected="true" data-tab="texto">${esc(t('lyrics.tabText'))}</button>
      <button type="button" role="tab" id="t-${id}-lrc" aria-controls="p-${id}-lrc" aria-selected="false" data-tab="lrc" tabindex="-1">${esc(t('lyrics.tabLrc'))}</button>
    </div>` : '';
  // O tempo fica no texto (copiar leva o LRC inteiro); o span só o deixa mais discreto na leitura.
  const timed = lrc ? esc(lrc).replace(/^((?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+)/gm, '<span class="ts">$1</span>') : '';
  const pane = lrc ? ` role="tabpanel" id="p-${id}-texto" aria-labelledby="t-${id}-texto"` : '';
  return `<div class="panel" data-song-id="${id}">
  <div class="lyrics-bar">
    ${tabs}
    <div class="lyrics-tools">
      <button type="button" class="tool" data-action="smaller" aria-label="${esc(t('lyrics.smaller'))}"><span class="tool-a" aria-hidden="true">A−</span></button>
      <button type="button" class="tool" data-action="larger" aria-label="${esc(t('lyrics.larger'))}"><span class="tool-a is-big" aria-hidden="true">A+</span></button>
      <button type="button" class="tool" data-action="copy" aria-label="${esc(t('lyrics.copy'))}">${ICON_COPY}<span class="tool-label" data-label>${esc(t('lyrics.copy'))}</span></button>
      <details class="menu" data-menu>
        <summary class="tool" aria-label="${esc(t('lyrics.download'))}">${ICON_DOWN}<span class="tool-label">${esc(t('lyrics.download'))}</span></summary>
        <ul class="menu-list">
          <li><a href="/download/letra/${id}.txt" download>${esc(t('lyrics.downloadTxt'))}</a></li>
          ${lrc ? `<li><a href="/download/letra/${id}.lrc" download>${esc(t('lyrics.downloadLrc'))}</a></li>` : ''}
        </ul>
      </details>
    </div>
  </div>
  <p class="status" aria-live="polite" data-status></p>
  <div class="lyrics" data-pane="texto"${pane}>${plain ? esc(plain) : `<span class="muted">${esc(t('lyrics.unavailable'))}</span>`}</div>
  ${lrc ? `<div class="lyrics" role="tabpanel" id="p-${id}-lrc" aria-labelledby="t-${id}-lrc" data-pane="lrc" hidden>${timed}</div>` : ''}
</div>`;
}

function seloCards(list: ArtistListItem[]): string {
  return list.map((a) => `
    <li><a class="selo-link" href="/artista/${esc(a.slug)}">${selo(a, count('count.songs', a.songs))}</a></li>`).join('');
}

/** Índice de A a Z: a altura da barra é a quantidade de artistas da inicial. */
function azIndex(letters: LetterCount[], href: (l: string) => string, current: string | null = null): string {
  const by = new Map(letters.map((x) => [x.l, x.n]));
  const max = Math.max(1, ...by.values());
  return `<ol class="az">${LETTERS.map((l) => {
    const n = by.get(l) ?? 0;
    if (!n) return `<li class="az-off" aria-hidden="true"><span>${l}</span></li>`;
    const h = Math.max(3, Math.round((n / max) * 40));
    return `<li><a href="${href(l)}"${l === current ? ' aria-current="page"' : ''} aria-label="${l}, ${count('count.artists', n)}"><svg aria-hidden="true" viewBox="0 0 10 40" preserveAspectRatio="none"><rect x="0" y="${40 - h}" width="10" height="${h}"/></svg><span aria-hidden="true">${l}</span></a></li>`;
  }).join('')}</ol>`;
}

function searchForm(id: string, q = '', focus = false): string {
  return `<form class="big-search" action="/busca" role="search">
    <label class="sr-only" for="${id}">${esc(t('search.label'))}</label>
    <input id="${id}" name="q" type="search" value="${esc(q)}" placeholder="${esc(t('home.searchPlaceholder'))}" autocomplete="off" enterkeyhint="search" maxlength="200"${focus ? ' autofocus' : ''}>
    <button class="btn" type="submit">${esc(t('search.label'))}</button>
  </form>`;
}

const HOME_ROW = 6;

export function homePage(artists: ArtistListItem[]): string {
  const pick = (l: ArtistListItem[]) => [...l].sort((x, y) => Number(y.has_photo) - Number(x.has_photo) || y.songs - x.songs).slice(0, HOME_ROW);
  const br = pick(artists.filter((a) => a.country_code === 'BR'));
  const intl = pick(artists.filter((a) => a.country_code !== 'BR'));
  const songs = artists.reduce((n, a) => n + a.songs, 0);
  const letters = new Map<string, number>();
  for (const a of artists) { const l = firstLetter(a.name); letters.set(l, (letters.get(l) ?? 0) + 1); }
  const row = (title: string, list: ArtistListItem[], href: string) => list.length ? `
<section class="shelf">
  <div class="shelf-head"><h2>${esc(title)}</h2><a class="link-more" href="${href}">${esc(t('home.seeAll'))}</a></div>
  <ul class="selos">${seloCards(list)}</ul>
</section>` : '';
  const band = `<h1>${esc(t('home.h1'))}</h1>
  ${searchForm('hq')}
  <p class="band-note">${esc(t('home.sub'))}${artists.length ? ` ${esc(t('home.stats', { songs: count('count.songs', songs), artists: count('count.artists', artists.length) }))}` : ''}</p>`;
  const body = artists.length ? `
${row(t('home.br'), br, '/artistas?pais=BR')}
<nav class="shelf" aria-labelledby="az-t">
  <div class="shelf-head"><h2 id="az-t">${esc(t('home.az'))}</h2><a class="link-more" href="/artistas">${esc(t('home.seeAll'))}</a></div>
  ${azIndex([...letters].map(([l, n]) => ({ l, n })), (l) => `/artistas?letra=${encodeURIComponent(l)}`)}
</nav>
${row(t('home.intl'), intl, '/artistas?pais=INT')}`
    : `<section class="empty-state"><h2>${esc(t('home.emptyTitle'))}</h2><p>${esc(t('home.emptyText'))}</p></section>`;
  return page(t('home.title'), body, { active: 'inicio', description: t('home.description'), band, noSearch: true });
}

const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
export const firstLetter = (name: string): string => {
  const c = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/^(the|os|as|o|a)\s+/i, '').charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
};

/** Números de página a mostrar: 1, …, vizinhas da atual, …, última. */
export function pageWindow(page: number, pages: number): (number | null)[] {
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const nums = [...set].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  nums.forEach((n, i) => { if (i && n - nums[i - 1]! > 1) out.push(null); out.push(n); });
  return out;
}

export function pagination(page: number, pages: number, href: (p: number) => string): string {
  if (pages <= 1) return '';
  const prev = page > 1
    ? `<a class="pg pg-nav" href="${href(page - 1)}" rel="prev"><span aria-hidden="true">‹</span> ${esc(t('pg.prev'))}</a>`
    : `<span class="pg pg-nav is-off" aria-hidden="true">‹ ${esc(t('pg.prev'))}</span>`;
  const next = page < pages
    ? `<a class="pg pg-nav" href="${href(page + 1)}" rel="next">${esc(t('pg.next'))} <span aria-hidden="true">›</span></a>`
    : `<span class="pg pg-nav is-off" aria-hidden="true">${esc(t('pg.next'))} ›</span>`;
  const nums = pageWindow(page, pages).map((n) => n === null
    ? '<span class="pg-gap" aria-hidden="true">…</span>'
    : n === page
      ? `<span class="pg is-on" aria-current="page">${n}</span>`
      : `<a class="pg" href="${href(n)}" aria-label="${esc(t('pg.page', { n }))}">${n}</a>`).join('');
  return `<nav class="pagination" aria-label="${esc(t('pg.label'))}">${prev}<span class="pg-nums">${nums}</span><span class="pg-info">${esc(t('pg.of', { n: page, total: pages }))}</span>${next}</nav>`;
}

export function artistsPage(data: ArtistPage, opts: { letra: string | null; pais: 'BR' | 'INT' | null }): string {
  const qs = (o: { letra?: string | null; pais?: string | null; pagina?: number }) => {
    const p = new URLSearchParams();
    const letra = o.letra === undefined ? opts.letra : o.letra;
    const pais = o.pais === undefined ? opts.pais : o.pais;
    if (pais) p.set('pais', pais);
    if (letra) p.set('letra', letra);
    if (o.pagina && o.pagina > 1) p.set('pagina', String(o.pagina));
    const s = p.toString();
    return `/artistas${s ? `?${s}` : ''}`;
  };
  const seg = (label: string, val: 'BR' | 'INT' | null) =>
    `<a class="seg${opts.pais === val ? ' is-on' : ''}" href="${qs({ pais: val, letra: null })}"${opts.pais === val ? ' aria-current="page"' : ''}>${label}</a>`;
  const from = (data.page - 1) * ARTISTS_PER_PAGE + 1;
  const to = from + data.items.length - 1;
  // Agrupa pela inicial (a consulta já vem nessa ordem).
  const groups: { l: string; items: ArtistListItem[] }[] = [];
  for (const a of data.items) {
    const l = firstLetter(a.name);
    if (groups.at(-1)?.l !== l) groups.push({ l, items: [] });
    groups.at(-1)!.items.push(a);
  }
  const body = `
<header class="page-head">
  <h1>${esc(t('artists.title'))}</h1>
  <p class="page-sub">${count('count.artists', data.total)}${opts.letra ? esc(t('artists.withLetter', { l: opts.letra })) : ''}${data.pages > 1 ? esc(t('artists.showing', { from, to })) : ''}</p>
</header>
<nav class="segmented" aria-label="${esc(t('artists.origin'))}">${seg(esc(t('artists.all')), null)}${seg(esc(t('artists.brazilian')), 'BR')}${seg(esc(t('artists.international')), 'INT')}</nav>
<nav aria-label="${esc(t('artists.byLetter'))}">${azIndex(data.letters, (l) => qs({ letra: opts.letra === l ? null : l }), opts.letra)}</nav>
${data.items.length ? `${groups.map((g) => `<section class="name-group"><h2>${g.l}</h2><ul class="names">${g.items.map((a) =>
    `<li><a href="/artista/${esc(a.slug)}">${seloMini(a.slug)}<span class="name">${esc(a.name)}</span><span class="qty" aria-label="${count('count.songs', a.songs)}">${a.songs.toLocaleString(htmlLang())}</span></a></li>`).join('')}</ul></section>`).join('')}
${pagination(data.page, data.pages, (p) => qs({ pagina: p }))}`
    : `<section class="empty-state"><p>${esc(t('artists.emptyFilter'))}</p><p><a class="btn" href="/artistas">${esc(t('home.seeAll'))}</a></p></section>`}`;
  return page(data.page > 1 ? t('artists.pageTitle', { n: data.page }) : t('artists.title'), body, { active: 'artistas' });
}

export interface ArtistView {
  name: string; slug: string; bio: string | null; country_code: string | null; image_key: string | null; image_sha256?: string | null;
}
export type Album = Pick<AlbumRow, 'id' | 'title' | 'slug' | 'type' | 'tracks'> & Partial<Pick<AlbumRow, 'cover_key' | 'cover_sha256' | 'track_count'>>;

/** Capa do álbum (proxy /media/albuns/:id/capa) ou um quadrado com a inicial. Sem capa, o catálogo usa o selo; a inicial é do admin. */
export function albumCover(al: { id: string; title: string; cover_key?: string | null; cover_sha256?: string | null }, cls: string, size: number, eager = false): string {
  if (al.cover_key) {
    const v = al.cover_sha256 ? `?v=${esc(al.cover_sha256.slice(0, 10))}` : '';
    return `<img class="cover ${cls}" src="/media/albuns/${esc(al.id)}/capa${v}" alt="" width="${size}" height="${size}" ${eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
  }
  const ini = al.title.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase() || '♪';
  return `<span class="cover cover-fallback ${cls}" aria-hidden="true">${esc(ini)}</span>`;
}

function trackList(artistSlug: string, al: Album): string {
  return `<ol class="tracks">${al.tracks.map((tr) => `
    <li><a href="/musica/${esc(artistSlug)}/${esc(tr.slug)}">
      <span class="num">${tr.track_number}</span>
      <span class="ttl">${esc(tr.title)}</span>
      ${tr.has_lyrics ? '' : `<span class="no-lyrics">${esc(t('track.noLyrics'))}</span>`}
      <span class="dur">${esc(fmtDur(tr.duration_seconds))}</span>
    </a></li>`).join('')}
  </ol>`;
}

const albumHref = (artistSlug: string, al: { slug: string }) => `/album/${esc(artistSlug)}/${esc(al.slug)}`;
const albumEditLink = (artistSlug: string, al: { slug: string }, cls = 'btn btn-ghost btn-sm') =>
  `<!--ADMINONLY--><a class="${cls}" href="/admin/album/${esc(artistSlug)}/${esc(al.slug)}/editar">${esc(t('album.edit'))}</a><!--/ADMINONLY-->`;

/** Álbum recolhido: abre no toque e mostra as faixas; a página completa fica em "ver álbum". */
function albumBlock(artistSlug: string, al: Album, open: boolean): string {
  const total = al.track_count ?? al.tracks.length;
  return `
    <details class="album"${open ? ' open' : ''}>
      <summary>
        ${al.cover_key ? albumCover(al, 'cover-sm', 56) : seloMini(artistSlug, 'is-mid')}
        <span class="album-text"><span class="album-title">${esc(al.title)}</span>
        <span class="album-meta">${albumType(al.type) ? `${esc(albumType(al.type))} · ` : ''}${count('count.songs', total)}</span></span>
        <span class="chev">${ICON_CHEVRON}</span>
      </summary>
      ${trackList(artistSlug, al)}
      <p class="album-more"><a class="link-more" href="${albumHref(artistSlug, al)}">${esc(total > al.tracks.length ? t('album.seeAll', { n: total }) : t('album.open'))}</a>${albumEditLink(artistSlug, al)}</p>
    </details>`;
}

export function artistPage(a: ArtistView, d: AlbumPage): string {
  const href = (p: number) => `/artista/${esc(a.slug)}${p > 1 ? `?pagina=${p}` : ''}#discografia`;
  const from = (d.page - 1) * ALBUMS_PER_PAGE + 1;
  const to = from + d.albums.length - 1;
  const songs = count('count.songs', d.totalSongs);
  const body = `
<header class="work-head">
  <div class="work-art" aria-hidden="true">${selo({ name: a.name, slug: a.slug, has_photo: !!a.image_key, photo_v: a.image_sha256?.slice(0, 10) ?? null }, songs, true)}</div>
  <div class="work-info">
    <h1>${esc(a.name)}</h1>
    <p class="page-sub">${count('count.albums', d.totalAlbums)} · ${songs}</p>
    ${a.bio ? `<p class="bio">${esc(a.bio)}</p>` : ''}
    <!--ADMINONLY--><p class="work-actions"><a class="btn btn-ghost" href="/admin/artistas/${esc(a.slug)}/editar">${esc(t('artist.edit'))}</a></p><!--/ADMINONLY-->
  </div>
</header>
<section class="discography" id="discografia">
  <h2>${esc(t('artist.discography'))}${d.pages > 1 ? ` <small>${esc(t('artist.albumsShowing', { from, to, total: d.totalAlbums }))}</small>` : ''}</h2>
  ${d.albums.map((al, i) => albumBlock(a.slug, al, i === 0)).join('') || `<section class="empty-state"><p>${esc(t('artist.noSongs'))}</p></section>`}
  ${pagination(d.page, d.pages, href)}
</section>`;
  const title = d.page > 1 ? t('artist.pageTitle', { name: a.name, n: d.page }) : a.name;
  return page(title, body, { active: 'artistas', description: a.bio ? a.bio.slice(0, 155) : t('artist.description', { name: a.name }) });
}

export function albumPage(a: ArtistView, al: Album): string {
  const total = al.tracks.reduce((n, t) => n + (t.duration_seconds ?? 0), 0);
  const songs = count('count.songs', al.tracks.length).replace(' ', '\u00a0');
  const kind = albumType(al.type);
  const body = `
<header class="work-head">
  <div class="work-art" aria-hidden="true">${al.cover_key ? albumCover(al, 'cover-lg', 220, true) : selo({ name: al.title, slug: a.slug }, songs)}</div>
  <div class="work-info">
    <h1>${esc(al.title)}</h1>
    <p class="page-sub"><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a> · ${kind ? `${esc(kind)} · ` : ''}${songs}${total ? ` · ${esc(t('count.minutes', { n: Math.round(total / 60) }))}` : ''}</p>
    <!--ADMINONLY--><p class="work-actions">${albumEditLink(a.slug, al, 'btn btn-ghost').replace(/<!--\/?ADMINONLY-->/g, '')}</p><!--/ADMINONLY-->
  </div>
</header>
<div class="album-tracks">${trackList(a.slug, al)}</div>`;
  return page(`${al.title} — ${a.name}`, body, { active: 'artistas', description: t('album.description', { album: al.title, artist: a.name }) });
}

/** Faixas do álbum mostradas ao lado da letra. */
const ALBUM_NEXT = 10;

/** Fonte da letra e canal para erro/remoção, logo abaixo da letra (F3.5). Sem fonte registrada, só o canal. */
export function sourceLine(songTitle: string, artistName: string, source: string | null): string {
  const subject = encodeURIComponent(t('song.reportSubject', { song: songTitle, artist: artistName }));
  const src = source === 'lrclib' ? t('song.sourceCommunity', { source: 'LRCLIB' }) : source ? t('song.source', { source }) : '';
  return `<p class="lyrics-source">${src ? `${esc(src)} · ` : ''}<a href="mailto:${esc(CONTACT_EMAIL)}?subject=${subject}">${esc(t('song.report'))}</a></p>`;
}

export function songPage(
  artistSlug: string, artistName: string,
  song: { id: string; title: string; slug: string; duration_seconds?: number | null },
  album: { title: string; slug: string; tracks?: { title: string; slug: string; track_number: number }[] } | null,
  content: LyricsContent | null,
  artistSongs: { title: string; slug: string }[] = [],
  lyricsSource: string | null = null,
): string {
  // Próximas faixas do álbum a partir da atual, dando a volta no fim.
  const tracks = album?.tracks ?? [];
  const at = tracks.findIndex((o) => o.slug === song.slug);
  const others = [...tracks.slice(at + 1), ...tracks.slice(0, Math.max(at, 0))].slice(0, ALBUM_NEXT);
  const link = (o: { slug: string; title: string }, num = '') =>
    `<li><a href="/musica/${esc(artistSlug)}/${esc(o.slug)}">${num}<span class="ttl">${esc(o.title)}</span></a></li>`;
  const albumUrl = album ? `/album/${esc(artistSlug)}/${esc(album.slug)}` : '';
  const aside = `${others.length ? `<section class="more"><h2>${esc(t('song.moreFrom', { album: album!.title }))}</h2><ul class="tracks">${
    others.map((o) => link(o, `<span class="num">${o.track_number}</span>`)).join('')}</ul>
  <p><a class="link-more" href="${albumUrl}">${esc(t('album.seeAll', { n: tracks.length }))}</a></p></section>` : ''}
${artistSongs.length ? `<section class="more"><h2>${esc(t('song.moreFromArtist', { artist: artistName }))}</h2><ul class="tracks">${artistSongs.map((o) => link(o)).join('')}</ul>
  <p><a class="link-more" href="/artista/${esc(artistSlug)}">${esc(t('song.allFromArtist', { artist: artistName }))}</a></p></section>` : ''}`;
  const body = `
<div class="song">
  <article class="song-main">
    <header class="song-head">
      ${seloMini(artistSlug, 'is-big')}
      <div class="song-head-text">
        <h1>${esc(song.title)}</h1>
        <p class="page-sub"><a href="/artista/${esc(artistSlug)}">${esc(artistName)}</a>${album ? ` · <a href="${albumUrl}">${esc(album.title)}</a>` : ''}${song.duration_seconds
    ? ` · <span class="dur"><span class="sr-only">${esc(t('song.duration'))} </span>${esc(fmtDur(song.duration_seconds))}</span>` : ''}</p>
      </div>
    </header>
    ${content ? `<div class="song-lyrics">${lyricsPanel(song.id, content)}</div>${sourceLine(song.title, artistName, lyricsSource)}` : `<section class="empty-state"><p>${esc(t('lyrics.notPublished'))}</p><p><a class="btn btn-ghost" href="/artista/${esc(artistSlug)}">${esc(t('lyrics.otherSongs'))}</a></p></section>`}
  </article>
  ${aside.trim() ? `<aside class="song-side">${aside}</aside>` : ''}
</div>`;
  return page(`${song.title} — ${artistName}`, body, { active: 'artistas', description: t('song.description', { song: song.title, artist: artistName }) });
}

// Nomes próprios: não se traduzem. Cada um traz resultado no catálogo atual.
const SEARCH_EXAMPLES = ['Legião Urbana', 'Tempo Perdido', 'legiao urbana tempo perdido', 'Elis Regina', 'Roberto Carlos', 'Queen', 'Bohemian Rhapsody', 'Acústico MTV'];

export function searchPage(q: string, r: SearchResult, all = false): string {
  const total = r.totals.artists + r.totals.albums + r.totals.songs;
  const searched = q.length >= 2;
  const head = (title: Key, shown: number, n: number) =>
    `<h2>${esc(t(title))} <small>${esc(shown < n ? t('search.showing', { n: shown, total: n.toLocaleString(htmlLang()) }) : n.toLocaleString(htmlLang()))}</small></h2>`;
  const song = (s: { title: string; slug: string; artist: string; artist_slug: string }) =>
    `<li><a href="/musica/${esc(s.artist_slug)}/${esc(s.slug)}">${seloMini(s.artist_slug)}<span class="hit"><span class="ttl">${esc(s.title)}</span><span class="by">${esc(s.artist)}</span></span></a></li>`;
  let body = `
<header class="page-head search-head"><h1>${esc(searched ? t('search.resultsFor', { q }) : t('search.title'))}</h1>${searchForm('bq', q, !q)}</header>`;
  if (searched && total) {
    if (r.artists.length) body += `<section class="result">${head('search.artists', r.artists.length, r.totals.artists)}
  <ul class="artist-hits">${r.artists.map((a) => `<li><a href="/artista/${esc(a.slug)}">${seloMini(a.slug, 'is-mid')}<span class="hit"><span class="ttl">${esc(a.name)}</span><span class="by">${count('count.songs', a.songs)}</span></span></a></li>`).join('')}</ul></section>`;
    const songs = r.songs.length ? `<section class="result">${head('search.songs', r.songs.length, r.totals.songs)}<ul class="hits">${r.songs.map(song).join('')}</ul></section>` : '';
    // Disco de dois ou mais artistas aparece uma vez, com o link do álbum em cada artista.
    const albums = r.albums.length ? `<section class="result">${head('search.albums', r.albums.length, r.totals.albums)}<ul class="hits">${groupSharedAlbums(r.albums).map((a) => a.artists.length === 1
      ? `<li><a href="/album/${esc(a.artists[0]!.slug)}/${esc(a.slug)}">${seloMini(a.artists[0]!.slug)}<span class="hit"><span class="ttl">${esc(a.title)}</span><span class="by">${esc(a.artists[0]!.name)}</span></span></a></li>`
      : `<li class="hit-shared">${seloMini(a.artists[0]!.slug)}<span class="hit"><a class="ttl" href="/album/${esc(a.artists[0]!.slug)}/${esc(a.slug)}">${esc(a.title)}</a><span class="by">${a.artists.map((ar) => `<a href="/album/${esc(ar.slug)}/${esc(a.slug)}">${esc(ar.name)}</a>`).join(' · ')}</span></span></li>`).join('')}</ul></section>` : '';
    body += `<div class="${songs && albums ? 'result-cols' : ''}">${songs}${albums}</div>`;
    const cut = r.artists.length < r.totals.artists || r.albums.length < r.totals.albums || r.songs.length < r.totals.songs;
    if (cut) body += all ? `<p class="result-more muted">${esc(t('search.refine'))}</p>`
      : `<p class="result-more"><a class="btn btn-ghost" href="/busca?q=${encodeURIComponent(q)}&amp;tudo=1">${esc(t('search.more'))}</a></p>`;
  } else if (searched) {
    const sug = r.suggestions;
    body += `<section class="no-result"><p>${esc(t('search.nothing'))}</p>
  ${sug.artists.length || sug.songs.length ? `<h2>${esc(t('search.similar'))}</h2><ul class="hits">${sug.artists.map((a) => `<li><a href="/artista/${esc(a.slug)}">${seloMini(a.slug)}<span class="hit"><span class="ttl">${esc(a.name)}</span><span class="by">${esc(t('search.artists'))}</span></span></a></li>`).join('')}${sug.songs.map(song).join('')}</ul>` : ''}
  <p><a class="btn btn-ghost" href="/artistas">${esc(t('search.seeArtists'))}</a></p></section>`;
  } else {
    if (q) body += `<p class="muted">${esc(t('search.min'))}</p>`;
    // Estado vazio: dicas e exemplos que existem no catálogo (conferidos em produção em 2026-12-08).
    body += `<section class="search-tips">
  <h2>${esc(t('search.tipsTitle'))}</h2>
  <ul class="tips"><li>${esc(t('search.tipName'))}</li><li>${esc(t('search.tipAccent'))}</li></ul>
  <h2>${esc(t('search.examples'))}</h2>
  <ul class="search-examples">${SEARCH_EXAMPLES.map((e) => `<li><a class="btn btn-ghost" href="/busca?q=${encodeURIComponent(e)}">${esc(e)}</a></li>`).join('')}</ul>
</section>`;
  }
  return page(q ? t('search.pageTitle', { q }) : t('search.title'), body, { q, active: 'busca', noSearch: true });
}
