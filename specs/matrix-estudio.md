# Estúdio do MATRIX (lente, entrega e dente ausente)

Estado de engenharia: EM TESTE (19/12/2026). Origem do cálculo: motor DRESTEVES copiado sem edição (só o prefixo do alias). Telas: novas, padrão Paxter.

## Objetivo
Dar ao Dr. Caio, dentro do MATRIX, as funções de lente, entrega ao protético e proposta de dente ausente do Lovable, em UM painel que não repete o que a barra do MATRIX já faz.

## Requisitos
1. Botão "Estúdio do dente" na barra do MATRIX (só com a separação pronta e exibida). A barra continua dona de: escolher dente, isolar, gengiva, ver original.
2. Aba Lente: espessura (Ultrafina 0,2 / Porcelana 0,4 / Resina 0,6 mm), Preservar/Suavizar/Reparar, correção em porcentagem, quina (incisivos e caninos), abraço incisal, canino mais pontudo, restaurar original, salvar versão V1..Vn (só na sessão), relatório de margem, "ver só a lente". A lente aparece na cena sobre o dente.
3. Aba Entrega: baixar STL de revisão, conferir malha, confirmar, liberar ZIP (STL + GLB + JSON). Só download local. A trava do motor (margem completa, versão salva) é respeitada; o botão de liberar nunca muda de lugar.
4. Aba Dente ausente: lista os FDI esperados sem corpo reconstruído; proposta própria, espelhada ou do atlas, rotulada como estimativa; baixar STL da proposta.
5. Aba Implante (19/12/2026): tipo e material filtrados pelo dente (motor), com/sem coroa, ajuste fino (±3 mm, ±20°), ver através da gengiva, coroa vazada com eixo de acesso, leitura do assento, baixar STL do corpo do implante. Assento = referenceSeat do motor (plataforma 2 mm abaixo da junção); coroa de referência = proposta "própria" do dente. Sem coroa de referência, o implante não é desenhado.
6. Nada é gravado, cobrado ou enviado. Recusa do motor aparece como texto; nada é inventado.

## Casos extremos
Dente sem lente possível (recusado com motivo); modelo do atlas indisponível; troca rápida de dente (resposta velha descartada); proposta sem espaço medido; celular estreito.

## Pronto quando
Teste local no STL real: lente gerada, STL baixado com contagem de triângulos coerente, conferência executada, proposta de dente ausente gerada ou recusada com motivo; capturas desktop e celular; verificação de tipos limpa.

## Fora desta entrega (declarado)
Osso, nervo e seio (sem tomografia carregada: o aviso está na tela), guia cirúrgico, coroa sobre o implante gerada pelo motor, subperiosteal em STL único, gengiva úmida e gravação das versões/implantes (tudo só na sessão).

## Linhas vermelhas
Não editar `motor-dresteves`; não apagar Atlas 4D, protótipo sintético nem Cara/Coroa; sem commit sem ordem escrita.
