import { artistAvatar, count, esc, fmtDur, page } from './layout.ts';
import { t, type Key } from '../i18n/index.ts';
import { CONTACT_EMAIL } from '../config/billing.ts';
import type { LyricsContent } from '../services/lyrics.ts';
import { lrcDisplayOf, plainTextOf } from '../services/lyrics.ts';
import type { AlbumPage, AlbumRow, ArtistListItem, ArtistPage } from '../services/artists.ts';
import { ALBUMS_PER_PAGE, ARTISTS_PER_PAGE } from '../services/artists.ts';
import { groupSharedAlbums } from '../services/search-group.ts';

const ALBUM_TYPES = ['album', 'ep', 'single', 'compilation', 'live', 'soundtrack'];
export const albumType = (type: string): string | null => (ALBUM_TYPES.includes(type) ? t(`album.type.${type}` as Key) : null);

/** Painel de letra: abas Texto / LRC, copiar e baixar. Carregado sob demanda pelo app.js quando não vier preenchido. */
export function lyricsPanel(songId: string, content: LyricsContent | null): string {
  const plain = content ? plainTextOf(content) : null;
  const lrc = content ? lrcDisplayOf(content) : null;
  const loaded = content ? ' data-loaded="1"' : '';
  // Sem conteúdo = painel sob demanda (lista de faixas): o JS busca a letra ao abrir. Até lá diz "Carregando",
  // não "não disponível" (quem lê o HTML sem JS, como o Google, via todas as letras como inexistentes).
  const empty = (key: Key) => `<span class="muted">${esc(t(content ? key : 'lyrics.loading'))}</span>`;
  return `<div class="panel" data-song-id="${esc(songId)}"${loaded}>
  <div class="tabs" role="tablist" aria-label="${esc(t('lyrics.format'))}">
    <button type="button" role="tab" id="t-${esc(songId)}-texto" aria-controls="p-${esc(songId)}-texto" aria-selected="true" data-tab="texto">${esc(t('lyrics.tabText'))}</button>
    <button type="button" role="tab" id="t-${esc(songId)}-lrc" aria-controls="p-${esc(songId)}-lrc" aria-selected="false" data-tab="lrc" tabindex="-1">${esc(t('lyrics.tabLrc'))}</button>
  </div>
  <div class="actions">
    <button type="button" class="btn" data-action="copy">${esc(t('lyrics.copy'))}</button>
    <a class="btn btn-ghost" href="/download/letra/${esc(songId)}.txt" download>${esc(t('lyrics.downloadTxt'))}</a>
    <a class="btn btn-ghost" href="/download/letra/${esc(songId)}.lrc" download>${esc(t('lyrics.downloadLrc'))}</a>
  </div>
  <pre class="lyrics" role="tabpanel" id="p-${esc(songId)}-texto" aria-labelledby="t-${esc(songId)}-texto" data-pane="texto">${plain ? esc(plain) : empty('lyrics.unavailable')}</pre>
  <pre class="lyrics" role="tabpanel" id="p-${esc(songId)}-lrc" aria-labelledby="t-${esc(songId)}-lrc" data-pane="lrc" hidden>${lrc ? esc(lrc) : empty('lyrics.noSynced')}</pre>
  <p class="status" aria-live="polite" data-status></p>
</div>`;
}

function artistCards(list: ArtistListItem[]): string {
  return list.map((a) => `
    <li><a class="card is-link" href="/artista/${esc(a.slug)}" title="${esc(a.name)}">
      ${artistAvatar(a, 'card-art', 160)}
      <span class="card-name">${esc(a.name)}</span>
      <span class="card-sub">${count('count.songs', a.songs)}${a.country_code ? ` · ${esc(a.country_code)}` : ''}</span>
    </a></li>`).join('');
}

export function homePage(artists: ArtistListItem[]): string {
  const withPhoto = (l: ArtistListItem[]) => [...l].sort((x, y) => Number(y.has_photo) - Number(x.has_photo) || y.songs - x.songs);
  const br = withPhoto(artists.filter((a) => a.country_code === 'BR')).slice(0, 12);
  const intl = withPhoto(artists.filter((a) => a.country_code !== 'BR')).slice(0, 12);
  const songs = artists.reduce((n, a) => n + a.songs, 0);
  const row = (title: string, list: ArtistListItem[], href: string) => list.length ? `
<section class="shelf">
  <div class="shelf-head"><h2>${title}</h2><a class="link-more" href="${href}">${esc(t('home.seeAll'))}</a></div>
  <ul class="grid" aria-label="${esc(title)}">${artistCards(list)}</ul>
</section>` : '';
  const body = `
<section class="hero-card">
  <p class="eyebrow">Notara</p>
  <h1>${esc(t('home.h1'))}</h1>
  <p class="hero-sub">${esc(t('home.sub'))}</p>
  <form class="hero-search" action="/busca" role="search">
    <label class="sr-only" for="hq">${esc(t('search.label'))}</label>
    <input id="hq" name="q" type="search" placeholder="${esc(t('home.searchPlaceholder'))}" autocomplete="off" enterkeyhint="search">
    <button class="btn" type="submit">${esc(t('search.label'))}</button>
  </form>
  <p class="hero-chips"><span class="hero-chip">${count('count.artists', artists.length)}</span><span class="hero-chip">${count('count.songs', songs)}</span></p>
</section>
${row(t('home.br'), br, '/artistas?pais=BR')}
${row(t('home.intl'), intl, '/artistas?pais=INT')}
${artists.length ? '' : `<section class="empty-state"><h2>${esc(t('home.emptyTitle'))}</h2><p>${esc(t('home.emptyText'))}</p></section>`}`;
  return page(t('home.title'), body, { active: 'inicio', description: t('home.description') });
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
  const present = new Set(data.letters);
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
  const letters = LETTERS.map((l) => present.has(l)
    ? `<a class="letter${opts.letra === l ? ' is-on' : ''}" href="${qs({ letra: opts.letra === l ? null : l })}"${opts.letra === l ? ' aria-current="page"' : ''}>${l}</a>`
    : `<span class="letter is-off" aria-hidden="true">${l}</span>`).join('');
  const from = (data.page - 1) * ARTISTS_PER_PAGE + 1;
  const to = from + data.items.length - 1;
  const body = `
<header class="page-head">
  <p class="eyebrow">${esc(t('artists.eyebrow'))}</p>
  <h1>${esc(t('artists.title'))}</h1>
  <p class="page-sub">${count('count.artists', data.total)}${opts.letra ? esc(t('artists.withLetter', { l: opts.letra })) : ''}${data.total ? esc(t('artists.showing', { from, to })) : ''}.</p>
</header>
<nav class="segmented" aria-label="${esc(t('artists.origin'))}">${seg(esc(t('artists.all')), null)}${seg(esc(t('artists.brazilian')), 'BR')}${seg(esc(t('artists.international')), 'INT')}</nav>
<nav class="letters" aria-label="${esc(t('artists.byLetter'))}">${letters}</nav>
${data.items.length ? `<ul class="grid" aria-label="${esc(t('artists.title'))}">${artistCards(data.items)}</ul>
${pagination(data.page, data.pages, (p) => qs({ pagina: p }))}`
    : `<section class="empty-state"><p>${esc(t('artists.emptyFilter'))}</p><p><a class="btn" href="/artistas">${esc(t('home.seeAll'))}</a></p></section>`}`;
  return page(data.page > 1 ? t('artists.pageTitle', { n: data.page }) : t('artists.title'), body, { active: 'artistas' });
}

export interface ArtistView {
  name: string; slug: string; bio: string | null; country_code: string | null; image_key: string | null; image_sha256?: string | null;
}
export type Album = Pick<AlbumRow, 'id' | 'title' | 'slug' | 'type' | 'tracks'> & Partial<Pick<AlbumRow, 'cover_key' | 'cover_sha256' | 'track_count'>>;

/** Capa do álbum (proxy /media/albuns/:id/capa) ou um quadrado com a inicial. */
export function albumCover(al: { id: string; title: string; cover_key?: string | null; cover_sha256?: string | null }, cls: string, size: number, eager = false): string {
  if (al.cover_key) {
    const v = al.cover_sha256 ? `?v=${esc(al.cover_sha256.slice(0, 10))}` : '';
    return `<img class="cover ${cls}" src="/media/albuns/${esc(al.id)}/capa${v}" alt="" width="${size}" height="${size}" ${eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
  }
  const ini = al.title.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase() || '♪';
  return `<span class="cover cover-fallback ${cls}" aria-hidden="true">${esc(ini)}</span>`;
}

function trackList(artistSlug: string, al: Album): string {
  return `<ol class="tracks">
    ${al.tracks.map((tr) => `
    <li>
      <details class="track" data-song-id="${esc(tr.song_id)}">
        <summary>
          <span class="num">${tr.track_number}</span>
          <span class="ttl" title="${esc(tr.title)}">${esc(tr.title)}</span>
          <span class="dur">${esc(fmtDur(tr.duration_seconds))}</span>
          ${tr.has_lyrics ? `<span class="chip">${esc(t('track.lyrics'))}</span>` : `<span class="chip chip-off">${esc(t('track.noLyrics'))}</span>`}
        </summary>
        <p class="track-link"><a href="/musica/${esc(artistSlug)}/${esc(tr.slug)}">${esc(t('track.open'))}</a></p>
        ${lyricsPanel(tr.song_id, null)}
      </details>
    </li>`).join('')}
  </ol>`;
}

const albumHref = (artistSlug: string, al: { slug: string }) => `/album/${esc(artistSlug)}/${esc(al.slug)}`;
const albumEditLink = (artistSlug: string, al: { slug: string }, cls = 'btn btn-ghost btn-sm') =>
  `<!--ADMINONLY--><a class="${cls}" href="/admin/album/${esc(artistSlug)}/${esc(al.slug)}/editar">${esc(t('album.edit'))}</a><!--/ADMINONLY-->`;

function albumBlock(artistSlug: string, al: Album): string {
  const total = al.track_count ?? al.tracks.length;
  const more = total > al.tracks.length
    ? `<p class="album-more"><a class="link-more" href="${albumHref(artistSlug, al)}">${esc(t('album.seeAll', { n: total }))}</a></p>` : '';
  return `
    <article class="album" aria-labelledby="al-${esc(al.id)}">
      <header class="album-head">
        <a class="album-cover-link" href="${albumHref(artistSlug, al)}" tabindex="-1" aria-hidden="true">${albumCover(al, 'cover-sm', 64)}</a>
        <div class="album-head-text">
          <h2 id="al-${esc(al.id)}"><a href="${albumHref(artistSlug, al)}">${esc(al.title)}</a></h2>
          <p class="album-meta">${albumType(al.type) ? `<span class="tag">${esc(albumType(al.type))}</span>` : ''}<span class="muted">${count('count.songs', total)}</span>${albumEditLink(artistSlug, al)}</p>
        </div>
      </header>
      ${trackList(artistSlug, al)}
      ${more}
    </article>`;
}

function artistHero(a: ArtistView, meta: string): string {
  // Foto do topo: carrega já (não lazy), é o primeiro elemento visível.
  const avatar = artistAvatar({ name: a.name, slug: a.slug, has_photo: !!a.image_key, photo_v: a.image_sha256?.slice(0, 10) ?? null }, 'photo', 240)
    .replace('loading="lazy"', 'loading="eager" fetchpriority="high"');
  return `
<section class="hero">
  ${avatar}
  <div class="hero-info">
    <p class="eyebrow">${esc(t('artist.eyebrow'))}${a.country_code ? ` · ${esc(a.country_code)}` : ''}</p>
    <h1>${esc(a.name)}</h1>
    ${a.bio ? `<p class="bio">${esc(a.bio)}</p>` : `<p class="bio muted">${esc(t('artist.bioSoon'))}</p>`}
    <p class="meta">${meta}</p>
    <!--ADMINONLY--><p class="hero-actions"><a class="btn btn-ghost" href="/admin/artistas/${esc(a.slug)}/editar">${esc(t('artist.edit'))}</a></p><!--/ADMINONLY-->
  </div>
</section>`;
}

export function artistPage(a: ArtistView, d: AlbumPage): string {
  const href = (p: number) => `/artista/${esc(a.slug)}${p > 1 ? `?pagina=${p}` : ''}#discografia`;
  const from = (d.page - 1) * ALBUMS_PER_PAGE + 1;
  const to = from + d.albums.length - 1;
  const body = `${artistHero(a, `${count('count.albums', d.totalAlbums)} · ${count('count.songs', d.totalSongs)}`)}
<section class="discography" id="discografia" aria-label="${esc(t('artist.discography'))}">
  ${d.pages > 1 ? `<h2 class="section-title">${esc(t('artist.discography'))} <small class="muted">${esc(t('artist.albumsShowing', { from, to, total: d.totalAlbums }))}</small></h2>` : ''}
  ${d.albums.map((al) => albumBlock(a.slug, al)).join('') || `<section class="empty-state"><p>${esc(t('artist.noSongs'))}</p></section>`}
  ${pagination(d.page, d.pages, href)}
</section>`;
  const title = d.page > 1 ? t('artist.pageTitle', { name: a.name, n: d.page }) : a.name;
  return page(title, body, { active: 'artistas', description: a.bio ? a.bio.slice(0, 155) : t('artist.description', { name: a.name }) });
}

export function albumPage(a: ArtistView, al: Album): string {
  const total = al.tracks.reduce((n, t) => n + (t.duration_seconds ?? 0), 0);
  const body = `
<nav class="crumbs" aria-label="${esc(t('crumbs'))}"><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></nav>
<header class="album-hero">
  ${albumCover(al, 'cover-lg', 220, true)}
  <div class="album-hero-info">
    <p class="eyebrow">${esc(albumType(al.type) ?? t('album.type.album'))}</p>
    <h1>${esc(al.title)}</h1>
    <p class="page-sub"><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a> · ${count('count.songs', al.tracks.length)}${total ? ` · ${esc(t('count.minutes', { n: Math.round(total / 60) }))}` : ''}</p>
    <p class="hero-actions">${albumEditLink(a.slug, al, 'btn btn-ghost')}</p>
  </div>
</header>
<article class="album">${trackList(a.slug, al)}</article>`;
  return page(`${al.title} — ${a.name}`, body, { active: 'artistas', description: t('album.description', { album: al.title, artist: a.name }) });
}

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
  const others = album?.tracks?.filter((o) => o.slug !== song.slug) ?? [];
  const body = `
<nav class="crumbs" aria-label="${esc(t('crumbs'))}"><a href="/artista/${esc(artistSlug)}">${esc(artistName)}</a>${album ? ` <span aria-hidden="true">›</span> <a href="/album/${esc(artistSlug)}/${esc(album.slug)}">${esc(album.title)}</a>` : ''}</nav>
<header class="page-head">
  <p class="eyebrow">${esc(t('song.eyebrow'))}</p>
  <h1 class="song-title">${esc(song.title)}</h1>
  <p class="page-sub"><a href="/artista/${esc(artistSlug)}">${esc(artistName)}</a>${song.duration_seconds
    ? ` · <span class="dur"><span class="sr-only">${esc(t('song.duration'))} </span>${esc(fmtDur(song.duration_seconds))}</span>` : ''}</p>
</header>
${content ? `<div class="song-lyrics">${lyricsPanel(song.id, content)}</div>${sourceLine(song.title, artistName, lyricsSource)}` : `<section class="empty-state"><p>${esc(t('lyrics.notPublished'))}</p><p><a class="btn btn-ghost" href="/artista/${esc(artistSlug)}">${esc(t('lyrics.otherSongs'))}</a></p></section>`}
${others.length ? `<section class="more"><h2>${esc(t('song.moreFrom', { album: album!.title }))}</h2><ul class="list">${others.map((o) =>
    `<li><span class="num">${o.track_number}</span><a href="/musica/${esc(artistSlug)}/${esc(o.slug)}">${esc(o.title)}</a></li>`).join('')}</ul></section>` : ''}
${artistSongs.length ? `<section class="more"><h2>${esc(t('song.moreFromArtist', { artist: artistName }))}</h2><ul class="list">${artistSongs.map((o) =>
    `<li><a href="/musica/${esc(artistSlug)}/${esc(o.slug)}">${esc(o.title)}</a></li>`).join('')}</ul>
  <p><a class="link-more" href="/artista/${esc(artistSlug)}">${esc(t('song.allFromArtist', { artist: artistName }))}</a></p></section>` : ''}`;
  return page(`${song.title} — ${artistName}`, body, { active: 'artistas', description: t('song.description', { song: song.title, artist: artistName }) });
}

// Nomes próprios: não se traduzem. Cada um traz resultado no catálogo atual.
const SEARCH_EXAMPLES = ['Legião Urbana', 'Tempo Perdido', 'Elis Regina', 'Roberto Carlos', 'Queen', 'Bohemian Rhapsody', 'Acústico MTV'];

export function searchPage(q: string, r: { artists: { name: string; slug: string }[]; albums: { title: string; slug: string; artist: string; artist_slug: string }[]; songs: { title: string; slug: string; artist: string; artist_slug: string }[] }): string {
  const sec = (t: string, li: string[]) => (li.length ? `<section class="result"><h2>${t} <small class="muted">${li.length}</small></h2><ul class="list">${li.join('')}</ul></section>` : '');
  let body = `
<header class="page-head"><p class="eyebrow">${esc(t('search.eyebrow'))}</p><h1>${esc(q ? t('search.resultsFor', { q }) : t('search.title'))}</h1></header>
<form class="hero-search page-search" action="/busca" role="search">
  <label class="sr-only" for="bq">${esc(t('search.label'))}</label>
  <input id="bq" name="q" type="search" value="${esc(q)}" placeholder="${esc(t('search.placeholder'))}" autocomplete="off" enterkeyhint="search">
  <button class="btn" type="submit">${esc(t('search.label'))}</button>
</form>`;
  if (q.length >= 2) {
    body += sec(esc(t('search.artists')), r.artists.map((a) => `<li><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></li>`));
    // Disco de dois ou mais artistas aparece uma vez, com o link do álbum em cada artista.
    body += sec(esc(t('search.albums')), groupSharedAlbums(r.albums).map((a) => `<li><a href="/album/${esc(a.artists[0]!.slug)}/${esc(a.slug)}">${esc(a.title)}</a><small class="muted">${
      a.artists.length === 1 ? esc(a.artists[0]!.name)
        : a.artists.map((ar) => `<a href="/album/${esc(ar.slug)}/${esc(a.slug)}">${esc(ar.name)}</a>`).join(' · ')}</small></li>`));
    body += sec(esc(t('search.songs')), r.songs.map((s) => `<li><a href="/musica/${esc(s.artist_slug)}/${esc(s.slug)}">${esc(s.title)}</a><small class="muted">${esc(s.artist)}</small></li>`));
    if (!r.artists.length && !r.albums.length && !r.songs.length) {
      body += `<section class="empty-state"><p>${esc(t('search.nothing'))}</p><p><a class="btn btn-ghost" href="/artistas">${esc(t('search.seeArtists'))}</a></p></section>`;
    }
  } else {
    if (q) body += `<p class="muted">${esc(t('search.min'))}</p>`;
    // Estado vazio: dicas e exemplos que existem no catálogo (conferidos em produção em 2026-12-08).
    body += `<section class="search-tips">
  <h2>${esc(t('search.tipsTitle'))}</h2>
  <ul class="muted"><li>${esc(t('search.tipName'))}</li><li>${esc(t('search.tipAccent'))}</li></ul>
  <p>${esc(t('search.examples'))}</p>
  <ul class="search-examples">${SEARCH_EXAMPLES.map((e) => `<li><a class="btn btn-ghost btn-sm" href="/busca?q=${encodeURIComponent(e)}">${esc(e)}</a></li>`).join('')}</ul>
</section>`;
  }
  return page(q ? t('search.pageTitle', { q }) : t('search.title'), body, { q, active: 'busca' });
}
