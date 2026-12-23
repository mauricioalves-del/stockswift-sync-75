-- Controle Shelf Varejo: parceria de varejo que só aceita produto acabado com shelf (dias até a validade) acima do mínimo.
-- Demanda prevista do parceiro por SKU (volume mensal) + parâmetros do controle (shelf mínimo e dias de cobertura).

create table if not exists public.shelf_varejo_demanda (
  id_produto text primary key,
  descricao text,
  volume_mes numeric not null default 0 check (volume_mes >= 0),
  observacao text,
  atualizado_por uuid default auth.uid(),
  atualizado_por_nome text,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.shelf_varejo_config (
  chave text primary key,
  valor text,
  atualizado_em timestamptz not null default now()
);

insert into public.shelf_varejo_config (chave, valor) values
  ('shelf_min_dias', '150'),
  ('dias_min', '15'),
  ('dias_ideal', '30'),
  ('dias_max', '45'),
  ('dias_seguranca', '0')
on conflict (chave) do nothing;

alter table public.shelf_varejo_demanda enable row level security;
alter table public.shelf_varejo_config enable row level security;

drop policy if exists shelf_varejo_demanda_ler on public.shelf_varejo_demanda;
create policy shelf_varejo_demanda_ler on public.shelf_varejo_demanda for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists shelf_varejo_demanda_inserir on public.shelf_varejo_demanda;
create policy shelf_varejo_demanda_inserir on public.shelf_varejo_demanda for insert to authenticated with check ((select public.is_gestor(auth.uid())));
drop policy if exists shelf_varejo_demanda_editar on public.shelf_varejo_demanda;
create policy shelf_varejo_demanda_editar on public.shelf_varejo_demanda for update to authenticated using ((select public.is_gestor(auth.uid()))) with check ((select public.is_gestor(auth.uid())));
drop policy if exists shelf_varejo_demanda_excluir on public.shelf_varejo_demanda;
create policy shelf_varejo_demanda_excluir on public.shelf_varejo_demanda for delete to authenticated using ((select public.is_gestor(auth.uid())));

drop policy if exists shelf_varejo_config_ler on public.shelf_varejo_config;
create policy shelf_varejo_config_ler on public.shelf_varejo_config for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists shelf_varejo_config_inserir on public.shelf_varejo_config;
create policy shelf_varejo_config_inserir on public.shelf_varejo_config for insert to authenticated with check ((select public.is_gestor(auth.uid())));
drop policy if exists shelf_varejo_config_editar on public.shelf_varejo_config;
create policy shelf_varejo_config_editar on public.shelf_varejo_config for update to authenticated using ((select public.is_gestor(auth.uid()))) with check ((select public.is_gestor(auth.uid())));

grant select, insert, update, delete on public.shelf_varejo_demanda to authenticated;
grant select, insert, update on public.shelf_varejo_config to authenticated;
