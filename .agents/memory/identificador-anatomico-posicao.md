---
name: Identificador anatômico por posição
description: Como os grupos do separador de arcada viram posições de dente (alinhamento ao gabarito de 16 posições), e o que ele NÃO faz.
---
Dente é identificado por ALINHAMENTO a um gabarito de 16 posições (larguras Wheeler tabela 1-1), nunca por contagem linear a partir da linha média; ausente, unido, fragmento, supranumerário e escala do paciente têm preço próprio.
**Why:** contagem linear desloca todos os números depois de um dente ausente ou de dois dentes unidos (o STL real do cliente 1924 tem um grupo superior de 42 mm com 4 incisivos/canino; os cortes manuais 11 e 21 caem nele).
**How to apply:** usar `identificarDentes` (lib/odonto-ia/identificador-anatomico.ts) sobre TODOS os grupos de `seg.dentes`; margem pequena = ambígua = sem número; lateralidade só entra por informação humana (`ladoBaixoEhDireito`); probabilidades de ausência são pesos de trabalho (só a ordem vem da literatura). Não usa y/z além de xy para espaços; altura da coroa não entra. Não trata dente decíduo retido nem transposição.
