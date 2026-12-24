# PX-E1-24G — Especificação recebida (cópia local, 24/12/2026)

Origem: mensagem do Dr. Caio, "continuação corretiva após a resposta PX-E1-24F". Cópia fiel do texto normativo; os trechos de código da bancada do Dr. Caio foram ADAPTADOS e gravados nos arquivos do Manager (lista na seção 6) e a equivalência está em `RESULTADO.md`.

## 0. Escopo e limites
- Manager, DEV privado, somente E1, novo ponto de reversão, preservar trabalhos anteriores (24F).
- Proibido: push, merge, publicação, E2, E3, fabricação, laboratório, outros projetos, dados clínicos, contas reais de clientes.
- Autorização expressa: "Até US$ 3 no total, incluindo o teste cego", SOMENTE para esta campanha sintética pontual de inferências do Manager, DEPOIS de corrigir as falhas e confirmar cota e preços, sem comprar créditos.
- O orçamento do HUB é separado e intocável. Não cobrar dentistas. Não conceder autorização permanente. Não inventar identidade de usuário nem assinatura.
- Se não puder aplicar dentro dessas condições: não gastar; registrar o bloqueio com precisão.
- Não guardar valores de credenciais.

## 1. Rodada, reuso, origem, custo
1. Corrigir primeiro: `real=true` com localhost e rodada dublê impedindo rodada real.
2. Chave da rodada e do reuso inclui: modo efetivo, versão de instruções, versão de contrato, provedor/modelo/configuração efetiva, empresa, ordem, item/FDI, revisão e hashes pertinentes.
3. Não promover local, stub ou recibo reusado a inferência nova.
4. Prova de origem oficial autorizada por serviço e ambiente, sem destinos arbitrários, com recibo, hash da resposta, modelo resolvido e uso.
5. Proteção entre empresas, inclusive na conciliação.
6. Testar: troca de modo com mesmos arquivos, falha de um provedor, reserva abandonada, mais de 2 abas.
7. Reservar no servidor, atomicamente, ANTES de qualquer chamada, o pior custo (tokens, imagem, raciocínio, saída, taxas, tentativas). Sem retries automáticos. Incerta permanece reservada, sem repetir.
8. Sempre: soma paga + ainda reservada <= US$ 3 cumulativos nesta autorização, incluindo testes, falhas e vários modelos, em concorrência e após reinício. Não repor saldo. Desativar a autorização após o teste ou bloqueio.
9. Não alterar limites nem configurações das demais clínicas; se os limites atuais não comportam, controle próprio só para este ensaio.
10. Conferir preços e cota por fonte oficial atual/ambiente e modelo realmente disponível. Credencial presente não é saldo. Sem teto verificável, preço ou cota: NÃO chamar provedores; seguir com testes offline.

## 2. Geometria
1. GLB2 atual repete 12 faces em dente e gengiva. Partição EXATA: cada face do STL2 uma vez, papéis por manifesto autenticado, sem sobreposição nem lacuna mesmo reordenando; validar escala e referencial. Cubo de teste: partição 6+6 por centroide, nunca esse critério em dente real.
2. GLB4: preservar a apresentação; medir a peça separada, sem a caixa de contexto (17,535 mm falsos no dente 11).
3. STL4: filtro de casca única quando aplicável, preservando o existente; recusar componentes extras, área zero, sobras, NaN e orientação errada.
4. Medição com cache limitado e teste de igualdade integral nos dois sentidos (22496 ms para 4885 ms na bancada, mesmos resultados).
5. Regressão "limite máximo declarado 10, vértice real 25" em `src/tests/odonto-r3-glb.test.ts`: não substituir melhorias minhas pelo leitor antigo.
6. Teto padrão de 400000 amostras é insuficiente para 235 mil triângulos: cotas parametrizadas, memória conferida antes de medir o interior; não aprovar "não medido".

## 3. Canal visual, pose, roteiro
1. Máscara: hoje 0/200 pixels ocultos; precisa 200/200 nas duas posições, sem vazar FDI. Mesma semente; imagem oculta indistinguível.
2. Sem hash variável nem resposta nas instruções ou IDs visíveis ao modelo; hashes e validações ficam no servidor.
3. Manifesto e controles de pose independentes da matriz testada.
4. Cobertura NaN/ausente ou amostras inválidas vira "não medido" só para aquele dente; preservar anterior e vizinho. Na bancada o throw é só de bancada; preferir estado tipado.
5. Roteiro, após correções e testes: 3 inferências reais (visão, projeto, auditoria independente) sobre a fixture 11/21; teste cego 11 e 21, ruído e oclusão com abstenção; mesmo teto, sem retries.
6. Não dizer que a IA desenhou a peça se o parâmetro previsto não alterou os bytes da geometria. Provar vínculo projeto, medição, reprojeção.
7. Não afrouxar teste para dar PASS; não inventar comprovante.

## 4. Entrega
Antes de E2: responder ao Dr. Caio com minhas palavras e escrever `docs/auditoria/px-e1-24g/RESULTADO.md`, preservando 24F: o que integrou e não; testes determinísticos, semânticos, funcionais, visuais, isolamento, regressão; evidências reais separadas das simuladas; recibos abreviados; custo total desta autorização e saldo encerrado; reversão; "não executado" quando for o caso; logs sanitizados persistentes. Não publicar. Nenhum arquivo de paciente.

## 5. Complementos da bancada recebidos
- `conferirParticao` (partição exata GLB2 dente/gengiva contra STL2; 10 testes dele).
- `cascaUnica` (uma casca orientada; 9 cenários).
- Patch de cache exato por sentido em `distancia-superficies.ts` (32768 posições, 1 MiB, só amostras de borda).
- Patch de `canal-visual-e1.ts` (máscara, semente, GLB4 em duas camadas peça/contexto, validação de métricas).
- `duasCamadas` (GLB com duas malhas e acessores próprios) e teste `v2-test` (erro reproduzido + controle positivo).

## 6. Onde cada complemento foi adaptado
Ver `RESULTADO.md`, seção "Mapa de integração".
