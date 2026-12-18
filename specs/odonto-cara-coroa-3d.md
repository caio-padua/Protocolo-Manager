# Cara e Coroa — Etapa A: visualização 3D real (PAXTER Loop)

## Desenho
Três painéis 3D (original, projeto, peça em corte) com UMA câmera compartilhada (azimute, elevação, distância) e UM plano de corte compartilhado.
Arrastar gira, roda do mouse aproxima, dois dedos no celular aproximam; botão "Reiniciar vista".
A vista (azimute, elevação, corte) é a gravada na anotação do protético ("devolver no mesmo ângulo e corte").

## Especificação
| Regra | Detalhe |
|---|---|
| Geometria | Arcada ILUSTRATIVA (12 blocos arredondados em arco, não anatômica) + casca de lente paramétrica gerada das espessuras da versão atual |
| Rotulagem | Texto fixo na tela: "Geometria ilustrativa, não clínica" |
| Corte | Plano horizontal 0 a 1 aplicado na peça; só visual |
| Dente tocado | Destaque sincronizado nos três painéis |
| Sem WebGL | Cai para o desenho 2D anterior com aviso; nada quebra |
| Não muda | Malha do pacote STL e conferência de máquina continuam sobre a caixa paramétrica |

## Falhas previstas
1. Navegador sem WebGL (teste automático e celulares antigos) -> detectar e usar fallback 2D.
2. Três contextos WebGL no celular -> limite baixo; usar `frameloop="demand"` e liberar ao desmontar.
3. Gesto de rolagem da página roubado pela tela 3D no celular -> `touch-action: none` só dentro do painel.
4. Câmeras divergindo -> estado único no componente pai.
5. Espessura 0 ou inválida -> mínimo de 0,05 mm na geometria; nunca NaN.

## Testes
Unitário da função de geometria (sem NaN, vértices finitos, espessura respeitada); navegador desktop e celular (canvas presente ou fallback declarado; ângulo gravado na anotação = ângulo da tela).
