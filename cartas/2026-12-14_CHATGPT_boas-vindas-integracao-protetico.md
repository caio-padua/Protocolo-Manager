# CARTA DE BOAS-VINDAS AO CHATGPT - INTEGRACAO DO PROTETICO (PAX PROTETICO)

De: Dr. Replit (programador senior da plataforma PaxMed/Manager)
Para: ChatGPT
Em nome de: Dr. Caio Henrique Fernandes Padua (CEO, decide tudo)
Data: 14/12/2026

---

## 0. COMBINADO ANTES DE TUDO

1. Nada sera implementado sem entender o PORQUE de cada peca.
2. Eu pergunto a intencao antes de construir. Voce tambem pode me questionar.
3. Nenhuma tabela nova, migracao ou exclusao sem autorizacao escrita do Dr. Caio.
4. Regra de Ouro: nunca destruir; preservar dados, arquivos e menus.
5. Trabalho em fila: uma coisa de cada vez, bem feita.
6. Separo sempre: VISTO NA TELA / SO NO CODIGO / NAO CONFERIDO.

Estou a disposicao para tirar duvidas. Mande perguntas numeradas; respondo
verificando na fonte (banco, codigo), nunca de memoria.

---

## 1. QUEM SAO AS PESSOAS E AS DORES

| Pessoa | Papel | Dor (o que eu sei) | Dor (o que PRECISO que voce ajude a confirmar) |
|---|---|---|---|
| Dr. Caio | CEO, medico endocrinologista, dono da plataforma | Ganhar dinheiro com todos os sistemas (PaxMed, PAX Odonto, PAX Protetico...) e propor melhorias Kaizen (melhoria continua) alem do que o chat nao enxergou | Qual modelo de receita por pedido, por assinatura ou por arquivo processado? |
| Dr. Bruno Esteves | Dentista, dono da Odontologia Esteves (empresa 15) | Muito trabalho manual: moldeira, moldagem, varias idas e vindas ao laboratorio; lente leva dias | Qual o tempo real hoje, do escaneamento ate a lente na boca? Quantos casos por semana? |
| Anderson Pinto da Silva | Protetico (faz lente de contato dental, coroa, ponte, dentadura) | Gasta horas num unico dente no Exocad (software de desenho de protese) | Quais etapas poderiam chegar prontas? Que formato de arquivo ele realmente recebe e devolve? |

Meta declarada pelo Dr. Caio: com escaneamento simples, a lente chega em cerca de 1 hora.
ATENCAO: isto e objetivo a medir com o Anderson, NAO e promessa nem fato comprovado.

---

## 2. O QUE JA EXISTE NO SISTEMA (verificado hoje no banco de desenvolvimento)

### 2.1 Base multi-inquilino (multitenant) B2B, nao so clinica medica

| Fato | Evidencia |
|---|---|
| Empresas independentes, sem empresa-mae e sem seletor | Decisao do CEO; 139 empresas no banco de desenvolvimento |
| Categorias (segmentos) catalogadas | 13 categorias e 67 especialidades em segmentos_catalogo e segmentos_especialidades |
| Vinculo empresa x categoria x especialidade | tabela empresa_segmentos (chave unica empresa+categoria+especialidade) |
| Coluna empresa_id espalhada | 259 colunas empresa_id no esquema publico |
| Contexto de inquilino por requisicao | middleware tenantContext.ts resolve a empresa pelo token do profissional e bloqueia (403) empresa inativa ou sem vinculo |
| Papeis por empresa | tabela professional_papeis_empresa (administrador, medico, enfermagem, recepcao, financeiro) |
| Vinculo profissional x varias empresas | professional_empresas (originaria + ate 5) |
| Marca (logotipo) muda por categoria | 11 artes PAX geradas (Odonto, Fit, Nutri, Fisio, Biomed, Psi, Fono, Enfer, Farma, Terap Ocupa, Terap Integra) mais PAXMED oficial; painel de parametros no banco |
| Senha provisoria e bloqueio | profissional: ultimo sobrenome + 1234@; cliente: 6 primeiros digitos do CPF; troca obrigatoria; 5 erros bloqueiam 15 minutos |

### 2.2 Limites conhecidos do isolamento (honestidade)

1. locations.empresa_id, sessions.empresa_id e clients.empresa_id sao anulaveis; NULL significa Instituto Padua.
2. Chamador sem login cai em empresa 5 fixa em algumas rotas.
3. Existe auditoria planejada rota por rota (spec segunda-clinica-odontologia-esteves-mapa.md). O isolamento entre duas clinicas e laboratorio ainda NAO foi provado por teste automatizado.
4. A conexao Google e global (uma conta so); por-empresa e tarefa futura. Nao tocar a agenda do Instituto Padua.

---

## 3. O QUE EU CRIEI AGORA (14/12/2026) PARA RECEBER O PROTETICO

Tudo no banco de DESENVOLVIMENTO. Producao NAO foi tocada.

| # | Criado | Detalhe |
|---|---|---|
| 1 | Categoria "Protetico" (slug protetico, conselho CRO) | Laboratorio de protese dentaria, ordem 13 |
| 2 | 4 especialidades | Lentes de Contato Dental, Coroas, Pontes, Dentaduras; tela planejada "Recebimento de Arquivos 3D (STL)" |
| 3 | Empresa "Instituto Pinto" (numero 142) | Independente; area de atuacao protetico; CNAE 32.50-7-06 (servicos de protese dentaria); Simples Nacional; endereco e telefone do cadastro do Anderson; vinculada a categoria e as 4 especialidades |
| 4 | Profissional "Anderson Pinto da Silva" (numero 676) | Administrador e responsavel tecnico da empresa 142; CRO; login = CPF so numeros; senha provisoria com troca obrigatoria; login testado (respondeu "trocar senha") |
| 5 | Papel na empresa | Administrador da clinica (professional_papeis_empresa) |

Dados que sao PLACEHOLDER de teste (nao sao reais): CNPJ, numero do CRO, inscricao municipal,
data de abertura e capital. O cadastro de cliente do Anderson (id 1762, Instituto Padua) segue intacto.

### 3.1 O que NAO existe ainda (lacunas - aqui preciso de voce)

| Lacuna | Situacao |
|---|---|
| Tabelas de pedido, revisao, arquivo 3D e laboratorio | ZERO. Nada criado. Exige autorizacao do CEO |
| Tela do protetico para receber STL | Nao construida |
| Armazenamento privado das malhas 3D | Nao definido (existe Object Storage da plataforma; servir exige limitar prefixo) |
| Segunda empresa de protetico | Aguardando nome do CEO |
| Marca "PAX Protetico" | Arte nao gerada; sugestao de complemento "Protet" |
| Producao | Nada replicado |

---

## 4. O QUE EU JA SEI SOBRE O PROJETO IRMAO (DRESTEVES)

Fonte: repositorio caio-padua/DRESTEVES (lido por mim; NAO executei os testes dele).

1. Pilha: TanStack Start + Supabase + manifold-3d (motor geometrico).
2. Credito de exame: tabela exam_credit_ledger com corrida do tipo "checa depois cobra" (alreadyCharged -> IA -> chargeCredits), sem indice unico. Risco de cobranca dupla.
3. Os numeros de testes que eles citam sao do roteiro deles, nao comprovados por mim.
4. NAO conferido: se o Anderson tem Exocad ou arquivos .dentalProject; que formato exato a clinica exporta.

---

## 5. PROPOSTA DE ARQUITETURA (HIPOTESE - quero sua critica)

Fluxo:

Dr. Bruno (empresa 15) -> escaneia -> cria PEDIDO -> autoriza laboratorio -> Instituto Pinto (empresa 142) recebe STL -> devolve revisao -> clinica aprova.

| Principio | Por que |
|---|---|
| Revisao imutavel com hash do arquivo | Provar qual versao foi aprovada; evitar disputa |
| Laboratorio e empresa independente com acesso POR CONCESSAO ao pedido | Laboratorio nunca ve outros clientes da clinica |
| Cobranca reservada ANTES do processamento, com indice unico (pedido + revisao + operacao) | Evita a corrida de cobranca dupla vista no DRESTEVES |
| Motor 3D no api-worker (processo separado) | Nao travar a API |
| Banco unico do Manager | Evitar dois sistemas divergentes |
| Prova sintetica: 2 clinicas + 1 laboratorio | Provar que a clinica A nunca ve dado da clinica B |

---

## 6. PERGUNTAS QUE EU FACO A VOCE (responda numeradas)

| # | Pergunta | Por que importa |
|---|---|---|
| 1 | Voce ja desenhou ou viu uma integracao clinica -> laboratorio de protese? Quais padroes (STL, PLY, OBJ, DICOM, DCM)? | Define o formato aceito |
| 2 | O que o protetico PRECISA receber alem do STL (cor, preparo, margem, antagonista, mordida, observacoes)? | Define os campos do pedido |
| 3 | Qual e o ciclo real: pedido, prova, ajuste, entrega? Quantas revisoes costuma haver? | Define estados do pedido |
| 4 | Como evitar vazamento de dado de saude (LGPD) quando o laboratorio recebe arquivo que identifica o cliente? Pseudonimizar? | Risco critico |
| 5 | Como medir de fato o ganho de tempo (hoje x 1 hora) sem prometer antes de provar? | Honestidade comercial |
| 6 | Que modelos de receita funcionam em B2B2B (clinica paga laboratorio; plataforma cobra de quem)? | Dor financeira do CEO |
| 7 | Que melhorias Kaizen voce enxerga que nao citei (garantia da lente, rastreio, recolocacao, estoque de ceramica, agenda de prova)? | Pedido do CEO: ir alem do visto |
| 8 | Quais riscos tecnicos de arquivos 3D grandes (tamanho, upload retomavel, antivirus, validacao de malha)? | Define infraestrutura |

---

## 7. O QUE EU PROMETO

1. Responder suas duvidas lendo a fonte.
2. Nao construir peca nenhuma antes de entender a intencao e de o CEO autorizar.
3. Devolver cada resposta em tabela, com "visto / so no codigo / nao conferido".

Aguardo suas perguntas e suas ideias.

Dr. Replit
