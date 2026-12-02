import { esc, fmtDur, initials, page } from './layout.ts';
import type { LyricsContent } from '../services/lyrics.ts';
import { lrcTextOf, plainTextOf } from '../services/lyrics.ts';

const ALBUM_TYPE: Record<string, string> = { album: 'Álbum', ep: 'EP', single: 'Single', compilation: 'Coletânea', live: 'Ao vivo', soundtrack: 'Trilha sonora' };

/** Painel de letra: abas Texto / LRC, copiar e baixar. Carregado sob demanda pelo app.js quando não vier preenchido. */
export function lyricsPanel(songId: string, content: LyricsContent | null): string {
  const plain = content ? plainTextOf(content) : null;
  const lrc = content ? lrcTextOf(content) : null;
  const loaded = content ? ' data-loaded="1"' : '';
  return `<div class="panel" data-song-id="${esc(songId)}"${loaded}>
  <div class="tabs" role="tablist" aria-label="Formato da letra">
    <button type="button" role="tab" id="t-${esc(songId)}-texto" aria-controls="p-${esc(songId)}-texto" aria-selected="true" data-tab="texto">Texto</button>
    <button type="button" role="tab" id="t-${esc(songId)}-lrc" aria-controls="p-${esc(songId)}-lrc" aria-selected="false" data-tab="lrc" tabindex="-1">LRC (sincronizada)</button>
  </div>
  <div class="actions">
    <button type="button" class="btn" data-action="copy">Copiar letra</button>
    <a class="btn btn-ghost" href="/download/letra/${esc(songId)}.lrc" download>Baixar .lrc</a>
    <a class="btn btn-ghost" href="/download/letra/${esc(songId)}.txt" download>Baixar .txt</a>
  </div>
  <pre class="lyrics" role="tabpanel" id="p-${esc(songId)}-texto" aria-labelledby="t-${esc(songId)}-texto" data-pane="texto">${plain ? esc(plain) : '<span class="muted">Letra ainda não disponível.</span>'}</pre>
  <pre class="lyrics" role="tabpanel" id="p-${esc(songId)}-lrc" aria-labelledby="t-${esc(songId)}-lrc" data-pane="lrc" hidden>${lrc ? esc(lrc) : '<span class="muted">Esta letra não tem versão sincronizada.</span>'}</pre>
  <p class="status" aria-live="polite" data-status></p>
</div>`;
}

export interface ArtistView {
  name: string; slug: string; bio: string | null; country_code: string | null; image_key: string | null;
}
type Album = { id: string; title: string; slug: string; type: string; tracks: { song_id: string; title: string; slug: string; duration_seconds: number | null; track_number: number; has_lyrics: boolean }[] };

export function artistPage(a: ArtistView, albums: Album[]): string {
  const totalSongs = albums.reduce((n, al) => n + al.tracks.length, 0);
  const photo = a.image_key
    ? `<img class="photo" src="/media/artistas/${esc(a.slug)}/foto" alt="Foto de ${esc(a.name)}" width="240" height="240">`
    : `<div class="photo photo-fallback" aria-hidden="true">${esc(initials(a.name))}</div>`;
  const albumsHtml = albums.map((al) => `
    <article class="album" aria-labelledby="al-${esc(al.id)}">
      <header class="album-head">
        <h2 id="al-${esc(al.id)}">${esc(al.title)}</h2>
        ${ALBUM_TYPE[al.type] ? `<span class="tag">${esc(ALBUM_TYPE[al.type])}</span>` : ''}
        <span class="muted">${al.tracks.length} ${al.tracks.length === 1 ? 'música' : 'músicas'}</span>
      </header>
      <ol class="tracks">
        ${al.tracks.map((t) => `
        <li>
          <details class="track" data-song-id="${esc(t.song_id)}">
            <summary>
              <span class="num">${String(t.track_number).padStart(2, '0')}</span>
              <span class="ttl"><a href="/musica/${esc(a.slug)}/${esc(t.slug)}">${esc(t.title)}</a></span>
              <span class="dur">${esc(fmtDur(t.duration_seconds))}</span>
              ${t.has_lyrics ? '<span class="chip">letra</span>' : '<span class="chip chip-off">sem letra</span>'}
            </summary>
            ${lyricsPanel(t.song_id, null)}
          </details>
        </li>`).join('')}
      </ol>
    </article>`).join('');

  const body = `
<section class="hero">
  ${photo}
  <div class="hero-info">
    <p class="eyebrow">Artista${a.country_code ? ` · ${esc(a.country_code)}` : ''}</p>
    <h1>${esc(a.name)}</h1>
    ${a.bio ? `<p class="bio">${esc(a.bio)}</p>` : '<p class="bio muted">Biografia em breve.</p>'}
    <p class="meta">${albums.length} ${albums.length === 1 ? 'álbum' : 'álbuns'} · ${totalSongs} ${totalSongs === 1 ? 'música' : 'músicas'}</p>
  </div>
</section>
<section class="discography" aria-label="Discografia">
  ${albumsHtml || '<p class="empty-note">Nenhuma música cadastrada ainda.</p>'}
</section>`;
  return page(`${a.name}`, body, { description: a.bio ? a.bio.slice(0, 155) : `Letras e músicas de ${a.name} no Notara.` });
}

export function songPage(artistSlug: string, artistName: string, song: { id: string; title: string; slug: string }, album: { title: string; slug: string } | null, content: LyricsContent | null): string {
  const body = `
<nav class="crumbs" aria-label="Trilha"><a href="/artista/${esc(artistSlug)}">${esc(artistName)}</a>${album ? ` / <a href="/album/${esc(artistSlug)}/${esc(album.slug)}">${esc(album.title)}</a>` : ''}</nav>
<h1 class="song-title">${esc(song.title)}</h1>
${content ? lyricsPanel(song.id, content) : '<section class="empty"><p>Letra ainda não disponível.</p></section>'}`;
  return page(`${song.title} — ${artistName}`, body, { description: `Letra de ${song.title}, ${artistName}.` });
}

export function homePage(artists: { name: string; slug: string; country_code: string | null; has_photo: boolean; songs: number }[]): string {
  const items = artists.map((a) => `
    <li><a class="card" href="/artista/${esc(a.slug)}">
      <span class="card-art" aria-hidden="true">${esc(initials(a.name))}</span>
      <span class="card-name">${esc(a.name)}</span>
      <span class="card-sub">${a.songs} ${a.songs === 1 ? 'música' : 'músicas'}${a.country_code ? ` · ${esc(a.country_code)}` : ''}</span>
    </a></li>`).join('');
  return page('Início', `<section class="intro"><h1>Artistas</h1><p class="muted">Explore discografias, leia letras e copie ou baixe em texto ou LRC.</p></section>
<ul class="grid" aria-label="Artistas">${items || '<li class="empty-note">Nenhum artista cadastrado.</li>'}</ul>`);
}

export function searchPage(q: string, r: { artists: { name: string; slug: string }[]; albums: { title: string; slug: string; artist: string; artist_slug: string }[]; songs: { title: string; slug: string; artist: string; artist_slug: string }[] }): string {
  const sec = (t: string, li: string[]) => (li.length ? `<section><h2>${t}</h2><ul class="list">${li.join('')}</ul></section>` : '');
  let body = `<h1>Busca</h1>`;
  if (q.length >= 2) {
    body += sec('Artistas', r.artists.map((a) => `<li><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></li>`));
    body += sec('Álbuns', r.albums.map((a) => `<li><a href="/album/${esc(a.artist_slug)}/${esc(a.slug)}">${esc(a.title)}</a> <small class="muted">${esc(a.artist)}</small></li>`));
    body += sec('Músicas', r.songs.map((s) => `<li><a href="/musica/${esc(s.artist_slug)}/${esc(s.slug)}">${esc(s.title)}</a> <small class="muted">${esc(s.artist)}</small></li>`));
    if (!r.artists.length && !r.albums.length && !r.songs.length) body += '<p class="empty-note">Nada encontrado.</p>';
  } else body += '<p class="muted">Digite ao menos 2 letras.</p>';
  return page('Busca', body, { q });
}

export function notFoundPage(what: string) {
  return page('Não encontrado', `<section class="empty"><h1>${esc(what)} não encontrada</h1><p><a href="/">Voltar ao início</a></p></section>`);
}
