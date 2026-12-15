# Estúdio de Projeto Odontológico (implantes, coroas, pontes e lentes)

Estado: ARQUITETURA + etapa 1 construída (botão "Projeto" nos três painéis, tudo ainda INDISPONÍVEL).
Origem do motor: `generated-artifacts/espelho-DRESTEVES` (cópia conferida de caio-padua/DRESTEVES, commit 45f11ac).
Pedido do Dr. Caio (15/12/2026): vender a licença a dentistas de facetas e lentes; montar implantes, coroas e pontes nos painéis; apresentar ao cliente; enviar ao protético o STL exato de cada peça para imprimir em 3D.

## 1. Fluxo ponta a ponta

Escaneamento STL -> segmentação por dente (FDI) -> revisão do dentista -> projeto (implante, coroa, ponte, lente) -> apresentação ao cliente -> aprovação -> pacote de fabricação -> protético.

## 2. O que a origem já tem (verificado no código)

| Capacidade | Arquivos de origem | Linhas aproximadas | Observação |
|---|---|---|---|
| Segmentação dos dentes no STL | arch-teeth, tooth-reconstruction, tooth-contact, tooth-islands, tissue-review, scan-marking | ~3.000 | base de tudo; roda no navegador |
| Implante (catálogo, encaixe, eixo, ajuste 0,1 mm e 1 grau) | implants, implant-placement, implant-fit, implant-geometry, Implant3D, SeatedImplant | ~900 | guia não prova precisão clínica |
| Coroa sobre implante (booleana com sólido fechado) | implant-crown-boolean, implant-crown-frame, ImplantCrownExport, DesignCrown | ~800 | usa manifold-3d (WebAssembly) |
| Lente por dente (0,2 / 0,4 / 0,6 mm, margem por FDI) | scan-restorations, veneer-reform, veneer-coverage, veneer-rim, veneer-margin-fit, LensStudio, ClinicalDesignPanels | ~3.500 | casca fechada, revisão obrigatória |
| Pacote de entrega (STL, GLB, JSON em ZIP) | review-package, review-delivery, review-geometry | ~600 | só local, só após revisão confirmada |
| Ponte | NÃO EXISTE na origem | 0 | desenhar aqui |
| Persistência do projeto | NÃO EXISTE (tudo em memória do navegador) | 0 | desenhar aqui |

Fechamento de dependências medido: lente ~9.400 linhas em 43 arquivos; implante com coroa ~9.200 linhas em 44 arquivos (compartilham a maior parte).

## 3. Arquitetura proposta (melhor que a origem)

| Decisão | Motivo |
|---|---|
| UM projeto por cliente e exame, compartilhado pelos três painéis | os painéis são vistas do mesmo projeto (ex.: Painel 1 antes, Painel 2 projeto, Painel 3 corte), nunca três projetos soltos |
| Projeto salvo no servidor (`odonto_projetos`, itens por FDI, versões imutáveis, `empresa_id`) | a origem perde tudo ao fechar a aba; dentista precisa retomar e comparar versões |
| Item de projeto = {FDI, tipo, parâmetros em milímetros, hash do STL de origem} | o mesmo STL de origem gera sempre a mesma peça; rastreável |
| Revisão obrigatória do dentista antes de liberar peça | a própria origem já exige; vira trava no servidor, com nome e hora |
| Verificação de malha na liberação (sólido fechado, sem arestas abertas, volume positivo, espessura mínima) | impressão 3D falha com malha aberta; bloquear com motivo escrito |
| Pacote de fabricação: um STL por peça + JSON de medidas + LEIA-ME + soma de verificação | o protético confere que o arquivo é o aprovado |
| Envio ao protético com link privado de validade curta e registro do envio | nunca anexar dado clínico solto; auditoria |
| Apresentação ao cliente = versão sem dados técnicos (antes e depois, sem números de preparo) | pedido do Dr. Caio: apresentar ao paciente primeiro |
| Medição de uso por peça liberada (`odonto_consumo` já existe) | base para a licença; sem tarifa até decisão do Dr. Caio |
| Motor 3D roda no navegador (origem), mas a LIBERAÇÃO é validada no servidor | o navegador não é fonte de verdade para o que vai à impressora |

## 4. Ordem de construção (uma etapa por vez, cada uma com prova)

| Etapa | Entrega | Estado |
|---|---|---|
| 1 | Botão "Projeto" nos três painéis, lista de ferramentas e saídas, tudo INDISPONÍVEL com o motivo | CONSTRUÍDA |
| 2 | Portar segmentação dos dentes (com testes de origem) e mostrar FDI no painel | pendente |
| 3 | Lente por dente com espessura própria, margem e STL individual | pendente |
| 4 | Implante: catálogo, posicionamento, ajuste | pendente |
| 5 | Coroa sobre implante (booleana) | pendente |
| 6 | Ponte (desenho novo) | pendente |
| 7 | Tabelas de projeto e versões no servidor, com isolamento por empresa | pendente |
| 8 | Revisão do dentista, verificação de malha e pacote de fabricação | pendente |
| 9 | Apresentação ao cliente e envio ao protético | pendente |

## 5. Riscos

| Risco | Tratamento |
|---|---|
| Motor pesado (WebAssembly, milhões de triângulos) em notebook de clínica | medir em máquina modesta antes da etapa 5 |
| Licença das peças de anatomia da origem (CC BY-SA) | exigir crédito visível; confirmar uso comercial antes de vender |
| Peça que não encaixa na boca | texto fixo: o sistema propõe, o dentista e o protético revisam; nada é liberado sem revisão |
| Banco: criar tabelas | só com ordem escrita, em banco descartável primeiro |
