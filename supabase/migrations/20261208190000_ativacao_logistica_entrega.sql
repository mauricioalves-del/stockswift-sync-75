-- Ativação · logística da entrega com o prestador (Nelson).
-- O comercial formaliza o evento com o local de entrega (CEP → endereço, mesma regra da roteirização), o contato que
-- recebe a equipe e as datas de abastecimento e de retirada do equipamento. O evento gera dois itinerários no portal do
-- prestador (abastecimento e retirada, ida e volta da fábrica); ao finalizar cada corrida, o km vira lançamento para aprovação.

-- ---------- configuração: prestador, R$/km e centro de custo da Ativação ----------
insert into public.app_config (chave, valor)
select 'ativ_logistica', jsonb_build_object('prestador_id', p.id, 'prestador', p.nome, 'valor_km', 4, 'centro_custo', 'P10015 - COMERCIAL ATIVACOES')
from public.log_prestadores p
where p.nome ilike 'nelson%' and not exists (select 1 from public.app_config where chave = 'ativ_logistica')
order by p.ativo desc limit 1;

-- ---------- quem cadastra evento e pedido: gestores e o time comercial (a aprovação segue só com o gerente comercial) ----------
create or replace function public.ativ_pode_cadastrar(_uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select _uid is not null and (public.ativ_eh_gestor(_uid) or public.ativ_eh_comercial(_uid) or coalesce(public.has_role(_uid,'VENDEDOR'), false))
$$;
create or replace function public.ativ_meus_papeis() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('gestor', public.ativ_eh_gestor(auth.uid()), 'comercial', public.ativ_eh_comercial(auth.uid()),
    'operar', public.ativ_pode_operar(auth.uid()), 'cadastrar', public.ativ_pode_cadastrar(auth.uid()))
$$;
-- Pedido do evento: criar, editar itens, enviar ao comercial e cancelar passam a aceitar quem cadastra.
do $$
declare f text; d text; n text;
begin
  foreach f in array array['ativ_criar_pedido','ativ_salvar_itens','ativ_enviar_aprovacao','ativ_cancelar_pedido','ativ_cancelar_evento'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = f;
    n := replace(replace(d, 'public.ativ_eh_gestor(_uid)', 'public.ativ_pode_cadastrar(_uid)'), 'public.ativ_eh_gestor(auth.uid())', 'public.ativ_pode_cadastrar(auth.uid())');
    if n <> d then execute n; end if;
  end loop;
end $$;

-- ---------- evento: local de entrega, contato e datas logísticas ----------
alter table public.ativ_eventos
  add column if not exists entrega_cep text,
  add column if not exists entrega_endereco text,
  add column if not exists entrega_numero text,
  add column if not exists entrega_complemento text,
  add column if not exists entrega_bairro text,
  add column if not exists entrega_cidade text,
  add column if not exists entrega_uf text,
  add column if not exists entrega_lat double precision,
  add column if not exists entrega_lng double precision,
  add column if not exists contato_nome text,
  add column if not exists contato_telefone text,
  add column if not exists contato_email text,
  add column if not exists data_entrega date,
  add column if not exists janela_entrega text,
  add column if not exists data_retirada date,
  add column if not exists janela_retirada text,
  add column if not exists instrucoes_acesso text,
  add column if not exists km_ida numeric,
  add column if not exists km_volta numeric,
  add column if not exists km_previsto numeric,          -- (ida + volta) × 2 viagens: abastecimento e retirada
  add column if not exists duracao_min int,
  add column if not exists valor_km numeric,
  add column if not exists valor_estimado numeric,
  add column if not exists rota_calculada_em timestamptz,
  add column if not exists rota_erro text;

-- ---------- vínculo dos itinerários e lançamentos do prestador com o evento ----------
alter table public.log_itinerarios add column if not exists ativ_evento_id uuid references public.ativ_eventos(id) on delete set null;
alter table public.log_itinerarios add column if not exists ativ_etapa text check (ativ_etapa in ('ABASTECIMENTO','RETIRADA'));
create unique index if not exists log_itinerarios_ativ_etapa on public.log_itinerarios (ativ_evento_id, ativ_etapa) where ativ_evento_id is not null and status <> 'cancelado';
alter table public.log_lancamentos add column if not exists itinerario_id uuid references public.log_itinerarios(id) on delete set null;
create unique index if not exists log_lancamentos_itinerario on public.log_lancamentos (itinerario_id) where itinerario_id is not null;

-- ---------- cadastro do evento (comercial ou gestor), logística obrigatória ----------
create or replace function public.ativ_salvar_evento(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _id uuid := nullif(p->>'id','')::uuid; e public.ativ_eventos%rowtype; _ped text;
  _cep text := regexp_replace(coalesce(p->>'entrega_cep',''), '\D', '', 'g');
  _tel text := regexp_replace(coalesce(p->>'contato_telefone',''), '\D', '', 'g');
  _ini date; _fim date; _ent date; _ret date; _mudou_local boolean;
begin
  if not public.ativ_pode_cadastrar(_uid) then raise exception 'acesso negado: somente o comercial e os gestores cadastram eventos' using errcode = '42501'; end if;
  if nullif(trim(p->>'nome'),'') is null then raise exception 'informe o nome do evento'; end if;
  if (p->>'data_inicio') is null or (p->>'data_fim') is null then raise exception 'informe as datas do evento'; end if;
  _ini := (p->>'data_inicio')::date; _fim := (p->>'data_fim')::date;
  if _fim < _ini then raise exception 'a data final é anterior à inicial'; end if;
  -- logística obrigatória para a entrega com o prestador
  if nullif(trim(p->>'local'),'') is null then raise exception 'informe o nome do local (espaço) do evento'; end if;
  if length(_cep) <> 8 then raise exception 'informe o CEP do local de entrega'; end if;
  if nullif(trim(p->>'entrega_endereco'),'') is null or nullif(trim(p->>'entrega_numero'),'') is null then raise exception 'informe a rua e o número do local de entrega'; end if;
  if nullif(trim(p->>'entrega_cidade'),'') is null or nullif(trim(p->>'entrega_uf'),'') is null then raise exception 'informe a cidade e a UF do local de entrega'; end if;
  if nullif(trim(p->>'contato_nome'),'') is null then raise exception 'informe o contato que recebe a equipe de entrega'; end if;
  if length(_tel) < 10 then raise exception 'informe o telefone do contato (com DDD)'; end if;
  if (p->>'data_entrega') is null or (p->>'data_retirada') is null then raise exception 'informe as datas de entrega (abastecimento) e de retirada do equipamento'; end if;
  _ent := (p->>'data_entrega')::date; _ret := (p->>'data_retirada')::date;
  if _ent > _ini then raise exception 'a entrega precisa ser até o início do evento'; end if;
  if _ret < _fim then raise exception 'a retirada precisa ser no fim do evento ou depois'; end if;

  if _id is null then
    insert into public.ativ_eventos (nome, cliente, local, data_inicio, data_fim, perfil, almoxarifado, responsavel, observacao, criado_por_nome,
      entrega_cep, entrega_endereco, entrega_numero, entrega_complemento, entrega_bairro, entrega_cidade, entrega_uf,
      contato_nome, contato_telefone, contato_email, data_entrega, janela_entrega, data_retirada, janela_retirada, instrucoes_acesso)
    values (trim(p->>'nome'), nullif(trim(p->>'cliente'),''), trim(p->>'local'), _ini, _fim, p->>'perfil', p->>'almoxarifado',
      nullif(trim(p->>'responsavel'),''), nullif(trim(p->>'observacao'),''), public.ativ__nome(_uid),
      _cep, trim(p->>'entrega_endereco'), trim(p->>'entrega_numero'), nullif(trim(p->>'entrega_complemento'),''), nullif(trim(p->>'entrega_bairro'),''),
      trim(p->>'entrega_cidade'), upper(trim(p->>'entrega_uf')), trim(p->>'contato_nome'), trim(p->>'contato_telefone'), nullif(trim(p->>'contato_email'),''),
      _ent, nullif(trim(p->>'janela_entrega'),''), _ret, nullif(trim(p->>'janela_retirada'),''), nullif(trim(p->>'instrucoes_acesso'),''))
    returning id into _id;
  else
    select * into e from public.ativ_eventos where id = _id for update;
    if not found then raise exception 'evento não encontrado'; end if;
    if e.status in ('ENCERRADO','CANCELADO') then raise exception 'evento % não pode ser alterado', lower(e.status); end if;
    select status into _ped from public.ativ_pedidos where evento_id = _id and status <> 'CANCELADO';
    if _ped is not null and _ped <> 'ABERTO' and (p->>'perfil' is distinct from e.perfil or p->>'almoxarifado' is distinct from e.almoxarifado) then
      raise exception 'perfil e almoxarifado só mudam enquanto o pedido está aberto';
    end if;
    _mudou_local := _cep is distinct from e.entrega_cep or trim(p->>'entrega_endereco') is distinct from e.entrega_endereco
      or trim(p->>'entrega_numero') is distinct from e.entrega_numero or trim(p->>'entrega_cidade') is distinct from e.entrega_cidade;
    update public.ativ_eventos set nome = trim(p->>'nome'), cliente = nullif(trim(p->>'cliente'),''), local = trim(p->>'local'),
      data_inicio = _ini, data_fim = _fim, perfil = p->>'perfil', almoxarifado = p->>'almoxarifado',
      responsavel = nullif(trim(p->>'responsavel'),''), observacao = nullif(trim(p->>'observacao'),''),
      entrega_cep = _cep, entrega_endereco = trim(p->>'entrega_endereco'), entrega_numero = trim(p->>'entrega_numero'),
      entrega_complemento = nullif(trim(p->>'entrega_complemento'),''), entrega_bairro = nullif(trim(p->>'entrega_bairro'),''),
      entrega_cidade = trim(p->>'entrega_cidade'), entrega_uf = upper(trim(p->>'entrega_uf')),
      contato_nome = trim(p->>'contato_nome'), contato_telefone = trim(p->>'contato_telefone'), contato_email = nullif(trim(p->>'contato_email'),''),
      data_entrega = _ent, janela_entrega = nullif(trim(p->>'janela_entrega'),''), data_retirada = _ret, janela_retirada = nullif(trim(p->>'janela_retirada'),''),
      instrucoes_acesso = nullif(trim(p->>'instrucoes_acesso'),''),
      entrega_lat = case when _mudou_local then null else entrega_lat end, entrega_lng = case when _mudou_local then null else entrega_lng end,
      km_ida = case when _mudou_local then null else km_ida end, km_volta = case when _mudou_local then null else km_volta end,
      km_previsto = case when _mudou_local then null else km_previsto end, valor_estimado = case when _mudou_local then null else valor_estimado end,
      rota_calculada_em = case when _mudou_local then null else rota_calculada_em end,
      atualizado_em = now()
    where id = _id;
  end if;
  perform public.ativ__sync_itinerarios(_id);
  return _id;
end $$;

-- ---------- itinerários do prestador: abastecimento e retirada, ida e volta da fábrica ----------
create or replace function public.ativ__sync_itinerarios(p_evento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e public.ativ_eventos%rowtype; _cfg jsonb; _prest uuid; _orig jsonb; _parada jsonb; _etapa text; _data date; _janela text; _it record;
begin
  select * into e from public.ativ_eventos where id = p_evento;
  if not found or e.entrega_cep is null then return; end if;
  select valor into _cfg from public.app_config where chave = 'ativ_logistica';
  _prest := nullif(_cfg->>'prestador_id','')::uuid;
  if _prest is null then return; end if;
  select coalesce(valor, '{}'::jsonb) into _orig from public.app_config where chave = 'log_origem';
  foreach _etapa in array array['ABASTECIMENTO','RETIRADA'] loop
    _data := case when _etapa = 'ABASTECIMENTO' then e.data_entrega else e.data_retirada end;
    _janela := case when _etapa = 'ABASTECIMENTO' then e.janela_entrega else e.janela_retirada end;
    _parada := jsonb_build_object('endereco', e.entrega_endereco, 'numero', e.entrega_numero, 'bairro', e.entrega_bairro, 'cep', e.entrega_cep,
      'cidade', e.entrega_cidade, 'uf', e.entrega_uf, 'lat', e.entrega_lat, 'lng', e.entrega_lng,
      'cliente', e.local || ' · ' || e.contato_nome || ' ' || e.contato_telefone);
    select * into _it from public.log_itinerarios where ativ_evento_id = e.id and ativ_etapa = _etapa and status <> 'cancelado';
    if not found then
      insert into public.log_itinerarios (prestador_id, descricao, data, retorno_origem, paradas, origem, observacao, ativ_evento_id, ativ_etapa)
      values (_prest, 'Ativação #' || e.numero || ' · ' || e.nome || ' · ' || initcap(lower(_etapa)), _data, true, jsonb_build_array(_parada),
        jsonb_build_object('nome', coalesce(_orig->>'nome','Fábrica'), 'lat', (_orig->>'lat')::numeric, 'lng', (_orig->>'lng')::numeric),
        concat_ws(' · ', case when _janela is not null then 'Janela: ' || _janela end, case when e.instrucoes_acesso is not null then 'Acesso: ' || e.instrucoes_acesso end,
          case when _etapa = 'RETIRADA' then 'Retirada do equipamento e do saldo restante' else 'Abastecimento do evento' end),
        e.id, _etapa);
    elsif _it.status = 'planejado' then
      update public.log_itinerarios set descricao = 'Ativação #' || e.numero || ' · ' || e.nome || ' · ' || initcap(lower(_etapa)), data = _data,
        paradas = jsonb_build_array(_parada),
        observacao = concat_ws(' · ', case when _janela is not null then 'Janela: ' || _janela end, case when e.instrucoes_acesso is not null then 'Acesso: ' || e.instrucoes_acesso end,
          case when _etapa = 'RETIRADA' then 'Retirada do equipamento e do saldo restante' else 'Abastecimento do evento' end)
      where id = _it.id;
    end if;
  end loop;
end $$;

-- Evento cancelado: cancela as corridas ainda não iniciadas.
create or replace function public.ativ__trg_evento_cancelado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'CANCELADO' and old.status is distinct from 'CANCELADO' then
    update public.log_itinerarios set status = 'cancelado', motivo_cancelamento = 'Evento de ativação cancelado' || coalesce(': ' || new.cancelado_motivo, '')
    where ativ_evento_id = new.id and status = 'planejado';
  end if;
  return new;
end $$;
drop trigger if exists trg_ativ_evento_cancelado on public.ativ_eventos;
create trigger trg_ativ_evento_cancelado after update of status on public.ativ_eventos for each row execute function public.ativ__trg_evento_cancelado();

-- Corrida do evento finalizada: o km apurado vira lançamento do prestador (pendente de aprovação do gestor).
create or replace function public.ativ__trg_itinerario_finalizado() returns trigger
language plpgsql security definer set search_path = public as $$
declare e public.ativ_eventos%rowtype; _cfg jsonb; _vkm numeric; _km numeric;
begin
  if new.ativ_evento_id is null or new.status <> 'finalizado' or old.status = 'finalizado' then return new; end if;
  if exists (select 1 from public.log_lancamentos where itinerario_id = new.id) then return new; end if;
  select * into e from public.ativ_eventos where id = new.ativ_evento_id;
  select valor into _cfg from public.app_config where chave = 'ativ_logistica';
  _vkm := coalesce(nullif(_cfg->>'valor_km','')::numeric, 0); _km := coalesce(new.km_total, 0);
  insert into public.log_lancamentos (prestador_id, tipo, descricao, quantidade, valor, centro_custo, data, status, itinerario_id)
  values (new.prestador_id, 'km', 'Ativação #' || coalesce(e.numero::text, '?') || ' · ' || coalesce(e.nome, '') || ' · ' || initcap(lower(new.ativ_etapa))
      || ' · ida e volta ' || replace(round(_km, 1)::text, '.', ',') || ' km × R$ ' || replace(_vkm::text, '.', ',') || '/km',
    _km, round(_km * _vkm, 2), nullif(_cfg->>'centro_custo',''), new.data, 'pendente', new.id);
  return new;
end $$;
drop trigger if exists trg_ativ_itinerario_finalizado on public.log_itinerarios;
create trigger trg_ativ_itinerario_finalizado after update of status on public.log_itinerarios for each row execute function public.ativ__trg_itinerario_finalizado();

revoke all on function public.ativ__sync_itinerarios(uuid), public.ativ__trg_evento_cancelado(), public.ativ__trg_itinerario_finalizado() from public, anon, authenticated;
grant execute on function public.ativ_salvar_evento(jsonb), public.ativ_meus_papeis() to authenticated;
revoke all on function public.ativ_pode_cadastrar(uuid) from public, anon;
grant execute on function public.ativ_pode_cadastrar(uuid) to authenticated;
