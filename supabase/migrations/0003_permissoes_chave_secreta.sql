-- TWM DataLink - Supabase - migração 0003
-- Permissões da chave secreta (usada só pelo Apps Script) nas tabelas do DataLink.
-- Neste projeto, tabela criada por SQL não dá permissão automática ao service_role.
grant usage on schema public to service_role;
grant select, insert, update on public.checklists to service_role;
grant select, insert on public.manutencao_eventos to service_role;
grant select, insert on public.pendencia_eventos to service_role;
grant select, insert on public.correcoes to service_role;
grant usage, select on all sequences in schema public to service_role;
