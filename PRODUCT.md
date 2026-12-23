# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Principal: pessoa com uma música na cabeça, muitas vezes no celular, que quer achar a letra e ler rápido. Costuma digitar artista e título juntos, ou só parte do título.
Secundários: quem canta ou toca acompanhando a letra; desenvolvedor que avalia a API paga.

## Product Purpose
Catálogo de letras de música organizado por artista, álbum e música. Sucesso é sair de uma lembrança parcial e chegar à letra completa, legível, no menor número de passos.

## Positioning
Cada letra pode ser lida, copiada ou baixada em texto e, quando existe, com o tempo de cada linha (LRC). O mesmo catálogo é vendido por uma API com créditos.

## Operating Context
Leitura rápida no celular ou no computador, vinda da busca do site ou de um link. A leitura no site é grátis e não exige conta.

## Capabilities and Constraints
- Em 2026-12-23: 790 artistas e 215.569 músicas em produção.
- Quase nenhum artista tem foto (1 em 100 numa amostra) e muitos álbuns não têm capa. Ano, gênero e biografia normalmente faltam. A interface tem de funcionar só com texto.
- A busca não cobre o texto das letras: os direitos não estão confirmados.
- Servidor Express com HTML gerado em TypeScript, CSS e JS únicos, sem framework no navegador. CSP `default-src 'self'`: fontes e imagens saem do próprio servidor, sem estilo inline.
- Cinco idiomas: pt (fonte), en, es, tl, ceb. Temas claro e escuro.
- Letras vêm da comunidade (LRCLIB); origem e pedido de remoção precisam continuar visíveis.
- Páginas de artista, álbum e letra não entram no sitemap até a licença ser confirmada.

## Brand Commitments
Só o nome Notara. A paleta vinho e terracota pode ser substituída (confirmado em 2026-12-23).

## Evidence on Hand
Catálogo real em produção. Não há depoimentos, imprensa nem métricas de uso: não inventar.

## Product Principles
1. A letra é o produto; tudo que fica entre a busca e o primeiro verso precisa se justificar.
2. Texto sustenta a interface; foto e capa são bônus.
3. Uma lembrança incompleta deve bastar para achar a música.
4. Dizer o que falta sem ocupar espaço com promessas vazias.

## Accessibility & Inclusion
Alvos de toque de 44 px, campos com 16 px, navegação por teclado, contraste AA e leitura confortável nos dois temas.
