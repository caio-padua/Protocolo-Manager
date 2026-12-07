# Auditoria dirigida: exposição, consumo e receita

## Objetivo e limites
Preservar a homologação dos dois canais, impedir consumo financeiro inválido na própria função e registrar riscos sem ativar operações.

1. Documentos em formato portátil: somente metadados do Git/GitHub; nunca abrir, baixar, copiar ou divulgar nomes/conteúdo.
2. Não apagar arquivos, reescrever histórico, alterar privacidade, credenciais, saldos ou produção.
3. Rejeitar quantidade não inteira/positiva, uso acumulado inválido, franquia negativa, desconto fora de zero a cem e centavos fracionários, negativos ou fora do armazenamento seguro.
4. Validar o consumo antes de iniciar sua gravação; conferir o snapshot e os valores persistíveis novamente dentro da transação.
5. Manter gratuidade, ausência de preço como bloqueio, snapshots e repetição idempotente; não criar cobrança.
6. Demonstrar precisão, concorrência e ausência de inserções inválidas usando PostgreSQL descartável e dados sintéticos.
7. Produzir mapa auditável de receita, classificando ligações ausentes como bloqueadas, sem ativar royalties ou tarifas.
8. Homologação real só com respostas das participantes e presença autenticada; não reenviar instruções nem inventar aceite.

## Impacto
Uma biblioteca financeira interna e testes; utilitário de auditoria somente leitura e relatório.
Sem alteração visual, contrato de rede, esquema de banco, plano contratado ou integrações.
Os novos motivos de recusa ampliam a resposta interna existente, sem alterar sucessos válidos.
O limite de inteiro corresponde ao tipo INTEGER existente no banco; não define preço comercial.
Desconto usa a precisão de duas casas do NUMERIC(5,2) já existente; cálculo em inteiros evita erro de ponto flutuante.

## Falhas antecipadas

| Falha | Consequência | Barreira e prova |
|---|---|---|
| Quantidade negativa ou zero | Consumo e valor negativos | Recusa antes da transação; teste direto e persistência vazia |
| Snapshot inválido apesar do cadastro válido | Cobrança indevida | Validar snapshot dentro da transação |
| Valor ou soma fora da faixa segura | Erro ou perda de precisão | Inteiros seguros, soma validada e arredondamento exato |
| Desconto inválido em plano sem franquia | Atalho contorna validação | Validar antes da isenção matemática |
| Repetição concorrente | Duplicação ou franquia excedida | Preservar trava por assinatura e chave única |
| Registro antigo inválido | Repetição devolve valor negativo | Recusar leitura como sucesso; nunca reparar saldo automaticamente |
| Decomposição histórica divergente | Repetição confirma consumo incoerente | Conferir quantidade do próprio registro salvo, sem comparar com a nova requisição |
| Arquivo de exportação ou credencial textual | Auditoria lê material fora da finalidade | Antes de abrir, restringir extensões e diretórios de código; testar exclusões sintéticas |
| Auditoria expõe documento ou segredo | Nova divulgação | Agregar metadados; não imprimir valores ou nomes de documentos |
| Código ou teste confundido com operação | Aprovação fictícia | Separar evidências sintéticas, chamadas locais e teste real pendente |

## Critério de aceite
Testes unitários, integração descartável, regressão e revisão independente aprovados.
Relatório identifica revisão, comandos, resultados e limitações.
A exposição pública e os casos reais sem participação continuam bloqueados até decisão e evidência do titular.
