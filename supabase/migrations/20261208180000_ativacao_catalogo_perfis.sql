-- Ativação · perfis P/M/G sobre o catálogo aprovado (portfólio vigente do Abastecimento).
-- A lista é a mesma para os três perfis: portfólio vigente + itens incluídos − itens removidos (ativ_catalogo_ajustes).
-- A quantidade de cada perfil é digitada na tela e gravada na hora (ativ_definir_quantidade).

create table if not exists public.ativ_catalogo_ajustes (
  chave text primary key,                 -- SKU sem zeros à esquerda
  id_produto text not null,               -- código nativo
  descricao text,
  unidade text,
  acao text not null check (acao in ('INCLUIDO','REMOVIDO')),
  por_nome text,
  em timestamptz not null default now()
);
alter table public.ativ_catalogo_ajustes enable row level security;
drop policy if exists ativ_catalogo_ajustes_ler on public.ativ_catalogo_ajustes;
create policy ativ_catalogo_ajustes_ler on public.ativ_catalogo_ajustes for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
grant select on public.ativ_catalogo_ajustes to authenticated;

alter table public.ativ_perfis_itens add column if not exists atualizado_em timestamptz;
alter table public.ativ_perfis_itens add column if not exists atualizado_por_nome text;

-- Inclui ou remove um SKU da lista dos perfis. Remover tira o item dos três perfis.
create or replace function public.ativ_catalogo_ajustar(p_sku text, p_acao text, p_descricao text default null, p_unidade text default null) returns void
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _sku text := trim(coalesce(p_sku, '')); _k text;
begin
  if not public.ativ_eh_gestor(_uid) then raise exception 'acesso negado: somente gestores alteram os perfis' using errcode = '42501'; end if;
  if p_acao not in ('INCLUIDO','REMOVIDO') then raise exception 'ação inválida'; end if;
  if _sku = '' then raise exception 'informe o SKU'; end if;
  _k := coalesce(nullif(ltrim(_sku, '0'), ''), '0');
  insert into public.ativ_catalogo_ajustes (chave, id_produto, descricao, unidade, acao, por_nome, em)
  values (_k, _sku, nullif(trim(p_descricao), ''), nullif(trim(p_unidade), ''), p_acao, public.ativ__nome(_uid), now())
  on conflict (chave) do update set id_produto = excluded.id_produto, descricao = coalesce(excluded.descricao, ativ_catalogo_ajustes.descricao),
    unidade = coalesce(excluded.unidade, ativ_catalogo_ajustes.unidade), acao = excluded.acao, por_nome = excluded.por_nome, em = now();
  if p_acao = 'REMOVIDO' then
    update public.ativ_perfis_itens set ativo = false, atualizado_em = now(), atualizado_por_nome = public.ativ__nome(_uid)
    where ativo and coalesce(nullif(ltrim(trim(id_produto), '0'), ''), '0') = _k;
  end if;
end $$;

-- Quantidade padrão de um SKU num perfil. Vazio ou zero tira o SKU do perfil.
create or replace function public.ativ_definir_quantidade(p_perfil text, p_sku text, p_qtd numeric, p_descricao text default null, p_unidade text default null) returns void
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _sku text := trim(coalesce(p_sku, '')); _k text; _nome text;
begin
  if not public.ativ_eh_gestor(_uid) then raise exception 'acesso negado: somente gestores alteram os perfis' using errcode = '42501'; end if;
  if p_perfil not in ('P','M','G') then raise exception 'perfil inválido'; end if;
  if _sku = '' then raise exception 'informe o SKU'; end if;
  if p_qtd is not null and p_qtd < 0 then raise exception 'quantidade não pode ser negativa'; end if;
  _k := coalesce(nullif(ltrim(_sku, '0'), ''), '0'); _nome := public.ativ__nome(_uid);
  perform pg_advisory_xact_lock(hashtext('ativ-perfil-' || p_perfil || _k));
  if coalesce(p_qtd, 0) = 0 then
    update public.ativ_perfis_itens set ativo = false, atualizado_em = now(), atualizado_por_nome = _nome
    where ativo and perfil = p_perfil and coalesce(nullif(ltrim(trim(id_produto), '0'), ''), '0') = _k;
    return;
  end if;
  update public.ativ_perfis_itens set quantidade = p_qtd, descricao = coalesce(nullif(trim(p_descricao), ''), descricao),
    unidade = coalesce(nullif(trim(p_unidade), ''), unidade), atualizado_em = now(), atualizado_por_nome = _nome
  where ativo and perfil = p_perfil and coalesce(nullif(ltrim(trim(id_produto), '0'), ''), '0') = _k;
  if not found then
    insert into public.ativ_perfis_itens (perfil, id_produto, descricao, unidade, quantidade, atualizado_em, atualizado_por_nome)
    values (p_perfil, _sku, nullif(trim(p_descricao), ''), nullif(trim(p_unidade), ''), p_qtd, now(), _nome);
  end if;
end $$;

revoke all on function public.ativ_catalogo_ajustar(text, text, text, text), public.ativ_definir_quantidade(text, text, numeric, text, text) from public, anon;
grant execute on function public.ativ_catalogo_ajustar(text, text, text, text), public.ativ_definir_quantidade(text, text, numeric, text, text) to authenticated;
