# Especificação: PaxCare HOF — captura facial, simulação e encaminhamento a clínica parceira

Data: 14/12/2026. Situação: ESPECIFICAÇÃO, nada construído. Decisão do Dr. Caio (CEO): escrever antes de construir.
Fontes: PDF "PAXCARE HOF Auditoria de APIs e Custos" (14/12/2026), PDF "PAXMED Blueprint Arquivos e Imagens" (14/12/2026), blog da Cloudflare "Code Mode" (20/02/2026).

## 1. Objetivo

O cliente, no aplicativo PaxCare, fotografa o rosto, vê simulações visuais (lábios, malar, queixo), escolhe uma clínica parceira
e autoriza o envio das fotos. A clínica abre o material no Estúdio Facial (HOF / Bucomaxilo), que já existe.

## 2. Jornada

Solicitar -> Fotografar (frente, duas oblíquas, dois perfis) -> Corrigir só a vista ruim -> Enviar -> Simular -> Escolher clínica -> Autorizar envio -> Clínica revisa.

## 3. O que já existe (verificado nesta rodada)

| Peça | Situação |
|---|---|
| Gravação privada por clínica e cliente, original preservado, remoção lógica | Pronta e testada em banco descartável (rotas /clients/:id/estudio-facial) |
| Estúdio Facial na clínica (HOF e Bucomaxilo) | Pronto. Tema claro e escuro |
| Isolamento entre clínicas em leitura e escrita | Testado |
| Captura facial guiada no PaxCare | NÃO existe |
| Simulação 2D / 3D por fornecedor | NÃO conectada |
| Catálogo de clínicas parceiras, consentimento por clínica, envio | NÃO existe |

## 4. Fornecedores (conforme auditoria de 14/12/2026; preços são do fornecedor, não do PaxMed)

| Fornecedor | Função | Limite principal | Custo publicado |
|---|---|---|---|
| YouCam (Perfect) | Prévia 2D frontal: lábio, nariz, queixo | Sem perfil, GLB ou têmporas; malar sem comprovação; não usar o SDK de câmera deles | US$ 0,048 a 0,055 por imagem |
| KeenFace | Rosto 3D a partir de várias fotos | Sem simulador de preenchimento; escala não calibrada | US$ 15 por cabeça concluída |
| Crisalix | Reconstrução e editor HOF | Edição por API não provada; preço sob cotação | Sob cotação |
| MagiScan | Captura 3D no celular, exporta arquivo | Sem API pública | Compra no aplicativo |

Regra: nenhum fornecedor entra sem teste real, contrato e credencial autorizada pelo CEO. Até lá aparece como NÃO CONECTADO.

## 5. Cloudflare

5.1 Code Mode (blog 20/02/2026): servidor MCP com 2 ferramentas (search e execute), cerca de 1.000 tokens em vez de 1,17 milhão, código executado em sandbox isolada.
5.2 Uso previsto: administração da conta Cloudflare (DNS, sites, regras) por agente de IA; e, no futuro, expor a API do PaxMed ao assistente de IA pelo mesmo padrão. A confirmar: detalhes do Code Mode SDK.
5.3 Workers AI (modelos de visão, como Moondream): candidato a conferir qualidade de foto (luz, desfoque, vista errada). Retorna só um aviso; nunca altera o original. Comparar com as IAs já embutidas no Replit antes de contratar algo novo.
5.4 Cloudflare NÃO é motor de simulação de preenchimento. Nenhum modelo confirmado faz isso com fidelidade clínica.
5.5 Pendente verificar: política de retenção e uso de dados da Cloudflare para imagens de rosto.

## 6. Regras de consentimento e acesso

| Quem | Vê o quê |
|---|---|
| Cliente | Só os próprios arquivos e simulações |
| Clínica parceira | Só o que o cliente enviou a ela, enquanto o consentimento valer. Revogação corta o acesso na hora |
| Clínica que atende cliente que chegou direto | Cadastro normal e Estúdio Facial atual, isolado por clínica |
| Outra clínica | Nada |

6.1 Consentimento por clínica, com data, texto aceito e impressão digital (hash), como no modelo de aceite do PaxCare.
6.2 Menor de idade: exige responsável.
6.3 Toda simulação: rótulo "simulação ilustrativa, sem promessa de resultado, sem dose".
6.4 Nunca exibir simulação como antes e depois real. Os três registros ficam distintos: Antes real, Simulação, Depois real.

## 7. Modelo de receita e risco jurídico (DECISÃO PENDENTE, exige advogado)

| Modelo | Risco |
|---|---|
| Mensalidade fixa da clínica (cadastro + ferramenta) | Menor risco. Recomendado como ponto de partida |
| Comissão por paciente encaminhado | Alto: possível conflito com vedação de divisão de honorários e captação de clientela (Conselho Federal de Medicina; odontologia tem regra própria). Preciso verificar com advogado |
| Cobrança por simulação (créditos) | Custo variável por fornecedor; definir quem paga |

Perguntas ao advogado: (1) comissão por encaminhamento é permitida para médicos e dentistas? (2) uso de simulação em captação de cliente; (3) tratamento de imagem facial como dado sensível na Lei Geral de Proteção de Dados; (4) cadastro de clínicas parceiras sem caracterizar indicação remunerada.

## 8. Fases (uma de cada vez, só com aprovação do CEO)

1. Parecer jurídico sobre receita e propaganda.
2. Captura facial guiada no PaxCare, dados sintéticos, iPhone e Android.
3. Um fornecedor 2D (YouCam) medido em teste real.
4. Consentimento por clínica e catálogo de clínicas parceiras.
5. Envio e abertura na clínica.

## 9. Critérios de aceite do piloto (do PDF)

Reenviar uma vista; reabrir o caso; outra clínica não acessa as fotos; alterar só os lábios na frontal e manter o original intacto; conferir perfil, textura, arquivo e reabertura do 3D.

## 10. Fora de escopo agora

Construir telas, conectar fornecedores, enviar dados a terceiros, cobrar clínicas, publicar.
