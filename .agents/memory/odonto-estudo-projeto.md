
## Refino com IA paga (25/12/2026) — lições
- Reaproveitar resposta paga exige PROVAR identidade: mesmo hash de entradas e mesmo hash do prompt da tentativa 1 (a tentativa 2 leva o texto da recusa). Divergência = recusa antes de gastar.
- Gravar a resposta paga da IA no banco ANTES de montar arquivos/PDF: uma falha posterior (justificativa agora é objeto, o PDF esperava texto) fez perder uma resposta de auditoria já cobrada.
- Mediana por terço NÃO é o valor do ponto extremo da receita (espessura varia linear): comparar com o "esperado no meio do terço" (0,366/0,5/0,567 para 0,3/0,5/0,6). A leitura antiga "cervical sai grossa" era erro de leitura, a IA 2 manteve a receita com razão.
- Processo pago deve rodar com `setsid nohup ... &` dentro de subshell; `nohup cmd &` direto na ferramenta morre com a tarefa.
- Nome do dente passado a construirLente entra no cabeçalho do STL: estudo novo = bytes novos, lente nunca coincide por hash com a do estudo anterior.
- STL3/GLB3 = "mapa de revisão do protético": superfície vestibular real (malha aberta) em terços + marcadores dos extremos da medição por raio; sem margem/contato inventados; derivada sem IA. Revisão nova de qualquer estudo gera as 8 posições; revisão antiga (estudo 2) NÃO é regravada.
- Cota de 12 chamadas por campanha (restrição do banco) é o limite real de IA paga, não o teto em dólares; no refino, reaproveitar IA 1/IA 2 por hash economiza chamada.
- Ordem do CEO de 25/12/2026: SEM limite de gasto na campanha px-real-1924 (teto 100000 e cota 1000 no banco; migração aditiva própria); livro-caixa continua registrando cada centavo. "Sempre 3 IAs + 4 STL + 4 GLB" = cada estudo novo roda IA1 (reaproveitada só com hash idêntico), IA2 e IA3 frescas e a revisão gera as 8 posições.
- Cadeia de refino perde o recibo da tentativa 1 da IA 1 (a cópia guarda a tentativa 2): usar reaproveitarIa1DeEstudoId (script: variável IA1_DE) apontando o estudo que ainda o tem.
- Processo pago longo: usar ShellExec run_in_background (setsid/& morrem com o comando). Saída de IA inválida agora grava saidaAmostra no recibo; modelo da IA 2 erra com "}" a mais: reparo sintático restrito (repararFechamentosSobrando), validação rígida continua.
- jsonb do Postgres reordena chaves: comparar estruturas por forma canônica, nunca por JSON.stringify cru.
- Extremos de espessura por raio (0,02 mm / 3,0 mm no 21) eram ARTEFATO DE BORDA: 100% dos valores fora de 0,2–1,5 mm ficavam a menos de 1 mm do contorno da superfície; longe do contorno o 11 mede 0,34–0,58 mm e o 21 0,31–0,81 mm (receita 0,3/0,5/0,6). Medição guarda `interior` (guarda 1,0 mm) e cada extremo traz distanciaContornoMm. Diagnóstico reproduzível em src/scripts/diag/diag-dente21.ts. Nunca tratar extremo de borda como espessura real sem olhar a distância ao contorno.

## Pintura da arcada (IA de imagem) — lições duráveis
- A IA de imagem (gpt-image-2) funciona pelo gateway oficial do ambiente na rota de edição de imagens (multipart); preço do gpt-image-2 NÃO foi conferido: o custo gravado é estimativa rotulada.
- A pintura decide só o TECIDO (gengiva x esmalte x cervical); a identidade do dente (11/21) continua vindo dos cortes em x, porque o separador automático junta os seis anteriores.
- Uma vista só deixa ~80% dos triângulos sem voto; com as 4 vistas sobram ~10%. Prova real comparável só com as 4 vistas.
- Subtela só do PAXODONTO: filtrar em todos os lugares que listam subtelas (modal e visões do cockpit); outras telas de teste mockam a API com lista vazia, então o painel precisa validar o formato da resposta.
**Why:** ordem do CEO de 25/12/2026: tela só em PAXODONTO, sem desconstruir nada.
