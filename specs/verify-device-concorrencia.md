# Verificação de dispositivo: consumo único sob concorrência

## Resultado e limites
- Enviar dez requisições HTTP simultâneas à rota real
  `POST /scheduling/verify-device`, com o mesmo CPF sintético, código,
  desafio e identificação de dispositivo.
- Exigir exatamente um HTTP 200 com `ok:true` e `verified:true`, nove HTTP
  422 e exatamente uma linha em `device_verified_sessions`.
- Repetir o código consumido deve continuar recusado, sem nova sessão.
- Sem mensagens externas, dados clínicos, migração ou mudança de tela.

## Inspeção e impacto
A descrição original antecede a implementação atual: a rota delega a
`verifyDeviceCode` em `lib/device-throttle.ts`. O consumo usa
`UPDATE ... WHERE verified_at IS NULL ... RETURNING` dentro da transação,
não `used_at` nem advisory lock. O PostgreSQL serializa a atualização da linha e
reavalia o predicado após a espera. A trava `otp:fingerprint:cpf` pertence
atualmente ao reenvio.

Preservar essa proteção existente. Ajustar apenas a serialização da resposta:
adicionar `ok:true` ao sucesso e usar 422 para a recusa de código pelo motor;
entrada malformada permanece 400. O consumidor `pages/agendar.tsx` verifica
`res.ok` e lê `message`, portanto permanece compatível.

## Falhas previstas e prova
- Um mock de banco não comprova exclusão entre conexões: usar Drizzle e
  PostgreSQL reais em instância descartável, somente por socket local.
- Dez chamadas sequenciais podem mascarar uma corrida: segurar a linha do
  desafio com uma conexão independente e aguardar as dez atualizações
  bloqueadas, observadas em `pg_stat_activity`, antes de soltar a linha.
- Unicidade da sessão pode esconder sucessos duplicados: contar respostas e
  linhas separadamente; conferir também consumo e contador de tentativas.
- Timeout ou asserção falha deve liberar a trava, drenar as requisições e
  encerrar conexões e instância em `finally`/`afterAll`.
- Integrações não relacionadas são simuladas; rota, motor, transação e SQL
  permanecem reais.

## Verificação
Executar o teste concorrente e as suítes existentes de rota, motor e fluxo
de fricção com `--maxWorkers=1`. Sem tela alterada: capturas não se aplicam.
Registrar o resultado efetivamente obtido após a execução.

## Evidências obtidas
Comando executado:

```sh
pnpm --filter @workspace/api-server exec vitest run \
  src/tests/verify-device-concurrency.test.ts \
  src/tests/verify-device-route.test.ts \
  src/tests/verify-device-lib.test.ts \
  src/tests/device-friction-e2e.test.ts \
  src/tests/concierge-device-throttle.test.ts --maxWorkers=1
```

Resultado: cinco arquivos, 82 testes aprovados.

| Nível | Esperado | Obtido |
| --- | --- | --- |
| Concorrência | Dez conexões disputando o mesmo consumo | Dez processos PostgreSQL distintos bloqueados, observados em `pg_stat_activity` |
| HTTP | Um sucesso e nove recusas | Um HTTP 200 com `ok:true, verified:true`; nove HTTP 422 |
| Dado | Uma sessão, desafio consumido | Uma linha global em `device_verified_sessions`, `verified_at` preenchido e zero tentativas falhas no desafio |
| Repetição | Código consumido continua recusado | HTTP 422 e ainda uma sessão |
| Regressão | Fluxo e validação continuam funcionando | 82 testes aprovados; CPF malformado permanece HTTP 400 |
| Inicialização | Servidor inicia e responde | Build concluído, `Server listening`, `/api/healthz` com HTTP 200 e `{"status":"ok"}` |
| Log | Sem erro no cenário concorrente | Nenhuma chamada ao log de erro nem ao envio WhatsApp no teste |
| Visual | Não há tela alterada | Captura somente de `/api/healthz`; não comprova interface nem concorrência |

`git diff --check` aprovado. A conferência de tipos foi executada e encontrou
somente dois erros já presentes em `src/routes/area-paciente-medicacoes.ts`
(linhas 205 e 229, campo `orientacao` opcional incompatível com o domínio).
Nenhum diagnóstico nos arquivos alterados. O reinício apresentou avisos de
configuração de desenvolvimento e atualização de agendas não relacionados
ao cenário testado. Nada foi publicado.
