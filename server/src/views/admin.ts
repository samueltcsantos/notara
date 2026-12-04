import { esc, page } from './layout.ts';
import { adminNav } from './admin-users.ts';

export function adminPage(
  artists: { name: string; slug: string; country_code: string | null; has_photo: boolean; songs: number }[],
  flash?: { type: 'ok' | 'erro'; text: string },
): string {
  const msg = flash ? `<p class="flash flash-${flash.type}" role="${flash.type === 'erro' ? 'alert' : 'status'}">${esc(flash.text)}</p>` : '';
  const rows = artists.map((a) => `<tr>
    <td><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></td>
    <td>${esc(a.country_code ?? '—')}</td>
    <td>${a.has_photo ? 'sim' : 'não'}</td>
    <td>${a.songs}</td></tr>`).join('');
  return page('Admin', `
<section class="admin">
  <h1>Artistas</h1>
  ${adminNav('artistas')}
  ${msg}
  <form class="form" action="/admin/artistas" method="post" enctype="multipart/form-data">
    <h2>Adicionar artista</h2>
    <div class="field">
      <label for="name">Nome <span class="req" aria-hidden="true">*</span></label>
      <input id="name" name="name" required maxlength="120" autocomplete="off">
    </div>
    <div class="field">
      <label for="country_code">País (código de 2 letras)</label>
      <input id="country_code" name="country_code" maxlength="2" pattern="[A-Za-z]{2}" placeholder="BR">
    </div>
    <div class="field">
      <label for="bio">Bibliografia</label>
      <textarea id="bio" name="bio" rows="6" maxlength="4000"></textarea>
    </div>
    <div class="field">
      <label for="foto">Foto (JPEG, PNG ou WebP, até 5 MB)</label>
      <input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp">
    </div>
    <button type="submit" class="btn">Cadastrar artista</button>
  </form>
  <h2>Cadastrados</h2>
  <div class="table-wrap">
    <table>
      <thead><tr><th scope="col">Nome</th><th scope="col">País</th><th scope="col">Foto</th><th scope="col">Músicas</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4" class="muted">Nenhum artista ainda.</td></tr>'}</tbody>
    </table>
  </div>
</section>`);
}
