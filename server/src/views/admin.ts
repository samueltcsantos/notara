import { adminNav } from './admin-users.ts';
import { artistAvatar, count, esc, flashHtml, page } from './layout.ts';
import { t } from '../i18n/index.ts';
import type { AdminArtistPage } from '../services/artists.ts';
import { ALBUM_TYPES } from '../services/artists.ts';
import { albumCover, albumType, pagination } from './catalog.ts';

type Flash = { type: 'ok' | 'erro'; text: string };

function artistFields(a?: { name: string; country_code: string | null; bio: string | null }): string {
  return `
    <div class="field">
      <label for="name">${esc(t('field.name'))} <span class="req" aria-hidden="true">*</span></label>
      <input id="name" name="name" required maxlength="120" autocomplete="off" value="${esc(a?.name ?? '')}">
    </div>
    <div class="field">
      <label for="country_code">${esc(t('admin.country'))} <span class="hint">${esc(t('admin.countryHint'))}</span></label>
      <input id="country_code" name="country_code" maxlength="2" pattern="[A-Za-z]{2}" placeholder="BR" autocapitalize="characters" value="${esc(a?.country_code ?? '')}">
    </div>
    <div class="field">
      <label for="bio">${esc(t('admin.bio'))}</label>
      <textarea id="bio" name="bio" rows="7" maxlength="4000">${esc(a?.bio ?? '')}</textarea>
    </div>`;
}

export function adminPage(d: AdminArtistPage, q: string, flash?: Flash): string {
  const href = (p: number) => {
    const s = new URLSearchParams();
    if (q) s.set('q', q);
    if (p > 1) s.set('pagina', String(p));
    return `/admin${s.toString() ? `?${esc(s.toString())}` : ''}`;
  };
  const rows = d.items.map((a) => `
    <li class="admin-row">
      ${artistAvatar(a, 'row-avatar', 48)}
      <div class="row-main">
        <a class="row-title" href="/artista/${esc(a.slug)}" title="${esc(a.name)}">${esc(a.name)}</a>
        <span class="row-meta">${esc(a.country_code ?? '—')} · ${count('count.songs', a.songs)} · ${a.has_photo ? esc(t('admin.withPhoto')) : `<b class="warn">${esc(t('admin.noPhoto'))}</b>`}</span>
      </div>
      <a class="btn btn-ghost btn-sm" href="/admin/artistas/${esc(a.slug)}/editar" aria-label="${esc(t('admin.editAria', { name: a.name }))}">${esc(t('admin.edit'))}</a>
    </li>`).join('');
  return page(t('nav.admin'), `
<header class="page-head">
  <p class="eyebrow">${esc(t('admin.eyebrow'))}</p>
  <h1>${esc(t('admin.title'))}</h1>
  ${adminNav('artistas')}
  <p class="page-sub">${esc(t('admin.summary', { total: d.totalAll, noPhoto: d.noPhotoAll }))}${q ? ` · ${count('count.artists', d.total)}` : ''}</p>
</header>
${flashHtml(flash)}
<form class="hero-search page-search" action="/admin" method="get" role="search">
  <label class="sr-only" for="aq">${esc(t('admin.filterLabel'))}</label>
  <input id="aq" name="q" type="search" value="${esc(q)}" placeholder="${esc(t('admin.filterPlaceholder'))}" autocomplete="off">
  <button class="btn" type="submit">${esc(t('admin.filterBtn'))}</button>
</form>
<ul class="admin-list" aria-label="${esc(t('admin.list'))}">${rows || `<li class="empty-state">${esc(t('admin.none'))}</li>`}</ul>
${pagination(d.page, d.pages, href)}

<details class="form-box">
  <summary class="btn btn-ghost">${esc(t('admin.add'))}</summary>
  <form class="form" action="/admin/artistas" method="post" enctype="multipart/form-data">
    ${artistFields()}
    <div class="field">
      <label for="foto">${esc(t('admin.photo'))} <span class="hint">${esc(t('admin.photoHint'))}</span></label>
      <input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp">
    </div>
    <button type="submit" class="btn">${esc(t('admin.create'))}</button>
  </form>
</details>`, { active: 'admin' });
}

export function editArtistPage(
  a: { name: string; slug: string; country_code: string | null; bio: string | null; image_key: string | null; image_sha256: string | null },
  flash?: Flash,
): string {
  const hasPhoto = !!a.image_key;
  return page(t('edit.title', { name: a.name }), `
<nav class="crumbs" aria-label="${esc(t('crumbs'))}"><a href="/admin">${esc(t('nav.admin'))}</a> <span aria-hidden="true">›</span> <a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></nav>
<header class="page-head"><p class="eyebrow">${esc(t('edit.eyebrow'))}</p><h1>${esc(a.name)}</h1>
  <p class="page-sub">${esc(t('edit.slugNote', { slug: a.slug }))}</p></header>
${flashHtml(flash)}
<form class="form form-box" action="/admin/artistas/${esc(a.slug)}/editar" method="post" enctype="multipart/form-data">
  <div class="photo-edit">
    ${artistAvatar({ name: a.name, slug: a.slug, has_photo: hasPhoto, photo_v: a.image_sha256?.slice(0, 10) }, 'photo photo-sm', 120)}
    <div class="field">
      <label for="foto">${esc(t(hasPhoto ? 'edit.changePhoto' : 'edit.sendPhoto'))} <span class="hint">${esc(t('admin.photoHint'))}</span></label>
      <input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp">
      ${hasPhoto ? `<label class="check"><input type="checkbox" name="remove_photo" value="1"> ${esc(t('edit.removePhoto'))}</label>` : ''}
    </div>
  </div>
  ${artistFields(a)}
  <div class="form-actions">
    <a class="btn btn-ghost" href="/admin">${esc(t('edit.cancel'))}</a>
    <button type="submit" class="btn">${esc(t('edit.save'))}</button>
  </div>
</form>`, { active: 'admin' });
}

export function editAlbumPage(
  a: { name: string; slug: string },
  al: { id: string; title: string; slug: string; type: string; cover_key: string | null; cover_sha256: string | null; track_count: number },
  flash?: Flash,
): string {
  const hasCover = !!al.cover_key;
  const albumUrl = `/album/${esc(a.slug)}/${esc(al.slug)}`;
  const opts = ALBUM_TYPES.map((ty) => `<option value="${ty}"${al.type === ty ? ' selected' : ''}>${esc(ty === 'unknown' ? t('albumEdit.typeUnknown') : albumType(ty) ?? ty)}</option>`).join('');
  return page(t('edit.title', { name: al.title }), `
<nav class="crumbs" aria-label="${esc(t('crumbs'))}"><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a> <span aria-hidden="true">›</span> <a href="${albumUrl}">${esc(al.title)}</a></nav>
<header class="page-head"><p class="eyebrow">${esc(t('albumEdit.eyebrow'))}</p><h1>${esc(al.title)}</h1>
  <p class="page-sub">${count('count.songs', al.track_count)} · ${esc(t('albumEdit.slugNote', { path: `/album/${a.slug}/${al.slug}` }))}</p></header>
${flashHtml(flash)}
<form class="form form-box" action="/admin/album/${esc(a.slug)}/${esc(al.slug)}/editar" method="post" enctype="multipart/form-data">
  <div class="photo-edit">
    ${albumCover(al, 'cover-md', 120)}
    <div class="field">
      <label for="capa">${esc(t(hasCover ? 'albumEdit.changeCover' : 'albumEdit.sendCover'))} <span class="hint">${esc(t('admin.photoHint'))}</span></label>
      <input id="capa" name="capa" type="file" accept="image/jpeg,image/png,image/webp">
      ${hasCover ? `<label class="check"><input type="checkbox" name="remove_cover" value="1"> ${esc(t('albumEdit.removeCover'))}</label>` : ''}
    </div>
  </div>
  <div class="field">
    <label for="title">${esc(t('field.title'))} <span class="req" aria-hidden="true">*</span></label>
    <input id="title" name="title" required maxlength="200" autocomplete="off" value="${esc(al.title)}">
  </div>
  <div class="field">
    <label for="album_type">${esc(t('albumEdit.type'))}</label>
    <select id="album_type" name="album_type">${opts}</select>
  </div>
  <div class="form-actions">
    <a class="btn btn-ghost" href="${albumUrl}">${esc(t('edit.cancel'))}</a>
    <button type="submit" class="btn">${esc(t('edit.save'))}</button>
  </div>
</form>`, { active: 'admin' });
}
