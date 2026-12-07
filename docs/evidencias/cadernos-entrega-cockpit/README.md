# Cadernos da Entrega — evidência de desenvolvimento

Verificação em 07/12/2026. Nenhum envio externo ou alteração de paciente real.

## Resultado
O Cockpit atual abre em `/cockpit/:clientId/documentos` e agora contém
“Cadernos da Entrega”. A seção anterior só existia no componente antigo,
que não está ligado à rota atual.

O caminho vigente é:

Protocolo persistido → “Emitir ao Paciente” → serviço de assinatura →
`assinatura_solicitacoes` → consulta por cliente e clínica → lista no Cockpit.

Cadastrar/finalizar o protocolo não autoriza envio automático. A rota histórica
`/ras-fap/entregar-protocolo` continua encerrada com 410. Não foi reativada.

## Evidência executada

| Nível | Esperado | Obtido |
|---|---|---|
| Requisição | Emissão explícita e listagem aceitas | HTTP 200 nas rotas reais montadas em Express de teste |
| Dado | Cadernos persistidos e retornados | Quatro cadernos: CGLO, TCLE, RAS-JUR e CEND, com `RAS_FAP_ENTREGA:100`, título, ENVIADO e timestamp do banco |
| Isolamento | Outro cliente/clínica não vê registros | Cliente diferente: vazio; clínica diferente: 404; registro com empresa inconsistente: excluído |
| Autenticação | Sessão obrigatória | Sem token: 401; paciente inválido: 400; ausente: 404 |
| Falha externa | Não inventar ENVIADO | Falha de e-mail: nenhum novo caderno; adapter não configurado: SIMULADO |
| Visual | Título, estado e data legíveis | Quatro capturas, computador/celular, claro/escuro |
| Atualização | Reabrir e tentar novamente funcionam | Persistência visual após reload, atualização manual, falha/recuperação e troca de cliente |
| Tipos | Alterações sem erro de TypeScript | Frontend passou; backend mantém dois erros em `area-paciente-medicacoes.ts`, fora desta alteração |
| Inicialização | Frontend/API sobem | Ambos iniciados; avisos de configuração e agenda preexistentes, sem falha de inicialização |

### Comandos

Na raiz:

```sh
pnpm --filter @workspace/api-server exec vitest run \
  src/tests/cadernos-entrega-cockpit-postgres.test.ts --maxWorkers=1

PADCOM_BASE_URL=http://localhost:80 pnpm exec playwright test \
  e2e/cadernos-entrega-cockpit.spec.ts

pnpm --filter @workspace/padcom run typecheck
pnpm --filter @workspace/api-server run typecheck
git diff --check
```

Resultado: **5 testes de integração + 3 testes de navegador passaram**.

A integração usa PostgreSQL descartável com tabelas geradas do esquema do
projeto, sessão sintética assinada e proteções reais de autenticação e clínica.
Emissão, resolução dos cadernos, serviço de assinatura, gravação e endpoint de
listagem são os reais. Geração de PDF, certificado, arquivamento e provedores
externos são substituídos por adapters de teste; portanto ENVIADO nessa evidência
significa aceite do adapter controlado, não uma entrega real pelo ZapSign.

O teste de navegador consome o JSON produzido pela integração (não uma lista
inventada manualmente), mas intercepta a rede e simula a sessão para não tocar
o banco compartilhado. Comprova a renderização do contrato, não uma sessão
operacional autenticada nem um único percurso contínuo navegador→provedor.
O navegador executa em Asia/Tokyo e confere a data formatada em Brasília.

## Capturas sintéticas

- [Computador, claro](1280-claro.jpg)
- [Computador, escuro](1280-escuro.jpg)
- [Celular, claro](390-claro.jpg)
- [Celular, escuro](390-escuro.jpg)

O painel atualiza a cada 30 segundos enquanto ativo, ao reabrir a aba e pelo
botão “Atualizar”. Falha de consulta tem aviso e “Tentar novamente”; não é
rotulada como ausência de cadernos.

## Limites

- Sem homologação de entrega externa real, assinatura médica, reenvio ou cobrança.
- Sem publicação. Revisão final pertence ao mecanismo de conclusão da tarefa.
- O teste visual requer executar primeiro a integração, que recria seu JSON em
  `generated-artifacts/cadernos-entrega/emitidos.json`. Esse arquivo é descartável.
