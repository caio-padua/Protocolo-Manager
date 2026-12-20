-- Pax Protético: nome do produto na tela passa a ser "DentalWorks" (decisão do Dr. Caio em 20/12/2026). Só DEV. Idempotente.
-- Só troca onde ainda está o nome anterior; nome editado à mão por uma empresa é preservado.
-- Reversão: UPDATE protetico_rotulos SET valor = 'Pax Protético' WHERE chave = 'produto_nome' AND valor = 'DentalWorks';
UPDATE protetico_rotulos SET valor = 'DentalWorks', atualizado_em = now() WHERE chave = 'produto_nome' AND valor = 'Pax Protético';
