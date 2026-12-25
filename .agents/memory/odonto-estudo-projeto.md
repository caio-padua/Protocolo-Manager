
## Refino com IA paga (25/12/2026) — lições
- Reaproveitar resposta paga exige PROVAR identidade: mesmo hash de entradas e mesmo hash do prompt da tentativa 1 (a tentativa 2 leva o texto da recusa). Divergência = recusa antes de gastar.
- Gravar a resposta paga da IA no banco ANTES de montar arquivos/PDF: uma falha posterior (justificativa agora é objeto, o PDF esperava texto) fez perder uma resposta de auditoria já cobrada.
- Mediana por terço NÃO é o valor do ponto extremo da receita (espessura varia linear): comparar com o "esperado no meio do terço" (0,366/0,5/0,567 para 0,3/0,5/0,6). A leitura antiga "cervical sai grossa" era erro de leitura, a IA 2 manteve a receita com razão.
- Processo pago deve rodar com `setsid nohup ... &` dentro de subshell; `nohup cmd &` direto na ferramenta morre com a tarefa.
- Nome do dente passado a construirLente entra no cabeçalho do STL: estudo novo = bytes novos, lente nunca coincide por hash com a do estudo anterior.
- STL3/GLB3 = "mapa de revisão do protético": superfície vestibular real (malha aberta) em terços + marcadores dos extremos da medição por raio; sem margem/contato inventados; derivada sem IA. Revisão nova de qualquer estudo gera as 8 posições; revisão antiga (estudo 2) NÃO é regravada.
- Cota de 12 chamadas por campanha (restrição do banco) é o limite real de IA paga, não o teto em dólares; no refino, reaproveitar IA 1/IA 2 por hash economiza chamada.
