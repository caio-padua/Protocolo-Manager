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
4. Front: categoria `protetico` mostra o segundo andar com 3 botões: PAX PROTÉTICO, ODONTOGRAMA 3D (o mesmo já existente) e o botão de recebimento (nome vindo do banco; padrão "CHEGADA DO CASO"). Categoria Odontologia continua com os 3 botões atuais, sem mudança.
5. Tela PAX PROTÉTICO em 3 zonas: esquerda lista de casos (OS) e ficha; centro área do visualizador com estado explícito "visualizador STL ainda não integrado"; direita esteira de etapas com botão de avançar e painel Estoque e Forno (alerta quando quantidade < mínimo).
6. Prévia do CEO: o id da clínica focada em "Visões da Plataforma" chega à tela por contexto.
7. Tema escuro e claro; vocabulário 3D (`panel-3d-sub`, `btn-3d-soft`, `bevel-3d`, `concave-3d`).

## Casos extremos
- Caso de outra empresa: 404. Sessão ausente: 401. Etapa já na última: 409. Rótulo vazio ou > 40 caracteres: 400.
- Não-dono tentando `?empresaId=`: ignorado (usa a própria empresa). Dono gravando em empresa alheia: 403.
- Resposta atrasada ou erro de rede: mensagem explícita, botão "Tentar novamente".

## Fora de escopo (PENDENTE, declarado)
Visualizador STL real, linha de término, mapa de espessura, baixa automática de estoque, cobrança e nota fiscal, logo e tela de referência do Dr. Caio, tela administrativa completa de edição/exclusão (só o rótulo e o avanço de etapa são editáveis nesta etapa).

## Definição de PRONTO
Migração aplicada em DEV; empresas aparecem no cadastro com todas as categorias; teste de API (isolamento, 401/404/409/403) PASS; teste de regra pura PASS; e2e com sessão sintética mostra os 3 botões na categoria Protético e 3 botões originais em Odontologia; capturas de tela.

## Linhas vermelhas
Não editar motor DRESTEVES; não tocar produção; não apagar dados; não usar dados reais de paciente.
