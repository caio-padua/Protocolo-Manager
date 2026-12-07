---
name: ZapSign dev isolado no sandbox
description: Em desenvolvimento a ZapSign usa só sandbox e token da ORGANIZAÇÃO; status SIMULADO nunca conta como entregue
---
- Fora de produção o adaptador usa a base sandbox e ZAPSIGN_SANDBOX_TOKEN; token de perfil dá 403, só o da organização funciona.
- Simulação grava SIMULADO (não ENVIADO). A trava anti-duplicidade só conta ENVIADO/CONCLUIDO: reclassificar histórico libera reemissão.
- Webhook não alcança o dev: sincronizar chamando receberWebhook com payload local; PDF vem do sandbox.
**Why:** 402 de plano gerava ENVIADO falso. **How to apply:** nunca reclassificar sem ordem expressa; ambíguos (mock sem fallback) ficam intactos.
