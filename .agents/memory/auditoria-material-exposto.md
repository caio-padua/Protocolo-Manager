---
name: Auditoria de material potencialmente exposto
description: Limites de leitura e contenção ao investigar documentos ou credenciais possivelmente expostos no repositório.
---

A investigação não autoriza abrir, baixar, copiar ou divulgar documentos clínicos suspeitos.
O levantamento inicial é somente por metadados, sem nomes pessoais ou conteúdo no relatório.
Apagar arquivos, reescrever histórico, alterar privacidade e substituir credenciais exigem autorização expressa.

**Why:** o titular determinou que a própria auditoria não amplie a exposição nem destrua evidências.

**How to apply:** uma extensão textual não garante que o arquivo seja código.
Exportações SQL podem conter dados reais e arquivos JSON podem conter credenciais.
Em verificações auxiliares, restringir diretórios e extensões de código antes de abrir arquivos; tratar exportações, configurações e documentos apenas como metadados.
Resultados sem correspondências não provam ausência de segredos no histórico ou fora do perímetro verificado.
Correspondência de um padrão não comprova que a credencial seja real ou esteja ativa.
