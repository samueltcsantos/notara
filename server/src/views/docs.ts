// Documentação pública da API (/docs). Lista de endpoints vem de api/spec.ts.
import { ENDPOINTS, API_BASE, type Endpoint } from '../api/spec.ts';
import { PACKS, PUBLIC_BASE_URL, RATE_LIMIT_PER_MIN, REQUEST_COST, fmtInt, money } from '../config/billing.ts';
import { esc, page } from './layout.ts';

const BASE = `${PUBLIC_BASE_URL}${API_BASE}`;
const EXAMPLE_PATH = '/songs/3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44/lyrics';

function endpointHtml(e: Endpoint): string {
  const params = e.params.length
    ? `<table>
        <thead><tr><th scope="col">Parâmetro</th><th scope="col">Onde</th><th scope="col">Tipo</th><th scope="col">Descrição</th></tr></thead>
        <tbody>${e.params.map((p) => `<tr><td><code>${esc(p.name)}</code>${p.required ? ' <span class="chip">obrigatório</span>' : ''}</td><td>${p.where === 'path' ? 'caminho' : 'query'}</td><td>${esc(p.type)}</td><td>${esc(p.desc)}</td></tr>`).join('')}</tbody>
      </table>`
    : '<p class="muted">Sem parâmetros.</p>';
  const id = `ep-${e.method}-${e.path.replace(/[^a-z0-9]+/gi, '-')}`.toLowerCase().replace(/-+$/, '');
  return `<article class="endpoint" id="${esc(id)}" aria-labelledby="${esc(id)}-t">
  <h3 id="${esc(id)}-t"><span class="method">${esc(e.method)}</span> <code>${esc(API_BASE)}${esc(e.path)}</code></h3>
  <p>${esc(e.summary)}</p>
  ${params}
  <p class="eyebrow">Exemplo de resposta (200)</p>
  <pre class="code"><code>${esc(JSON.stringify(e.example, null, 2))}</code></pre>
</article>`;
}

const CURL = `curl -H "Authorization: Bearer nt_SUA_CHAVE" \\
  "${BASE}/search?q=beatles"`;

const JS = `const r = await fetch("${BASE}/artists?size=10", {
  headers: { Authorization: "Bearer " + process.env.NOTARA_KEY },
});
if (r.status === 429) {
  // Aguarde o tempo indicado no cabeçalho Retry-After e tente de novo.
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

const ERRORS: [string, string, string][] = [
  ['400', 'invalid_query', 'Parâmetro inválido (por exemplo, q com menos de 2 caracteres).'],
  ['401', 'unauthorized / invalid_key', 'Chave ausente, inválida ou revogada.'],
  ['402', 'insufficient_credits', 'Saldo de créditos insuficiente. Compre um pacote no painel.'],
  ['403', 'account_suspended', 'Conta suspensa.'],
  ['404', 'not_found / lyrics_not_found', 'Recurso inexistente ou sem conteúdo publicado. Não é cobrado.'],
  ['429', 'rate_limited', `Mais de ${fmtInt(RATE_LIMIT_PER_MIN)} requisições em um minuto. Veja Retry-After.`],
  ['500', 'internal_error', 'Erro interno. Não é cobrado; tente de novo.'],
  ['503', 'unavailable', 'Serviço temporariamente indisponível. Não é cobrado.'],
];

export function docsPage(): string {
  const packs = PACKS.map((p) => `<li><strong>${esc(money(p.priceCents))}</strong> = ${esc(fmtInt(p.credits))} requisições</li>`).join('');
  return page('Documentação da API', `
<article class="docs">
  <h1>Documentação da API</h1>
  <p class="lead">A API da NOTARA dá acesso, somente leitura, ao catálogo musical (artistas, álbuns, músicas e letras publicadas) para as suas aplicações. Ela funciona como o backend de dados do seu produto: você consulta sob demanda e exibe o resultado para o seu usuário.</p>

  <nav class="toc" aria-label="Nesta página">
    <a href="#comecar">Começar</a><a href="#autenticacao">Autenticação</a><a href="#precos">Créditos e preços</a>
    <a href="#limites">Limites</a><a href="#erros">Erros</a><a href="#endpoints">Endpoints</a><a href="#exemplos">Exemplos</a><a href="#boas-praticas">Boas práticas</a>
  </nav>

  <section id="comecar" aria-labelledby="h-comecar">
    <h2 id="h-comecar">Começar</h2>
    <ol>
      <li><a href="/cadastrar">Crie uma conta</a> e aceite os <a href="/termos">Termos de Serviço</a>.</li>
      <li>Compre um pacote de créditos por Pix em <a href="/desenvolvedor/pagamentos">Pagamentos</a>.</li>
      <li>Gere uma chave em <a href="/desenvolvedor/chaves">Chaves de API</a>. Ela é mostrada uma única vez: guarde-a em local seguro.</li>
      <li>Faça a primeira chamada:</li>
    </ol>
    <pre class="code"><code>${esc(CURL)}</code></pre>
    <p>URL base: <code>${esc(BASE)}</code></p>
  </section>

  <section id="autenticacao" aria-labelledby="h-auth">
    <h2 id="h-auth">Autenticação</h2>
    <p>Envie a chave em um dos cabeçalhos:</p>
    <pre class="code"><code>Authorization: Bearer nt_xxxxxxxxxxxxxxxxxxxxxxxxxxxx
# ou
x-api-key: nt_xxxxxxxxxxxxxxxxxxxxxxxxxxxx</code></pre>
    <p>Chaves começam com <code>nt_</code>. Mantenha a chave só no servidor da sua aplicação; nunca no código do navegador ou do aplicativo distribuído ao público.</p>
  </section>

  <section id="precos" aria-labelledby="h-precos">
    <h2 id="h-precos">Créditos e preços</h2>
    <p>Cada requisição bem-sucedida custa <strong>${REQUEST_COST} crédito</strong>. Os pacotes são:</p>
    <ul>${packs}</ul>
    <p>Requisições que retornam erro (400 ou superior) não são cobradas. O consumo aparece no <a href="/desenvolvedor">painel de desenvolvedor</a>, com histórico por dia, por chave e por endpoint.</p>
  </section>

  <section id="limites" aria-labelledby="h-limites">
    <h2 id="h-limites">Limites</h2>
    <p>Cada chave aceita até <strong>${esc(fmtInt(RATE_LIMIT_PER_MIN))} requisições por minuto</strong>. As respostas trazem:</p>
    <ul>
      <li><code>X-RateLimit-Limit</code>: o limite da chave.</li>
      <li><code>X-RateLimit-Remaining</code>: quantas requisições restam na janela.</li>
      <li><code>Retry-After</code> (apenas em 429): segundos até poder tentar de novo.</li>
    </ul>
  </section>

  <section id="erros" aria-labelledby="h-erros">
    <h2 id="h-erros">Erros</h2>
    <p>Todo erro tem o formato <code>{"error": {"code": "…", "message": "…"}}</code>.</p>
    <div class="table-wrap"><table>
      <thead><tr><th scope="col">Status</th><th scope="col">Código</th><th scope="col">Quando</th></tr></thead>
      <tbody>${ERRORS.map(([s, c, d]) => `<tr><td>${esc(s)}</td><td><code>${esc(c)}</code></td><td>${esc(d)}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section id="endpoints" aria-labelledby="h-endpoints">
    <h2 id="h-endpoints">Endpoints</h2>
    <p>Todos são <code>GET</code> e retornam JSON em UTF-8. Identificadores de artista e álbum são <em>slugs</em>; de música, UUID. Use os campos retornados pelas listagens em vez de montar slugs à mão.</p>
    ${ENDPOINTS.map(endpointHtml).join('\n')}
  </section>

  <section id="exemplos" aria-labelledby="h-exemplos">
    <h2 id="h-exemplos">Exemplos</h2>
    <h3>curl</h3>
    <pre class="code"><code>${esc(CURL)}</code></pre>
    <h3>JavaScript (Node 18+ ou navegador, no seu servidor)</h3>
    <pre class="code"><code>${esc(JS)}</code></pre>
    <h3>Python</h3>
    <pre class="code"><code>${esc(PY)}</code></pre>
    <p class="muted">Exemplo de rota com letra: <code>${esc(BASE + EXAMPLE_PATH)}</code></p>
  </section>

  <section id="boas-praticas" aria-labelledby="h-bp">
    <h2 id="h-bp">Boas práticas</h2>
    <ul>
      <li>Guarde resultados que você exibe com frequência em cache na sua aplicação, respeitando as regras de exibição dos <a href="/termos">Termos</a>.</li>
      <li>Use <code>page</code> e <code>size</code> nas listagens em vez de buscar tudo de uma vez.</li>
      <li>Respeite <code>Retry-After</code> e trate 429 com espera exponencial.</li>
      <li>Não use a API para copiar o catálogo inteiro: isso é proibido e pode levar à suspensão da chave.</li>
      <li>Revogue e troque a chave imediatamente se ela vazar.</li>
    </ul>
  </section>
</article>`, { description: 'Como usar a API da NOTARA: autenticação, créditos, limites, erros e endpoints.' });
}
