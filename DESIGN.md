---
name: Notara
description: Catálogo de letras em que cada artista é um selo de disco
colors:
  cobalto: "#1238a8"
  cobalto-claro: "#2a4fc0"
  laranja-acao: "#c93a10"
  laranja-acao-hover: "#a92e0a"
  laranja-texto: "#b8340d"
  fundo: "#f3f5f9"
  superficie: "#ffffff"
  superficie-2: "#e8ecf5"
  linha: "#cfd6e4"
  controle: "#7f8aa3"
  tinta: "#14161c"
  tinta-2: "#4a5264"
  barra-indice: "#9fb0e3"
  selo-laranja: "#cf3c10"
  selo-verde: "#0a7a4c"
  selo-amarelo: "#f4b90a"
  selo-rosa: "#f7a8bd"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(2.125rem, 1.4rem + 3vw, 3.5rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontVariation: "'wdth' 112"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 1.35rem + 1.8vw, 2.75rem)"
    fontWeight: 800
    lineHeight: 1.06
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 112"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 750
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  lyrics:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.3125rem"
    fontWeight: 450
    lineHeight: 1.6
    letterSpacing: "0em"
  selo:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "14cqw"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.005em"
    fontVariation: "'wdth' 78"
rounded:
  sm: "8px"
  md: "12px"
  full: "50%"
spacing:
  gutter-mobile: "16px"
  gutter: "24px"
components:
  button-primary:
    backgroundColor: "{colors.laranja-acao}"
    textColor: "{colors.superficie}"
    rounded: "{rounded.sm}"
    padding: "0 18px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.laranja-acao-hover}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.tinta}"
    rounded: "{rounded.sm}"
    height: "44px"
  big-search:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.md}"
    padding: "6px"
---

# Design System: Notara

## Overview
**Creative North Star: "Selo de disco"**

O Notara parece a caixa de discos de uma loja: cada artista tem um selo redondo, chapado, com o nome composto dentro. Isso existe porque quase nenhum artista tem foto; a identidade precisa sair do nome e da cor, não de imagem.

A moldura é azul cobalto e o resto fica claro e quieto. A cor viva mora nos selos e na ação. A letra da música é a página mais importante e a mais simples: texto grande, controles em uma linha e nada competindo.

**Key Characteristics:**
- Selos chapados em seis cores, sempre a mesma cor para o mesmo artista
- Uma família só, Archivo, com largura variável: larga em títulos, estreita nos selos
- Laranja reservado para o que se toca
- Listas com linha fina, sem cartões
- Tema claro e escuro com os mesmos papéis

## Colors
Cobalto e cinza-azulado como base; cor viva só nos selos e na ação.

### Primary
- **Cobalto** (#1238a8): topo, faixa da home, aba ativa, letra escolhida no índice. No escuro: #0f2d8a no topo.

### Secondary
- **Laranja de ação** (#c93a10, hover #a92e0a): botões. **Laranja de texto** (#b8340d): links e controles. No escuro: #ff7a4d e #ff9670, com texto escuro sobre o botão.

### Tertiary
- **Selos** (classes `s0` a `s5`): laranja #cf3c10, verde #0a7a4c, amarelo #f4b90a, tinta #14161c, cobalto #1238a8, rosa #f7a8bd. Texto branco em laranja, verde, tinta e cobalto; tinta em amarelo e rosa. No escuro, tinta vira #e9ecf5 e cobalto vira #3a5fdb.

### Neutral
- **Papel azulado** (#f3f5f9 / escuro #0d1122): fundo. **Branco** (#ffffff / #171d35): campos e menus. **Azul-névoa** (#e8ecf5 / #212946): hover e trilho das abas.
- **Tinta** (#14161c / #eef1fa) e **Tinta suave** (#4a5264 / #b1bad4): texto. **Linha** (#cfd6e4 / #323c60): divisórias. **Borda de controle** (#7f8aa3 / #7683ad).

**The Laranja é ação Rule.** Laranja fora dos selos significa toque: botão, link, controle. Nunca use em texto comum ou decoração.

**The Cor do artista Rule.** A cor do selo sai do slug (`seloColor`), então é igual em todas as telas. Não escolha à mão.

## Typography
**Todas as funções:** Archivo variável, servida pelo próprio site (`server/public/fonts`), com reserva em system-ui.

### Hierarchy
- **Display** (800, 34 a 56px, 1): só a pergunta da home.
- **Headline** (800, 28 a 44px, 1.06): título de página.
- **Title** (750, 22px, 1.2): seções.
- **Body** (400, 16px, 1.55): texto geral.
- **Letra** (450, 19px no celular e 21px no computador, 1.6, até 40rem): cinco tamanhos à escolha, de 0,85 a 1,8.
- **Selo** (800, largura 78%, seis tamanhos de 6,6 a 17% do diâmetro): nome do artista no disco.

**The Largura faz a hierarquia Rule.** Títulos usam a letra larga (112% a 118%), selos usam a estreita (78%), leitura usa a normal. Não traga outra família.

## Layout
Coluna única de até 1160px, margem de 16px no celular e 24px a partir de 768px. Selos em 2, 3 (600px) e 6 colunas (768px). A partir de 1000px a música ganha coluna lateral de 340px. Abaixo de 768px a navegação desce para uma barra fixa. Nenhuma página rola na horizontal.

## Elevation & Depth
Plano. A separação vem de linha fina e tom de fundo.

- **Menu** (`0 14px 30px -16px rgba(18, 38, 100, .38)`): menus suspensos e capa grande de álbum.

**The Plano por padrão Rule.** Sombra só em menu flutuante e na capa real de álbum. Selo nunca tem brilho, sulco ou relevo.

## Shapes
Círculo é artista. Controles têm 8px; campo grande e menus, 12px; capa real de álbum, 6px.

## Components

### Selo
Disco chapado: nome acima, furo no centro, contagem abaixo. Com foto, ela ocupa 58% do topo. Abaixo de 140px, o selo com foto esconde a contagem. Hover gira 8 graus, exceto com movimento reduzido. `seloMini` (24, 44 ou 64/88px) é decorativo, com o nome ao lado.

### Buttons
Cheio em laranja para a ação principal; contorno para as demais. Hover escurece, active desce 1px, disabled fica a 55%. Foco: contorno de 3px, cobalto no claro e amarelo #ffd05a no escuro e sobre o azul.

### Inputs
Campo da home grande e branco, com botão dentro. O contorno de foco envolve o conjunto. Altura mínima de 44px.

### Navigation
Topo cobalto fixo; página atual sublinhada. No celular, barra inferior com quatro itens.

### Índice de A a Z
Cada letra tem uma barra proporcional ao número de artistas; letra vazia não é link; a escolhida fica em cobalto.

### Listas
Faixas, álbuns e resultados são linhas de 48 a 72px com divisória reta. A linha inteira é o link.

### Controles da letra
Abas Texto e Com tempos (só quando há tempos), A−, A+, copiar e baixar, em uma linha.

## Do's and Don'ts

### Do:
- **Do** usar `selo()` e `seloMini()` de `server/src/views/selo.ts` para representar artista.
- **Do** manter alvos de toque com 44px ou mais e campos com 16px.
- **Do** colocar a letra logo abaixo de título e controles, sem clique extra.
- **Do** usar os tokens de `:root`; todo token de cor precisa de valor nos dois temas.

### Don't:
- **Don't** usar `style=""` inline: a CSP bloqueia.
- **Don't** exibir silhueta ou foto genérica quando falta foto; o selo já resolve.
- **Don't** pôr rótulo pequeno acima do título nas páginas novas.
- **Don't** depender só da cor do selo para identificar alguém: o nome está sempre junto.
