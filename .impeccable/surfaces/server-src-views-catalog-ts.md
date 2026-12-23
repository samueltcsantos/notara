---
version: 1
slug: "server-src-views-catalog-ts"
primary_target: "server/src/views/catalog.ts"
related_targets: []
---

# Catálogo público do Notara

- Escopo: home, artistas, artista, álbum, música e busca. As demais páginas herdam cores e fonte.
- Modo: operate; a página da música é lida.
- Público e tarefa: quem está com uma música na cabeça, muitas vezes no celular, chega à letra no menor número de passos.
- Restrições: CSP sem estilo inline, cinco idiomas, dois temas, quase nenhum artista com foto.

## Direction contract
- **THESIS:** Todo artista tem um selo de disco tipográfico na sua cor; o catálogo é reconhecível sem fotos. Recusa a grade de fotos do streaming.
- **OWN-WORLD:** Azul cobalto na faixa do topo, fundo cinza-azulado claro, selos chapados em laranja, verde, amarelo, preto, azul e rosa; Archivo larga nos títulos e estreita nos selos. Laranja só em ação.
- **STORY:** A pessoa entende que pode digitar artista e título juntos, acha a música e lê a letra.
- **FIRST VIEWPORT:** Faixa azul com pergunta grande e campo de busca largo com botão laranja; abaixo, uma fileira de seis selos e o índice de A a Z em barras proporcionais.
- **FORM:** Selo central do disco compacto, posição 7 da lista; seed:f358a5616c74c21a
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
