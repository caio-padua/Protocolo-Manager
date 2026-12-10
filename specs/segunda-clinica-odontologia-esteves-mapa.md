# Mapa: segunda clinica independente (Odontologia Esteves)

Estado: SO MAPA E ESPECIFICACAO. Nenhum codigo ou banco foi alterado. Aguarda aprovacao do Dr. Caio.
Decisoes do Dr. Caio: empresas independentes (sem empresa-mae, sem seletor); "filial" = Local de atendimento da mesma empresa (mesmo CNPJ, papel EXTERNO); a agenda Google atual do Instituto Padua NAO pode ser alterada.

## 1. Conexao Google por clinica

| Item | Evidencia (verificada no codigo) |
|---|---|
| Existe | Uma unica credencial global: `lib/googleAuth.ts` usa o conector do Replit (desenvolvimento) ou uma Service Account unica (variaveis GOOGLE_SERVICE_ACCOUNT_JSON e GOOGLE_DELEGATED_EMAIL) |
| Existe | Constante fixa `CLINIC_GOOGLE_ACCOUNT = "clinica.padua.agenda@gmail.com"` em `lib/google-calendar.ts`; `verifyClinicAccount()` bloqueia (409) qualquer vinculo de agenda se a conta conectada nao for essa |
| Existe | `empresas` ja tem `googleCalendarId` e `googleDriveFolderId`; `locations.googleCalendarId` liga o Local a uma agenda |
| Falta | Credencial por empresa (tabela propria, segredo guardado no cofre, nunca em texto) e a escolha da credencial a partir do `empresaId` |
| Falta | `verifyClinicAccount` comparar com a conta DA EMPRESA, nao com a constante do Padua |
| Falta | `agenda_calendars` (espelho das agendas) nao tem `empresa_id`; a rota `/agenda-calendars` e so do dono da plataforma e lista tudo |
| Risco | Alto: conectar a conta da Esteves no lugar da global derrubaria a agenda do Padua. A conta do Padua deve continuar intocada |
| Ordem sugerida | 1.1 tabela de credenciais por empresa; 1.2 fabrica de cliente Google por empresa com a conta do Padua como padrao; 1.3 trocar a constante; 1.4 tela de conexao por clinica |

## 2. Isolamento por empresa (locais, agendas, sessoes, clientes)

| Item | Evidencia |
|---|---|
| Existe | `tenantContext` resolve `empresaId` pelo token do profissional e por vinculos; 403 se a empresa nao estiver ativa ou sem vinculo |
| Existe | Rotas de agenda, locais e sessoes ja citam `empresaId` (agenda.ts, sessions.ts, locations.ts, agenda-locais-externos.ts e outras) |
| Existe | `carregarLocalAutorizado` bloqueia local de outra empresa (403) |
| Falta | `locations.empresa_id`, `sessions.empresa_id` e `clients.empresa_id` sao anulaveis; comentario do esquema chama locais de "semente dormente". NULL = Padua. Precisa preencher e tornar obrigatorio, em etapa propria |
| Falta | Em `locations-agenda-google.ts`, listagens e checagem de duplicidade de `sessions.google_event_id` nao filtram por empresa (`idsDeSessoesDoSistema`, lista de locais em `/locations/google/agendas`) |
| Falta | Chamador sem login cai em `empresaId = 5` fixo (Padua): precisa falhar explicitamente nas rotas clinicas |
| Falta | Auditoria rota por rota (lista de rotas que leem sem filtro) com teste de duas empresas: usuario da Esteves nunca ve dado do Padua |
| Risco | Critico: vazamento de pacientes entre clinicas (dado de saude, LGPD) |
| Ordem sugerida | 2.1 auditoria somente leitura; 2.2 testes de isolamento com duas empresas; 2.3 corrigir rotas sem filtro; 2.4 so depois preencher e exigir `empresa_id` nas tabelas |

## 3. Vocabulario: "filial", "unidade", "local" -> "Local de atendimento"

| Onde aparece | Texto atual | Acao sugerida |
|---|---|---|
| `components/RescheduleDrawer.tsx` linha 175 | "Unidade" | "Local de atendimento" |
| `pages/hierarquia.tsx` linhas 66-67 | "empresa-mae, filial..." e "unidades clinicas" | Trocar para "Locais de atendimento"; manter a negacao de empresa-mae |
| `pages/agentes/index.tsx` linha 2417 | "Multi-clinica (ate 10 unidades)" | Revisar: aqui significa clinicas, nao locais |
| `pages/cadastros/empresas.tsx` | `TIPO_UNIDADE_LABELS`, `tipoUnidade` | Conferir se e tipo de empresa; nao e Local |
| `pax-finance/documentos-calc.ts` | Matriz/Filial | NAO mudar: e campo oficial de CNPJ |
| Testes `semantic-codes*.test.ts` | rejeitam "filial_interna" | NAO mudar: barreira intencional |

Pendente de levantamento: menu lateral (`Layout.tsx`), telas de agenda e de locais. Mudar somente texto visivel; nunca identificadores tecnicos.
Risco: baixo (so texto). Ordem: 3.1 levantamento completo; 3.2 troca dos textos.

## 4. Ordem geral sugerida

1. Item 3 (baixo risco, rapido)
2. Item 2.1 e 2.2 (auditoria e testes, sem mudar comportamento)
3. Item 2.3 e 2.4
4. Item 1 (so apos o isolamento estar provado)
5. Cadastrar Odontologia Esteves com CNPJ, Local e agenda propria

## 5. Linhas vermelhas

- Nao alterar nem desativar a agenda Google atual do Instituto Padua.
- Nenhuma migracao sem autorizacao; nada de exclusao fisica.
- Nao conectar conta Google da Esteves antes do item 1.2 existir.
