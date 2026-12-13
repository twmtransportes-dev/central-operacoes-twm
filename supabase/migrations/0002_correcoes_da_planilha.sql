-- TWM DataLink - Supabase - migração 0002
-- Correções feitas na planilha (ou na Config do Check List) seguem para o banco.
-- Quem grava aqui é SÓ o Apps Script, com a chave secreta guardada nas Propriedades do script.
-- O app continua só inserindo (nada muda para a chave publishable).
-- Pode rodar mais de uma vez sem problema.

-- 1) Checklist: guarda a versão corrigida da linha da planilha e quando foi corrigida
alter table public.checklists add column if not exists planilha     jsonb;
alter table public.checklists add column if not exists corrigido_em timestamptz;

-- 2) Registro de cada correção: o quê, de quanto para quanto, quem e quando
create table if not exists public.correcoes (
  id           bigint generated always as identity primary key,
  criado_em    timestamptz not null default now(),
  origem       text not null,          -- planilha | app_config
  tabela       text not null,          -- CHECK LIST | ORDENS_SERVICO
  registro_id  text not null,          -- ID do checklist ou da O.S.
  coluna       text,
  antes        text,
  depois       text,
  por          text,
  linha        integer,
  constraint corr_tam check (char_length(coalesce(antes,'')) <= 5000 and char_length(coalesce(depois,'')) <= 5000)
);
create index if not exists correcoes_reg_idx on public.correcoes (registro_id, id desc);

-- 3) Segurança: RLS ligado e NENHUMA permissão para o app (só a chave secreta do Apps Script grava/lê)
alter table public.correcoes enable row level security;
revoke all on public.correcoes from anon, authenticated;
