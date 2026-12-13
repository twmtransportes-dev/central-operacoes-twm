-- TWM DataLink - Supabase - migração 0001
-- Tabelas de escrita "somente inserir" para o app (chave publishable/anon).
-- O app NÃO consegue ler, alterar nem apagar nada. Leitura só pelo painel/ferramentas internas.
-- Pode rodar mais de uma vez sem problema (idempotente).

-- 1) Checklists (um registro por checklist; id vem do app e evita duplicar)
create table if not exists public.checklists (
  id         text primary key,
  criado_em  timestamptz not null default now(),
  veiculo    text,
  placa      text,
  motorista  text,
  km_atual   text,
  data_hora  text,
  payload    jsonb not null,
  constraint checklists_tam check (pg_column_size(payload) < 200000),
  constraint checklists_id_tam check (char_length(id) <= 80)
);

-- 2) Manutenção: histórico de eventos da O.S. (cada gravação = uma linha; o estado atual é o último evento)
create table if not exists public.manutencao_eventos (
  id         bigint generated always as identity primary key,
  criado_em  timestamptz not null default now(),
  os_id      text not null,
  tipo       text not null,           -- salvar | apagar
  frota      text,
  status     text,
  payload    jsonb not null default '{}'::jsonb,
  constraint manut_tam check (pg_column_size(payload) < 200000),
  constraint manut_os_tam check (char_length(os_id) <= 80),
  constraint manut_tipo check (tipo in ('salvar','apagar','teste'))
);
create index if not exists manutencao_eventos_os_idx on public.manutencao_eventos (os_id, id desc);

-- 3) Pendências: histórico de eventos
create table if not exists public.pendencia_eventos (
  id         bigint generated always as identity primary key,
  criado_em  timestamptz not null default now(),
  pend_id    text not null,
  tipo       text not null,           -- salvar | resolver | apagar
  payload    jsonb not null default '{}'::jsonb,
  constraint pend_tam check (pg_column_size(payload) < 100000),
  constraint pend_id_tam check (char_length(pend_id) <= 80),
  constraint pend_tipo check (tipo in ('salvar','resolver','apagar'))
);
create index if not exists pendencia_eventos_idx on public.pendencia_eventos (pend_id, id desc);

-- 4) Segurança: RLS ligado + app só pode INSERIR
alter table public.checklists         enable row level security;
alter table public.manutencao_eventos enable row level security;
alter table public.pendencia_eventos  enable row level security;

revoke all on public.checklists, public.manutencao_eventos, public.pendencia_eventos from anon, authenticated;
grant insert on public.checklists, public.manutencao_eventos, public.pendencia_eventos to anon;
grant usage on sequence public.manutencao_eventos_id_seq, public.pendencia_eventos_id_seq to anon;

drop policy if exists "app insere checklists" on public.checklists;
create policy "app insere checklists" on public.checklists
  for insert to anon with check (true);

drop policy if exists "app insere manutencao" on public.manutencao_eventos;
create policy "app insere manutencao" on public.manutencao_eventos
  for insert to anon with check (true);

drop policy if exists "app insere pendencias" on public.pendencia_eventos;
create policy "app insere pendencias" on public.pendencia_eventos
  for insert to anon with check (true);
