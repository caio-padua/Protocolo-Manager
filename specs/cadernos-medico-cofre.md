# Médico signatário dos cadernos

## Objetivo
Resolver a identidade médica pelo cofre e tornar configurações incompletas visíveis ao CEO.

## Requisitos
1. Ler nome, CPF e e-mail com `getSecret`, em chaves declaradas na integração ZapSign, com compatibilidade das variáveis MEDICO_NOME, MEDICO_CPF e MEDICO_EMAIL.
2. Consultar a cada envio, sem cache de identidade nem cópia dessas chaves para o ambiente; o cofre vence a configuração antiga.
3. Preservar o contrato atual: nome e CPF incluem MEDICO na ordem 2; e-mail continua opcional. Sem nome/CPF, manter o aviso sem expor dados pessoais e a continuidade existente.
4. Mostrar no painel autenticado do CEO todos os campos ausentes. Falha de leitura é indisponibilidade, nunca configuração válida.
5. Manter campos secretos na tela de integração já existente, com as mesmas permissões centrais da ZapSign.

## Impacto e linhas vermelhas
Alterações aditivas no registro, mapa de compatibilidade, serviço, contrato e painel existente. Sem migração, alteração de identidade clínica, retroação em envelopes já criados, envio externo ou publicação. A conta central não comprova vínculo médico com qualquer clínica.

## Falhas previstas
| Falha | Consequência | Barreira/recuperação | Teste |
|---|---|---|---|
| Valores vazios ou espaços | Médico omitido | Normalização e alerta explícito | Testes sintéticos |
| Cofre indisponível | Identidade desconhecida | Envio falha; painel diz indisponível | Testes de leitura |
| Alteração da identidade | Uso de valor antigo | Leitura por operação | Dois envios sequenciais |
| Acesso de outra clínica | Exposição de configuração | Guardas existentes de proprietário | Rotas 401/403 |
| Documento sem exigência médica | Regressão | Não consultar identidade no envio | Teste do serviço |

## Pronto
Testes de resolução, envelope e persistência, alerta autenticado e regressões passam, sem contato com provedores reais. Conferência de tipos dos arquivos tocados, reinício e logs. Captura pública não comprova painel autenticado; registrar limitação se não houver teste visual autenticado.

## Fontes e limites
Código atual, cofre e contrato central da ZapSign inspecionados. Nota remota de capacidade documental consultada por endereço público, sem acesso disponível (404); nenhuma configuração externa foi alterada.

## Evidências em desenvolvimento
| Nível | Esperado | Obtido |
|---|---|---|
| Serviço/dados | Médico do cofre na ordem 2 e persistido | PostgreSQL descartável; envelope simulado, signatários e snapshot conferidos |
| Segurança | Só proprietário consulta configuração | Rotas sintéticas 401/403, sem chamar leitor de segredos; resposta de saúde sem identidade |
| Regressão | Fallback e isolamento preservados | 44 testes em seis arquivos aprovados com `--maxWorkers=1 --no-file-parallelism` |
| Visual | Aviso legível e estados honestos | Quatro testes Playwright do componente real, em 390 e 1280 pixels, claro/escuro; rede sintética |
| Tipos | Sem erros nos arquivos tocados | `typecheck:libs` e typecheck do padcom aprovados; API tem dois erros anteriores em area-paciente-medicacoes.ts, nenhum nos arquivos alterados |
| Inicialização | Serviços iniciam e API protegida | Workflows reiniciados; `/api/healthz` 200 e saúde dos cadernos sem sessão 401 |

Comandos: `pnpm --filter @workspace/api-server exec vitest run src/tests/medico-signatario.test.ts src/tests/assinatura-fallback-service.test.ts src/tests/assinatura-fallback-route.test.ts src/tests/assinatura-zapsign-central-auth.test.ts src/tests/assinatura-fallback-postgres.test.ts src/tests/assinatura-isolamento-empresas.test.ts --maxWorkers=1 --no-file-parallelism`; `PADCOM_BASE_URL=http://localhost:80 pnpm exec playwright test e2e/cadernos-medico-saude.spec.ts --workers=1`.

Limitações: conferência visual do componente com respostas sintéticas, não sessão real de CEO. Captura da página `/agentes` confirma carregamento geral, não a aba protegida. Logs de inicialização têm avisos de configuração já existente, sem falha nova nesses módulos. Não houve envio real, validação de identidade jurídica, alteração de credenciais ou retroação em envelopes históricos.
