import { artistAvatar, esc, flashHtml, page } from './layout.ts';
import type { ArtistListItem } from '../services/artists.ts';

type Flash = { type: 'ok' | 'erro'; text: string };

function artistFields(a?: { name: string; country_code: string | null; bio: string | null }): string {
  return `
    <div class="field">
      <label for="name">Nome <span class="req" aria-hidden="true">*</span></label>
      <input id="name" name="name" required maxlength="120" autocomplete="off" value="${esc(a?.name ?? '')}">
    </div>
    <div class="field">
      <label for="country_code">País <span class="hint">código de 2 letras, ex.: BR</span></label>
      <input id="country_code" name="country_code" maxlength="2" pattern="[A-Za-z]{2}" placeholder="BR" autocapitalize="characters" value="${esc(a?.country_code ?? '')}">
    </div>
    <div class="field">
      <label for="bio">Biografia</label>
      <textarea id="bio" name="bio" rows="7" maxlength="4000">${esc(a?.bio ?? '')}</textarea>
    </div>`;
}

export function adminPage(artists: ArtistListItem[], q: string, flash?: Flash): string {
  const needle = q.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const list = needle
    ? artists.filter((a) => a.name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(needle))
    : artists;
  const semFoto = artists.filter((a) => !a.has_photo).length;
  const rows = list.map((a) => `
    <li class="admin-row">
      ${artistAvatar(a, 'row-avatar', 48)}
      <div class="row-main">
        <a class="row-title" href="/artista/${esc(a.slug)}" title="${esc(a.name)}">${esc(a.name)}</a>
        <span class="row-meta">${esc(a.country_code ?? '—')} · ${a.songs} músicas · ${a.has_photo ? 'com foto' : '<b class="warn">sem foto</b>'}</span>
      </div>
      <a class="btn btn-ghost btn-sm" href="/admin/artistas/${esc(a.slug)}/editar" aria-label="Editar ${esc(a.name)}">Editar</a>
    </li>`).join('');
  return page('Admin', `
<header class="page-head">
  <p class="eyebrow">Administração</p>
  <h1>Artistas</h1>
  <p class="page-sub">${artists.length} cadastrados · ${semFoto} sem foto</p>
</header>
${flashHtml(flash)}
<form class="hero-search page-search" action="/admin" method="get" role="search">
  <label class="sr-only" for="aq">Filtrar artistas</label>
  <input id="aq" name="q" type="search" value="${esc(q)}" placeholder="Filtrar por nome" autocomplete="off">
  <button class="btn" type="submit">Filtrar</button>
</form>
<ul class="admin-list" aria-label="Artistas cadastrados">${rows || '<li class="empty-state">Nenhum artista encontrado.</li>'}</ul>

<details class="form-box">
  <summary class="btn btn-ghost">Adicionar artista</summary>
  <form class="form" action="/admin/artistas" method="post" enctype="multipart/form-data">
    ${artistFields()}
    <div class="field">
      <label for="foto">Foto <span class="hint">JPEG, PNG ou WebP, até 5 MB</span></label>
      <input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp">
    </div>
    <button type="submit" class="btn">Cadastrar artista</button>
  </form>
</details>`, { active: 'admin' });
}

export function editArtistPage(
  a: { name: string; slug: string; country_code: string | null; bio: string | null; image_key: string | null; image_sha256: string | null },
  flash?: Flash,
): string {
  const hasPhoto = !!a.image_key;
  return page(`Editar ${a.name}`, `
<nav class="crumbs" aria-label="Trilha"><a href="/admin">Admin</a> <span aria-hidden="true">›</span> <a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></nav>
<header class="page-head"><p class="eyebrow">Editar artista</p><h1>${esc(a.name)}</h1>
  <p class="page-sub">O endereço da página (/artista/${esc(a.slug)}) não muda ao renomear.</p></header>
${flashHtml(flash)}
<form class="form form-box" action="/admin/artistas/${esc(a.slug)}/editar" method="post" enctype="multipart/form-data">
  <div class="photo-edit">
    ${artistAvatar({ name: a.name, slug: a.slug, has_photo: hasPhoto, photo_v: a.image_sha256?.slice(0, 10) }, 'photo photo-sm', 120)}
    <div class="field">
      <label for="foto">${hasPhoto ? 'Trocar foto' : 'Enviar foto'} <span class="hint">JPEG, PNG ou WebP, até 5 MB</span></label>
      <input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp">
      ${hasPhoto ? '<label class="check"><input type="checkbox" name="remove_photo" value="1"> Remover foto atual</label>' : ''}
    </div>
  </div>
  ${artistFields(a)}
  <div class="form-actions">
    <a class="btn btn-ghost" href="/admin">Cancelar</a>
    <button type="submit" class="btn">Salvar alterações</button>
  </div>
</form>`, { active: 'admin' });
}
