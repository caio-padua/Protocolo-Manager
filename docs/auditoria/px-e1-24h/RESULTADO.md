# PX-E1-24H — A IA 3 passa a auditar a peça reconstruída da receita da IA 2 (24/12/2026)

Escopo: Manager, DEV privado, PAX Odonto Etapa 1 (lente expressa). Parado antes da Etapa 2. Sem produção, push, publicação, fabricação, dado real, outros projetos. Nada commitado.

## 1. Conclusão

| Item | Situação |
|---|---|
| Correção do FAIL Codex/Gemini (IA 3 não via a peça da IA 2) | FEITA e provada por 58 testes sintéticos (17 em arquivo novo + 41 na rodada completa) |
| FAIL L10 (dois avanços simultâneos) | CAUSA ACHADA (invariante do teste estava errada); corrigido com 3 testes determinísticos, sem repetição nem espera |
| tsc (api-server e padcom) | exit 0 nos dois |
| Regressão odonto + protético | 31 arquivos, 655 testes, todos passaram (última execução) |
| Chamadas REAIS às 3 IAs | NÃO EXECUTADAS: BLOQUEADO (cota de créditos não comprovável). Custo: US$ 0,00. Campanha segue desligada |
| Teste cego real | NÃO EXECUTADO (mesmo motivo). Versão offline (servidor local de teste) existe e passa |
| Etapa 2 | NÃO iniciada. Aguarda sua liberação |

## 2. Entendimento do defeito

| Antes (commit `px-e1-24h-antes`) | Depois |
|---|---|
| Pacote visual gerado só pela variante da foto, antes da IA 2 | Entre IA 2 e IA 3 há um passo de reconstrução |
| Proposta de 0,9 mm da IA 2 não mudava nada que o auditor via | Receita validada por dente; STL4 e GLB4 (camada da peça) regenerados e REABERTOS |
| Medidas do auditor vinham da linha de base | Medidas, mapa de profundidade e corte saem da geometria reaberta, mesma pose e janela de 4 mm |
| Sem vínculo entre proposta, peça e medida | Vínculo imutável por (empresa, ordem, rodada, revisão, dente) gravado e revalidado no manifesto EXP |

Fluxo novo: IA 2 -> validar receita por dente -> reconstruir STL4 + GLB4 -> reabrir os dois -> conferir pedido = servido, GLB4 = STL4, vizinho preservado, interface compartilhada -> medir (espessura 5x5, profundidade, corte) -> gravar vínculo -> entrada da IA 3.

## 3. Regras aplicadas

| Regra | Como |
|---|---|
| Só `espessuraIncisalMm` é materializada na peça sintética | Outro campo (ex.: `margemDistalMm`) ou ausência da espessura = BLOQUEIO "sem cobertura mensurável"; a rodada vira `bloqueada` e a IA 3 nem é chamada |
| Texto da receita nunca é medida | A medida vem da malha reaberta (altura e espessura medidas) |
| Entrada da IA 3 | Sem justificativa da IA 2, sem hashes, sem pistas; imagens: vista + reprojeção da peça reaberta + profundidade e corte por dente |
| Pedido 0,9 mm servido 0,6 mm | Recusado (tolerância 0,01 mm) |
| GLB de outra revisão | Recusado (altura e distância máxima contra o STL4 reaberto) |
| Dente vizinho sem proposta | Reconstruído e comparado com a linha de base (hash idêntico) ou recusado |
| Interface compartilhada | Folga entre peças vizinhas igual à nominal e positiva, senão recusa |
| Abstenção da IA 3 | Consolida sem aprovação (parecer nunca `sem_ressalva` por abstenção) |
| Consolidação | Exige um vínculo por dente da ordem |
| Grade de caixa sintética | Só fixture de teste; nunca anatomia clínica |

## 4. Arquivos (diff)

| Arquivo | Mudança |
|---|---|
| `artifacts/api-server/src/lib/odonto-ia/reconstrucao-peca-e1.ts` | NOVO: validação da receita, reconstrução, medidas, mapas, vínculo e revalidação |
| `artifacts/api-server/src/lib/odonto-ia/canal-visual-e1.ts` | Extraída `medirDenteSintetico` (mesmo comportamento para o gerador do pacote) |
| `artifacts/api-server/src/lib/odonto-ia/rodada-e1.ts` | Passo de reconstrução entre IA 2 e IA 3; bloqueio por vínculo; consolidação exige vínculos |
| `artifacts/api-server/src/lib/odonto/manifesto*.ts` (3) | Verificação `vinculo_peca_ia2` (só perfil EXP, só com rodada consolidada); selo ganha `vinculoPecaSha256` só quando existir |
| `scripts/migrations/pax-e1-24h-vinculo-peca.sql` | NOVO, aditiva e repetível (aplicada 2 vezes no DEV, sem erro); tabela imutável por gatilho |
| `artifacts/api-server/src/lib/protetico/servico.ts`, `routes/protetico.ts` | `etapaEsperada` OPCIONAL no avanço de etapa (sem ela, comportamento igual ao anterior) |
| Testes | NOVO `odonto-24h-reconstrucao-peca.test.ts`; ajustes em `odonto-24f-rodada`, `odonto-r3-perfil-exp`, `odonto-e1-manifesto`, `odonto-e1-elo-aceite`, `odonto-motor` |

Mudança legítima em teste existente: o auditor agora recebe 1 + 2 + 4 imagens (antes 1 + 2). Nenhum teste foi enfraquecido.

Correção de preparo de teste (não é afrouxamento): 4 arquivos de teste criavam banco descartável sem a tabela `paxcare_vinculos`, que a visibilidade do cofre (PM-MED-01) já exigia; 60 testes falhavam por isso antes desta etapa. A tabela vazia foi criada no setup.

## 5. Rollback

| Passo | Comando |
|---|---|
| Voltar o código | `git checkout px-e1-24h-antes -- artifacts/api-server/src` e apagar os 3 arquivos novos |
| Banco DEV | Nada a desfazer: tabela nova, aditiva, vazia. Sem ela o manifesto EXP marca falha só se houver rodada consolidada |
| Nada foi apagado | Regra de Ouro preservada |

## 6. Provas (testes sintéticos; logs nesta pasta)

| Pedido da ordem | Teste | Resultado |
|---|---|---|
| 11 muda 0,6 -> 0,9 mm; medidas e imagens do auditor mudam | `odonto-24h-reconstrucao-peca` e `odonto-24f-rodada` (bytes das imagens do auditor iguais aos da reconstrução) | PASS |
| 21 inalterado | hashes STL4, GLB4, medidas e mapas idênticos à linha de base | PASS |
| Pedido 0,9 servido 0,6 | recusado (`pede 0.90 mm`) | PASS |
| GLB de outra revisão | recusado | PASS |
| Depressão interna de 0,15 mm sem mudar a silhueta | espessura mínima 0,45 mm; caixa e nº de triângulos iguais; profundidade e corte mudam | PASS |
| Inverter 11/21 | peças, medidas e hashes de proposta ficam por dente, nunca trocados | PASS |
| Oclusão e ruído | peça e mapas idênticos; só a foto muda; receita sem cobertura = bloqueio; abstenção consolida sem aprovação | PASS |
| 8 STL + 8 GLB reabertos | 4 + 4 por dente, 2 dentes (16 no teste de rodada) | PASS |
| Vínculo imutável, revalidado, isolado por clínica | UPDATE e DELETE recusados; saída da IA 2 adulterada é detectada; outra clínica não vê; FK composta | PASS |
| Manifesto EXP | `vinculo_peca_ia2` presente e ok | PASS |
| "10/25" | PRECISO VERIFICAR: a definição não existe no repositório (já registrado no 24F). Cobri leitura literal: ordem de 10 dentes (40 STL + 40 GLB) e 25 repetições com hashes idênticos | PASS (interpretação minha) |

L10 (`odonto-r3-perfil-exp`): reproduzido de forma determinística: dois avanços em série sem etapa esperada dão antes 1 -> depois 3, ambos 200. A invariante antiga "antes + 1" estava errada. Novos testes: (a) barreira no banco, os dois leem antes de gravar: um 200 e um 409, +1 etapa e +1 histórico; (b) mesma `etapaEsperada`: um 200, um 409 `etapa_mudou`; (c) sem ela: etapa final = antes + número de 200, cadeia de histórico contínua. Sem repetição e sem espera.

## 7. Chamadas reais (item 3 da ordem)

| Verificação | Resultado |
|---|---|
| Autorização | US$ 10 totais cumulativos (já registrada na campanha `px-e1-24g-ensaio`, empresa 5, teto 10,00) |
| Gasto anterior | pago 0,00; reservado 0,00; chamadas 0 |
| Preços oficiais gravados (fonte e data) | visão 3/15, projeto 2/10, auditoria 2/10 US$ por milhão de tokens |
| Cota de créditos | NÃO comprovável: a documentação da Replit confirma que não há consulta programática do saldo (só a página Usage) |
| Decisão | Sem cota comprovada, a regra de bloqueio vale: campanha desligada, nenhuma chamada, nenhum retry, nenhum saldo inventado |
| Ensaio reproduzível offline | `pnpm exec vitest run src/tests/odonto-24f-rodada.test.ts src/tests/odonto-24h-reconstrucao-peca.test.ts` (servidor local de teste; NÃO conta como inferência real) |

Para liberar o real: o Dr. Caio abre a página Usage da Replit, confere o saldo e registra a verificação da cota na campanha (ordem escrita sua). Só então a campanha pode ser ligada.

## 8. Limites e faltas

| Item | Situação |
|---|---|
| Só a altura da lente (espessura incisal) é materializada | Demais campos da receita bloqueiam; ampliar exige modelagem real, não sintética |
| Teste intermitente anterior e não tocado | `odonto-e1-manifesto` "duas gravações simultâneas": falhou 1 vez em 7 execuções com carga (201 e 201, esperado 200 e 201); passou nas demais e na regressão final. Caminho legado, sem barreira; NÃO corrigido nesta etapa |
| Nenhuma IA real foi exercitada nesta etapa | Toda prova é offline e sintética |
| Dados reais | Nenhum. Clientes 44 e 1924 intocados |

## 9. Logs sanitizados (sem segredos)

`log-tsc-api-server.txt`, `log-tsc-padcom.txt`, `log-24h-testes-novos.txt`, `log-l10-r3-perfil-exp.txt`, `log-regressao-odonto-protetico.txt`.
