# PAXMKT — Etapa 1: decisões, riscos e caminho para o Lovable (09/12/2026)

## Decisões
1. Licença em tabela própria `paxmkt_licencas` (sem linha = não contratado). Não usei `empresas.modulos_ativos` porque, no módulo legado, vazio libera tudo.
2. Guarda própria `paxmktGuard`: sem atalho para o dono da plataforma (a licença vale para a empresa selecionada); falha de leitura = 503.
3. Tudo prefixado `paxmkt_`, com `empresa_id`; só se lê contato do PaxMed por funções explícitas (hoje: valida profissional e cliente da empresa). Nenhum dado clínico é lido.
4. Revogar marca `revogado_em`; nada é apagado. Trilha em `paxmkt_eventos`.
5. Quatro submódulos são só nomes e constantes de licença (`submodulos` aceita apenas os quatro).

## Alterações
Novos: migração `lib/db/migrations/20261209-paxmkt-base.sql` (copiada em `scripts/migrations.sql`), `lib/paxmkt.ts`, `routes/paxmkt.ts`, teste. Editado: `routes/index.ts` (2 linhas). Nenhuma tabela existente alterada.

## Rotas (/api/paxmkt/...)
licenca (GET, PUT dono), entrada, categorias, perfil (GET/PUT), acessos (GET/POST/DELETE).

## Riscos
- Sem RLS no banco: o isolamento é por consulta (`empresa_id`) e coberto por teste, mas um futuro erro de consulta vaza. Recomenda-se RLS nas tabelas `paxmkt_*` antes de dados reais.
- Teste usa autenticação simulada; o contexto real (tenantContext) tem testes próprios, não repetidos aqui.
- Migração aplicada SÓ no desenvolvimento; produção pendente de ordem escrita.
- Acesso "cliente" está gravado, mas nenhuma rota de cliente o consome ainda (login de cliente é outro mecanismo).
- Um administrador da clínica não concede licença: depende do dono da plataforma (decisão consciente, sem cobrança).

## Custos
Nenhum custo externo: sem provedor, sem API paga. Custo de operação: 5 tabelas pequenas.

## Caminho para o gêmeo siamês / Lovable
1. Hoje: mesmo banco e mesmo login do PaxMed; rotas em `/api/paxmkt`.
2. Independente: o front do Lovable chama apenas `/api/paxmkt/*` com o mesmo token; contrato congelado nestas rotas.
3. Separação futura: mover `lib/paxmkt.ts`, `routes/paxmkt.ts` e as tabelas `paxmkt_*` para serviço próprio; a única dependência do PaxMed é `empresas`, `professionals`, `professional_empresas` e `clients` (leitura de identidade). Trocá-las por uma interface de identidade.
4. Antes de dados reais: RLS, plano de cobrança real (fora desta etapa) e integrações (Instagram já existe no PaxMed e não foi tocado).
