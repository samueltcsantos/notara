// Integração: cadastro → chave → Pix (gateway falso + webhook assinado) → API com débito/estorno → admin.
// Requer Postgres com as migrations aplicadas. Rodar com:
//   TEST_DATABASE_URL=postgres://notara:senha@localhost:5432/notara_test npm run test:integration
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';

const TEST_DB = process.env.TEST_DATABASE_URL;
if (!TEST_DB) {
  test('integração de cobrança (pulada: defina TEST_DATABASE_URL)', { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = TEST_DB;
  process.env.ABACATEPAY_KEY = 'test-key';
  process.env.ABACATEPAY_WEBHOOK_SECRET = 'test-webhook-secret';
  process.env.ADMIN_EMAIL = 'admin-teste@exemplo.com';
  process.env.ADMIN_PASSWORD = 'senha-admin-teste';

  const { buildApp } = await import('../src/app.ts');
  const { pool } = await import('../src/db/pool.ts');
  const { ensureAdminUser } = await import('../src/services/auth.ts');
  const { setGateway } = await import('../src/services/abacatepay.ts');
  const { gatewayConfig } = await import('../src/config/billing.ts');
  const { checkRate } = await import('../src/services/api-usage.ts');

  type Charge = { id: string; status: string; amountCents: number };
  const charges = new Map<string, Charge>();
  setGateway({
    createPix: async ({ amountCents }) => {
      const id = 'pix_' + randomUUID().slice(0, 8);
      const c: Charge = { id, status: 'PENDING', amountCents };
      charges.set(id, c);
      return { id, status: 'PENDING', brCode: '00020126TESTE', brCodeBase64: 'data:image/png;base64,iVBORw0KGgo=', expiresAt: new Date(Date.now() + 3600_000).toISOString(), devMode: true };
    },
    checkPix: async (id) => {
      const c = charges.get(id);
      if (!c) throw new Error('cobrança desconhecida no fake');
      return { id, status: c.status };
    },
  });

  let base = '';
  let server: import('node:http').Server;
  const tag = randomUUID().slice(0, 8);
  const devEmail = `dev-${tag}@exemplo.com`;
  const devPass = 'senha-dev-123';
  let devCookie = '';
  let devId = '';
  let apiKey = '';
  let keyId = '';
  let adminCookie = '';

  const cookieFrom = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const sign = (body: string) => createHmac('sha256', gatewayConfig.publicKey).update(body).digest('base64');
  const tick = () => new Promise((r) => setTimeout(r, 150)); // o registro de consumo é assíncrono (após a resposta)
  const dbOne = async <T = any>(sql: string, p: unknown[] = []): Promise<T> => (await pool.query(sql, p)).rows[0] as T;

  before(async () => {
    await ensureAdminUser();
    server = buildApp().listen(0);
    await new Promise<void>((r) => server.once('listening', () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  after(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
  });

  const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers, redirect: 'manual' });
  const post = (path: string, form: Record<string, string>, cookie = '') =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) },
      body: new URLSearchParams(form).toString(),
      redirect: 'manual',
    });
  const api = (path: string, key: string | null = apiKey) =>
    fetch(base + '/api/v1' + path, { headers: key ? { authorization: `Bearer ${key}` } : {} });

  test('cadastro exige aceite dos Termos e cria sessão', async () => {
    const sem = await post('/cadastrar', { name: 'Dev', email: devEmail, password: devPass, confirm: devPass });
    assert.equal(sem.status, 400);
    const ok = await post('/cadastrar', { name: 'Dev Teste', email: devEmail, password: devPass, confirm: devPass, accept_terms: 'on' });
    assert.equal(ok.status, 303);
    devCookie = cookieFrom(ok);
    assert.match(devCookie, /^notara_sid=/);
    devId = (await dbOne<{ id: string }>('SELECT id FROM users WHERE email = $1', [devEmail])).id;
    const u = await dbOne<{ terms_version: string; credits: string }>('SELECT terms_version, credits FROM users WHERE id = $1', [devId]);
    assert.equal(u.terms_version, '2026-12-03');
    assert.equal(Number(u.credits), 0);
  });

  test('painel de desenvolvedor exige sessão e mostra o consumo', async () => {
    assert.equal((await get('/desenvolvedor')).status, 303);
    const r = await get('/desenvolvedor', { cookie: devCookie });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Painel de consumo/);
  });

  test('chave: criada uma vez, texto mostrado na resposta, guardada só como hash', async () => {
    const r = await post('/desenvolvedor/chaves', { name: 'app-teste' }, devCookie);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('cache-control') ?? '', /no-store/);
    const html = await r.text();
    const m = html.match(/value="(nt_[A-Za-z0-9_-]{30,})"/);
    assert.ok(m, 'chave aparece na resposta');
    apiKey = m[1]!;
    const row = await dbOne<{ key_hash: string; prefix: string; id: string }>('SELECT id, key_hash, prefix FROM api_keys WHERE user_id = $1', [devId]);
    assert.notEqual(row.key_hash, apiKey);
    assert.ok(!JSON.stringify(row).includes(apiKey));
    keyId = row.id;
    const listed = await get('/desenvolvedor/chaves', { cookie: devCookie });
    assert.ok(!(await listed.text()).includes(apiKey), 'a chave não aparece na listagem');
  });

  test('API: sem chave, chave falsa e sem saldo são recusadas sem cobrança', async () => {
    assert.equal((await api('/search?q=ab', null)).status, 401);
    assert.equal((await api('/search?q=ab', 'nt_chave_falsa_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')).status, 401);
    const r = await api('/search?q=ab');
    assert.equal(r.status, 402);
    assert.equal((await r.json() as any).error.code, 'insufficient_credits');
  });

  test('rotas antigas de frontend não estão mais em /api/v1 sem chave; o site usa /dados', async () => {
    assert.equal((await get('/api/v1/songs/3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44/lyrics')).status, 401);
    const r = await get('/dados/letra/3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44');
    assert.equal(r.status, 404);
    assert.equal((await r.json() as any).error, 'letra indisponível');
  });

  test('compra por Pix: pacote de R$ 50 vira 50.000 créditos, uma única vez', async () => {
    const r = await post('/desenvolvedor/pagamentos', { pack_id: '50' }, devCookie);
    assert.equal(r.status, 303);
    const paymentId = r.headers.get('location')!.split('/').pop()!;
    const p = await dbOne<{ pix_id: string; amount_cents: number; credits: string }>('SELECT pix_id, amount_cents, credits FROM payments WHERE id = $1', [paymentId]);
    assert.equal(p.amount_cents, 5000);
    assert.equal(Number(p.credits), 50000);
    const detail = await get(`/desenvolvedor/pagamentos/${paymentId}`, { cookie: devCookie });
    const html = await detail.text();
    assert.match(html, /Pague com Pix/);
    assert.match(html, /00020126TESTE/);

    // Pacote inexistente é recusado (o cliente não escolhe preço).
    const bad = await post('/desenvolvedor/pagamentos', { pack_id: '9999' }, devCookie);
    assert.equal(bad.status, 303);
    assert.match(bad.headers.get('location')!, /erro=/);

    charges.get(p.pix_id)!.status = 'PAID';
    const body = JSON.stringify({ id: 'evt-' + tag, event: 'transparent.completed', data: { transparent: { id: p.pix_id, paidAmount: 5000 } } });
    const hook = (b: string, qs = `?webhookSecret=${gatewayConfig.webhookSecret}`, sig = sign(b)) =>
      fetch(base + '/webhooks/abacatepay' + qs, { method: 'POST', headers: { 'content-type': 'application/json', 'x-webhook-signature': sig }, body: b });

    assert.equal((await hook(body, '?webhookSecret=errado')).status, 401);
    assert.equal((await hook(body, undefined, 'assinatura-falsa')).status, 401);
    const first = await hook(body);
    assert.equal(first.status, 200);
    assert.equal((await first.json() as any).result, 'credited');
    assert.equal((await hook(body)).status, 200); // mesmo evento: duplicado
    const other = JSON.stringify({ id: 'evt2-' + tag, event: 'transparent.completed', data: { transparent: { id: p.pix_id, paidAmount: 5000 } } });
    assert.equal(((await (await hook(other)).json()) as any).result, 'already_credited');

    const u = await dbOne<{ credits: string }>('SELECT credits FROM users WHERE id = $1', [devId]);
    assert.equal(Number(u.credits), 50000, 'creditado uma única vez');
    const entries = await dbOne<{ n: string }>(`SELECT count(*) n FROM credit_entries WHERE user_id = $1 AND kind = 'pix'`, [devId]);
    assert.equal(Number(entries.n), 1);
  });

  test('API: busca cobra 1 crédito; erro 404 não cobra', async () => {
    const ok = await api('/search?q=ab');
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('x-ratelimit-limit'), '1000');
    const j = await ok.json() as any;
    assert.ok(Array.isArray(j.artists) && Array.isArray(j.songs));
    await tick();
    let u = await dbOne<{ credits: string }>('SELECT credits FROM users WHERE id = $1', [devId]);
    assert.equal(Number(u.credits), 49999);

    const notFound = await api(`/songs/${randomUUID()}`);
    assert.equal(notFound.status, 404);
    await tick();
    u = await dbOne<{ credits: string }>('SELECT credits FROM users WHERE id = $1', [devId]);
    assert.equal(Number(u.credits), 49999, 'erro é estornado');

    const rec = await dbOne<{ status: number; charged: number }>('SELECT status, charged FROM api_requests WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [devId]);
    assert.equal(rec.status, 404);
    assert.equal(rec.charged, 0);
  });

  test('API: letra sem conteúdo publicado responde 404 e não cobra; rota inexistente também', async () => {
    const before = await dbOne<{ credits: string }>('SELECT credits FROM users WHERE id = $1', [devId]);
    const r = await api(`/songs/${randomUUID()}/lyrics`);
    assert.equal(r.status, 404);
    assert.equal(((await r.json()) as any).error.code, 'lyrics_not_found');
    const r2 = await api('/nao-existe');
    assert.equal(r2.status, 404);
    await tick();
    const after = await dbOne<{ credits: string }>('SELECT credits FROM users WHERE id = $1', [devId]);
    assert.equal(after.credits, before.credits);
  });

  test('documentação, termos e privacidade são públicos', async () => {
    const docs = await (await get('/docs')).text();
    assert.match(docs, /Autenticação/);
    assert.match(docs, /\/api\/v1\/search/);
    assert.match(docs, /1\.000 requisições por minuto/);
    assert.match(await (await get('/termos')).text(), /Termos de Serviço/);
    assert.match(await (await get('/privacidade')).text(), /Política de Privacidade/);
  });

  test('admin: entra, lança crédito com motivo e recusa saldo negativo', async () => {
    const login = await post('/entrar', { email: 'admin-teste@exemplo.com', password: 'senha-admin-teste', next: '/admin' });
    assert.equal(login.status, 303);
    assert.equal(login.headers.get('location'), '/admin');
    adminCookie = cookieFrom(login);

    const semMotivo = await post(`/admin/usuarios/${devId}/creditos`, { amount: '1000', reason: '' }, adminCookie);
    assert.match(semMotivo.headers.get('location')!, /erro=/);

    const ok = await post(`/admin/usuarios/${devId}/creditos`, { amount: '1000', reason: 'Pix pago, gateway não confirmou' }, adminCookie);
    assert.match(ok.headers.get('location')!, /ok=/);
    let u = await dbOne<{ credits: string }>('SELECT credits FROM users WHERE id = $1', [devId]);
    assert.equal(Number(u.credits), 50999);
    const entry = await dbOne<{ note: string; kind: string }>(`SELECT note, kind FROM credit_entries WHERE user_id = $1 AND kind = 'admin'`, [devId]);
    assert.equal(entry.note, 'Pix pago, gateway não confirmou');

    const negativo = await post(`/admin/usuarios/${devId}/creditos`, { amount: '-999999999', reason: 'teste de saldo negativo' }, adminCookie);
    assert.match(negativo.headers.get('location')!, /erro=/);
    u = await dbOne<{ credits: string }>('SELECT credits FROM users WHERE id = $1', [devId]);
    assert.equal(Number(u.credits), 50999);

    const lista = await (await get('/admin/usuarios?q=' + encodeURIComponent(tag), { cookie: adminCookie })).text();
    assert.match(lista, new RegExp(devEmail.replace('.', '\\.')));
  });

  test('admin: suspender bloqueia a conta e as chaves; reativar libera', async () => {
    const sus = await post(`/admin/usuarios/${devId}/situacao`, { status: 'suspended' }, adminCookie);
    assert.match(sus.headers.get('location')!, /ok=/);
    // Suspensa: a chave é recusada (403) e o login do cliente falha.
    assert.equal((await api('/search?q=ab')).status, 403);
    const lg = await post('/entrar', { email: devEmail, password: devPass, next: '' });
    assert.equal(lg.status, 401);

    await post(`/admin/usuarios/${devId}/situacao`, { status: 'active' }, adminCookie);
    const ok = await api('/search?q=ab');
    assert.equal(ok.status, 200);
  });

  test('chave revogada deixa de funcionar imediatamente', async () => {
    const r = await post(`/desenvolvedor/chaves/${keyId}/revogar`, {}, devCookie);
    assert.match(r.headers.get('location')!, /ok=/);
    assert.equal((await api('/search?q=ab')).status, 401);
  });

  test('admin não pode suspender a própria conta', async () => {
    const adminId = (await dbOne<{ id: string }>('SELECT id FROM users WHERE email = $1', ['admin-teste@exemplo.com'])).id;
    const r = await post(`/admin/usuarios/${adminId}/situacao`, { status: 'suspended' }, adminCookie);
    assert.match(r.headers.get('location')!, /erro=/);
  });

  test('catálogo da API: artista, álbum, música e paginação (dados inseridos no banco de teste)', async () => {
    // A chave anterior foi revogada no teste de revogação: gera outra (e prova que a nova funciona).
    const nova = await (await post('/desenvolvedor/chaves', { name: 'catalogo-' + tag }, devCookie)).text();
    apiKey = nova.match(/value="(nt_[A-Za-z0-9_-]{30,})"/)![1]!;
    const slugArt = 'artista-teste-' + tag;
    const art = await dbOne<{ id: string }>(`INSERT INTO artists (name, slug, country_code) VALUES ($1,$2,'BR') RETURNING id`, ['Artista Teste ' + tag, slugArt]);
    const alb = await dbOne<{ id: string }>(`INSERT INTO albums (artist_id, title, slug, album_type) VALUES ($1,'Álbum Teste','album-teste','album') RETURNING id`, [art.id]);
    const song = await dbOne<{ id: string }>(`INSERT INTO songs (title, slug, primary_artist_id, duration_seconds) VALUES ('Música Teste','musica-teste',$1,215) RETURNING id`, [art.id]);
    await pool.query('INSERT INTO album_tracks (album_id, song_id, track_number) VALUES ($1,$2,1)', [alb.id, song.id]);
    // Rascunho não aparece.
    await pool.query(`INSERT INTO artists (name, slug, status) VALUES ('Rascunho', $1, 'draft')`, ['rascunho-' + tag]);

    const lista = await api(`/artists?size=5&page=1`);
    assert.equal(lista.status, 200);
    const lj = await lista.json() as any;
    assert.equal(lj.pagination.size, 5);
    assert.ok(lj.data.some((a: any) => a.slug === slugArt));
    assert.ok(!lj.data.some((a: any) => a.slug === 'rascunho-' + tag), 'rascunho fora da API');

    const artista = await (await api(`/artists/${slugArt}`)).json() as any;
    assert.equal(artista.name, 'Artista Teste ' + tag);
    assert.equal(artista.country_code, 'BR');

    const musicas = await (await api(`/artists/${slugArt}/songs`)).json() as any;
    assert.equal(musicas.data[0].title, 'Música Teste');
    assert.equal(musicas.data[0].has_lyrics, false);

    const album = await (await api(`/albums/${slugArt}/album-teste`)).json() as any;
    assert.equal(album.title, 'Álbum Teste');
    assert.equal(album.tracks[0].track_number, 1);

    const musica = await (await api(`/songs/${song.id}`)).json() as any;
    assert.equal(musica.duration_seconds, 215);
    assert.equal(musica.albums[0].slug, 'album-teste');

    assert.equal((await api(`/artists/nao-existe-${tag}`)).status, 404);
    assert.equal((await api(`/artists/${slugArt}/songs?size=999`)).status, 200);

    // O extrato registra também as respostas sem saldo e os 404 (com cobrança zero quando estornados).
    const extrato = await (await get('/desenvolvedor/consumo', { cookie: devCookie })).text();
    assert.match(extrato, /\/artists\/:slug/);
    assert.match(extrato, /insuficiente|402/);
  });

  test('páginas autenticadas renderizam com dados reais (painel, chaves, pagamentos, admin)', async () => {
    const painel = await (await get('/desenvolvedor', { cookie: devCookie })).text();
    assert.match(painel, /Por endpoint/);
    assert.match(painel, /Requisições por dia/);
    assert.match(painel, /<svg class="bars"/);
    assert.equal((await get('/desenvolvedor/chaves', { cookie: devCookie })).status, 200);
    const pagamentos = await (await get('/desenvolvedor/pagamentos', { cookie: devCookie })).text();
    assert.match(pagamentos, /Histórico de pagamentos/);
    assert.match(pagamentos, /Pago/);
    assert.equal((await get('/admin/usuarios', { cookie: adminCookie })).status, 200);
    assert.equal((await get('/admin/pagamentos', { cookie: adminCookie })).status, 200);
    const det = await (await get(`/admin/usuarios/${devId}`, { cookie: adminCookie })).text();
    assert.match(det, /Extrato de créditos/);
    assert.match(det, /Ajuste manual/);
    // Usuário comum não entra na administração.
    assert.equal((await get('/admin/usuarios', { cookie: devCookie })).status, 403);
  });

  test('limite de taxa: 1000 por minuto por chave, com janela deslizante', () => {
    const k = 'chave-taxa-' + tag;
    const t0 = 1_000_000;
    for (let i = 0; i < 1000; i++) assert.equal(checkRate(k, t0 + i, 1000).allowed, true);
    const bloqueada = checkRate(k, t0 + 1000, 1000);
    assert.equal(bloqueada.allowed, false);
    assert.ok(bloqueada.resetMs > 0 && bloqueada.resetMs <= 60_000);
    // Passado 1 minuto desde a primeira, libera de novo.
    assert.equal(checkRate(k, t0 + 60_001, 1000).allowed, true);
  });
}
