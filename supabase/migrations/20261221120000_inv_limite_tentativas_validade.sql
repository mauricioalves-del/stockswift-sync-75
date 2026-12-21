-- Contagem de inventário:
--  * limite de 5 lançamentos de quantidade por lote em cada etapa (contagem, recontagem, 3ª contagem);
--    no 6º lançamento o banco recusa e a tela bloqueia o campo;
--  * data de validade no lote incluído manualmente.

alter table public.inv_itens add column if not exists tentativas_contagem integer not null default 0;
alter table public.inv_itens add column if not exists tentativas_recontagem integer not null default 0;
alter table public.inv_itens add column if not exists tentativas_terceira integer not null default 0;
alter table public.inv_itens add column if not exists validade date;

-- conta cada valor novo lançado (incluir ou alterar); repetir o mesmo valor não conta
create or replace function public.inv_itens_limite_tentativas() returns trigger
language plpgsql set search_path = public as $$
declare lim constant integer := 5;
begin
  if auth.uid() is null then return new; end if; -- processos internos (sem usuário) não contam
  if new.qtd_contagem is not null and (tg_op = 'INSERT' or new.qtd_contagem is distinct from old.qtd_contagem) then
    if tg_op = 'UPDATE' and old.tentativas_contagem >= lim then
      raise exception 'Limite de % lançamentos atingido para o lote % (contagem). O campo está bloqueado.', lim, coalesce(nullif(new.lote, ''), '(sem lote)');
    end if;
    new.tentativas_contagem := case when tg_op = 'INSERT' then 1 else old.tentativas_contagem + 1 end;
  end if;
  if new.qtd_recontagem is not null and (tg_op = 'INSERT' or new.qtd_recontagem is distinct from old.qtd_recontagem) then
    if tg_op = 'UPDATE' and old.tentativas_recontagem >= lim then
      raise exception 'Limite de % lançamentos atingido para o lote % (recontagem). O campo está bloqueado.', lim, coalesce(nullif(new.lote, ''), '(sem lote)');
    end if;
    new.tentativas_recontagem := case when tg_op = 'INSERT' then 1 else old.tentativas_recontagem + 1 end;
  end if;
  if new.qtd_terceira is not null and (tg_op = 'INSERT' or new.qtd_terceira is distinct from old.qtd_terceira) then
    if tg_op = 'UPDATE' and old.tentativas_terceira >= lim then
      raise exception 'Limite de % lançamentos atingido para o lote % (3ª contagem). O campo está bloqueado.', lim, coalesce(nullif(new.lote, ''), '(sem lote)');
    end if;
    new.tentativas_terceira := case when tg_op = 'INSERT' then 1 else old.tentativas_terceira + 1 end;
  end if;
  return new;
end $$;
drop trigger if exists trg_inv_itens_limite_tentativas on public.inv_itens;
create trigger trg_inv_itens_limite_tentativas before insert or update of qtd_contagem, qtd_recontagem, qtd_terceira on public.inv_itens
  for each row execute function public.inv_itens_limite_tentativas();

-- tentativas e validade dos lotes que o usuário vê na etapa (mesmo recorte de inv_minhas_tarefas)
create or replace function public.inv_info_lotes(p_inv uuid, p_fase text)
returns table(id uuid, tentativas integer, validade date)
language sql stable security definer set search_path = public as $$
  select t.id,
         case p_fase when 'recontagem' then i.tentativas_recontagem when 'terceira' then i.tentativas_terceira else i.tentativas_contagem end,
         i.validade
  from public.inv_minhas_tarefas(p_inv, p_fase) t join public.inv_itens i on i.id = t.id
  union all
  select i.id,
         case p_fase when 'recontagem' then i.tentativas_recontagem when 'terceira' then i.tentativas_terceira else i.tentativas_contagem end,
         i.validade
  from public.inv_itens i
  where i.inventario_id = p_inv and public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role)
    and not exists (select 1 from public.inv_minhas_tarefas(p_inv, p_fase) t where t.id = i.id)
$$;

-- validade do lote manual: quem incluiu o lote (ou dupla responsável) enquanto o inventário está aberto
create or replace function public.inv_definir_validade(p_item uuid, p_validade date) returns void
language plpgsql security definer set search_path = public as $$
declare i record; v record;
begin
  select * into i from public.inv_itens where id = p_item;
  if not found then raise exception 'Lote não encontrado'; end if;
  if i.origem_item <> 'manual' then raise exception 'A validade só pode ser informada em lote incluído manualmente'; end if;
  select * into v from public.inv_inventarios where id = i.inventario_id;
  if v.status in ('finalizado', 'cancelado') then raise exception 'O inventário está fechado'; end if;
  if not (i.created_by = auth.uid() or public.is_gestor(auth.uid())
          or exists (select 1 from public.inv_minhas_duplas(i.inventario_id) as d(x) where d.x in (i.dupla_id, i.dupla_recontagem_id, i.dupla_terceira_id))) then
    raise exception 'Sem permissão para alterar este lote';
  end if;
  update public.inv_itens set validade = p_validade where id = p_item;
end $$;

grant execute on function public.inv_info_lotes(uuid, text) to authenticated;
grant execute on function public.inv_definir_validade(uuid, date) to authenticated;
