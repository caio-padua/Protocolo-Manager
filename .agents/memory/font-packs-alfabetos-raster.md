---
name: Alfabetos dourados extraídos de referência raster
description: Regras para reaproveitar letras douradas de imagens aprovadas como glifos transparentes, sem redesenho ou contornos carcomidos.
---

# Alfabetos dourados extraídos de referência raster

Quando o responsável fornecer uma imagem de referência e pedir para reutilizar as letras, recortar os próprios pixels da imagem. Não substituir o desenho por uma fonte parecida nem por vetorização automática.

- Se o arquivo já tiver canal alfa útil, preservá-lo diretamente; não erodir nem desfocar a máscara, pois isso come o relevo e deixa o contorno irregular.
- Em letras sobre fundo preto, separar o fundo por luminância e cor, preservando os tons escuros do ouro. Remover pequenos componentes desconectados, mas manter partes legítimas separadas, como o ponto de “i”.
- A máscara alfa raster é a fonte única para todos os materiais. Ouro e aço podem mudar as cores, texturas e reflexos, mas nunca podem trocar a fonte, a geometria ou o relevo.
- O relevo geométrico é o que já existe nos pixels da referência. Em 12/12/2026 o responsável aprovou uma exceção para a cursiva: iluminação superior esquerda e relevo delicado com sombra curta, sem pirâmide pesada.
- Imagens raster limitam a precisão da cópia e podem trazer fundo incorporado ou transparência danificada; não garantir recuperação exata dos detalhes ausentes nem prometer perfeição além do arquivo fornecido.
- Pixels totalmente transparentes podem reter RGB residual. A limpeza simples pode zerá-los; reconstruir dano ou alterar pixels visíveis só com autorização expressa, que foi dada para a cursiva. Guardar os arquivos de origem intactos.
- Acentos e sinais novos são desenhados, não extraídos. Os geométricos precisam de faces em relevo piramidal, conforme o agudo de PÁDUA, e não apenas preenchimento dourado plano; os cursivos respeitam a inclinação e o relevo delicado da família e não podem ser escondidos pelos floreios vizinhos.
- Ao remontar palavras, alinhar a linha de base, usar o avanço de cada letra e ajustar o espaçamento com cautela. Espaçamento negativo excessivo faz uma letra invadir a abertura ou o contorno da vizinha.
- Centralizar a palavra no quadro e conferir sobre fundo escuro e transparente. Confirmar que a imagem exportada conserva transparência real.

**Why:** a imagem aprovada contém o acabamento dourado original; erosionar, redesenhar ou aplicar espaçamento genérico troca a identidade e produz letras “carcomidas”. Renderizadores diferentes por material também alteram o desenho sem que o usuário tenha pedido troca de fonte.

**How to apply:** usar esta regra sempre que um lettering raster aprovado precisar virar uma palavra editável. Testar igualdade do alfa entre materiais no mesmo fundo e avisar quando uma reparação ou marca nova não for extração fiel.
