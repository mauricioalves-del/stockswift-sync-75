-- Trend do Slack com o resultado do inventário: registro de cada envio e da aprovação/reprovação do ajuste.
-- A gravação é feita pelo servidor (funções do app com a chave de serviço); usuários só leem.

create sequence if not exists public.inv_slack_trends_numero_seq;

create table if not exists public.inv_slack_trends (
  id uuid primary key default gen_random_uuid(),
  numero integer not null default nextval('public.inv_slack_trends_numero_seq') unique,
  inventario_id uuid not null references public.inv_inventarios(id) on delete cascade,
  canal text not null,
  thread_ts text,
  aprovacao_ts text,
  link text,
  observacao text,
  resumo jsonb not null default '{}'::jsonb,
  responsaveis uuid[] not null default '{}',
  status text not null default 'PENDENTE' check (status in ('PENDENTE', 'APROVADO', 'REPROVADO')),
  decidido_por uuid,
  decidido_em timestamptz,
  comentario text,
  erro text,
  enviado_por uuid,
  created_at timestamptz not null default now()
);
alter sequence public.inv_slack_trends_numero_seq owned by public.inv_slack_trends.numero;
create index if not exists inv_slack_trends_inv on public.inv_slack_trends (inventario_id, created_at desc);

alter table public.inv_slack_trends enable row level security;
drop policy if exists inv_slack_trends_ler on public.inv_slack_trends;
create policy inv_slack_trends_ler on public.inv_slack_trends for select to authenticated
  using ((select public.usuario_aprovado(auth.uid())));
