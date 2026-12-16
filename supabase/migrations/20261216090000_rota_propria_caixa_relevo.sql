-- Entregas de rota própria levam sempre o item "Caixa relevo" (quando o catálogo do lote tem esse item).
-- Vale para qualquer caminho: importação, troca para rota própria na tela, replanejamento e confirmação de endereço.
-- Se o item mudar numa entrega que já tinha referência dos Correios, a referência é limpa para ser recotada
-- com o peso/medidas da Caixa relevo.
create or replace function public.log_item_rota_propria_caixa()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_item text;
begin
  if new.modo is distinct from 'ROTA_PROPRIA' then
    return new;
  end if;
  select e->>'id' into v_item
    from public.log_lotes_cotacao l,
         jsonb_array_elements(case when jsonb_typeof(l.parametros->'itens') = 'array' then l.parametros->'itens' else '[]'::jsonb end) e
   where l.id = new.lote_id
     and lower(btrim(e->>'nome')) = 'caixa relevo'
   limit 1;
  if v_item is null or new.item_id is not distinct from v_item then
    return new;
  end if;
  new.item_id := v_item;
  if tg_op = 'UPDATE' then
    new.escolha_preco := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_log_item_rota_propria_caixa on public.log_lote_itens;
create trigger trg_log_item_rota_propria_caixa
  before insert or update of modo, item_id on public.log_lote_itens
  for each row execute function public.log_item_rota_propria_caixa();

-- entregas de rota própria já existentes passam para Caixa relevo
update public.log_lote_itens set modo = modo where modo = 'ROTA_PROPRIA';
