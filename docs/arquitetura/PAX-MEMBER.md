# PAX MEMBER — especificação e organograma (DEV, minuta)

Sem dados pessoais. Estado: implementado em DEV/homologação; nada publicado; nenhuma mensagem real; nenhuma chamada real à ZapSign.

## Organograma único (tela Corporate)

```
                              PADCOM
                                |
        PAXMED  <-->  PAX MEMBER  <-->  PAXCARE            (núcleo, mesmo nível, comunicação horizontal)
   =========== faixa transversal PAX ID (integração, não subordinação) ===========
   Pares na mesma faixa de governança, em linhas de até cinco cards:
   [PAXODONTO] [PAXPROTÉTICO] [PAXHOME] [PAXLAB] [PAXPHARMA]
   [PAXSTORE*] [PAXFIT] [PAXBEAUTY] [PAXSENSE] [PAXPRICE**]
   [PAXMKT] [PAXFINANCE] [PAXINVEST***] [PAXIMPACTO / PAX ONG***]
   * PAXSTORE integra o PAXCARE   ** PAXPRICE é cotação, não vendedor   *** onboarding próprio
   Prestadores independentes conectados ao PAXMED: Instituto Pádua, Padumann, Dr. Esteves, outras clínicas
```

## Reconhecimento transversal (termo v1.1)

Qualquer unidade do catálogo reconhece o membro no cadastro ou checkout, sem novo cadastro central e sem vínculo prévio.

| Passo | Regra |
|---|---|
| Entrada | Operador autorizado informa o CPF que o próprio cliente deu e a prova (nascimento) |
| Resposta positiva | "PAX MEMBER ATIVO", elegibilidade da unidade e, se couber, "SOLICITAR VÍNCULO" |
| Resposta negativa | Mensagem única e idêntica para não-membro, prova errada e quem não autorizou o reconhecimento |
| Nunca revela | Clínica de origem, outras empresas, dados clínicos, ficha |
| Anti-enumeração | Operador autorizado, limite por operador e por identidade, auditoria sem gravar o CPF |
| Vínculo da unidade | Pedido com finalidade identificada; só o titular aceita (PAXCARE); aceite cria a associação local sozinho; revogável |
| PAXINVEST / impacto | Onboarding próprio: reconhece só a condição de membro |
| CNPJ provisório | Em produção a unidade sem identificação jurídica não opera; em DEV a demonstração com fixtures é permitida |

Versões do termo: v0.1-DEV preservada (não vigente) e v1.1-DEV vigente = v0.1 + cláusula 9 de reconhecimento. Escolha de reconhecimento é separada da adesão e do vínculo.

## Adesão por clique, cadastro único e PAXONE

| Tema | Regra |
|---|---|
| Entrada | Quem entra numa empresa PAX lê as condições e clica aceitar: vira PAX Member na hora. Recusar não prejudica o atendimento |
| ZapSign | Depois do aceite, a formalização segue automática para o e-mail do cadastro (mesmo texto). Pendente não tem prejuízo. Em DEV fica na fila, sem envio real |
| Cadastro | PAXCARE, PAX MEMBER e PAXMED leem e gravam a mesma ficha (`clients`); mudança vale ao mesmo tempo; não se guarda valor antigo. CPF e nascimento não mudam por aí |
| PAXONE | Círculo exclusivo dentro do PAX MEMBER. Ser membro NÃO dá acesso. Exige ZapSign assinada + convite do PAXCARE (titular da plataforma, um a um) + aceite do membro |
| Saída | Membro pode sair do PAXONE sem sair do PAX MEMBER; revogar a adesão encerra o PAXONE |

## Regras

| Regra | Como é garantida |
|---|---|
| Aceite só do titular | Rotas de recepção não aceitam; decisão exige PAXCARE autenticado ou link com prova CPF + nascimento + leitura + escolha explícita |
| Abrir/entregar/silêncio não é aceite | Abrir só grava evento; pedido expira; sem resposta = sem vínculo |
| CPF não revela terceiros | `localizar` devolve só: sua clínica / existe no grupo (sem nome nem clínica) / conflito / não encontrado |
| CPF repetido | Candidato marcado `conflito_cpf`; pedido recusado (409); login do paciente por CPF ambíguo é recusado |
| Concorrência | `UPDATE ... WHERE estado='pendente'` atômico; índice único de pedido pendente por (cliente, empresa); vínculo único por (identidade, empresa) |
| Decisões append-only | `pax_member_decisoes`; revogação é nova linha, nunca reescreve |
| Adesão ≠ vínculo ≠ clínico ≠ oferta | Itens separados; ofertas desligadas por padrão; vínculo cadastral não toca exames/cofre |
| ZapSign | `ASSINADO` só com evento final `signed` do provedor; envelope criado/assinatura parcial não finalizam; sem configuração = `PENDENTE_CONFIGURACAO` com alerta |
| Portabilidade | Tabelas `pax_member_*` só referenciam `clients` e `empresas`; acesso por `lib/pax-member/conector.ts`; indisponível = atendimento segue |

## Telas

1. PAXMED > recepção: `/pax-member/recepcao` (inclui "Reconhecer PAX Member" por unidade)
2. PAXCARE > PAX Member: aba PAXCARE da área do cliente (`PaxMemberCarteira`)
3. Corporate > PAX Member: `/pax-member/corporate` (somente titular da plataforma)
4. Aceite por link/terminal: `/pax-member/aceite/:token` (pública)

## Pendências conhecidas

- Envio real de e-mail/WhatsApp/Telegram (mensagens ficam em `pax_member_outbox` como NAO_ENVIADA_DEV).
- Criação real de envelope ZapSign (modelo, token de produção, webhook).
- Contato de privacidade por instituição e razão social/CNPJ do operador tecnológico (PADCOM): o termo mostra "pendente".
- Cadastro de operadores por unidade (em DEV só o titular da plataforma consulta); limites de tentativa em memória do processo (produção: banco).
- Conector remoto (Member como serviço separado).
- Revisão jurídica do texto; comprovante da razão social do Instituto Pádua.

## Verificação

`pnpm --filter @workspace/api-server exec tsx scripts-dev/pax-member-verificacao.ts` (banco DEV; cria e remove os próprios registros de teste).
