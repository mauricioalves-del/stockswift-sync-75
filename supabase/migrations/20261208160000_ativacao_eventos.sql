-- Pilar Ativação: abastecimento de eventos de ativação nos almoxarifados rotativos (Alm_PDV_Ativacao = Ativação PDV,
-- Alm_PDV_Movel_Nacoes = Ativação 2). O pedido nasce do perfil do evento (P, M ou G) menos o saldo do almox rotativo,
-- aceita itens manuais, passa pela aprovação comercial (como no Abastecimento), gera a requisição de separação,
-- e fecha com a conferência do recebimento (contra a lista separada) e o checklist pós-evento (saldo restante).
-- SLA de entrega: 3 dias a partir do pedido. Escrita só pelas funções abaixo; leitura para usuários aprovados.

-- ---------- tabelas ----------
create table if not exists public.ativ_perfis_importacoes (
  id uuid primary key default gen_random_uuid(),
  arquivo text,
  perfis text[] not null default '{}',
  linhas int not null default 0,
  importado_por uuid default auth.uid(),
  importado_por_nome text,
  importado_em timestamptz not null default now()
);

create table if not exists public.ativ_perfis_itens (
  id uuid primary key default gen_random_uuid(),
  perfil text not null check (perfil in ('P','M','G')),
  id_produto text not null,
  descricao text,
  unidade text,
  quantidade numeric not null check (quantidade > 0),
  ativo boolean not null default true,
  importacao_id uuid references public.ativ_perfis_importacoes(id),
  criado_em timestamptz not null default now()
);
create unique index if not exists ativ_perfis_itens_ativo on public.ativ_perfis_itens (perfil, id_produto) where ativo;

create table if not exists public.ativ_eventos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  nome text not null,
  cliente text,
  local text,
  data_inicio date not null,
  data_fim date not null,
  perfil text not null check (perfil in ('P','M','G')),
  almoxarifado text not null check (almoxarifado in ('Alm_PDV_Ativacao','Alm_PDV_Movel_Nacoes')),
  responsavel text,
  observacao text,
  status text not null default 'PLANEJADO' check (status in ('PLANEJADO','ABASTECIMENTO','RECEBIDO','ENCERRADO','CANCELADO')),
  cancelado_motivo text,
  criado_por uuid default auth.uid(),
  criado_por_nome text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (data_fim >= data_inicio)
);

create table if not exists public.ativ_pedidos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  evento_id uuid not null references public.ativ_eventos(id) on delete cascade,
  status text not null default 'ABERTO' check (status in ('ABERTO','AGUARD_COMERCIAL','APROVADO','EM_SEPARACAO','SEPARADO','ENVIADO','RECEBIDO','CANCELADO')),
  prazo_entrega date not null,
  observacao text,
  obs_comercial text,
  requisicao_id uuid references public.requisicoes(id),
  requisicao_numero text,
  enviado_aprovacao_em timestamptz,
  aprovado_por uuid,
  aprovado_por_nome text,
  aprovado_em timestamptz,
  enviado_por_nome text,
  enviado_em timestamptz,
  recebido_em timestamptz,
  cancelado_motivo text,
  criado_por uuid default auth.uid(),
  criado_por_nome text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists ativ_pedidos_um_ativo on public.ativ_pedidos (evento_id) where status <> 'CANCELADO';

create table if not exists public.ativ_pedido_itens (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.ativ_pedidos(id) on delete cascade,
  id_produto text not null,
  descricao text,
  unidade text,
  origem text not null default 'PERFIL' check (origem in ('PERFIL','MANUAL')),
  qtd_padrao numeric not null default 0,
  saldo_almox numeric not null default 0,
  qtd_pedida numeric not null check (qtd_pedida >= 0),
  observacao text,
  unique (pedido_id, id_produto)
);

create table if not exists public.ativ_conferencias (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.ativ_eventos(id) on delete cascade,
  pedido_id uuid references public.ativ_pedidos(id),
  tipo text not null check (tipo in ('RECEBIMENTO','POS_EVENTO')),
  conferente_id uuid default auth.uid(),
  conferente_nome text,
  conferido_em timestamptz not null default now(),
  observacao text,
  itens_conferidos int not null default 0,
  divergentes int not null default 0,
  unique (evento_id, tipo)
);

create table if not exists public.ativ_conferencia_itens (
  id uuid primary key default gen_random_uuid(),
  conferencia_id uuid not null references public.ativ_conferencias(id) on delete cascade,
  id_produto text not null,
  descricao text,
  qtd_referencia numeric not null default 0,
  qtd_contada numeric not null check (qtd_contada >= 0),
  observacao text,
  unique (conferencia_id, id_produto)
);

do $$ declare t text; begin
  foreach t in array array['ativ_perfis_importacoes','ativ_perfis_itens','ativ_eventos','ativ_pedidos','ativ_pedido_itens','ativ_conferencias','ativ_conferencia_itens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_aprovado(auth.uid())))', t || '_ler', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------- permissões ----------
create or replace function public.ativ_eh_gestor(_uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select _uid is not null and coalesce(public.has_role(_uid,'ADMINISTRADOR') or public.has_role(_uid,'GERENTE')
    or public.has_role(_uid,'COORDENADOR_CONTROLE') or public.has_role(_uid,'DIRETOR_OPERACOES'), false)
$$;
create or replace function public.ativ_eh_comercial(_uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select _uid is not null and coalesce(public.abast_eh_signatario(_uid,'GERENTE_COMERCIAL') or public.has_role(_uid,'ADMINISTRADOR'), false)
$$;
create or replace function public.ativ_pode_operar(_uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select _uid is not null and coalesce(public.usuario_aprovado(_uid), false)
    and not coalesce(public.has_role(_uid,'CONSULTA'), false) and not coalesce(public.has_role(_uid,'AUDITOR'), false)
$$;
create or replace function public.ativ_meus_papeis() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('gestor', public.ativ_eh_gestor(auth.uid()), 'comercial', public.ativ_eh_comercial(auth.uid()), 'operar', public.ativ_pode_operar(auth.uid()))
$$;
create or replace function public.ativ__nome(_uid uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(p.nome,''), u.email, 'Stock Savvy') from auth.users u left join public.profiles p on p.id = u.id where u.id = _uid
$$;
-- Saldo do SKU no almoxarifado (código comparado sem zeros à esquerda, como no estoque nativo).
create or replace function public.ativ__saldo(_alm text, _sku text) returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(quantidade), 0) from public.estoque_sistemico
  where origem = _alm and ltrim(trim(id_produto), '0') = ltrim(trim(_sku), '0')
$$;

-- ---------- perfis P/M/G (importação substitui os perfis presentes no arquivo) ----------
create or replace function public.ativ_importar_perfis(p_arquivo text, p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _imp uuid; _perfis text[]; _n int;
begin
  if not public.ativ_eh_gestor(_uid) then raise exception 'acesso negado: somente gestores importam perfis' using errcode = '42501'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'planilha sem itens'; end if;
  if exists (select 1 from jsonb_array_elements(p_itens) x where coalesce(x->>'perfil','') not in ('P','M','G')
             or nullif(trim(x->>'id_produto'),'') is null or coalesce((x->>'quantidade')::numeric, 0) <= 0) then
    raise exception 'linha inválida: perfil deve ser P, M ou G, SKU obrigatório e quantidade maior que zero';
  end if;
  if exists (select 1 from jsonb_array_elements(p_itens) x group by x->>'perfil', ltrim(trim(x->>'id_produto'),'0') having count(*) > 1) then
    raise exception 'SKU repetido no mesmo perfil';
  end if;
  select array_agg(distinct x->>'perfil' order by x->>'perfil') into _perfis from jsonb_array_elements(p_itens) x;
  _n := jsonb_array_length(p_itens);
  insert into public.ativ_perfis_importacoes (arquivo, perfis, linhas, importado_por_nome) values (p_arquivo, _perfis, _n, public.ativ__nome(_uid)) returning id into _imp;
  update public.ativ_perfis_itens set ativo = false where ativo and perfil = any(_perfis);
  insert into public.ativ_perfis_itens (perfil, id_produto, descricao, unidade, quantidade, importacao_id)
    select x->>'perfil', trim(x->>'id_produto'), nullif(trim(x->>'descricao'),''), nullif(trim(x->>'unidade'),''), (x->>'quantidade')::numeric, _imp
    from jsonb_array_elements(p_itens) x;
  return jsonb_build_object('importacao', _imp, 'perfis', _perfis, 'linhas', _n);
end $$;

-- ---------- eventos ----------
create or replace function public.ativ_salvar_evento(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _id uuid := nullif(p->>'id','')::uuid; e public.ativ_eventos%rowtype; _ped text;
begin
  if not public.ativ_eh_gestor(_uid) then raise exception 'acesso negado: somente gestores cadastram eventos' using errcode = '42501'; end if;
  if nullif(trim(p->>'nome'),'') is null then raise exception 'informe o nome do evento'; end if;
  if (p->>'data_inicio') is null or (p->>'data_fim') is null then raise exception 'informe as datas do evento'; end if;
  if _id is null then
    insert into public.ativ_eventos (nome, cliente, local, data_inicio, data_fim, perfil, almoxarifado, responsavel, observacao, criado_por_nome)
    values (trim(p->>'nome'), nullif(trim(p->>'cliente'),''), nullif(trim(p->>'local'),''), (p->>'data_inicio')::date, (p->>'data_fim')::date,
            p->>'perfil', p->>'almoxarifado', nullif(trim(p->>'responsavel'),''), nullif(trim(p->>'observacao'),''), public.ativ__nome(_uid))
    returning id into _id;
    return _id;
  end if;
  select * into e from public.ativ_eventos where id = _id for update;
  if not found then raise exception 'evento não encontrado'; end if;
  if e.status in ('ENCERRADO','CANCELADO') then raise exception 'evento % não pode ser alterado', lower(e.status); end if;
  select status into _ped from public.ativ_pedidos where evento_id = _id and status <> 'CANCELADO';
  if _ped is not null and _ped <> 'ABERTO' and (p->>'perfil' is distinct from e.perfil or p->>'almoxarifado' is distinct from e.almoxarifado) then
    raise exception 'perfil e almoxarifado só mudam enquanto o pedido está aberto';
  end if;
  update public.ativ_eventos set nome = trim(p->>'nome'), cliente = nullif(trim(p->>'cliente'),''), local = nullif(trim(p->>'local'),''),
    data_inicio = (p->>'data_inicio')::date, data_fim = (p->>'data_fim')::date, perfil = p->>'perfil', almoxarifado = p->>'almoxarifado',
    responsavel = nullif(trim(p->>'responsavel'),''), observacao = nullif(trim(p->>'observacao'),''), atualizado_em = now()
  where id = _id;
  return _id;
end $$;

create or replace function public.ativ_cancelar_evento(p_evento uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _p record;
begin
  if not public.ativ_eh_gestor(_uid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if nullif(trim(p_motivo),'') is null then raise exception 'informe o motivo do cancelamento'; end if;
  select * into _p from public.ativ_pedidos where evento_id = p_evento and status <> 'CANCELADO';
  if found then perform public.ativ_cancelar_pedido(_p.id, p_motivo); end if;
  update public.ativ_eventos set status = 'CANCELADO', cancelado_motivo = trim(p_motivo), atualizado_em = now() where id = p_evento and status not in ('ENCERRADO','CANCELADO');
  if not found then raise exception 'evento já encerrado ou cancelado'; end if;
end $$;

-- ---------- pedido ----------
create or replace function public.ativ_criar_pedido(p_evento uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); e public.ativ_eventos%rowtype; _id uuid; _hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.ativ_eh_gestor(_uid) then raise exception 'acesso negado: somente gestores criam pedidos' using errcode = '42501'; end if;
  select * into e from public.ativ_eventos where id = p_evento for update;
  if not found then raise exception 'evento não encontrado'; end if;
  if e.status in ('ENCERRADO','CANCELADO') then raise exception 'evento % não recebe pedido', lower(e.status); end if;
  if exists (select 1 from public.ativ_pedidos where evento_id = p_evento and status <> 'CANCELADO') then raise exception 'o evento já tem um pedido em andamento'; end if;
  insert into public.ativ_pedidos (evento_id, prazo_entrega, criado_por_nome) values (p_evento, _hoje + 3, public.ativ__nome(_uid)) returning id into _id;
  insert into public.ativ_pedido_itens (pedido_id, id_produto, descricao, unidade, origem, qtd_padrao, saldo_almox, qtd_pedida)
    select _id, i.id_produto, i.descricao, i.unidade, 'PERFIL', i.quantidade, s.saldo, greatest(i.quantidade - greatest(s.saldo, 0), 0)
    from public.ativ_perfis_itens i cross join lateral (select public.ativ__saldo(e.almoxarifado, i.id_produto) as saldo) s
    where i.ativo and i.perfil = e.perfil;
  update public.ativ_eventos set status = 'ABASTECIMENTO', atualizado_em = now() where id = p_evento;
  return _id;
end $$;

-- Lista completa de itens do pedido aberto: atualiza, inclui (manual) e remove o que não veio.
create or replace function public.ativ_salvar_itens(p_pedido uuid, p_itens jsonb, p_obs text default null) returns void
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); p public.ativ_pedidos%rowtype; _alm text; x jsonb;
begin
  if not public.ativ_eh_gestor(_uid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  select * into p from public.ativ_pedidos where id = p_pedido for update;
  if not found then raise exception 'pedido não encontrado'; end if;
  if p.status <> 'ABERTO' then raise exception 'só o pedido aberto pode ser editado'; end if;
  select almoxarifado into _alm from public.ativ_eventos where id = p.evento_id;
  if exists (select 1 from jsonb_array_elements(coalesce(p_itens,'[]'::jsonb)) y where nullif(trim(y->>'id_produto'),'') is null or coalesce((y->>'qtd_pedida')::numeric, -1) < 0) then
    raise exception 'item sem SKU ou com quantidade inválida';
  end if;
  delete from public.ativ_pedido_itens where pedido_id = p_pedido
    and id_produto not in (select trim(y->>'id_produto') from jsonb_array_elements(coalesce(p_itens,'[]'::jsonb)) y);
  for x in select * from jsonb_array_elements(coalesce(p_itens,'[]'::jsonb)) loop
    insert into public.ativ_pedido_itens (pedido_id, id_produto, descricao, unidade, origem, qtd_padrao, saldo_almox, qtd_pedida, observacao)
    values (p_pedido, trim(x->>'id_produto'), nullif(trim(x->>'descricao'),''), nullif(trim(x->>'unidade'),''), 'MANUAL', 0,
            public.ativ__saldo(_alm, x->>'id_produto'), (x->>'qtd_pedida')::numeric, nullif(trim(x->>'observacao'),''))
    on conflict (pedido_id, id_produto) do update set qtd_pedida = excluded.qtd_pedida, observacao = excluded.observacao,
      descricao = coalesce(excluded.descricao, ativ_pedido_itens.descricao);
  end loop;
  update public.ativ_pedidos set observacao = coalesce(nullif(trim(p_obs),''), observacao), atualizado_em = now() where id = p_pedido;
end $$;

create or replace function public.ativ_enviar_aprovacao(p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.ativ_eh_gestor(auth.uid()) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if not exists (select 1 from public.ativ_pedido_itens where pedido_id = p_pedido and qtd_pedida > 0) then raise exception 'o pedido não tem itens a enviar'; end if;
  update public.ativ_pedidos set status = 'AGUARD_COMERCIAL', enviado_aprovacao_em = now(), obs_comercial = null, atualizado_em = now()
  where id = p_pedido and status = 'ABERTO';
  if not found then raise exception 'só o pedido aberto vai para aprovação'; end if;
end $$;

-- Aprovação comercial (mesma regra do Abastecimento): aprovado gera a requisição de separação; reprovado volta aberto.
create or replace function public.ativ_aprovar(p_pedido uuid, p_aprovado boolean, p_obs text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); p public.ativ_pedidos%rowtype; e public.ativ_eventos%rowtype; _forn text; _req uuid; _num text; _tot numeric;
begin
  if not public.ativ_eh_comercial(_uid) then raise exception 'acesso negado: somente o gerente comercial' using errcode = '42501'; end if;
  select * into p from public.ativ_pedidos where id = p_pedido for update;
  if not found then raise exception 'pedido não encontrado'; end if;
  if p.status <> 'AGUARD_COMERCIAL' then raise exception 'o pedido não está aguardando aprovação'; end if;
  if not p_aprovado then
    if nullif(trim(p_obs),'') is null then raise exception 'informe o motivo da reprovação'; end if;
    update public.ativ_pedidos set status = 'ABERTO', obs_comercial = trim(p_obs), atualizado_em = now() where id = p_pedido;
    return jsonb_build_object('status','ABERTO');
  end if;
  select * into e from public.ativ_eventos where id = p.evento_id;
  _forn := coalesce((select valor from public.abast_config where chave = 'cd_almoxarifado'), 'Alm_SP_Fabrica');
  _num := 'ATV-' || right((extract(epoch from clock_timestamp()) * 1000)::bigint::text, 8);
  insert into public.requisicoes (numero, origem_solicitante, origem_fornecedora, solicitante, tipo, status, origem_geracao, observacao)
  values (_num, e.almoxarifado, _forn, coalesce(p.criado_por, _uid), 'NORMAL', 'ENVIADA', 'Ativação',
          'Evento de ativação nº ' || e.numero || ' · ' || e.nome || ' · perfil ' || e.perfil || ' · entrega até ' || to_char(p.prazo_entrega, 'DD/MM/YYYY')
          || coalesce(' · ' || nullif(p.observacao,''), ''))
  returning id into _req;
  insert into public.requisicao_itens (requisicao_id, id_produto, descricao, unidade, quantidade_solicitada, custo_unitario)
    select _req, i.id_produto, coalesce(nullif(i.descricao,''), es.descricao, i.id_produto), coalesce(nullif(i.unidade,''), es.unidade, 'UN'), i.qtd_pedida, coalesce(es.custo_unitario, 0)
    from public.ativ_pedido_itens i
    left join lateral (select x.descricao, x.unidade, x.custo_unitario from public.estoque_sistemico x
                       where x.origem = _forn and ltrim(trim(x.id_produto),'0') = ltrim(trim(i.id_produto),'0') order by x.quantidade desc nulls last limit 1) es on true
    where i.pedido_id = p_pedido and i.qtd_pedida > 0;
  select coalesce(sum(valor_total), 0) into _tot from public.requisicao_itens where requisicao_id = _req;
  update public.requisicoes set valor_total = _tot where id = _req;
  update public.ativ_pedidos set status = 'APROVADO', requisicao_id = _req, requisicao_numero = _num, aprovado_por = _uid,
    aprovado_por_nome = public.ativ__nome(_uid), aprovado_em = now(), obs_comercial = nullif(trim(p_obs),''), atualizado_em = now()
  where id = p_pedido;
  return jsonb_build_object('status','APROVADO','requisicao',_num);
end $$;

-- A separação acontece na tela Requisições; o status da requisição acompanha o pedido do evento.
create or replace function public.ativ__sync_requisicao() returns trigger
language plpgsql security definer set search_path = public as $$
declare _novo text;
begin
  if new.status is not distinct from old.status then return new; end if;
  _novo := case new.status when 'EM_SEPARACAO' then 'EM_SEPARACAO' when 'ATENDIDA' then 'SEPARADO'
                           when 'CANCELADA' then 'CANCELADO' when 'REJEITADA' then 'CANCELADO' else null end;
  if _novo is null then return new; end if;
  update public.ativ_pedidos set status = _novo, atualizado_em = now(),
    cancelado_motivo = case when _novo = 'CANCELADO' then coalesce(cancelado_motivo, 'Requisição ' || new.numero || ' ' || lower(new.status)) else cancelado_motivo end
  where requisicao_id = new.id and status in ('APROVADO','EM_SEPARACAO','SEPARADO') and status <> _novo;
  if _novo = 'CANCELADO' then
    update public.ativ_eventos e set status = 'PLANEJADO', atualizado_em = now()
    where e.status = 'ABASTECIMENTO' and exists (select 1 from public.ativ_pedidos p where p.evento_id = e.id and p.requisicao_id = new.id);
  end if;
  return new;
end $$;
drop trigger if exists trg_ativ_sync_pedido on public.requisicoes;
create trigger trg_ativ_sync_pedido after update of status on public.requisicoes for each row execute function public.ativ__sync_requisicao();

create or replace function public.ativ_marcar_enviado(p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid();
begin
  if not public.ativ_pode_operar(_uid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  update public.ativ_pedidos set status = 'ENVIADO', enviado_em = now(), enviado_por_nome = public.ativ__nome(_uid), atualizado_em = now()
  where id = p_pedido and status = 'SEPARADO';
  if not found then raise exception 'o pedido só é expedido depois de separado na tela Requisições'; end if;
end $$;

create or replace function public.ativ_cancelar_pedido(p_pedido uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); p public.ativ_pedidos%rowtype; _rs text;
begin
  if not public.ativ_eh_gestor(_uid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if nullif(trim(p_motivo),'') is null then raise exception 'informe o motivo do cancelamento'; end if;
  select * into p from public.ativ_pedidos where id = p_pedido for update;
  if not found then raise exception 'pedido não encontrado'; end if;
  if p.status not in ('ABERTO','AGUARD_COMERCIAL','APROVADO','EM_SEPARACAO') then raise exception 'pedido % não pode ser cancelado aqui', lower(p.status); end if;
  if p.requisicao_id is not null then
    select status into _rs from public.requisicoes where id = p.requisicao_id;
    if _rs in ('ATENDIDA') then raise exception 'a requisição já foi separada'; end if;
    update public.ativ_pedidos set cancelado_motivo = trim(p_motivo) where id = p_pedido;
    update public.requisicoes set status = 'CANCELADA', motivo_rejeicao = 'Pedido de ativação cancelado: ' || trim(p_motivo) where id = p.requisicao_id and status <> 'CANCELADA';
  end if;
  update public.ativ_pedidos set status = 'CANCELADO', cancelado_motivo = trim(p_motivo), atualizado_em = now() where id = p_pedido and status <> 'CANCELADO';
  update public.ativ_eventos set status = 'PLANEJADO', atualizado_em = now() where id = p.evento_id and status = 'ABASTECIMENTO';
end $$;

-- ---------- conferências ----------
-- RECEBIMENTO: contagem do que chegou ao evento contra a lista separada da requisição (fecha o pedido).
-- POS_EVENTO: saldo restante contra o disponível (saldo do almox antes do pedido + recebido); consumo = disponível − restante.
create or replace function public.ativ_registrar_conferencia(p_evento uuid, p_tipo text, p_itens jsonb, p_obs text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); e public.ativ_eventos%rowtype; p public.ativ_pedidos%rowtype; _conf uuid; _rec uuid; _div int; _n int;
begin
  if not public.ativ_pode_operar(_uid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_tipo not in ('RECEBIMENTO','POS_EVENTO') then raise exception 'tipo de conferência inválido'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'conferência sem itens'; end if;
  if exists (select 1 from jsonb_array_elements(p_itens) x where nullif(trim(x->>'id_produto'),'') is null or coalesce((x->>'qtd_contada')::numeric, -1) < 0) then
    raise exception 'item sem SKU ou com contagem inválida';
  end if;
  select * into e from public.ativ_eventos where id = p_evento for update;
  if not found then raise exception 'evento não encontrado'; end if;
  select * into p from public.ativ_pedidos where evento_id = p_evento and status <> 'CANCELADO';
  if p_tipo = 'RECEBIMENTO' and (p.id is null or p.status not in ('ENVIADO','RECEBIDO')) then raise exception 'o recebimento é conferido depois que o pedido é expedido'; end if;
  if p_tipo = 'POS_EVENTO' and e.status not in ('RECEBIDO','ENCERRADO') then raise exception 'o checklist pós-evento vem depois da conferência do recebimento'; end if;

  insert into public.ativ_conferencias (evento_id, pedido_id, tipo, conferente_nome, observacao)
  values (p_evento, p.id, p_tipo, public.ativ__nome(_uid), nullif(trim(p_obs),''))
  on conflict (evento_id, tipo) do update set conferente_id = _uid, conferente_nome = excluded.conferente_nome, conferido_em = now(), observacao = excluded.observacao
  returning id into _conf;
  delete from public.ativ_conferencia_itens where conferencia_id = _conf;

  if p_tipo = 'RECEBIMENTO' then
    insert into public.ativ_conferencia_itens (conferencia_id, id_produto, descricao, qtd_referencia, qtd_contada, observacao)
    select _conf, trim(x->>'id_produto'), coalesce(nullif(trim(x->>'descricao'),''), r.descricao),
           coalesce(r.qtd, 0), (x->>'qtd_contada')::numeric, nullif(trim(x->>'observacao'),'')
    from jsonb_array_elements(p_itens) x
    left join lateral (select max(ri.descricao) as descricao, sum(coalesce(ri.quantidade_separada, ri.quantidade_atendida, ri.quantidade_solicitada)) as qtd
                       from public.requisicao_itens ri where ri.requisicao_id = p.requisicao_id
                       and ltrim(trim(ri.id_produto),'0') = ltrim(trim(x->>'id_produto'),'0')) r on true;
    update public.ativ_pedidos set status = 'RECEBIDO', recebido_em = coalesce(recebido_em, now()), atualizado_em = now() where id = p.id;
    update public.ativ_eventos set status = 'RECEBIDO', atualizado_em = now() where id = p_evento and status = 'ABASTECIMENTO';
  else
    select id into _rec from public.ativ_conferencias where evento_id = p_evento and tipo = 'RECEBIMENTO';
    insert into public.ativ_conferencia_itens (conferencia_id, id_produto, descricao, qtd_referencia, qtd_contada, observacao)
    select _conf, trim(x->>'id_produto'), nullif(trim(x->>'descricao'),''),
           coalesce(pi.saldo_almox, 0) + coalesce(ci.qtd_contada, 0), (x->>'qtd_contada')::numeric, nullif(trim(x->>'observacao'),'')
    from jsonb_array_elements(p_itens) x
    left join public.ativ_pedido_itens pi on pi.pedido_id = p.id and ltrim(trim(pi.id_produto),'0') = ltrim(trim(x->>'id_produto'),'0')
    left join public.ativ_conferencia_itens ci on ci.conferencia_id = _rec and ltrim(trim(ci.id_produto),'0') = ltrim(trim(x->>'id_produto'),'0');
    update public.ativ_eventos set status = 'ENCERRADO', atualizado_em = now() where id = p_evento;
  end if;

  select count(*), count(*) filter (where abs(qtd_contada - qtd_referencia) > 1e-9) into _n, _div from public.ativ_conferencia_itens where conferencia_id = _conf;
  update public.ativ_conferencias set itens_conferidos = _n, divergentes = case when p_tipo = 'RECEBIMENTO' then _div else 0 end where id = _conf;
  return jsonb_build_object('conferencia', _conf, 'itens', _n, 'divergentes', case when p_tipo = 'RECEBIMENTO' then _div else 0 end);
end $$;

revoke all on function public.ativ_importar_perfis(text, jsonb), public.ativ_salvar_evento(jsonb), public.ativ_cancelar_evento(uuid, text),
  public.ativ_criar_pedido(uuid), public.ativ_salvar_itens(uuid, jsonb, text), public.ativ_enviar_aprovacao(uuid), public.ativ_aprovar(uuid, boolean, text),
  public.ativ_marcar_enviado(uuid), public.ativ_cancelar_pedido(uuid, text), public.ativ_registrar_conferencia(uuid, text, jsonb, text), public.ativ_meus_papeis() from public, anon;
grant execute on function public.ativ_importar_perfis(text, jsonb), public.ativ_salvar_evento(jsonb), public.ativ_cancelar_evento(uuid, text),
  public.ativ_criar_pedido(uuid), public.ativ_salvar_itens(uuid, jsonb, text), public.ativ_enviar_aprovacao(uuid), public.ativ_aprovar(uuid, boolean, text),
  public.ativ_marcar_enviado(uuid), public.ativ_cancelar_pedido(uuid, text), public.ativ_registrar_conferencia(uuid, text, jsonb, text), public.ativ_meus_papeis() to authenticated;
revoke all on function public.ativ__sync_requisicao(), public.ativ__nome(uuid), public.ativ__saldo(text, text) from public, anon, authenticated;
