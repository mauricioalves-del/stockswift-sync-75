-- Pré-inventário: auditoria baseada em dados (somente leitura, gestão).
-- Bases e frescor, notas em trânsito (por almox da nota; o app filtra as que chegam ao almoxarifado),
-- saúde do estoque do almoxarifado, faturamento pendente de confirmação de entrada (GrPCP/ERP),
-- saldo ERP × estoque do sistema, produção (OPs abertas/atrasadas/registro tardio/desvio) e consumo de OP.
CREATE OR REPLACE FUNCTION public.pre_inventario_auditoria(p_almox text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb := '{}'::jsonb; usa_erp boolean;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_gestor(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à gestão' USING ERRCODE = '42501'; END IF;
  usa_erp := EXISTS (SELECT 1 FROM erp_producao_op);

  r := r || jsonb_build_object(
    'bases', (SELECT COALESCE(jsonb_object_agg(base, jsonb_build_object('em', em, 'linhas', linhas)), '{}'::jsonb)
                FROM (SELECT DISTINCT ON (base) base, importado_em em, linhas FROM erp_importacoes ORDER BY base, importado_em DESC) b),
    'estoque_atualizado_em', (SELECT max(data_importacao) FROM estoque_sistemico WHERE origem = p_almox),
    'fonte_producao', CASE WHEN usa_erp THEN 'erp_producao_op' ELSE 'atlas_ordens_producao' END);

  r := r || jsonb_build_object('transito', (SELECT COALESCE(jsonb_agg(x ORDER BY x.emissao), '[]'::jsonb) FROM (
      SELECT almox, nr_nf, min(dt_emissao) emissao, count(*) itens, sum(COALESCE(qtd, 0)) qtd, round(sum(COALESCE(vt_total_item, 0))::numeric, 2) valor,
             (current_date - min(dt_emissao)::date) dias
        FROM notas_transferencia_recebimento
       WHERE recebimento = 'Pendente' AND COALESCE(nota_cancelada, '') <> 'S'
       GROUP BY almox, nr_nf) x));

  r := r || jsonb_build_object('estoque', (SELECT jsonb_build_object(
      'linhas', count(*) FILTER (WHERE quantidade <> 0),
      'skus', count(DISTINCT id_produto) FILTER (WHERE quantidade <> 0),
      'negativos', count(*) FILTER (WHERE quantidade < 0),
      'sem_custo', count(*) FILTER (WHERE quantidade > 0 AND COALESCE(custo_unitario, 0) = 0),
      'sem_lote', count(*) FILTER (WHERE quantidade <> 0 AND COALESCE(btrim(lote), '') = ''),
      'vencidos', count(*) FILTER (WHERE quantidade > 0 AND data_validade IS NOT NULL AND data_validade < current_date),
      'valor', round(sum(quantidade * COALESCE(custo_unitario, 0))::numeric, 2))
    FROM estoque_sistemico WHERE origem = p_almox));

  r := r || jsonb_build_object('faturamento_pendente', (SELECT jsonb_build_object(
      'linhas', count(*), 'qtd', COALESCE(sum(qtd), 0), 'importado_em', max(importado_em),
      'por_comentario', (SELECT COALESCE(jsonb_object_agg(c, n), '{}'::jsonb) FROM (SELECT COALESCE(comentario, '(sem comentário)') c, count(*) n FROM erp_faturamento_pendente GROUP BY 1) s),
      'itens', (SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) FROM (SELECT comentario, id_pedido, cliente, produto, descricao, qtd FROM erp_faturamento_pendente ORDER BY comentario, id_pedido LIMIT 300) x))
    FROM erp_faturamento_pendente));

  -- Saldo ERP (GrPCP "SALDO ESTOQUE SISTEMA") × estoque_sistemico do almoxarifado
  r := r || jsonb_build_object('saldo_erp', (WITH e AS (
        SELECT id_produto, max(descricao) descricao, (saldos ->> p_almox)::numeric qtd FROM erp_saldo_estoque WHERE saldos ? p_almox GROUP BY id_produto, saldos),
      s AS (SELECT id_produto, sum(quantidade) qtd FROM estoque_sistemico WHERE origem = p_almox GROUP BY id_produto),
      d AS (SELECT COALESCE(e.id_produto, s.id_produto) id_produto, e.descricao, COALESCE(e.qtd, 0) erp, COALESCE(s.qtd, 0) sistema
              FROM e FULL JOIN s ON s.id_produto = e.id_produto WHERE COALESCE(e.qtd, 0) <> COALESCE(s.qtd, 0))
      SELECT jsonb_build_object('comparado', EXISTS (SELECT 1 FROM e), 'diferentes', (SELECT count(*) FROM d),
             'itens', (SELECT COALESCE(jsonb_agg(jsonb_build_object('sku', id_produto, 'descricao', descricao, 'erp', erp, 'sistema', sistema) ORDER BY abs(erp - sistema) DESC), '[]'::jsonb)
                         FROM (SELECT * FROM d ORDER BY abs(erp - sistema) DESC LIMIT 100) t))));

  -- Produção (OP): últimos 120 dias
  r := r || jsonb_build_object('producao', (WITH op AS (
        SELECT id_op::text op, id_produto produto, descricao, status, dt_prevista prevista, dt_producao producao, dt_registro registro, qtd_prevista prev, qtd_prod prod
          FROM erp_producao_op WHERE usa_erp AND COALESCE(dt_producao, dt_prevista) >= current_date - 120
        UNION ALL
        SELECT numero_op::text, sku_produto_final, descricao_produto, status, NULL::date, data_producao::date, data_registro::date, qtd_prevista, qtd_produzida
          FROM atlas_ordens_producao WHERE NOT usa_erp)
      SELECT jsonb_build_object(
        'ops', count(*),
        'abertas', count(*) FILTER (WHERE status IS DISTINCT FROM 'Produzida'),
        'abertas_atrasadas', count(*) FILTER (WHERE status IS DISTINCT FROM 'Produzida' AND prevista < current_date - 2),
        'registro_tardio', count(*) FILTER (WHERE registro - producao > 2),
        'atraso_medio_registro', round(avg(registro - producao) FILTER (WHERE registro IS NOT NULL AND producao IS NOT NULL)::numeric, 1),
        'desvio_10', count(*) FILTER (WHERE status = 'Produzida' AND prev > 0 AND abs(prod - prev) > 0.1 * prev),
        'sobreproducao', count(*) FILTER (WHERE status = 'Produzida' AND prev > 0 AND prod > 1.1 * prev),
        'subproducao', count(*) FILTER (WHERE status = 'Produzida' AND prev > 0 AND prod < 0.9 * prev),
        'previsto_invalido', count(*) FILTER (WHERE prev <= 0),
        'lista_abertas', (SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) FROM (SELECT op, produto, descricao, status, prevista, prev, prod FROM op o2 WHERE o2.status IS DISTINCT FROM 'Produzida' ORDER BY prevista NULLS LAST LIMIT 60) x),
        'lista_desvios', (SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) FROM (SELECT op, produto, descricao, producao, prev, prod, round(((prod - prev) / prev * 100)::numeric, 1) pct FROM op o3
                           WHERE o3.status = 'Produzida' AND o3.prev > 0 AND abs(o3.prod - o3.prev) > 0.1 * o3.prev ORDER BY abs(o3.prod - o3.prev) / o3.prev DESC LIMIT 40) x))
      FROM op));

  -- Consumo de OP (ficha × real): últimos 3 meses
  r := r || jsonb_build_object('consumo', (WITH c AS (
        SELECT * FROM producao_consumo WHERE ano_mes >= to_char(current_date - interval '3 months', 'YYYY-MM'))
      SELECT jsonb_build_object(
        'linhas', count(*),
        'desvio_10', count(*) FILTER (WHERE abs(qtd_dif) > 0.1 * greatest(abs(qtd_previsto), 0.001)),
        'nao_congeladas', count(*) FILTER (WHERE congelado_em IS NULL),
        'impacto_rs', round(COALESCE(sum(impacto_rs_congelado), 0)::numeric, 2),
        'por_mes', (SELECT COALESCE(jsonb_agg(x ORDER BY x.ano_mes), '[]'::jsonb) FROM (SELECT ano_mes, count(*) linhas, count(*) FILTER (WHERE abs(qtd_dif) > 0.1 * greatest(abs(qtd_previsto), 0.001)) desvios, round(sum(qtd_dif)::numeric, 1) dif FROM c GROUP BY ano_mes) x),
        'top', (SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) FROM (SELECT material, max(desc_material) descricao, max(um) um, round(sum(qtd_dif)::numeric, 3) dif, count(*) ops, round(COALESCE(sum(impacto_rs_congelado), 0)::numeric, 2) impacto
                  FROM c GROUP BY material ORDER BY abs(COALESCE(sum(impacto_rs_congelado), 0)) DESC, abs(sum(qtd_dif)) DESC LIMIT 15) x))
      FROM c));

  r := r || jsonb_build_object('baixas_pendentes', (SELECT jsonb_build_object('qtd', count(*), 'valor', round(COALESCE(sum(valor_total), 0)::numeric, 2))
      FROM baixa_operacional WHERE id_local = p_almox AND status_fluxo IN ('PENDENTE', 'AGUARDANDO_ADMIN')));
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.pre_inventario_auditoria(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pre_inventario_auditoria(text) TO authenticated;
