-- Conferência de endereços do WMS: lista gerada pela tela (por rua, nível, área ou endereço) com o que o sistema
-- diz estar em cada endereço; o conferente marca se está no local, se não está, se está em outro endereço
-- ou se encontrou no local algo que não estava na lista. As correções voltam para o WMS pela gestão.

create table if not exists public.wms_conferencias (
  id uuid primary key default gen_random_uuid(),
  numero serial,
  almoxarifado text not null,
  titulo text,
  filtro jsonb not null default '{}'::jsonb,
  as_cegas boolean not null default false,
  status text not null default 'ABERTA' check (status in ('ABERTA', 'CONCLUIDA', 'CANCELADA')),
  observacao text,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  concluido_por uuid,
  concluido_em timestamptz
);
create index if not exists wms_conf_almox on public.wms_conferencias (almoxarifado, criado_em desc);

create table if not exists public.wms_conferencia_itens (
  id bigserial primary key,
  conferencia_id uuid not null references public.wms_conferencias(id) on delete cascade,
  endereco_id uuid not null references public.wms_enderecos(id),
  codigo_produto text,
  lote text not null default '',
  descricao text,
  unidade text,
  qtd_sistema numeric,
  listado boolean not null default true,          -- false = encontrado no local, fora da lista
  resultado text check (resultado in ('OK', 'AUSENTE', 'OUTRO_ENDERECO', 'NAO_LISTADO', 'VAZIO')),
  endereco_encontrado_id uuid references public.wms_enderecos(id),
  qtd_encontrada numeric check (qtd_encontrada is null or qtd_encontrada >= 0),
  observacao text,
  conferido_por uuid,
  conferido_em timestamptz,
  corrigido_por uuid,
  corrigido_em timestamptz
);
create index if not exists wms_conf_itens_conf on public.wms_conferencia_itens (conferencia_id, endereco_id);

alter table public.wms_conferencias enable row level security;
alter table public.wms_conferencia_itens enable row level security;

drop policy if exists wms_conf_ler on public.wms_conferencias;
create policy wms_conf_ler on public.wms_conferencias for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists wms_conf_criar on public.wms_conferencias;
create policy wms_conf_criar on public.wms_conferencias for insert to authenticated with check ((select public.usuario_aprovado(auth.uid())));
drop policy if exists wms_conf_editar on public.wms_conferencias;
create policy wms_conf_editar on public.wms_conferencias for update to authenticated using ((select public.usuario_aprovado(auth.uid())));

drop policy if exists wms_conf_itens_ler on public.wms_conferencia_itens;
create policy wms_conf_itens_ler on public.wms_conferencia_itens for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists wms_conf_itens_criar on public.wms_conferencia_itens;
create policy wms_conf_itens_criar on public.wms_conferencia_itens for insert to authenticated with check (
  (select public.usuario_aprovado(auth.uid()))
  and exists (select 1 from public.wms_conferencias c where c.id = conferencia_id and c.status = 'ABERTA'));
drop policy if exists wms_conf_itens_editar on public.wms_conferencia_itens;
create policy wms_conf_itens_editar on public.wms_conferencia_itens for update to authenticated using (
  (select public.usuario_aprovado(auth.uid()))
  and exists (select 1 from public.wms_conferencias c where c.id = conferencia_id and c.status in ('ABERTA', 'CONCLUIDA')));
drop policy if exists wms_conf_itens_excluir on public.wms_conferencia_itens;
create policy wms_conf_itens_excluir on public.wms_conferencia_itens for delete to authenticated using (
  (select public.usuario_aprovado(auth.uid())) and not listado
  and exists (select 1 from public.wms_conferencias c where c.id = conferencia_id and c.status = 'ABERTA'));
