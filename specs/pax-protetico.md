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
Nome do produto na tela: **DentalWorks** (decisão do Dr. Caio em 20/12/2026, escolhendo "Trocar para DentalWorks"). Vem do rótulo `produto_nome` no banco (editável por empresa; migração `20261220c_protetico_nome_dentalworks.sql`). Vale para o botão do segundo andar, a marca do menu lateral, o cabeçalho e as mensagens de erro da tela. Nomes técnicos (rotas `/api/protetico`, `data-testid="odonto-grupo-pax-protetico"`, arquivos) não mudam.

8. A tela do botão PAX PROTÉTICO vira um espaço de trabalho maximizado com menu lateral de 9 seções: Visão geral, Ordens de serviço, DentalWorks 3D (ficha do caso), Fresadora, Forno, Estoque e compras, Clínicas, Financeiro, Módulos. No celular o menu vira faixa horizontal rolável. Posição dos itens nunca muda (Lei do lugar fixo).
9. Etapas da esteira passam a 7 (nova etapa "Ajuste e aprovação" entre "STL conferido" e "Na fresadora"), por migração que desloca com segurança as etapas e os casos existentes.
10. Casos ganham valor em centavos (`valor_centavos`, opcional no recebimento). Estoque ganha `maximo`. Novas tabelas por empresa: `protetico_equipamentos` (fresadoras/impressoras com status e caso em uso), `protetico_estoque_mov` (entradas, só acrescenta), `protetico_modulos` (catálogo e estado por empresa; informativo, sem contratação nem cobrança).
11. O servidor calcula tudo que é número de painel (função pura, testada): ordens em produção (etapa abaixo da última), entregas de hoje (data de hoje em Brasília), ordens com alerta (atrasada ou espessura abaixo de 0,30 mm), itens para repor, valor em produção; agregados por clínica de origem; resumo financeiro (valor total, em produção, pronto para envio, por etapa, custo de reposição). A tela só exibe.
12. Reposição sugerida = (máximo − quantidade) quando abaixo do mínimo; se o máximo não estiver definido, (mínimo − quantidade). Custo = sugestão × custo unitário. Nunca negativa.
13. Ações gravadas (só na própria empresa; CEO em prévia = 403): mudar status da fresadora (disponível, em produção com caso da mesma empresa, manutenção), registrar entrada de estoque (quantidade positiva, acumula e registra movimento), iniciar ciclo do forno (só se parado ou concluído; senão 409), registrar caso com valor, avançar etapa (já existe), trocar rótulos do nome do produto e do botão.
14. Dinheiro sempre por `Valor` (Lei do Numeral); contagem por `Numeral`; datas no padrão BR; sem dado inventado: custo por ordem, ocupação de máquina em % e visualizador 3D aparecem como "não registrado nesta etapa".
15. Cada seção trata carregamento, erro (mensagem + Tentar novamente), vazio e ação em andamento.

## Fora de escopo (PENDENTE, declarado)
Visualizador STL real, linha de término, mapa de espessura, baixa automática de estoque por caso, custo por ordem, ocupação medida de máquina, cobrança e nota fiscal, contratação real de módulos, logo oficial em arte (a da referência é texto digitado), cadastro administrativo completo de clínicas e equipamentos com desativação (nunca apagar), acesso de login e profissional para o Anderson.

## Definição de PRONTO
Migração aplicada em DEV; empresas aparecem no cadastro com todas as categorias; teste de API (isolamento, 401/404/409/403) PASS; teste de regra pura PASS; e2e com sessão sintética mostra os 3 botões na categoria Protético e 3 botões originais em Odontologia; capturas de tela.

## Linhas vermelhas
Não editar motor DRESTEVES; não tocar produção; não apagar dados; não usar dados reais de paciente.
