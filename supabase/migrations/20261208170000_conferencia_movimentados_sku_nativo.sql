-- Conferência de movimentados → Atlas: grava o SKU com o código nativo (zeros à esquerda), como no estoque.
-- Antes o registrar_conferencia_movimentados tirava os zeros (05004003 → 5004003): a divergência ficava sem descrição
-- e a validação de lotes não encontrava o saldo do produto no estoque_sistemico.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.registrar_conferencia_movimentados'::regproc) into d;
  n := replace(d, $a$_sku := regexp_replace(trim(x->>'sku'), '^0+', '');$a$, $a$_sku := trim(x->>'sku');$a$);
  n := replace(n, $a$WHERE regexp_replace(sku, '^0+', '') = _sku LIMIT 1;$a$, $a$WHERE regexp_replace(sku, '^0+', '') = regexp_replace(_sku, '^0+', '') LIMIT 1;$a$);
  if n = d then
    if position($a$_sku := trim(x->>'sku');$a$ in d) > 0 then return; end if; -- já corrigida
    raise exception 'registrar_conferencia_movimentados: trecho do SKU não encontrado';
  end if;
  execute n;
end $$;

-- Corrige os registros já gravados pela conferência (divergências e histórico) para o código nativo.
with nat as (
  select distinct c.lote_importacao_id as lote, trim(i->>'sku') as sku
  from public.conferencias_movimentados c, jsonb_array_elements(c.itens) i
  where c.lote_importacao_id is not null and trim(i->>'sku') like '0%'
)
update public.atlas_divergencias d set sku = nat.sku
from nat
where d.lote_importacao_id = nat.lote and d.origem = 'movimentacao'
  and d.sku = regexp_replace(nat.sku, '^0+', '') and d.sku <> nat.sku;

with nat as (
  select distinct c.lote_importacao_id as lote, trim(i->>'sku') as sku
  from public.conferencias_movimentados c, jsonb_array_elements(c.itens) i
  where c.lote_importacao_id is not null and trim(i->>'sku') like '0%'
)
update public.atlas_movimentacoes_historico h set sku = nat.sku
from nat
where h.lote_importacao_id = nat.lote and h.origem = 'movimentacao'
  and h.sku = regexp_replace(nat.sku, '^0+', '') and h.sku <> nat.sku;
