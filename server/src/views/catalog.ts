import { artistAvatar, esc, fmtDur, page, plural } from './layout.ts';
import type { LyricsContent } from '../services/lyrics.ts';
import { lrcTextOf, plainTextOf } from '../services/lyrics.ts';
import type { ArtistListItem } from '../services/artists.ts';

const ALBUM_TYPE: Record<string, string> = { album: 'Álbum', ep: 'EP', single: 'Single', compilation: 'Coletânea', live: 'Ao vivo', soundtrack: 'Trilha sonora' };

/** Painel de letra: abas Texto / LRC, copiar e baixar. Carregado sob demanda pelo app.js quando não vier preenchido. */
export function lyricsPanel(songId: string, content: LyricsContent | null): string {
  const plain = content ? plainTextOf(content) : null;
  const lrc = content ? lrcTextOf(content) : null;
  const loaded = content ? ' data-loaded="1"' : '';
  return `<div class="panel" data-song-id="${esc(songId)}"${loaded}>
  <div class="tabs" role="tablist" aria-label="Formato da letra">
    <button type="button" role="tab" id="t-${esc(songId)}-texto" aria-controls="p-${esc(songId)}-texto" aria-selected="true" data-tab="texto">Texto</button>
    <button type="button" role="tab" id="t-${esc(songId)}-lrc" aria-controls="p-${esc(songId)}-lrc" aria-selected="false" data-tab="lrc" tabindex="-1">Sincronizada (LRC)</button>
  </div>
  <div class="actions">
    <button type="button" class="btn" data-action="copy">Copiar letra</button>
    <a class="btn btn-ghost" href="/download/letra/${esc(songId)}.txt" download>Baixar .txt</a>
    <a class="btn btn-ghost" href="/download/letra/${esc(songId)}.lrc" download>Baixar .lrc</a>
  </div>
  <pre class="lyrics" role="tabpanel" id="p-${esc(songId)}-texto" aria-labelledby="t-${esc(songId)}-texto" data-pane="texto">${plain ? esc(plain) : '<span class="muted">Letra ainda não disponível.</span>'}</pre>
  <pre class="lyrics" role="tabpanel" id="p-${esc(songId)}-lrc" aria-labelledby="t-${esc(songId)}-lrc" data-pane="lrc" hidden>${lrc ? esc(lrc) : '<span class="muted">Esta letra não tem versão sincronizada.</span>'}</pre>
  <p class="status" aria-live="polite" data-status></p>
</div>`;
}

function artistCards(list: ArtistListItem[]): string {
  return list.map((a) => `
    <li><a class="card is-link" href="/artista/${esc(a.slug)}" title="${esc(a.name)}">
      ${artistAvatar(a, 'card-art', 160)}
      <span class="card-name">${esc(a.name)}</span>
      <span class="card-sub">${plural(a.songs, 'música', 'músicas')}${a.country_code ? ` · ${esc(a.country_code)}` : ''}</span>
    </a></li>`).join('');
}

export function homePage(artists: ArtistListItem[]): string {
  const withPhoto = (l: ArtistListItem[]) => [...l].sort((x, y) => Number(y.has_photo) - Number(x.has_photo) || y.songs - x.songs);
  const br = withPhoto(artists.filter((a) => a.country_code === 'BR')).slice(0, 12);
  const intl = withPhoto(artists.filter((a) => a.country_code !== 'BR')).slice(0, 12);
  const songs = artists.reduce((n, a) => n + a.songs, 0);
  const row = (title: string, list: ArtistListItem[], href: string) => list.length ? `
<section class="shelf">
  <div class="shelf-head"><h2>${title}</h2><a class="link-more" href="${href}">Ver todos</a></div>
  <ul class="grid" aria-label="${esc(title)}">${artistCards(list)}</ul>
</section>` : '';
  const body = `
<section class="hero-card">
  <p class="eyebrow">Notara</p>
  <h1>Letras de músicas, organizadas por artista e álbum</h1>
  <p class="hero-sub">Encontre a música, leia a letra e copie ou baixe em texto ou sincronizada.</p>
  <form class="hero-search" action="/busca" role="search">
    <label class="sr-only" for="hq">Buscar</label>
    <input id="hq" name="q" type="search" placeholder="Busque por artista, álbum ou música" autocomplete="off" enterkeyhint="search">
    <button class="btn" type="submit">Buscar</button>
  </form>
  <p class="hero-chips"><span class="hero-chip">${plural(artists.length, 'artista', 'artistas')}</span><span class="hero-chip">${plural(songs, 'música', 'músicas')}</span></p>
</section>
${row('Artistas brasileiros', br, '/artistas?pais=BR')}
${row('Artistas internacionais', intl, '/artistas?pais=INT')}
${artists.length ? '' : '<section class="empty-state"><h2>Nenhum artista ainda</h2><p>O catálogo está sendo montado.</p></section>'}`;
  return page('Letras de músicas', body, { active: 'inicio', description: 'Letras de músicas organizadas por artista, álbum e faixa.' });
}

const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
export const firstLetter = (name: string): string => {
  const c = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/^(the|os|as|o|a)\s+/i, '').charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
};

export function artistsPage(all: ArtistListItem[], opts: { letra: string | null; pais: 'BR' | 'INT' | null }): string {
  let list = all;
  if (opts.pais === 'BR') list = list.filter((a) => a.country_code === 'BR');
  if (opts.pais === 'INT') list = list.filter((a) => a.country_code !== 'BR');
  const present = new Set(list.map((a) => firstLetter(a.name)));
  if (opts.letra) list = list.filter((a) => firstLetter(a.name) === opts.letra);
  const qs = (o: { letra?: string | null; pais?: string | null }) => {
    const p = new URLSearchParams();
    const letra = o.letra === undefined ? opts.letra : o.letra;
    const pais = o.pais === undefined ? opts.pais : o.pais;
    if (pais) p.set('pais', pais);
    if (letra) p.set('letra', letra);
    const s = p.toString();
    return `/artistas${s ? `?${s}` : ''}`;
  };
  const seg = (label: string, val: 'BR' | 'INT' | null) =>
    `<a class="seg${opts.pais === val ? ' is-on' : ''}" href="${qs({ pais: val, letra: null })}"${opts.pais === val ? ' aria-current="page"' : ''}>${label}</a>`;
  const letters = LETTERS.map((l) => present.has(l)
    ? `<a class="letter${opts.letra === l ? ' is-on' : ''}" href="${qs({ letra: opts.letra === l ? null : l })}"${opts.letra === l ? ' aria-current="page"' : ''}>${l}</a>`
    : `<span class="letter is-off" aria-hidden="true">${l}</span>`).join('');
  const body = `
<header class="page-head">
  <p class="eyebrow">Catálogo</p>
  <h1>Artistas</h1>
  <p class="page-sub">${plural(list.length, 'artista', 'artistas')}${opts.letra ? ` com a letra ${esc(opts.letra)}` : ''}.</p>
</header>
<nav class="segmented" aria-label="Origem">${seg('Todos', null)}${seg('Brasileiros', 'BR')}${seg('Internacionais', 'INT')}</nav>
<nav class="letters" aria-label="Filtrar pela inicial">${letters}</nav>
${list.length ? `<ul class="grid" aria-label="Artistas">${artistCards(list)}</ul>`
    : `<section class="empty-state"><p>Nenhum artista com esse filtro.</p><p><a class="btn" href="/artistas">Ver todos</a></p></section>`}`;
  return page('Artistas', body, { active: 'artistas' });
}

export interface ArtistView {
  name: string; slug: string; bio: string | null; country_code: string | null; image_key: string | null; image_sha256?: string | null;
}
export type Album = { id: string; title: string; slug: string; type: string; tracks: { song_id: string; title: string; slug: string; duration_seconds: number | null; track_number: number; has_lyrics: boolean }[] };

function trackList(artistSlug: string, al: Album): string {
  return `<ol class="tracks">
    ${al.tracks.map((t) => `
    <li>
      <details class="track" data-song-id="${esc(t.song_id)}">
        <summary>
          <span class="num">${t.track_number}</span>
          <span class="ttl" title="${esc(t.title)}">${esc(t.title)}</span>
          <span class="dur">${esc(fmtDur(t.duration_seconds))}</span>
          ${t.has_lyrics ? '<span class="chip">letra</span>' : '<span class="chip chip-off">sem letra</span>'}
        </summary>
        <p class="track-link"><a href="/musica/${esc(artistSlug)}/${esc(t.slug)}">Abrir página da música</a></p>
        ${lyricsPanel(t.song_id, null)}
      </details>
    </li>`).join('')}
  </ol>`;
}

function albumBlock(artistSlug: string, al: Album): string {
  return `
    <article class="album" aria-labelledby="al-${esc(al.id)}">
      <header class="album-head">
        <h2 id="al-${esc(al.id)}"><a href="/album/${esc(artistSlug)}/${esc(al.slug)}">${esc(al.title)}</a></h2>
        ${ALBUM_TYPE[al.type] ? `<span class="tag">${esc(ALBUM_TYPE[al.type])}</span>` : ''}
        <span class="muted">${plural(al.tracks.length, 'música', 'músicas')}</span>
      </header>
      ${trackList(artistSlug, al)}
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
    <p class="eyebrow">Artista${a.country_code ? ` · ${esc(a.country_code)}` : ''}</p>
    <h1>${esc(a.name)}</h1>
    ${a.bio ? `<p class="bio">${esc(a.bio)}</p>` : '<p class="bio muted">Biografia em breve.</p>'}
    <p class="meta">${meta}</p>
    <!--ADMINONLY--><p class="hero-actions"><a class="btn btn-ghost" href="/admin/artistas/${esc(a.slug)}/editar">Editar artista</a></p><!--/ADMINONLY-->
  </div>
</section>`;
}

export function artistPage(a: ArtistView, albums: Album[]): string {
  const totalSongs = albums.reduce((n, al) => n + al.tracks.length, 0);
  const body = `${artistHero(a, `${plural(albums.length, 'álbum', 'álbuns')} · ${plural(totalSongs, 'música', 'músicas')}`)}
<section class="discography" aria-label="Discografia">
  ${albums.map((al) => albumBlock(a.slug, al)).join('') || '<section class="empty-state"><p>Nenhuma música cadastrada ainda.</p></section>'}
</section>`;
  return page(a.name, body, { active: 'artistas', description: a.bio ? a.bio.slice(0, 155) : `Letras e músicas de ${a.name} no Notara.` });
}

export function albumPage(a: ArtistView, al: Album): string {
  const total = al.tracks.reduce((n, t) => n + (t.duration_seconds ?? 0), 0);
  const body = `
<nav class="crumbs" aria-label="Trilha"><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></nav>
<header class="page-head">
  <p class="eyebrow">${esc(ALBUM_TYPE[al.type] ?? 'Álbum')}</p>
  <h1>${esc(al.title)}</h1>
  <p class="page-sub"><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a> · ${plural(al.tracks.length, 'música', 'músicas')}${total ? ` · ${Math.round(total / 60)} min` : ''}</p>
</header>
<article class="album">${trackList(a.slug, al)}</article>`;
  return page(`${al.title} — ${a.name}`, body, { active: 'artistas', description: `Músicas e letras do álbum ${al.title}, de ${a.name}.` });
}

export function songPage(
  artistSlug: string, artistName: string,
  song: { id: string; title: string; slug: string },
  album: { title: string; slug: string; tracks?: { title: string; slug: string; track_number: number }[] } | null,
  content: LyricsContent | null,
): string {
  const others = album?.tracks?.filter((t) => t.slug !== song.slug) ?? [];
  const body = `
<nav class="crumbs" aria-label="Trilha"><a href="/artista/${esc(artistSlug)}">${esc(artistName)}</a>${album ? ` <span aria-hidden="true">›</span> <a href="/album/${esc(artistSlug)}/${esc(album.slug)}">${esc(album.title)}</a>` : ''}</nav>
<header class="page-head">
  <p class="eyebrow">Letra</p>
  <h1 class="song-title">${esc(song.title)}</h1>
  <p class="page-sub"><a href="/artista/${esc(artistSlug)}">${esc(artistName)}</a></p>
</header>
${content ? lyricsPanel(song.id, content) : '<section class="empty-state"><p>A letra desta música ainda não está publicada.</p><p><a class="btn btn-ghost" href="/artista/' + esc(artistSlug) + '">Ver outras músicas</a></p></section>'}
${others.length ? `<section class="more"><h2>Mais de ${esc(album!.title)}</h2><ul class="list">${others.map((t) =>
    `<li><span class="num">${t.track_number}</span><a href="/musica/${esc(artistSlug)}/${esc(t.slug)}">${esc(t.title)}</a></li>`).join('')}</ul></section>` : ''}`;
  return page(`${song.title} — ${artistName}`, body, { active: 'artistas', description: `Letra de ${song.title}, ${artistName}.` });
}

export function searchPage(q: string, r: { artists: { name: string; slug: string }[]; albums: { title: string; slug: string; artist: string; artist_slug: string }[]; songs: { title: string; slug: string; artist: string; artist_slug: string }[] }): string {
  const sec = (t: string, li: string[]) => (li.length ? `<section class="result"><h2>${t} <small class="muted">${li.length}</small></h2><ul class="list">${li.join('')}</ul></section>` : '');
  let body = `
<header class="page-head"><p class="eyebrow">Busca</p><h1>${q ? `Resultados para “${esc(q)}”` : 'Buscar'}</h1></header>
<form class="hero-search page-search" action="/busca" role="search">
  <label class="sr-only" for="bq">Buscar</label>
  <input id="bq" name="q" type="search" value="${esc(q)}" placeholder="Artista, álbum ou música" autocomplete="off" enterkeyhint="search">
  <button class="btn" type="submit">Buscar</button>
</form>`;
  if (q.length >= 2) {
    body += sec('Artistas', r.artists.map((a) => `<li><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></li>`));
    body += sec('Álbuns', r.albums.map((a) => `<li><a href="/album/${esc(a.artist_slug)}/${esc(a.slug)}">${esc(a.title)}</a><small class="muted">${esc(a.artist)}</small></li>`));
    body += sec('Músicas', r.songs.map((s) => `<li><a href="/musica/${esc(s.artist_slug)}/${esc(s.slug)}">${esc(s.title)}</a><small class="muted">${esc(s.artist)}</small></li>`));
    if (!r.artists.length && !r.albums.length && !r.songs.length) {
      body += '<section class="empty-state"><p>Nada encontrado. Tente outro termo ou navegue pela lista.</p><p><a class="btn btn-ghost" href="/artistas">Ver artistas</a></p></section>';
    }
  } else if (q) body += '<p class="muted">Digite ao menos 2 letras.</p>';
  return page(q ? `Busca: ${q}` : 'Buscar', body, { q, active: 'busca' });
}
