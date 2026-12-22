-- Progresso da 1ª contagem por inventário (lista de inventários): SKU conta como conferido quando todos os lotes dele têm quantidade lançada.
create or replace function public.inv_progresso(p_invs uuid[])
returns table(inventario_id uuid, skus integer, skus_contados integer, lotes integer, lotes_contados integer)
language sql stable security definer set search_path = public as $$
  with s as (
    select i.inventario_id, i.codigo_produto, count(*) n, count(i.qtd_contagem) c
    from public.inv_itens i
    where i.inventario_id = any(p_invs) and public.usuario_aprovado(auth.uid())
    group by 1, 2
  )
  select inventario_id, count(*)::int, count(*) filter (where c = n)::int, sum(n)::int, sum(c)::int
  from s group by 1
$$;
grant execute on function public.inv_progresso(uuid[]) to authenticated;
