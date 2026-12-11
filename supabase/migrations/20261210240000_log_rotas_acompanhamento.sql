-- Acompanhamento das rotas próprias em tempo real: link do motorista (token), última posição do carro, início/fim da
-- rota, situação de cada entrega (entregue / não entregue) e o histórico de posições (trilha no mapa).
alter table public.log_lote_rotas add column if not exists token_motorista text;
create unique index if not exists log_lote_rotas_token_motorista on public.log_lote_rotas (token_motorista) where token_motorista is not null;
alter table public.log_lote_rotas add column if not exists pos_lat numeric;
alter table public.log_lote_rotas add column if not exists pos_lng numeric;
alter table public.log_lote_rotas add column if not exists pos_precisao numeric;
alter table public.log_lote_rotas add column if not exists pos_em timestamptz;
alter table public.log_lote_rotas add column if not exists iniciada_em timestamptz;
alter table public.log_lote_rotas add column if not exists concluida_em timestamptz;

alter table public.log_lote_itens add column if not exists entrega_status text;     -- ENTREGUE | NAO_ENTREGUE (null = pendente)
alter table public.log_lote_itens add column if not exists entrega_em timestamptz;
alter table public.log_lote_itens add column if not exists entrega_recebedor text;
alter table public.log_lote_itens add column if not exists entrega_obs text;
alter table public.log_lote_itens add column if not exists entrega_lat numeric;
alter table public.log_lote_itens add column if not exists entrega_lng numeric;

create table if not exists public.log_rota_posicoes (
  id bigserial primary key,
  rota_id uuid not null references public.log_lote_rotas(id) on delete cascade,
  lat numeric not null,
  lng numeric not null,
  precisao numeric,
  em timestamptz not null default now()
);
create index if not exists log_rota_posicoes_rota_em on public.log_rota_posicoes (rota_id, em desc);
alter table public.log_rota_posicoes enable row level security;
drop policy if exists log_rota_posicoes_gestao on public.log_rota_posicoes;
create policy log_rota_posicoes_gestao on public.log_rota_posicoes for select to authenticated using (public.is_gestor(auth.uid()));
grant select on public.log_rota_posicoes to authenticated;
