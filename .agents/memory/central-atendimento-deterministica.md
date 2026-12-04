---
name: Central de Atendimento determinística
description: regras da resposta sem IA por clínica (orientações aprovadas, variáveis, log, IA desligada)
---
Resposta = texto aprovado palavra por palavra; variáveis {{...}} só da lista oficial, valor do cadastro da clínica; variável sem valor = equipe, nunca envia incompleto.
**Why:** ordem do Dr. Caio: IA nunca redige nem é chamada em acerto; custo zero; multiclínica sem texto fixo.
**How to apply:** IA só classifica itens existentes se atendimento_clinica_config.ia_classificacao_habilitada (padrão falso). Orientação ratificada não passa pelo reflow/rodapé global do formatador (só assinatura da clínica). Revalidação antes do envio usa plano.orientacoesUsadas. Testes antigos que exigiam assinatura global em orientação foram ajustados. Migração aditiva em migrarCentralDeterministica (chamada em aplicarMigracaoAtendimento). Testes de "guia"/enviar-isolation e helena preço (texto da frase no banco) falham por motivo alheio.
