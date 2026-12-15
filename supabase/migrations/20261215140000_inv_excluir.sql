-- Excluir inventário/contagem ainda não finalizado (planejado, lista gerada, em contagem ou em recontagem).
--  * Planejado (sem lista): gestão ou Administrador.
--  * Com lista gerada: só o Administrador; se já houver contagem lançada, exige motivo (mín. 10 caracteres).
--  * Finalizado nunca é excluído.
-- Antes de apagar, guarda na auditoria (acao INVENTARIO_EXCLUIDO) o cabeçalho, as duplas e todas as contagens lançadas.
-- As posições do WMS já atualizadas pelas contagens continuam valendo (são observações físicas reais).
create or replace function public.inv_excluir(p_inv uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v record; n_itens int; n_contados int; mot text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  select * into v from inv_inventarios where id = p_inv for update;
  if not found then raise exception 'Inventário não encontrado'; end if;
  if v.status = 'finalizado' then raise exception 'Inventário finalizado não pode ser excluído'; end if;
  if v.status = 'planejado' then
    if not (public.is_gestor(auth.uid()) or public.inv_sou_admin()) then raise exception 'Somente a gestão exclui o planejamento'; end if;
  elsif not public.inv_sou_admin() then
    raise exception 'Com a lista já gerada, somente o Administrador exclui o inventário';
  end if;

  select count(*), count(*) filter (where coalesce(qtd_contagem, qtd_recontagem, qtd_terceira) is not null)
    into n_itens, n_contados from inv_itens where inventario_id = p_inv;
  if n_contados > 0 and (mot is null or length(mot) < 10) then
    raise exception 'Já há % item(ns) contado(s). Informe o motivo da exclusão (mín. 10 caracteres).', n_contados;
  end if;

  insert into auditoria (entidade, entidade_id, acao, usuario, dados_antes, observacao)
  values ('inv_inventarios', p_inv::text, 'INVENTARIO_EXCLUIDO', auth.uid(),
    jsonb_build_object(
      'inventario', to_jsonb(v),
      'itens', n_itens, 'contados', n_contados,
      'duplas', (select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) from inv_duplas d where d.inventario_id = p_inv),
      'contagens', (select coalesce(jsonb_agg(jsonb_build_object('codigo', i.codigo_produto, 'lote', i.lote, 'local', i.local_fisico,
          'sistema', i.qtd_sistema, 'c1', i.qtd_contagem, 'c2', i.qtd_recontagem, 'c3', i.qtd_terceira, 'final', i.qtd_final,
          'contado_em', i.contado_em, 'recontado_em', i.recontado_em, 'terceira_em', i.terceira_em)), '[]'::jsonb)
        from inv_itens i where i.inventario_id = p_inv and coalesce(i.qtd_contagem, i.qtd_recontagem, i.qtd_terceira) is not null)),
    coalesce(mot, 'Exclusão do planejamento'));

  delete from inv_inventarios where id = p_inv;  -- duplas, grupos, itens e eventos saem em cascata
  return jsonb_build_object('numero', v.numero, 'itens', n_itens, 'contados', n_contados);
end $function$;

revoke all on function public.inv_excluir(uuid, text) from public, anon;
grant execute on function public.inv_excluir(uuid, text) to authenticated;
