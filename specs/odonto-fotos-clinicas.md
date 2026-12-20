# Fotos Clínicas (Imagens → Odontologia → Fotos Clínicas)

Estado de engenharia: EM TESTE, só DESENVOLVIMENTO PRIVADO (20/12/2026). Nada publicado, nada em produção.

## Objetivo
Dentro do botão IMAGENS que já existe no cadastro do cliente, a entrada odontológica "Fotos Clínicas" deixa de ser "indisponível" e passa a anexar, identificar por data e vista, visualizar, ampliar e reabrir fotos do mesmo cliente. Sem botão principal novo. Demais galerias intactas.

## Requisitos
1. Reaproveita `odonto_exames` (categoria `photo`, `subtipo` = vista, `data_exame` = data da foto, `papel` = grupo). Nenhuma tabela nova.
2. Separação: só entram na tela as linhas `categoria='photo'` com vista do catálogo odontológico. Fotos corporais (`fotos-corpo`), estúdio facial de HOF e exames (scan, laudo) nunca aparecem aqui, e estas fotos nunca aparecem lá.
3. Três grupos e doze vistas, catálogo único no servidor: Dentes e gengiva (5), Rosto e sorriso (3), Perfis e giro (4).
4. Envio: JPG, PNG ou WebP, até 20 MB, conferido pelos primeiros bytes (a extensão não basta); data válida e não futura; vista do catálogo.
5. Sem duplicata: o nome gravado é derivado do SHA-256 do conteúdo; o índice único existente (clínica, cliente, SHA-256, nome) resolve inclusive envios simultâneos. A mesma imagem enviada de novo devolve a existente.
6. Acesso: sessão de colaborador com clínica; cliente de outra clínica = 404; imagem de outra clínica ou de outro cliente = 404. Imagem servida inline, `private, no-store`, `nosniff`, só pela rota autenticada.
7. Reabrir: lista por cliente, mais recentes primeiro (data da foto, depois id). Nada é apagado nesta etapa.
8. Sem IA, sem MATRIX, sem envio externo, sem cobrança (foto não debita consumo).

## Falhas previstas
Arquivo renomeado (magic bytes); reenvio duplo/simultâneo (índice único); clínica errada (404); data futura; vista inventada; falha ao gravar objeto (linha removida, sem registro órfão); troca rápida de cliente na tela (resposta antiga descartada).

## Pronto quando
Teste de integração com banco descartável (clínicas e imagens fictícias): enviar, listar, reabrir bytes idênticos, duplicata, outra clínica 404, galerias anteriores intactas; teste da tela; capturas na prévia privada.

## Fora desta entrega (declarado)
Excluir/desativar foto, editar vista ou data depois do envio, consentimento por finalidade, alinhamento foto ↔ STL, IA, produção, catálogo de vistas editável por tela administrativa (hoje constante no servidor).
