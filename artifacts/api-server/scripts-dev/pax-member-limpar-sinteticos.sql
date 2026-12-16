-- Remove SOMENTE registros sinteticos do PAX Member (e os clientes fficticios criados por eles). DEV.
DELETE FROM pax_member_outbox WHERE pedido_id IN (SELECT id FROM pax_member_pedidos WHERE sintetico);
DELETE FROM pax_member_decisoes WHERE client_id IN (SELECT id FROM clients WHERE name LIKE 'TESTE SINTETICO PAXMEMBER%');
DELETE FROM pax_member_formalizacoes WHERE sintetico;
DELETE FROM pax_member_vinculos WHERE sintetico;
DELETE FROM pax_member_eventos WHERE client_id IN (SELECT id FROM clients WHERE name LIKE 'TESTE SINTETICO PAXMEMBER%');
DELETE FROM pax_member_preferencias WHERE identidade_id IN (SELECT id FROM pax_member_identidades WHERE sintetico);
DELETE FROM pax_member_pedidos WHERE sintetico;
DELETE FROM pax_member_identidades WHERE sintetico;
DELETE FROM pax_member_candidatos WHERE sintetico OR client_id IN (SELECT id FROM clients WHERE name LIKE 'TESTE SINTETICO PAXMEMBER%');
DELETE FROM clients WHERE name LIKE 'TESTE SINTETICO PAXMEMBER%';
