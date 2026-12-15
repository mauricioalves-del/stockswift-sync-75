-- Notas pendentes (planilha Recebimento_SP.xlsx, enviada pela automação via API junto com as demais):
--  * aba "Recebimento": notas de entrada pendentes de recebimento/lançamento;
--  * aba "Faturamento Pendente": pedidos pendentes de integração/faturamento (por saldo ou outro motivo).
-- Cada envio é a foto atual da lista: o que veio fica ativo; o que estava ativo e não veio é marcado como resolvido
-- (resolvida_em), o que permite medir quanto tempo cada pendência ficou aberta.

create table if not exists public.notas_pendentes_recebimento (
  id bigserial primary key,
  lanc_interno text not null,
  nr_nf text not null,
  serie text not null default '',
  rsocial text,
  dt_emissao date,
  comentario text,
  local_lancamento text,
  status text,
  dias_em_aberto integer,
  primeiro_envio_em timestamptz not null default now(),
  ultimo_envio_em timestamptz not null default now(),
  resolvida_em timestamptz,
  unique (lanc_interno, nr_nf, serie)
);
create index if not exists notas_pend_receb_ativas on public.notas_pendentes_recebimento (resolvida_em) where resolvida_em is null;

create table if not exists public.faturamento_pendente (
  id bigserial primary key,
  id_pedido text not null,
  produto text not null,
  descricao text,
  cliente text,
  comentario text,
  loja text,
  motivo text,
  qtd numeric not null default 0,
  linhas integer not null default 1,
  primeiro_envio_em timestamptz not null default now(),
  ultimo_envio_em timestamptz not null default now(),
  resolvida_em timestamptz,
  unique (id_pedido, produto)
);
create index if not exists fat_pend_ativas on public.faturamento_pendente (resolvida_em) where resolvida_em is null;

create table if not exists public.notas_pendentes_envios (
  id bigserial primary key,
  recebido_em timestamptz not null default now(),
  tipo text not null,
  linhas integer not null,
  ativas integer not null,
  novas integer not null,
  resolvidas integer not null
);

alter table public.notas_pendentes_recebimento enable row level security;
alter table public.faturamento_pendente enable row level security;
alter table public.notas_pendentes_envios enable row level security;
drop policy if exists notas_pend_receb_ler on public.notas_pendentes_recebimento;
create policy notas_pend_receb_ler on public.notas_pendentes_recebimento for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists fat_pend_ler on public.faturamento_pendente;
create policy fat_pend_ler on public.faturamento_pendente for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists notas_pend_envios_ler on public.notas_pendentes_envios;
create policy notas_pend_envios_ler on public.notas_pendentes_envios for select to authenticated using ((select public.usuario_aprovado(auth.uid())));

-- Aplica um envio (chamada só pela rota da API, com a chave de serviço).
create or replace function public.notas_pendentes_aplicar(p_tipo text, p_linhas jsonb)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v_agora timestamptz := now(); n_lin int; n_novas int := 0; n_ativas int; n_resolv int;
begin
  if jsonb_typeof(p_linhas) <> 'array' then raise exception 'p_linhas deve ser um array'; end if;
  n_lin := jsonb_array_length(p_linhas);

  if p_tipo = 'recebimento' then
    with src as (
      select distinct on (btrim(coalesce(lanc_interno, '')), btrim(coalesce(nr_nf, '')), btrim(coalesce(serie, '')))
             btrim(coalesce(lanc_interno, '')) lanc_interno, btrim(coalesce(nr_nf, '')) nr_nf, btrim(coalesce(serie, '')) serie,
             nullif(btrim(rsocial), '') rsocial, nullif(dt_emissao, '')::date dt_emissao, nullif(btrim(comentario), '') comentario,
             nullif(btrim(regexp_replace(coalesce(comentario, ''), '^\s*Lan[cç]ar\s+em\s*:\s*', '', 'i')), '') local_lancamento,
             nullif(btrim(status), '') status, nullif(dias_em_aberto, '')::numeric::int dias_em_aberto
      from jsonb_to_recordset(p_linhas) as x(lanc_interno text, nr_nf text, serie text, rsocial text, dt_emissao text, comentario text, status text, dias_em_aberto text)
      where btrim(coalesce(nr_nf, '')) <> '' or btrim(coalesce(lanc_interno, '')) <> ''),
    up as (
      insert into notas_pendentes_recebimento as t (lanc_interno, nr_nf, serie, rsocial, dt_emissao, comentario, local_lancamento, status, dias_em_aberto, primeiro_envio_em, ultimo_envio_em, resolvida_em)
      select lanc_interno, nr_nf, serie, rsocial, dt_emissao, comentario, local_lancamento, status, dias_em_aberto, v_agora, v_agora, null from src
      on conflict (lanc_interno, nr_nf, serie) do update set
        rsocial = excluded.rsocial, dt_emissao = excluded.dt_emissao, comentario = excluded.comentario, local_lancamento = excluded.local_lancamento,
        status = excluded.status, dias_em_aberto = excluded.dias_em_aberto, ultimo_envio_em = v_agora,
        -- voltou para a lista depois de resolvida: reabre contando de novo
        primeiro_envio_em = case when t.resolvida_em is not null then v_agora else t.primeiro_envio_em end,
        resolvida_em = null
      returning (xmax = 0) as novo)
    select count(*) filter (where novo), count(*) into n_novas, n_ativas from up;
    update notas_pendentes_recebimento set resolvida_em = v_agora where resolvida_em is null and ultimo_envio_em < v_agora;
    get diagnostics n_resolv = row_count;

  elsif p_tipo = 'faturamento' then
    with src as (
      select btrim(coalesce(id_pedido, '')) id_pedido, btrim(coalesce(produto, '')) produto,
             max(nullif(btrim(descricao), '')) descricao, max(nullif(btrim(cliente), '')) cliente,
             max(nullif(regexp_replace(btrim(comentario), '\s+', ' ', 'g'), '')) comentario,
             sum(coalesce(nullif(qtd, '')::numeric, 0)) qtd, count(*)::int linhas
      from jsonb_to_recordset(p_linhas) as x(comentario text, descricao text, id_pedido text, cliente text, produto text, qtd text)
      where btrim(coalesce(id_pedido, '')) <> '' and btrim(coalesce(produto, '')) <> ''
      group by 1, 2),
    up as (
      insert into faturamento_pendente as t (id_pedido, produto, descricao, cliente, comentario, loja, motivo, qtd, linhas, primeiro_envio_em, ultimo_envio_em, resolvida_em)
      select id_pedido, produto, descricao, cliente, comentario,
             nullif(btrim(substring(comentario from '^\(([^)]*)\)')), ''),
             nullif(btrim(regexp_replace(coalesce(comentario, ''), '^\([^)]*\)\s*', '')), ''),
             qtd, linhas, v_agora, v_agora, null from src
      on conflict (id_pedido, produto) do update set
        descricao = excluded.descricao, cliente = excluded.cliente, comentario = excluded.comentario, loja = excluded.loja, motivo = excluded.motivo,
        qtd = excluded.qtd, linhas = excluded.linhas, ultimo_envio_em = v_agora,
        primeiro_envio_em = case when t.resolvida_em is not null then v_agora else t.primeiro_envio_em end,
        resolvida_em = null
      returning (xmax = 0) as novo)
    select count(*) filter (where novo), count(*) into n_novas, n_ativas from up;
    update faturamento_pendente set resolvida_em = v_agora where resolvida_em is null and ultimo_envio_em < v_agora;
    get diagnostics n_resolv = row_count;

  else
    raise exception 'tipo inválido: % (use recebimento ou faturamento)', p_tipo;
  end if;

  insert into notas_pendentes_envios (recebido_em, tipo, linhas, ativas, novas, resolvidas) values (v_agora, p_tipo, n_lin, n_ativas, n_novas, n_resolv);
  begin
    insert into auditoria (entidade, entidade_id, acao, dados_depois, observacao)
    values ('notas_pendentes', p_tipo, 'NOTAS_PENDENTES_IMPORTADAS', jsonb_build_object('tipo', p_tipo, 'linhas', n_lin, 'ativas', n_ativas, 'novas', n_novas, 'resolvidas', n_resolv), 'Envio automático via API');
  exception when others then null;  -- o log de auditoria nunca bloqueia o envio
  end;
  return jsonb_build_object('tipo', p_tipo, 'linhas', n_lin, 'ativas', n_ativas, 'novas', n_novas, 'resolvidas', n_resolv);
end $function$;

revoke all on function public.notas_pendentes_aplicar(text, jsonb) from public, anon, authenticated;
