-- Controle de Imobilizados (Suprimentos): máquinas e equipamentos que não estão no ERP.
--  * imob_itens: cadastro (código, descrição, fabricante, local, estoque mínimo, quantidade, foto);
--  * imob_movimentos: toda entrada, saída, ajuste de inventário e edição de quantidade, com saldo antes/depois;
--  * imob_inventarios / imob_inventario_itens: inventário às cegas (contagem por item; ao finalizar, a diferença vira ajuste);
--  * bucket privado imobilizados-fotos para a foto de controle de cada item.

create table if not exists public.imob_itens (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  descricao text not null,
  fabricante text,
  categoria text,
  local text,
  responsavel text,
  numero_serie text,
  estoque_min numeric not null default 0 check (estoque_min >= 0),
  qtd numeric not null default 0 check (qtd >= 0),
  data_entrada date,
  observacao text,
  foto_path text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.imob_movimentos (
  id bigserial primary key,
  item_id uuid not null references public.imob_itens(id) on delete cascade,
  tipo text not null check (tipo in ('CADASTRO', 'ENTRADA', 'SAIDA', 'INVENTARIO', 'AJUSTE')),
  qtd numeric not null,                 -- variação (+ entrada, − saída)
  saldo_antes numeric not null,
  saldo_depois numeric not null,
  motivo text,
  documento text,
  inventario_id uuid,
  usuario uuid default auth.uid(),
  usuario_nome text,
  criado_em timestamptz not null default now()
);
create index if not exists imob_mov_item on public.imob_movimentos (item_id, criado_em desc);

create table if not exists public.imob_inventarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  status text not null default 'ABERTO' check (status in ('ABERTO', 'FINALIZADO', 'CANCELADO')),
  observacao text,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  finalizado_em timestamptz,
  finalizado_por uuid
);
create table if not exists public.imob_inventario_itens (
  inventario_id uuid not null references public.imob_inventarios(id) on delete cascade,
  item_id uuid not null references public.imob_itens(id) on delete cascade,
  qtd_sistema numeric not null,
  qtd_contada numeric check (qtd_contada is null or qtd_contada >= 0),
  local_contado text,
  observacao text,
  contado_em timestamptz,
  contado_por uuid,
  primary key (inventario_id, item_id)
);

alter table public.imob_itens enable row level security;
alter table public.imob_movimentos enable row level security;
alter table public.imob_inventarios enable row level security;
alter table public.imob_inventario_itens enable row level security;

-- leitura: qualquer usuário aprovado; escrita de cadastro e contagem: aprovado; quantidade só pelas funções abaixo
drop policy if exists imob_itens_ler on public.imob_itens;
create policy imob_itens_ler on public.imob_itens for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists imob_itens_inserir on public.imob_itens;
create policy imob_itens_inserir on public.imob_itens for insert to authenticated with check ((select public.usuario_aprovado(auth.uid())) and qtd = 0);
drop policy if exists imob_itens_editar on public.imob_itens;
create policy imob_itens_editar on public.imob_itens for update to authenticated using ((select public.usuario_aprovado(auth.uid()))) with check ((select public.usuario_aprovado(auth.uid())));
drop policy if exists imob_mov_ler on public.imob_movimentos;
create policy imob_mov_ler on public.imob_movimentos for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists imob_inv_ler on public.imob_inventarios;
create policy imob_inv_ler on public.imob_inventarios for select to authenticated using ((select public.usuario_aprovado(auth.uid())));
drop policy if exists imob_inv_itens_ler on public.imob_inventario_itens;
create policy imob_inv_itens_ler on public.imob_inventario_itens for select to authenticated using ((select public.usuario_aprovado(auth.uid())));

-- a quantidade só muda por movimento (garante o histórico)
create or replace function public.imob_proteger_qtd() returns trigger language plpgsql as $$
begin
  if new.qtd is distinct from old.qtd and coalesce(current_setting('imob.movimento', true), '') <> '1' then
    raise exception 'A quantidade de um imobilizado muda só por entrada, saída ou inventário';
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists trg_imob_proteger_qtd on public.imob_itens;
create trigger trg_imob_proteger_qtd before update on public.imob_itens for each row execute function public.imob_proteger_qtd();

create or replace function public.imob_nome_usuario() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(trim(p.nome), '') from public.profiles p where p.id = auth.uid()), (select u.email from auth.users u where u.id = auth.uid()), 'usuário')
$$;

-- entrada / saída de estoque
create or replace function public.imob_movimentar(p_item uuid, p_tipo text, p_qtd numeric, p_motivo text default null, p_documento text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_antes numeric; v_depois numeric; v_delta numeric;
begin
  if not public.usuario_aprovado(auth.uid()) then raise exception 'Usuário sem acesso'; end if;
  if p_tipo not in ('ENTRADA', 'SAIDA') then raise exception 'Tipo inválido'; end if;
  if p_qtd is null or p_qtd <= 0 then raise exception 'Informe uma quantidade maior que zero'; end if;
  if p_tipo = 'SAIDA' and coalesce(trim(p_motivo), '') = '' then raise exception 'Informe o motivo/destino da retirada'; end if;
  select qtd into v_antes from public.imob_itens where id = p_item and ativo for update;
  if not found then raise exception 'Item não encontrado ou inativo'; end if;
  v_delta := case when p_tipo = 'ENTRADA' then p_qtd else -p_qtd end;
  v_depois := v_antes + v_delta;
  if v_depois < 0 then raise exception 'Retirada maior que o saldo (saldo atual: %)', v_antes; end if;
  perform set_config('imob.movimento', '1', true);
  update public.imob_itens set qtd = v_depois where id = p_item;
  perform set_config('imob.movimento', '', true);
  insert into public.imob_movimentos (item_id, tipo, qtd, saldo_antes, saldo_depois, motivo, documento, usuario_nome)
  values (p_item, p_tipo, v_delta, v_antes, v_depois, nullif(trim(p_motivo), ''), nullif(trim(p_documento), ''), public.imob_nome_usuario());
  return v_depois;
end $$;

-- cadastro com quantidade inicial (gera o movimento CADASTRO)
create or replace function public.imob_cadastrar_qtd(p_item uuid, p_qtd numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.usuario_aprovado(auth.uid()) then raise exception 'Usuário sem acesso'; end if;
  if coalesce(p_qtd, 0) <= 0 then return; end if;
  if exists (select 1 from public.imob_movimentos where item_id = p_item) then raise exception 'O item já tem movimentação'; end if;
  perform set_config('imob.movimento', '1', true);
  update public.imob_itens set qtd = p_qtd where id = p_item and qtd = 0;
  perform set_config('imob.movimento', '', true);
  insert into public.imob_movimentos (item_id, tipo, qtd, saldo_antes, saldo_depois, motivo, usuario_nome)
  values (p_item, 'CADASTRO', p_qtd, 0, p_qtd, 'Quantidade inicial do cadastro', public.imob_nome_usuario());
end $$;

-- inventário: abre com o retrato da quantidade de cada item ativo
create or replace function public.imob_inventario_abrir(p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.usuario_aprovado(auth.uid()) then raise exception 'Usuário sem acesso'; end if;
  if exists (select 1 from public.imob_inventarios where status = 'ABERTO') then raise exception 'Já existe um inventário de imobilizados aberto'; end if;
  insert into public.imob_inventarios (nome) values (coalesce(nullif(trim(p_nome), ''), 'Inventário de imobilizados ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'))) returning id into v_id;
  insert into public.imob_inventario_itens (inventario_id, item_id, qtd_sistema) select v_id, id, qtd from public.imob_itens where ativo;
  return v_id;
end $$;

create or replace function public.imob_inventario_contar(p_inv uuid, p_item uuid, p_qtd numeric, p_local text default null, p_obs text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.usuario_aprovado(auth.uid()) then raise exception 'Usuário sem acesso'; end if;
  if not exists (select 1 from public.imob_inventarios where id = p_inv and status = 'ABERTO') then raise exception 'Inventário não está aberto'; end if;
  if p_qtd is not null and p_qtd < 0 then raise exception 'Quantidade inválida'; end if;
  update public.imob_inventario_itens set qtd_contada = p_qtd, local_contado = nullif(trim(p_local), ''), observacao = nullif(trim(p_obs), ''),
    contado_em = case when p_qtd is null then null else now() end, contado_por = case when p_qtd is null then null else auth.uid() end
  where inventario_id = p_inv and item_id = p_item;
  if not found then raise exception 'Item fora deste inventário'; end if;
end $$;

-- finaliza: cada diferença entre contado e o saldo atual vira movimento INVENTARIO; itens não contados ficam como estão
create or replace function public.imob_inventario_finalizar(p_inv uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; v_n integer := 0; v_nome text := public.imob_nome_usuario();
begin
  if not public.usuario_aprovado(auth.uid()) then raise exception 'Usuário sem acesso'; end if;
  if not exists (select 1 from public.imob_inventarios where id = p_inv and status = 'ABERTO') then raise exception 'Inventário não está aberto'; end if;
  for r in select ii.item_id, ii.qtd_contada, i.qtd as saldo, ii.local_contado from public.imob_inventario_itens ii join public.imob_itens i on i.id = ii.item_id
           where ii.inventario_id = p_inv and ii.qtd_contada is not null for update of i loop
    if r.local_contado is not null then update public.imob_itens set local = r.local_contado where id = r.item_id; end if;
    if r.qtd_contada <> r.saldo then
      perform set_config('imob.movimento', '1', true);
      update public.imob_itens set qtd = r.qtd_contada where id = r.item_id;
      perform set_config('imob.movimento', '', true);
      insert into public.imob_movimentos (item_id, tipo, qtd, saldo_antes, saldo_depois, motivo, inventario_id, usuario_nome)
      values (r.item_id, 'INVENTARIO', r.qtd_contada - r.saldo, r.saldo, r.qtd_contada, 'Ajuste de inventário', p_inv, v_nome);
      v_n := v_n + 1;
    end if;
  end loop;
  update public.imob_inventarios set status = 'FINALIZADO', finalizado_em = now(), finalizado_por = auth.uid() where id = p_inv;
  return v_n;
end $$;

create or replace function public.imob_inventario_cancelar(p_inv uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.usuario_aprovado(auth.uid()) then raise exception 'Usuário sem acesso'; end if;
  update public.imob_inventarios set status = 'CANCELADO', finalizado_em = now(), finalizado_por = auth.uid() where id = p_inv and status = 'ABERTO';
end $$;

grant execute on function public.imob_movimentar(uuid, text, numeric, text, text) to authenticated;
grant execute on function public.imob_cadastrar_qtd(uuid, numeric) to authenticated;
grant execute on function public.imob_inventario_abrir(text) to authenticated;
grant execute on function public.imob_inventario_contar(uuid, uuid, numeric, text, text) to authenticated;
grant execute on function public.imob_inventario_finalizar(uuid) to authenticated;
grant execute on function public.imob_inventario_cancelar(uuid) to authenticated;

-- fotos (bucket privado)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imobilizados-fotos', 'imobilizados-fotos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;
drop policy if exists imob_fotos_ler on storage.objects;
create policy imob_fotos_ler on storage.objects for select to authenticated using (bucket_id = 'imobilizados-fotos' and public.usuario_aprovado(auth.uid()));
drop policy if exists imob_fotos_enviar on storage.objects;
create policy imob_fotos_enviar on storage.objects for insert to authenticated with check (bucket_id = 'imobilizados-fotos' and public.usuario_aprovado(auth.uid()));
drop policy if exists imob_fotos_trocar on storage.objects;
create policy imob_fotos_trocar on storage.objects for update to authenticated using (bucket_id = 'imobilizados-fotos' and public.usuario_aprovado(auth.uid()));

-- carga inicial (planilha de 23/04/2026)
do $$
declare r record; v_id uuid;
begin
  for r in select * from (values
    ('ACRP0001', 'GELADEIRA ARCO', 'Arco', 1),
    ('JG2502332', 'FRIGOBAR EOS LT:2515000461R32AY', 'ICE COMPACT', 1),
    ('CBSL25', 'ESTEIRA CARRELLO BASCULANTE CBSL25', 'POMATI CHOCOLATE TECHNOLOGI', 1),
    ('CPB34ASVNA', 'PURIFICADOR DE ÁGUA CONSUL IF404990', 'CONSUL', 1),
    ('C01000004B', 'DATADOR INKJET 240007431', 'D BRASIL', 1),
    ('CSS.60.FC', 'MAQUINA ESTEIRA DE CHOCOLATE 200KG 0740.23', 'CASSAN MAQUINAS', 1),
    ('5IK60RGNCF', 'ESTEIRA TRANSPORTADORA MULT.', 'BRASIL AUTOMAÇÃO', 1),
    ('OS3.30.220M.02', 'MAQUINA INDUSTRIAL ONE-SHOT', 'VONIN', 1),
    ('706600282461', 'FOGÃO ELÉTRICO TOPAZIO 4.0 220V', 'LAYR', 1),
    ('109.ESTEIRA', 'ESTEIRA DE MAQUINA INDUSTRIAL', null, 1),
    ('110.FOGAO', 'FOGÃO INDUSTRIAL BAIXA PRESSÃO', null, 0),
    ('111.SELADORA', 'SELADORA INDUSTRIAL DE EMBALAGENS ( FITA )', null, 1),
    ('112.BANCO', 'BANCO DE MADEIRA - ATIVAÇÕES', null, 0)
  ) as t(codigo, descricao, fabricante, minimo) loop
    if exists (select 1 from public.imob_itens where codigo = r.codigo) then continue; end if;
    insert into public.imob_itens (codigo, descricao, fabricante, estoque_min, qtd, data_entrada, criado_por)
    values (r.codigo, r.descricao, r.fabricante, r.minimo, 0, date '2026-04-23', null) returning id into v_id;
    perform set_config('imob.movimento', '1', true);
    update public.imob_itens set qtd = 1 where id = v_id;
    perform set_config('imob.movimento', '', true);
    insert into public.imob_movimentos (item_id, tipo, qtd, saldo_antes, saldo_depois, motivo, usuario, usuario_nome, criado_em)
    values (v_id, 'CADASTRO', 1, 0, 1, 'Carga inicial (planilha de 23/04/2026)', null, 'Carga inicial', timestamptz '2026-04-23 12:00:00-03');
  end loop;
end $$;
