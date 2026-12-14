---
name: Transição comercial (cobrança desligada)
description: Tela do titular com receita potencial por empresa/mês; só configuração, nunca cobrança.
---
Só linhas editadas são gravadas; empresa sem edição mostra o padrão (licença R$ 5.000, mensalidade R$ 499, editáveis). Contratado = cat_contratos ativo; cobrado/recebido = Asaas ligado à empresa; fonte ausente = "sem comprovação", nunca zero inventado.
**Why:** CEO proibiu dado fictício e quer ver o potencial antes de ligar cobrança empresa por empresa.
**How to apply:** link de pagamento por empresa é a próxima etapa, separada; coluna situacao_cobranca só aceita 'desligada'.

## Distribuição de planos (autorizada pelo CEO em 14/12/2026)
Faixa mínima/média/máxima = Núcleo/Operação/Automação do catálogo (Full só manual). Critério: especialidade (Medicina, Biomedicina e Estética, Enfermagem = máxima; Odontologia, Fisioterapia, Nutrição, Farmácia = média; demais = mínima) ou uso real alto = máxima. Aplicada só a quem não tinha linha; nunca sobrescreve edição.
**Why:** o uso real no banco é quase uniforme (126 empresas com 5 profissionais), então a especialidade é o único critério que separa as faixas.
**How to apply:** na visão de 12 meses, recebido de plano só vem de origens listadas em ORIGENS_PLANO; avulso, teste e sem origem ficam em colunas à parte; estimativa nunca é chamada de recebido.
