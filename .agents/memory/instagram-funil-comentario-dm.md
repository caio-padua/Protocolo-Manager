---
name: Instagram comentário→DM
description: regras do funil Instagram oficial (private reply, janela 24h, lead de paciente separado do B2B)
---
Resposta privada: UMA por comment_id, até 7 dias; Direct livre só até 24h após a última mensagem do usuário. IGSID não é identidade clínica.
**Why:** limites da API da Meta e proteção de dados; idempotência vem do índice único em comentario_id, não da chave do evento.
**How to apply:** token por conta no cofre (instagram.conta.<id>.token), App ID/Secret/verifyToken em instagram.appId/appSecret/verifyToken; leads em leads_pacientes (nunca vitrine_leads); campanha nasce desligada; transporte injetável, mock só em teste; envio real depende de App Review da Meta.
