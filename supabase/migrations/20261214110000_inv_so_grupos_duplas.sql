-- Contagem só dos grupos marcados nas duplas (ex.: contagem cíclica de um único grupo de produtos).
-- so_grupos_duplas = false: todos os itens do almoxarifado (os de grupos sem dupla vão para a dupla padrão).
-- so_grupos_duplas = true: a lista leva só os itens dos grupos atribuídos a alguma dupla.
alter table public.inv_inventarios add column if not exists so_grupos_duplas boolean not null default false;

CREATE OR REPLACE FUNCTION public.inv_gerar_lista(p_inv uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; n integer;
BEGIN
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inventário não encontrado'; END IF;
  IF v.status <> 'planejado' THEN RETURN 0; END IF;
  IF NOT public.is_gestor(auth.uid()) AND (now() < v.data_geracao OR NOT EXISTS (SELECT 1 FROM inv_minhas_duplas(p_inv))) THEN
    RAISE EXCEPTION 'A lista é gerada em %', to_char(v.data_geracao AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI');
  END IF;
  INSERT INTO inv_itens (inventario_id, dupla_id, codigo_produto, descricao, lote, grupo, unidade, qtd_sistema, custo_unitario, origem_item)
  SELECT p_inv, COALESCE(dg.dupla_id, v.dupla_padrao_id), e.id_produto, max(e.descricao), COALESCE(e.lote, ''), max(g.grupo), max(e.unidade), sum(e.quantidade), max(e.custo_unitario), 'lista'
  FROM estoque_sistemico e
  LEFT JOIN LATERAL (SELECT gp.grupo FROM grupo_produtos gp WHERE gp.codigo_produto = e.id_produto LIMIT 1) g ON true
  LEFT JOIN inv_dupla_grupos dg ON dg.inventario_id = p_inv AND dg.grupo = g.grupo
  WHERE e.origem = v.almoxarifado AND COALESCE(e.quantidade, 0) <> 0
    AND (v.criterio_abc IS NULL OR EXISTS (SELECT 1 FROM classificacao_abc c WHERE c.codigo_produto = e.id_produto AND c.classe = v.criterio_abc))
    AND (NOT v.so_grupos_duplas OR dg.dupla_id IS NOT NULL)
  GROUP BY e.id_produto, COALESCE(e.lote, ''), COALESCE(dg.dupla_id, v.dupla_padrao_id)
  ON CONFLICT (inventario_id, codigo_produto, lote) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE inv_inventarios SET status = 'lista_gerada', gerada_em = now(), gerada_por = auth.uid() WHERE id = p_inv;
  RETURN n;
END $function$;

-- Redistribui os itens ainda não contados. Com "só grupos das duplas":
--  * tira da lista os itens não contados de grupos que não estão em nenhuma dupla;
--  * inclui (saldo atual do sistema) os itens de grupos marcados que ainda não estão na lista.
CREATE OR REPLACE FUNCTION public.inv_redistribuir(p_inv uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; n integer; tirados integer := 0; incluidos integer := 0;
BEGIN
  IF NOT public.is_gestor(auth.uid()) THEN RAISE EXCEPTION 'Somente a gestão edita o planejamento'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv;
  IF v.so_grupos_duplas AND v.status IN ('lista_gerada','em_contagem','em_recontagem') THEN
    DELETE FROM inv_itens i
    WHERE i.inventario_id = p_inv AND i.origem_item = 'lista'
      AND i.qtd_contagem IS NULL AND i.qtd_recontagem IS NULL AND i.qtd_terceira IS NULL AND i.qtd_final IS NULL AND i.contado_em IS NULL
      AND NOT EXISTS (SELECT 1 FROM inv_dupla_grupos dg WHERE dg.inventario_id = p_inv AND dg.grupo = i.grupo);
    GET DIAGNOSTICS tirados = ROW_COUNT;

    INSERT INTO inv_itens (inventario_id, dupla_id, codigo_produto, descricao, lote, grupo, unidade, qtd_sistema, custo_unitario, origem_item)
    SELECT p_inv, dg.dupla_id, e.id_produto, max(e.descricao), COALESCE(e.lote, ''), max(g.grupo), max(e.unidade), sum(e.quantidade), max(e.custo_unitario), 'lista'
    FROM estoque_sistemico e
    JOIN LATERAL (SELECT gp.grupo FROM grupo_produtos gp WHERE gp.codigo_produto = e.id_produto LIMIT 1) g ON true
    JOIN inv_dupla_grupos dg ON dg.inventario_id = p_inv AND dg.grupo = g.grupo
    WHERE e.origem = v.almoxarifado AND COALESCE(e.quantidade, 0) <> 0
      AND (v.criterio_abc IS NULL OR EXISTS (SELECT 1 FROM classificacao_abc c WHERE c.codigo_produto = e.id_produto AND c.classe = v.criterio_abc))
      AND NOT EXISTS (SELECT 1 FROM inv_itens x WHERE x.inventario_id = p_inv AND x.grupo = g.grupo)
    GROUP BY e.id_produto, COALESCE(e.lote, ''), dg.dupla_id
    ON CONFLICT (inventario_id, codigo_produto, lote) DO NOTHING;
    GET DIAGNOSTICS incluidos = ROW_COUNT;

    IF (tirados > 0 OR incluidos > 0) AND v.fluxo_auditado THEN
      PERFORM _inv_evento(p_inv, NULL, 'ESCOPO_GRUPOS', jsonb_build_object('tirados', tirados, 'incluidos', incluidos,
        'grupos', (SELECT jsonb_agg(DISTINCT grupo) FROM inv_dupla_grupos WHERE inventario_id = p_inv)));
    END IF;
  END IF;
  UPDATE inv_itens i SET dupla_id = COALESCE((SELECT dg.dupla_id FROM inv_dupla_grupos dg WHERE dg.inventario_id = p_inv AND dg.grupo = i.grupo), v.dupla_padrao_id)
  WHERE i.inventario_id = p_inv AND i.origem_item = 'lista' AND i.qtd_contagem IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;
