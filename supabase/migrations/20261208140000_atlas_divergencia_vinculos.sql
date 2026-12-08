-- Ocorrências vinculadas a uma divergência do Atlas (contagem de loja/missão ou divergência de outro almoxarifado)
-- que explicam a diferença por falta de transferência. Idempotente: já aplicada em produção pelo SQL editor.
create table if not exists public.atlas_divergencia_vinculos (
  id bigserial primary key,
  divergencia_id bigint not null references public.atlas_divergencias(id) on delete cascade,
  tipo text not null check (tipo in ('missao','divergencia','inventario')),
  ref_id text not null,
  local text,
  quantidade numeric,
  descricao text,
  hipotese text not null default 'Transferencia_Pendente',
  vinculado_por uuid default auth.uid(),
  vinculado_por_nome text,
  vinculado_em timestamptz not null default now(),
  unique (divergencia_id, tipo, ref_id)
);
alter table public.atlas_divergencia_vinculos enable row level security;
drop policy if exists div_vinc_ler on public.atlas_divergencia_vinculos;
drop policy if exists div_vinc_vincular on public.atlas_divergencia_vinculos;
drop policy if exists div_vinc_desvincular on public.atlas_divergencia_vinculos;
create policy div_vinc_ler on public.atlas_divergencia_vinculos for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
create policy div_vinc_vincular on public.atlas_divergencia_vinculos for insert to authenticated with check ((select public.usuario_aprovado(auth.uid())));
create policy div_vinc_desvincular on public.atlas_divergencia_vinculos for delete to authenticated using ((select public.usuario_aprovado(auth.uid())));
create index if not exists atlas_divergencia_vinculos_ref on public.atlas_divergencia_vinculos (tipo, ref_id);
grant select, insert, delete on public.atlas_divergencia_vinculos to authenticated;
grant usage, select on sequence public.atlas_divergencia_vinculos_id_seq to authenticated;
