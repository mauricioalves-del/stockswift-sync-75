-- Cotação em lote · itens por entrega e rota própria na Grande SP.
-- 1) Cada lote tem um catálogo de itens (nome, valor da mercadoria, peso, volumes e medidas) em parametros.itens;
--    cada entrega aponta para o item e a quantidade, e a cotação usa as medidas e o valor daquele item.
-- 2) Entregas da Grande SP (CEP 01000-000 a 09999-999) podem ir por rota própria (carro próprio): ficam fora da
--    cotação automática, mas podem ser cotadas sob demanda como referência.
-- 3) Planejamento das rotas próprias por dia dentro de um período (início/fim), gravado em log_lote_rotas.

create table if not exists public.log_lote_rotas (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.log_lotes_cotacao(id) on delete cascade,
  ordem int not null,
  dia date,                                  -- null = não coube no período informado
  veiculo int not null default 1,
  paradas int not null default 0,
  km_total numeric,
  duracao_min int,                           -- direção + paradas (com folga de trânsito)
  saida text,
  retorno text,
  acima_jornada boolean not null default false,
  geometria jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists log_lote_rotas_lote on public.log_lote_rotas (lote_id, ordem);

alter table public.log_lote_itens
  add column if not exists item_id text,
  add column if not exists qtd numeric not null default 1,
  add column if not exists modo text not null default 'COTAR',
  add column if not exists rota_id uuid references public.log_lote_rotas(id) on delete set null,
  add column if not exists rota_seq int,
  add column if not exists rota_eta text,
  add column if not exists geo_erro text;

do $$ begin
  alter table public.log_lote_itens add constraint log_lote_itens_modo_chk check (modo in ('COTAR','ROTA_PROPRIA'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.log_lote_itens add constraint log_lote_itens_qtd_chk check (qtd > 0);
exception when duplicate_object then null; end $$;

alter table public.log_lote_rotas enable row level security;
drop policy if exists log_lote_rotas_gestao on public.log_lote_rotas;
create policy log_lote_rotas_gestao on public.log_lote_rotas for all to authenticated
  using (public.is_gestor(auth.uid())) with check (public.is_gestor(auth.uid()));
grant select, insert, update, delete on public.log_lote_rotas to authenticated;
