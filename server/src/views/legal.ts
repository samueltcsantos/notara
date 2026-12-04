// Termos de Serviço e Política de Privacidade da NOTARA.
// ATENÇÃO: texto redigido sem revisão jurídica. Revisar com advogado antes de divulgar (CLAUDE.md, "Pendências").
import { CONTACT_EMAIL, TERMS_VERSION } from '../config/billing.ts';
import { esc, page } from './layout.ts';

const UPDATED = '3 de dezembro de 2026';

interface Section { id: string; title: string; paras: string[] }

const TERMS: Section[] = [
  { id: 'aceite', title: '1. Quem somos e aceite', paras: [
    'A NOTARA é um serviço da OTUNAC. Ao criar uma conta, gerar chaves de API ou comprar créditos, você declara que leu e concorda com estes Termos e com a Política de Privacidade.',
    'Se você não concordar com algum ponto, não crie a conta nem use o serviço.',
  ] },
  { id: 'servico', title: '2. O que a NOTARA oferece', paras: [
    'A NOTARA oferece acesso, por API, a informações do catálogo musical: artistas, álbuns, músicas e, quando houver estado editorial publicado e direitos verificados, letras (texto e formato LRC).',
    'O que se vende é o serviço de API: cada requisição consome um crédito. Não vendemos cópia da base de dados, nem arquivos, nem exportações do catálogo. Não há download em massa do acervo.',
    'A API é somente leitura. Não é possível enviar, alterar ou apagar conteúdo por ela.',
  ] },
  { id: 'contas', title: '3. Contas e chaves de API', paras: [
    'Você deve informar dados verdadeiros no cadastro e manter sua senha em sigilo. Você responde por tudo o que é feito com a sua conta e com as suas chaves.',
    'Cada chave de API é pessoal. Não compartilhe, não publique em repositórios nem em código de aplicações que você distribui ao público. Se uma chave vazar, revogue-a no painel e gere outra.',
    'Cada conta pode ter até 5 chaves ativas ao mesmo tempo.',
  ] },
  { id: 'creditos', title: '4. Créditos, preços e pagamento', paras: [
    '1 crédito = 1 requisição bem-sucedida à API. Os pacotes disponíveis são: R$ 50,00 por 50.000 créditos e R$ 100,00 por 100.000 créditos.',
    'O pagamento é feito por Pix, por meio do gateway AbacatePay. Após a confirmação, os créditos são adicionados ao seu saldo. Os créditos não expiram.',
    'Créditos não são convertíveis em dinheiro e não podem ser transferidos para outra conta.',
    'Direito de arrependimento: nos termos do art. 49 do Código de Defesa do Consumidor, você pode desistir da compra em até 7 dias da data do pagamento, desde que nenhum crédito desse pacote tenha sido utilizado. Nesse caso, devolveremos o valor pago pelo mesmo meio.',
    'Depois de utilizados, os créditos não são reembolsáveis, salvo em caso de falha do serviço atribuível à NOTARA.',
    'Ajustes manuais feitos pelo administrador (por exemplo, para cobrir um pagamento que o gateway não confirmou) são lançados no extrato com o motivo registrado.',
  ] },
  { id: 'cobranca', title: '5. Cobrança das requisições', paras: [
    'Requisições que retornam erro (status 400 ou superior, inclusive 404 e 429) não são cobradas. Requisições interrompidas antes da resposta também não são cobradas.',
    'O consumo de cada requisição fica registrado no painel de desenvolvedor, com data, rota, status e créditos debitados.',
  ] },
  { id: 'limites', title: '6. Limites de uso', paras: [
    'Cada chave de API pode fazer até 1.000 requisições por minuto. Acima disso a API responde 429 com o cabeçalho Retry-After; aguarde o tempo indicado.',
    'Podemos alterar os limites e, para proteger o serviço, bloquear temporariamente chaves com padrão de uso abusivo, com aviso sempre que possível.',
  ] },
  { id: 'uso', title: '7. Uso permitido e proibido', paras: [
    'É permitido usar a API para criar aplicações que consultem o catálogo sob demanda, como sites, apps e buscadores que mostram informações ao usuário final.',
    'É proibido, entre outras coisas: (a) copiar, espelhar ou redistribuir o catálogo ou parte relevante dele; (b) montar bases de dados próprias a partir de requisições em massa; (c) contornar limites, cobranças ou autenticação; (d) fazer varredura ou raspagem do conteúdo fora da API; (e) usar o conteúdo para treinar modelos de inteligência artificial; (f) revender o acesso às chaves como se fossem suas.',
    'Quem exibe letras ou dados em uma aplicação própria é responsável pelas licenças necessárias para essa exibição e pelo atendimento a pedidos de remoção feitos aos titulares de direitos.',
  ] },
  { id: 'direitos', title: '8. Direitos autorais e remoção de conteúdo', paras: [
    'As obras (músicas, letras, arranjos e fotos) pertencem a seus titulares. A NOTARA só disponibiliza letras quando há estado editorial publicado e os direitos foram verificados; o restante do acervo pode aparecer sem letra.',
    'Titular de direitos que queira retirar um conteúdo deve escrever para o contato indicado nestes Termos, com a identificação da obra e a comprovação de titularidade. Atenderemos o pedido em prazo razoável.',
  ] },
  { id: 'disponibilidade', title: '9. Disponibilidade e mudanças na API', paras: [
    'Empregamos esforços razoáveis para manter o serviço disponível, mas não garantimos disponibilidade ininterrupta nem um nível de serviço (SLA) específico.',
    'A API é versionada em /api/v1. Mudanças incompatíveis serão feitas em nova versão, com aviso prévio no painel e na documentação.',
  ] },
  { id: 'suspensao', title: '10. Suspensão e encerramento', paras: [
    'Podemos suspender ou encerrar contas que violem estes Termos, com aviso quando isso for possível. Contas suspensas não entram no painel e suas chaves deixam de funcionar.',
    'Você pode encerrar sua conta a qualquer momento pedindo pelo contato. Em caso de encerramento sem violação destes Termos, os créditos não utilizados seguem a regra de reembolso do item 4.',
  ] },
  { id: 'responsabilidade', title: '11. Responsabilidade', paras: [
    'O serviço é fornecido como está, dentro do que a lei permite. A NOTARA não responde por dados ou decisões tomadas por aplicações de terceiros que usem a API, nem por perdas indiretas.',
    'Nada nestes Termos exclui direitos que a legislação de defesa do consumidor garante a você.',
  ] },
  { id: 'alteracoes', title: '12. Alterações destes Termos', paras: [
    `Podemos alterar estes Termos. A versão vigente é a de ${TERMS_VERSION} (data indicada no topo). Mudanças relevantes serão comunicadas no painel antes de passarem a valer.`,
  ] },
  { id: 'lei', title: '13. Lei aplicável', paras: [
    'Estes Termos são regidos pelas leis brasileiras. Fica eleito o foro do domicílio do consumidor, quando ele for a parte mais fraca da relação, e, nos demais casos, o foro da sede da OTUNAC.',
  ] },
];

const PRIVACY: Section[] = [
  { id: 'controlador', title: '1. Quem é o controlador', paras: [
    `A NOTARA é operada pela OTUNAC. Para exercer seus direitos ou tirar dúvidas sobre dados pessoais, escreva para ${CONTACT_EMAIL}.`,
  ] },
  { id: 'dados', title: '2. Quais dados coletamos', paras: [
    'Cadastro: nome, e-mail e senha. A senha é guardada somente como hash (scrypt); nunca armazenamos a senha em texto.',
    'Sessão de login: um identificador aleatório no cookie notara_sid (guardado apenas como hash no servidor), endereço IP, navegador (user-agent), data de criação e de expiração (8 horas).',
    'Chaves de API: guardamos somente o hash da chave, o nome que você deu e as datas de criação, de último uso e de revogação.',
    'Consumo da API: data e hora, rota acessada, método, status da resposta, créditos debitados, duração e a chave utilizada. Não registramos o conteúdo das respostas.',
    'Pagamentos: valor, pacote, status, identificador da cobrança Pix e o código Pix gerado. Não armazenamos dados de cartão nem de conta bancária; o pagamento é feito no aplicativo do seu banco e processado pelo gateway AbacatePay.',
    'Registros técnicos de segurança: falhas de login e notificações de webhook recebidas, para evitar fraude e processar pagamentos corretamente.',
  ] },
  { id: 'bases', title: '3. Para que usamos e base legal', paras: [
    'Executar o contrato (prestar o serviço, manter sua conta, gerar chaves, creditar pagamentos e mostrar seu consumo): art. 7º, V, da LGPD.',
    'Cumprir obrigações legais e fiscais, como a guarda de registros de pagamento: art. 7º, II.',
    'Segurança, prevenção de fraude e proteção do serviço contra abuso: art. 7º, IX (legítimo interesse), sem uso para outros fins.',
    'Não usamos seus dados para publicidade nem para perfilamento comercial.',
  ] },
  { id: 'compartilhamento', title: '4. Com quem compartilhamos', paras: [
    'AbacatePay: processa os pagamentos Pix (nome, e-mail e valor da cobrança).',
    'Provedor de hospedagem de arquivos (DigitalOcean Spaces): armazena arquivos do catálogo, que não são dados pessoais.',
    'Não vendemos nem alugamos dados pessoais. Podemos compartilhar informações quando exigido por ordem judicial ou autoridade competente.',
  ] },
  { id: 'retencao', title: '5. Por quanto tempo guardamos', paras: [
    'Enquanto a conta estiver ativa. Após o encerramento, apagamos ou anonimizamos os dados pessoais, exceto os registros de pagamento e fiscais, que são mantidos pelo prazo exigido pela legislação.',
    'Sessões expiram em até 8 horas. Logs de consumo podem ser agregados ou removidos após o período de uso do painel.',
  ] },
  { id: 'direitos', title: '6. Seus direitos', paras: [
    'Você pode pedir, a qualquer momento: confirmação de tratamento; acesso aos dados; correção; anonimização, bloqueio ou eliminação de dados desnecessários; portabilidade; informação sobre compartilhamentos; e revogação de consentimento, quando ele for a base do tratamento (art. 18 da LGPD).',
    'Você também pode revisar o seu consumo e os seus pagamentos diretamente no painel de desenvolvedor.',
  ] },
  { id: 'seguranca', title: '7. Segurança', paras: [
    'Usamos HTTPS, cookies de sessão HttpOnly e SameSite, hash de senhas e de chaves de API, limite de tentativas de login e verificação de assinatura nas notificações de pagamento.',
    'Nenhum sistema é totalmente seguro. Se identificarmos um incidente que possa causar risco relevante a você, avisaremos nos termos da LGPD.',
  ] },
  { id: 'cookies', title: '8. Cookies', paras: [
    'Usamos apenas o cookie de sessão, necessário para o login. Não usamos cookies de rastreamento nem de publicidade.',
  ] },
  { id: 'menores', title: '9. Menores de idade', paras: [
    'O serviço é destinado a pessoas maiores de 18 anos ou representadas por responsável legal.',
  ] },
  { id: 'alteracoes', title: '10. Alterações', paras: [
    `Esta política pode mudar. A versão vigente é a de ${UPDATED}; mudanças relevantes serão comunicadas no painel.`,
  ] },
];

function sectionsHtml(sections: Section[]): string {
  return sections.map((s) => `<section class="legal-section" id="${esc(s.id)}" aria-labelledby="h-${esc(s.id)}">
  <h2 id="h-${esc(s.id)}">${esc(s.title)}</h2>
  ${s.paras.map((p) => `<p>${esc(p)}</p>`).join('\n  ')}
</section>`).join('\n');
}

export function termsPage(): string {
  return page('Termos de Serviço', `
<article class="legal">
  <h1>Termos de Serviço</h1>
  <p class="muted">Versão ${esc(TERMS_VERSION)} · Atualizado em ${esc(UPDATED)}</p>
  <p>Estes termos explicam como a API da NOTARA funciona, como funcionam os créditos e quais são as regras de uso. Leia com atenção a seção 4 (créditos e reembolso) e a seção 7 (uso permitido).</p>
  <nav class="toc" aria-label="Seções">${TERMS.map((s) => `<a href="#${esc(s.id)}">${esc(s.title)}</a>`).join('')}</nav>
  ${sectionsHtml(TERMS)}
  <p class="muted">Dúvidas: ${esc(CONTACT_EMAIL)}. Veja também a <a href="/privacidade">Política de Privacidade</a>.</p>
</article>`, { description: 'Regras de uso da API da NOTARA, créditos, pagamentos por Pix e direitos do consumidor.' });
}

export function privacyPage(): string {
  return page('Política de Privacidade', `
<article class="legal">
  <h1>Política de Privacidade</h1>
  <p class="muted">Atualizado em ${esc(UPDATED)} · LGPD (Lei 13.709/2018)</p>
  <p>Esta política explica quais dados pessoais a NOTARA trata, para que, com quem são compartilhados e quais são os seus direitos.</p>
  <nav class="toc" aria-label="Seções">${PRIVACY.map((s) => `<a href="#${esc(s.id)}">${esc(s.title)}</a>`).join('')}</nav>
  ${sectionsHtml(PRIVACY)}
  <p class="muted">Contato do encarregado e pedidos: ${esc(CONTACT_EMAIL)}. Veja também os <a href="/termos">Termos de Serviço</a>.</p>
</article>`, { description: 'Como a NOTARA coleta, usa e protege dados pessoais.' });
}
