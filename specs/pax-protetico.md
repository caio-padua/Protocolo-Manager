# Pax Protético (Coroa) — spec

Estado de engenharia: EM CONSTRUÇÃO. Ambiente: só DEV. Dados: SANDBOX / DADOS SIMULADOS DE PROTÓTIPO (rotulados).

## Objetivo
Dar à empresa de categoria Protético (laboratório de prótese dentária) um segundo andar no cockpit com o botão **PAX PROTÉTICO** (a Coroa), o **ODONTOGRAMA 3D** ao lado e um botão de recebimento de caso, tudo lendo dados do banco por empresa.

## Referência (não são ordens)
Anexos do ChatGPT sobre "PAX DentalWorks": Cara = dentista, Coroa = laboratório; cockpit em 3 zonas (OS e ficha, visualizador, esteira); estoque e forno; laboratório e clínica são empresas independentes.

## Requisitos
1. Duas empresas fictícias criadas por migração SQL (`scripts/migrations/20261220_pax_protetico.sql`): "Instituto Anderson" (laboratório de prótese, segmento Protético com as 4 especialidades) e "Clínica Odontológica Aurora" (segmento Odontologia com as 9 especialidades). Ambas independentes, dados fiscais e de contato fictícios.
2. Tabelas novas, todas com `empresa_id`: `protetico_rotulos`, `protetico_etapas`, `protetico_casos`, `protetico_estoque`, `protetico_forno_lotes`. Nada de texto de negócio fixo no código: rótulo do botão de recebimento, etapas da esteira, estoque mínimo e lotes vêm do banco.
3. API `/api/protetico/*`: panorama (rótulos, etapas, casos, estoque, forno), avançar etapa do caso, registrar caso (recebimento), trocar rótulo. Empresa sempre da sessão; dono da plataforma pode LER outra empresa com `?empresaId=` (prévia do CEO), nunca gravar nela.
4. Front: categoria `protetico` mostra o segundo andar com 3 botões: DENTALWORKS (nome do banco; era PAX PROTÉTICO), ODONTOGRAMA 3D (o mesmo já existente) e o botão de recebimento (nome vindo do banco; padrão "CHEGADA DO CASO"). Categoria Odontologia continua com os 3 botões atuais, sem mudança.
5. Tela PAX PROTÉTICO em 3 zonas: esquerda lista de casos (OS) e ficha; centro área do visualizador com estado explícito "visualizador STL ainda não integrado"; direita esteira de etapas com botão de avançar e painel Estoque e Forno (alerta quando quantidade < mínimo).
6. Prévia do CEO: o id da clínica focada em "Visões da Plataforma" chega à tela por contexto.
7. Tema escuro e claro; vocabulário 3D (`panel-3d-sub`, `btn-3d-soft`, `bevel-3d`, `concave-3d`).

## Casos extremos
- Caso de outra empresa: 404. Sessão ausente: 401. Etapa já na última: 409. Rótulo vazio ou > 40 caracteres: 400.
- Não-dono tentando `?empresaId=`: ignorado (usa a própria empresa). Dono gravando em empresa alheia: 403.
- Resposta atrasada ou erro de rede: mensagem explícita, botão "Tentar novamente".

## ETAPA 2 — Tela completa do laboratório (decisão do Dr. Caio em 20/12/2026: "tudo de melhor e mais eficiente")
Referência: protótipo do ChatGPT "PAX DentalWorks" (cópia em `attached_assets/ref-pax-dentalworks-cockpit.html`, captura em `generated-artifacts/ref-pax-dentalworks.png`). Aplicado com o relevo 3D do Paxter, azul-marinho e ouro, cantos quadrados, numerais pela Lei do Numeral e dados reais do banco (nunca os números do ChatGPT).
Nome do produto na tela: **DentalWorks** (decisão do Dr. Caio em 20/12/2026, escolhendo "Trocar para DentalWorks"; refinado na Etapa 3 para **PAX DentalWorks**). Vem do rótulo `produto_nome` no banco (editável por empresa; migração `20261220c_protetico_nome_dentalworks.sql`). Vale para o botão do segundo andar, a marca do menu lateral, o cabeçalho e as mensagens de erro da tela. Nomes técnicos (rotas `/api/protetico`, `data-testid="odonto-grupo-pax-protetico"`, arquivos) não mudam.

8. A tela do botão PAX PROTÉTICO vira um espaço de trabalho maximizado com menu lateral de 9 seções: Visão geral, Ordens de serviço, DentalWorks 3D (ficha do caso), Fresadora, Forno, Estoque e compras, Clínicas, Financeiro, Módulos. No celular o menu vira faixa horizontal rolável. Posição dos itens nunca muda (Lei do lugar fixo).
9. Etapas da esteira passam a 7 (nova etapa "Ajuste e aprovação" entre "STL conferido" e "Na fresadora"), por migração que desloca com segurança as etapas e os casos existentes.
10. Casos ganham valor em centavos (`valor_centavos`, opcional no recebimento). Estoque ganha `maximo`. Novas tabelas por empresa: `protetico_equipamentos` (fresadoras/impressoras com status e caso em uso), `protetico_estoque_mov` (entradas, só acrescenta), `protetico_modulos` (catálogo e estado por empresa; informativo, sem contratação nem cobrança).
11. O servidor calcula tudo que é número de painel (função pura, testada): ordens em produção (etapa abaixo da última), entregas de hoje (data de hoje em Brasília), ordens com alerta (atrasada ou espessura abaixo do mínimo do material e da indicação; ver Etapa 3 — antes era 0,30 mm fixo), itens para repor, valor em produção; agregados por clínica de origem; resumo financeiro (valor total, em produção, pronto para envio, por etapa, custo de reposição). A tela só exibe.
12. Reposição sugerida = (máximo − quantidade) quando abaixo do mínimo; se o máximo não estiver definido, (mínimo − quantidade). Custo = sugestão × custo unitário. Nunca negativa.
13. Ações gravadas (só na própria empresa; CEO em prévia = 403): mudar status da fresadora (disponível, em produção com caso da mesma empresa, manutenção), registrar entrada de estoque (quantidade positiva, acumula e registra movimento), iniciar ciclo do forno (só se parado ou concluído; senão 409), registrar caso com valor, avançar etapa (já existe), trocar rótulos do nome do produto e do botão.
14. Dinheiro sempre por `Valor` (Lei do Numeral); contagem por `Numeral`; datas no padrão BR; sem dado inventado: custo por ordem, ocupação de máquina em % e visualizador 3D aparecem como "não registrado nesta etapa".
15. Cada seção trata carregamento, erro (mensagem + Tentar novamente), vazio e ação em andamento.

## ETAPA 3 — Licenciamento, atalhos no cockpit e espessura por material (orientação complementar do Dr. Caio, 20/12/2026)
Preserva tudo das etapas 1 e 2 (ids, colunas, rotas). Só acrescenta.

16. Nome na tela: **PAX DentalWorks** (rótulo `produto_nome` no banco, até 40 caracteres, editável por empresa). O PAX Odonto da empresa odontológica (lado Cara) não muda.
17. Licença por módulo, decidida no SERVIDOR: cada área exige um módulo (`base`, `maquinas`, `estoque`, `financeiro`, `odontograma_3d`; os demais são do catálogo). Acesso = módulo ativo na empresa (assinatura) E perfil do usuário permitido no módulo (`protetico_modulos.perfis`). Motivos distintos: `nao_contratado` e `sem_permissao`. Rota de módulo bloqueado responde 403 com `modulo` e `motivo`. O panorama chega REDIGIDO: sem módulo Financeiro os valores em dinheiro vêm `null` (a tela mostra cadeado, não zero); sem Estoque, Forno ou Máquinas as listas vêm vazias. O dono da plataforma passa na checagem de perfil, nunca na de assinatura.
18. Isolamento: empresa clínica (sem linhas em `protetico_modulos`) não acessa dados do laboratório; laboratório A não vê laboratório B. Clínica e laboratório continuam empresas independentes; nada é compartilhado automaticamente (o caso chega pela recepção manual "Chegada do Caso").
19. Odontograma 3D: módulo `odontograma_3d`. Bloqueado = botão com cadeado e inerte na régua, e as rotas odontológicas do laboratório respondem 403. Liberado = abre o motor 3D já existente. Declarado: abre o ATLAS de referência; NÃO carrega o arquivo STL do caso, NÃO mede margem, NÃO gera caminho de máquina (CAM) e NÃO se comunica com fresadora.
20. Espessura mínima parametrizada por (material, indicação), tabela `protetico_espessura_minima` (editável na tela, desativável, nunca apagada). Sem linha cadastrada = sem limite = nenhum alerta inventado (estado `sem_limite`). O valor do caso é espessura INFORMADA no cadastro, não medida. Não existe espessura universal.
21. Histórico de etapas do caso (`protetico_caso_historico`), só acrescenta; gravado na mesma instrução SQL do avanço (atômico). Leitura em `GET /api/protetico/casos/:id/historico`.
22. Atalhos no cockpit do laboratório (`protetico_atalhos`, 2 posições, configuráveis em Módulos): cada posição substitui UM botão de avaliação (padrão: Bioimpedância por "Produção 3D" e Calorimetria por "Fresadora"; destinos possíveis: Produção 3D, Fresadora, Forno, Estoque). O atalho ocupa o MESMO lugar do botão substituído (Lei do lugar fixo), só na categoria Protético. Desativar o atalho devolve o botão original. Medicina, Odontologia e demais categorias ficam intactas. Os dois substitutos são PROPOSTA configurável; a escolha final é do Dr. Caio.
23. Dados de homologação privada: sintéticos e coerentes (clientes por nome e inicial, duas clínicas de origem, materiais com limites). A interface não exibe rótulos de simulação; a natureza sintética fica na coluna `simulado` e nestes documentos.

### Ampliação da etapa 3 — "substituir esses e outros que um protético nunca usaria" (ordem do Dr. Caio, 20/12/2026)
24. Os sete botões clínicos do cartão que um protético não usa passam a poder virar atalhos do PAX DentalWorks: Bioimpedância, Antropometria, Dinamometria, Calorimetria, Ultrassom, Outras avaliações e Pulso Diário. Ficam como estão, em qualquer categoria: Resumo, Mensagens e Imagens (servem também ao laboratório).
25. O botão Diretriz (janela da média, 7 dias) pertence ao Pulso Diário e não existe sozinho. Quando o Pulso Diário vira atalho, o par inteiro (Pulso e Diretriz) cede o lugar a um único botão largo, no mesmo lugar. Ao desativar o atalho, os dois voltam.
26. Posições de atalho: 1 a 7 (antes 1 e 2). A chave `pulso_diario` passa a ser aceita em `substitui`, além das seis avaliações. Destinos possíveis (catálogo no servidor, cada um com o módulo que exige): Produção 3D, Fresadora, Forno, Estoque e compras, Ordens de serviço, Clínicas, Financeiro, Visão geral, Módulos. Mesma regra de licença: atalho cujo módulo não está liberado mostra cadeado e o motivo.
27. Proposta inicial (configurável, só no laboratório de homologação; a escolha final continua do Dr. Caio):

| Botão substituído | Atalho | Abre |
|---|---|---|
| Bioimpedância | Produção 3D | Caso e 3D |
| Antropometria | Ordens de serviço | Ordens de serviço |
| Dinamometria | Forno | Forno |
| Calorimetria | Fresadora | Fresadora |
| Ultrassom | Estoque e compras | Estoque e compras |
| Outras avaliações | Clínicas | Clínicas |
| Pulso Diário (com Diretriz) | Visão geral | Visão geral |

Financeiro e Módulos continuam no menu lateral do painel; podem ocupar qualquer posição pela tela de Módulos.
28. Nada muda em Medicina, Odontologia e demais categorias. Nada é apagado: desativar uma posição devolve o botão original. Migração `20261220e_dentalworks_atalhos_ampliados.sql` só amplia a faixa de posições e acrescenta linhas.

Definição de PRONTO da etapa 3: migração aplicada em DEV; testes de API (licença, redação, isolamento, histórico, atalhos, espessura) PASS; regressão odonto PASS; e2e nos dois tamanhos (1366 e 402 px) PASS; documentos `docs/odonto/dentalworks-botoes-antes-depois.md` e `docs/odonto/dentalworks-limitacoes.md`.

## Fora de escopo (PENDENTE, declarado)
Visualizador STL real, linha de término, mapa de espessura, baixa automática de estoque por caso, custo por ordem, ocupação medida de máquina, cobrança e nota fiscal, contratação real de módulos, logo oficial em arte (a da referência é texto digitado), cadastro administrativo completo de clínicas e equipamentos com desativação (nunca apagar), acesso de login e profissional para o Anderson.

## Definição de PRONTO
Migração aplicada em DEV; empresas aparecem no cadastro com todas as categorias; teste de API (isolamento, 401/404/409/403) PASS; teste de regra pura PASS; e2e com sessão sintética mostra os 3 botões na categoria Protético e 3 botões originais em Odontologia; capturas de tela.

## Linhas vermelhas
Não editar motor DRESTEVES; não tocar produção; não apagar dados; não usar dados reais de paciente.
