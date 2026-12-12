---
name: Alfabetos dourados extraídos de referência raster
description: Regras para reaproveitar letras douradas de imagens aprovadas como glifos transparentes, sem redesenho ou contornos carcomidos.
---

# Alfabetos dourados extraídos de referência raster

Quando o responsável fornecer uma imagem de referência e pedir para reutilizar as letras, recortar os próprios pixels da imagem. Não substituir o desenho por uma fonte parecida nem por vetorização automática.

- Se o arquivo já tiver canal alfa útil, preservá-lo diretamente; não erodir nem desfocar a máscara, pois isso come o relevo e deixa o contorno irregular.
- Em letras sobre fundo preto, separar o fundo por luminância e cor, preservando os tons escuros do ouro. Remover pequenos componentes desconectados, mas manter partes legítimas separadas, como o ponto de “i”.
- A máscara alfa raster é a fonte única para todos os materiais. Ouro e aço podem mudar as cores, texturas e reflexos, mas nunca podem trocar a fonte, a geometria ou o relevo.
- O relevo é o que já existe nos pixels da referência: não criar extrusão, chanfro, sombra ou riscos artificiais sobre letras recortadas. Recolorir preservando os detalhes de luz e sombra existentes.
- Imagens raster limitam a precisão da cópia e podem trazer fundo incorporado ou transparência danificada; não garantir recuperação exata dos detalhes ausentes nem prometer perfeição além do arquivo fornecido.
- Pixels totalmente transparentes podem reter RGB residual. É seguro zerar somente esses canais RGB; nunca mudar a máscara alfa ou a cor de pixels com alfa maior que zero.
- Ao remontar palavras, alinhar a linha de base, usar o avanço de cada letra e ajustar o espaçamento com cautela. Espaçamento negativo excessivo faz uma letra invadir a abertura ou o contorno da vizinha.
- Centralizar a palavra no quadro e conferir sobre fundo escuro e transparente. Confirmar que a imagem exportada conserva transparência real.

**Why:** a imagem aprovada contém o acabamento dourado original; erosionar, redesenhar ou aplicar espaçamento genérico troca a identidade e produz letras “carcomidas”. Renderizadores diferentes por material também alteram o desenho sem que o usuário tenha pedido troca de fonte.

**How to apply:** usar esta regra sempre que um lettering raster aprovado precisar virar uma palavra editável. Testar a igualdade pixel a pixel do alfa entre os materiais e, se necessário, limpar somente RGB invisível.
