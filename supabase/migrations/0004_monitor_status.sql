-- TWM DataLink - Supabase - migração 0004
-- Monitor do Supabase: uma função SÓ DE LEITURA que conta o tamanho do banco, das tabelas e dos arquivos.
-- Quem chama: o script "Monitor Supabase" (chave secreta). O app e a chave pública NÃO conseguem chamar.
-- Pode rodar de novo sem problema (substitui a versão anterior).

create or replace function public.twm_status()
returns json
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select json_build_object(
    'db_bytes',        pg_database_size(current_database()),
    'somente_leitura', current_setting('default_transaction_read_only'),
    'arquivos_bytes',  (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o),
    'tabelas', (
      select coalesce(json_agg(t order by t.bytes desc), '[]'::json)
      from (
        select s.relname as nome, s.n_live_tup as linhas, pg_total_relation_size(s.relid) as bytes
        from pg_stat_user_tables s
        where s.schemaname = 'public'
      ) t
    ),
    'agora', now()
  );
$$;

revoke all on function public.twm_status() from public;
revoke all on function public.twm_status() from anon, authenticated;
grant execute on function public.twm_status() to service_role;
