-- Formalização do ajuste do inventário pela Trend do Slack, no mesmo modelo das assinaturas dos fechamentos:
-- cada responsável (Diretor de Operações, Coordenador Financeiro, Responsável pelo Departamento do almoxarifado)
-- e cada pessoa adicionada ao fluxo aprova ou reprova; o ajuste fica aprovado quando todos aprovam
-- e reprovado na primeira reprovação.

create table if not exists public.inv_slack_trend_assinaturas (
  id bigserial primary key,
  trend_id uuid not null references public.inv_slack_trends(id) on delete cascade,
  user_id uuid not null,
  papel text not null check (papel in ('Diretor_Operacoes', 'Coordenador_Financeiro', 'Responsavel_Departamento', 'Adicional')),
  origem text,
  decisao text check (decisao in ('APROVADO', 'REPROVADO')),
  comentario text,
  decidido_em timestamptz,
  adicionado_por uuid,
  created_at timestamptz not null default now(),
  unique (trend_id, user_id, papel)
);
create index if not exists inv_trend_ass_trend on public.inv_slack_trend_assinaturas (trend_id);
alter table public.inv_slack_trend_assinaturas enable row level security;
drop policy if exists inv_trend_ass_ler on public.inv_slack_trend_assinaturas;
create policy inv_trend_ass_ler on public.inv_slack_trend_assinaturas for select to authenticated
  using ((select public.usuario_aprovado(auth.uid())));

-- código do almoxarifado no cadastro de responsáveis (Atlas) a partir do código do inventário
create or replace function public.inv_almox_atlas(p_alm text) returns text language sql immutable as $$
  select case p_alm
    when 'Alm_SP_Processo' then 'Almox_SP_Processo' when 'Alm_SP_Loja' then 'Almox_SP_Loja'
    when 'Alm_SP_Fabrica' then 'Almox_SP_Fabrica' when 'Alm_PDV_Ativacao' then 'Almox_SP_Ativacao'
    when 'Alm_SP_Qualidade' then 'Almox_SP_Qualidade' when 'Alm_Degustacao' then 'Almox_SP_Degustacao'
    when 'Alm_Para' then 'Almox_PA_Para' when 'Alm_Paulista' then 'Almox_SP_PatioPaulista'
    when 'Alm_Box' then 'Almox_Box' when 'Alm_Box2' then 'Almox_Box_2'
    else regexp_replace(coalesce(p_alm, ''), '^Alm_', 'Almox_') end
$$;

-- responsáveis pela formalização de um inventário, com a mesma regra das assinaturas dos fechamentos:
-- responsável do almoxarifado → responsável de todos os almoxarifados → usuários com o perfil do papel
create or replace function public.inv_responsaveis_formalizacao(p_inv uuid)
returns table(papel text, papel_nome text, user_id uuid, nome text, email text, origem text)
language plpgsql stable security definer set search_path = public as $$
declare v_alm text; v_atlas text;
begin
  if not public.is_gestor(auth.uid()) then raise exception 'Acesso restrito à gestão'; end if;
  select i.almoxarifado, coalesce(f.almoxarifado, public.inv_almox_atlas(i.almoxarifado))
    into v_alm, v_atlas
    from public.inv_inventarios i left join public.atlas_fechamentos_inventario f on f.id = i.fechamento_id
   where i.id = p_inv;
  if not found then raise exception 'Inventário não encontrado'; end if;
  return query
  with papeis(pap, pnome, perfil, ordem) as (
    values ('Diretor_Operacoes', 'Diretor de Operações', 'DIRETOR_OPERACOES', 1),
           ('Coordenador_Financeiro', 'Coordenador Financeiro', 'COORDENADOR_FINANCEIRO', 2),
           ('Responsavel_Departamento', 'Responsável pelo Departamento', null, 3)
  ),
  esp as (
    select p.pap, r.user_id uid, 'Almoxarifado'::text org from papeis p
    join public.atlas_responsaveis_assinatura r on r.ativo and r.papel = p.pap and r.almoxarifado in (v_atlas, v_alm)
  ),
  glob as (
    select p.pap, r.user_id, 'Todos os almoxarifados'::text from papeis p
    join public.atlas_responsaveis_assinatura r on r.ativo and r.papel = p.pap and r.almoxarifado is null
    where not exists (select 1 from esp where esp.pap = p.pap)
  ),
  perf as (
    select p.pap, ur.user_id, 'Perfil do usuário'::text from papeis p
    join public.user_roles ur on p.perfil is not null and ur.role::text = p.perfil
    where not exists (select 1 from esp where esp.pap = p.pap) and not exists (select 1 from glob where glob.pap = p.pap)
  ),
  resp as (select * from esp union select * from glob union select * from perf)
  select p.pap, p.pnome, r.uid, pr.nome, pr.email, r.org
  from papeis p
  left join resp r on r.pap = p.pap
  left join public.profiles pr on pr.id = r.uid
  order by p.ordem, pr.nome;
end $$;

grant execute on function public.inv_responsaveis_formalizacao(uuid) to authenticated;
