// Documentação pública da API (/docs). Lista de endpoints vem de api/spec.ts.
import { ENDPOINTS, API_BASE, type Endpoint } from '../api/spec.ts';
import { PACKS, PUBLIC_BASE_URL, RATE_LIMIT_PER_MIN, REQUEST_COST, fmtInt, money } from '../config/billing.ts';
import { t, type Key } from '../i18n/index.ts';
import { esc, page } from './layout.ts';

const BASE = `${PUBLIC_BASE_URL}${API_BASE}`;
const EXAMPLE_PATH = '/songs/3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44/lyrics';

function endpointHtml(e: Endpoint): string {
  const params = e.params.length
    ? `<table>
        <thead><tr><th scope="col">${t('docs.thParam')}</th><th scope="col">${t('docs.thWhere')}</th><th scope="col">${t('docs.thType')}</th><th scope="col">${t('docs.thDesc')}</th></tr></thead>
        <tbody>${e.params.map((p) => `<tr><td><code>${esc(p.name)}</code>${p.required ? ` <span class="chip">${t('docs.required')}</span>` : ''}</td><td>${t(p.where === 'path' ? 'docs.inPath' : 'docs.inQuery')}</td><td>${esc(p.type)}</td><td>${esc(t(p.desc))}</td></tr>`).join('')}</tbody>
      </table>`
    : `<p class="muted">${t('docs.noParams')}</p>`;
  const id = `ep-${e.method}-${e.path.replace(/[^a-z0-9]+/gi, '-')}`.toLowerCase().replace(/-+$/, '');
  return `<article class="endpoint" id="${esc(id)}" aria-labelledby="${esc(id)}-t">
  <h3 id="${esc(id)}-t"><span class="method">${esc(e.method)}</span> <code>${esc(API_BASE)}${esc(e.path)}</code></h3>
  <p>${esc(t(e.summary))}</p>
  ${params}
  <p class="eyebrow">${t('docs.exampleResp')}</p>
  <pre class="code"><code>${esc(JSON.stringify(e.example, null, 2))}</code></pre>
</article>`;
}

const CURL = `curl -H "Authorization: Bearer nt_SUA_CHAVE" \\
  "${BASE}/search?q=beatles"`;

const js = () => `const r = await fetch("${BASE}/artists?size=10", {
  headers: { Authorization: "Bearer " + process.env.NOTARA_KEY },
});
if (r.status === 429) {
  // ${t('docs.jsRetryComment')}
  const espera = Number(r.headers.get("Retry-After")) || 1;
}
const { data, pagination } = await r.json();`;

const PY = `import os, requests

r = requests.get(
    "${BASE}/artists",
    params={"size": 10},
    headers={"Authorization": f"Bearer {os.environ['NOTARA_KEY']}"},
    timeout=15,
)
r.raise_for_status()
artistas = r.json()["data"]`;

const ERRORS: [string, string, Key, Record<string, string | number>?][] = [
  ['400', 'invalid_query', 'docs.err400'],
  ['401', 'unauthorized / invalid_key', 'docs.err401'],
  ['402', 'insufficient_credits', 'docs.err402'],
  ['403', 'account_suspended', 'docs.err403'],
  ['404', 'not_found / lyrics_not_found', 'docs.err404'],
  ['429', 'rate_limited', 'docs.err429', { limit: fmtInt(RATE_LIMIT_PER_MIN) }],
  ['500', 'internal_error', 'docs.err500'],
  ['503', 'unavailable', 'docs.err503'],
];

export function docsPage(): string {
  const packs = PACKS.map((p) => `<li>${t('docs.packLine', { price: esc(money(p.priceCents)), credits: esc(fmtInt(p.credits)) })}</li>`).join('');
  return page(t('docs.title'), `
<article class="docs">
  <h1>${t('docs.title')}</h1>
  <p class="lead">${t('docs.lead')}</p>

  <nav class="toc" aria-label="${esc(t('docs.tocLabel'))}">
    <a href="#comecar">${t('docs.tocStart')}</a><a href="#autenticacao">${t('docs.tocAuth')}</a><a href="#precos">${t('docs.tocPrices')}</a>
    <a href="#limites">${t('docs.tocLimits')}</a><a href="#erros">${t('docs.tocErrors')}</a><a href="#endpoints">${t('docs.tocEndpoints')}</a><a href="#exemplos">${t('docs.tocExamples')}</a><a href="#boas-praticas">${t('docs.tocBest')}</a>
  </nav>

  <section id="comecar" aria-labelledby="h-comecar">
    <h2 id="h-comecar">${t('docs.tocStart')}</h2>
    <ol>
      <li>${t('docs.start1Html')}</li>
      <li>${t('docs.start2Html')}</li>
      <li>${t('docs.start3Html')}</li>
      <li>${t('docs.start4')}</li>
    </ol>
    <pre class="code"><code>${esc(CURL)}</code></pre>
    <p>${t('docs.baseUrlHtml', { url: esc(BASE) })}</p>
  </section>

  <section id="autenticacao" aria-labelledby="h-auth">
    <h2 id="h-auth">${t('docs.tocAuth')}</h2>
    <p>${t('docs.authSend')}</p>
    <pre class="code"><code>Authorization: Bearer nt_xxxxxxxxxxxxxxxxxxxxxxxxxxxx
# ou / or
x-api-key: nt_xxxxxxxxxxxxxxxxxxxxxxxxxxxx</code></pre>
    <p>${t('docs.authKeysHtml')}</p>
  </section>

  <section id="precos" aria-labelledby="h-precos">
    <h2 id="h-precos">${t('docs.tocPrices')}</h2>
    <p>${t('docs.pricesHtml', { cost: REQUEST_COST })}</p>
    <ul>${packs}</ul>
    <p>${t('docs.pricesNoteHtml')}</p>
    <p>${t('docs.noFreeTierHtml')}</p>
  </section>

  <section id="limites" aria-labelledby="h-limites">
    <h2 id="h-limites">${t('docs.tocLimits')}</h2>
    <p>${t('docs.limitsHtml', { limit: fmtInt(RATE_LIMIT_PER_MIN) })}</p>
    <ul>
      <li><code>X-RateLimit-Limit</code>: ${t('docs.hdrLimit')}</li>
      <li><code>X-RateLimit-Remaining</code>: ${t('docs.hdrRemaining')}</li>
      <li><code>Retry-After</code> ${t('docs.hdrRetry')}</li>
    </ul>
  </section>

  <section id="erros" aria-labelledby="h-erros">
    <h2 id="h-erros">${t('docs.tocErrors')}</h2>
    <p>${t('docs.errorFormatHtml')}</p>
    <div class="table-wrap"><table>
      <thead><tr><th scope="col">${t('docs.colStatus')}</th><th scope="col">${t('docs.colCode')}</th><th scope="col">${t('docs.colWhen')}</th></tr></thead>
      <tbody>${ERRORS.map(([s, c, k, vars]) => `<tr><td>${esc(s)}</td><td><code>${esc(c)}</code></td><td>${esc(t(k, vars))}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section id="endpoints" aria-labelledby="h-endpoints">
    <h2 id="h-endpoints">${t('docs.tocEndpoints')}</h2>
    <p>${t('docs.endpointsIntroHtml')}</p>
    ${ENDPOINTS.map(endpointHtml).join('\n')}
  </section>

  <section id="exemplos" aria-labelledby="h-exemplos">
    <h2 id="h-exemplos">${t('docs.tocExamples')}</h2>
    <h3>curl</h3>
    <pre class="code"><code>${esc(CURL)}</code></pre>
    <h3>${t('docs.jsH')}</h3>
    <pre class="code"><code>${esc(js())}</code></pre>
    <h3>Python</h3>
    <pre class="code"><code>${esc(PY)}</code></pre>
    <p class="muted">${t('docs.lyricsPathHtml', { path: esc(BASE + EXAMPLE_PATH) })}</p>
  </section>

  <section id="boas-praticas" aria-labelledby="h-bp">
    <h2 id="h-bp">${t('docs.tocBest')}</h2>
    <ul>
      <li>${t('docs.bp1Html')}</li>
      <li>${t('docs.bp2Html')}</li>
      <li>${t('docs.bp3Html')}</li>
      <li>${t('docs.bp4')}</li>
      <li>${t('docs.bp5')}</li>
    </ul>
  </section>
</article>`, { description: t('docs.description') });
}
