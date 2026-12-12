# Font Packs — recorte fiel dos alfabetos de referência

## Objetivo
Renderizar texto com os alfabetos geométrico e cursivo extraídos dos dois exemplos enviados pelo CEO, sem substituir os desenhos por uma fonte inventada.

## Requisitos
1. O modo “Original” usa apenas os pixels dourados dos exemplos enviados e remove o fundo.
2. O modo geométrico preserva o canal de transparência e os contornos originais, sem erosão que retire partes das letras.
3. O modo cursivo remove o fundo preto e a sombra externa sem apagar áreas douradas escuras do relevo.
4. As letras respeitam a linha de base e têm espaçamento visual contínuo, especialmente na cursiva.
5. O resultado fica centralizado no quadro, com transparência real quando esse fundo for escolhido.
6. O botão de baixar não exporta uma imagem antiga enquanto a prévia atual ainda está sendo renderizada.

## Falhas previstas
- Ruído do fundo ser confundido com ouro e permanecer como fragmento.
- Limpeza agressiva cortar o chanfro dourado e deixar o contorno “carcomido”.
- Distância entre letras separar a cursiva ou sobrepor letras geométricas.
- Carregamento atrasado permitir baixar a prévia de uma escolha anterior.
- Caminho dos arquivos falhar no endereço de prévia do artefato.

## Definição de pronto
- Capturas em computador e celular mostram os dois alfabetos sem fragmentos escuros e com espaçamento legível.
- Teste visual sobre fundo escuro e quadriculado confirma os recortes e o canal alfa.
- A prévia carrega os arquivos do artefato, e a exportação produz PNG da combinação atual.
- O verificador de tipos do aplicativo não aponta erros nos arquivos alterados.

## Limites
- Não redesenhar, vetorizar, trocar por fonte tipográfica ou alterar o relevo original.
- Não modificar a marca oficial nem aplicar este pacote em outras telas sem ordem do CEO.
