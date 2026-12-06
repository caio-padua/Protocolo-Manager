---
name: Cache do Vite após alinhar React
description: Um cache antigo do Vite pode continuar servindo versões incompatíveis de React e React DOM depois de as dependências do projeto já estarem alinhadas.
---

Quando o navegador ainda acusa versões diferentes de React e React DOM, mas a resolução de dependências do artefato aponta para a mesma versão, confira o cache de dependências do próprio artefato antes de alterar novamente o catálogo global do monorepo.

**Why:** o Vite manteve uma cópia otimizada de React DOM anterior à atualização, mesmo após reiniciar o serviço; remover somente o cache gerado do artefato fez o Vite reotimizar e a página voltou a carregar.

**How to apply:** valide as versões resolvidas, remova apenas `artifacts/<artefato>/node_modules/.vite`, reinicie o serviço do artefato e confirme pelo navegador que o erro desapareceu. Não altere versões globais sem evidência de incompatibilidade nos pacotes atuais.

## Páginas isoladas de teste usando módulos do servidor de desenvolvimento
Importações diretas de dependências otimizadas precisam usar a mesma URL completa, incluindo o parâmetro de versão, usada pelo componente transformado.

**Why:** importar o provedor de consultas sem esse parâmetro e o componente com ele cria duas instâncias do contexto; o componente acusa ausência de provedor mesmo estando dentro dele.

**How to apply:** em uma página montada exclusivamente por interceptação de teste, derive a URL da dependência a partir do módulo transformado; inicialize também o preâmbulo React Refresh antes de importar dinamicamente componentes. Isso não autoriza criar rota de teste na aplicação nem contornar autenticação real.
