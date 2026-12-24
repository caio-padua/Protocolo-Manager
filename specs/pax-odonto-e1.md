# PX-ODONTO-08 — E1 do PAX Odonto (homologação privada sintética)

Status: E1 CONSTRUÍDO e testado (24/12/2026); AGUARDANDO ACEITE do Dr. Caio. Só DEV, dados sintéticos, sem publicar, sem push, sem serviço externo pago. E2 e E3 NÃO iniciados.

## 1. O que o E1 entrega

| Item | Entrega | Onde |
|---|---|---|
| 1 | Porta única do STL: geometria estrita antes de gravar; cor é política separada; original imutável | `lib/odonto/stl-sem-cor.ts`, `registrarExame` |
| 2 | IA: lista de dentes (FDI) congelada antes do provedor; cópia da entrada; saída conferida; dublê identificado | `lib/odonto-ia/contratos.ts` |
| 3 | Aceite por clínica + laboratório vinculado + ordem + FDI + versão + hash; avanço atômico; V2 invalida aceite; dependências 11/21 | migração `pax-odonto-e1-elo-aceite.sql`, `lib/protetico/pecas.ts`, rotas `/protetico/*` |
| 4 | Manifesto único versionado (4 STL, 2 GLB, 3 papéis) calculado no servidor; saída bloqueada se algo diverge | migração `pax-odonto-e1-manifesto.sql`, `lib/odonto/manifesto.ts`, `espessura-stl.ts`, `glb-leitura.ts`, rotas `/odonto/manifestos` |
| 5 | Tela de aceite existente ganha uma linha por dente (versão, início do hash, situação, botões por dente) | `protetico/secoes/AceitePeca.tsx`, `proteticoApi.ts` |

## 2. Decisões de desenho (para o Dr. Caio ratificar)

1. O elo caso (protético) a peça a versão não existia. Passa a existir em 3 tabelas novas, todas só-acrescentam: vínculo clínica x laboratório, peça por FDI e versão, aceite por FDI.
2. O aceite não se edita. Ele vale quando a versão e o hash gravados coincidem com a peça ativa e as dependências gravadas coincidem com as versões atuais dos vizinhos. Essa regra mora em UMA função do banco (`protetico_aceite_vigente`), lida pelo painel, pela trava de avanço e pelo gravador do aceite.
3. Caso sem peça vinculada (legado) mantém exatamente o comportamento atual. A regra nova só vale em etapa com `exige_peca_vinculada = true` (parâmetro no banco, desligado por padrão, ativação reversível).
4. "Três papéis" do manifesto = as 3 IAs (visão, projeto, auditoria), referenciadas por papel + hash da saída que o PRÓPRIO servidor gravou ao executar. Papel ausente aparece como ausente. A IA de auditoria nunca libera fabricação sozinha.
5. O manifesto é por (clínica, ordem, dente). `conferirSaida` relê arquivos, peça ativa e saídas de IA e é o portão único que o E2 deverá chamar; ainda não está ligado a fluxo de fabricação.
6. Margem da lente: medida pelo servidor no STL4 relido, por raios ao longo do menor eixo (aproximação declarada; raio com malha aberta é descartado e contado). Valor mínimo, tolerâncias e unidade do GLB ficam em `odonto_manifesto_parametros`.
7. Dublê de IA só vale com `aceita_duble_homologacao = 1` (padrão da migração = 0). Ordem sem remessa ao laboratório, ou enviada a mais de um laboratório, bloqueia a saída.
8. Mudou um parâmetro do banco: o manifesto novo nasce em nova versão (nunca devolve conclusão velha).

## 3. Falhas previstas e como o E1 fecha cada uma

| Falha | Fechamento |
|---|---|
| STL ASCII só com solid/endsolid gravado | máquina de estados estrita, mínimo 1 face com 3 vértices finitos |
| STL binário com contagem mentindo | tamanho exato obrigatório |
| IA troca 11 por 48 ou muta a entrada | conjunto congelado + cópia + conferência da saída |
| Duas abas aceitam versões diferentes | gravação condicional à versão ativa; 409 se obsoleta |
| V2 entra durante o aceite | gravação atômica (INSERT ... SELECT com guarda); aceite antigo fica obsoleto por consulta |
| Aceite vale para arquivo trocado | servidor relê o arquivo, recalcula SHA-256 e compara |
| Clínica abre peça de outra | peça só se o exame pertence à clínica da sessão; vínculo ativo obrigatório |
| Remessa repetida duplica ordem/cobrança | índice único (laboratório, clínica, ordem) + criação em uma única instrução |
| Caso sem peça burla a regra nova | caso criado por remessa nasce com as peças na mesma instrução |
| Manifesto aceita um arquivo trocado | hash de cada slot recalculado; qualquer divergência bloqueia a saída inteira |
| Saída pedida para o dente 48 com manifesto do 11 | `fdi_diferente` bloqueia a saída inteira; IA só autorizada para 11 e 21 gera `papel_fdi_*` |
| Nova versão da peça no laboratório | manifesto anterior fica obsoleto (`manifesto_obsoleto`, `peca_mudou`) |
| Saída da IA adulterada no banco | hash recalculado diferente do gravado bloqueia; tabela só se acrescenta |
| Duas gravações simultâneas do mesmo manifesto | índice único + reconhecimento de repetido; uma linha só |
| Dublê de teste passa por IA real | `papel_duble_*` bloqueia com o parâmetro desligado |

## 4. Fora do E1 (não iniciado)

E2 (geração clínica, treino, fabricação) e E3. Sem tela nova; apenas a tela de aceite existente ganha a linha por dente.

## 4.1 Pendências declaradas do E1

| Pendência | Situação |
|---|---|
| Meta comercial: economizar 7 dias até o aceite clínico | cronômetro atual termina na última etapa; precisa ser redefinido com o Dr. Caio |
| Tela administrativa dos parâmetros do manifesto | não existe; valores de partida são sintéticos e precisam de confirmação com o laboratório |
| Prova visual da tela de aceite com login real | NÃO EXECUTADA; coberta por teste de renderização e de contrato |
| Rota de download e de desativação de vínculo clínica x laboratório | fora do E1 |
| `conferirSaida` ligado a fluxo de fabricação | E2 |

## 4.2 Aditivo R3 (24/12/2026)

Perfil EXP 4 STL + 4 GLB (legado intacto), leitor de GLB corrigido (limites mínimo e máximo falsos), correção do aceite simultâneo (defeito deste E1) e módulos Kaizen preparados e desligados. Detalhe, provas, limitações e reversão: `specs/pax-odonto-e1-r3-plano.md`. E2 e E3 continuam NÃO autorizados.

## 5. Reversão

Tabelas novas: renomear para `*_desativada`. Parâmetro: `UPDATE protetico_etapas SET exige_peca_vinculada = false`. Código: reverter os arquivos listados (sem commit feito).
