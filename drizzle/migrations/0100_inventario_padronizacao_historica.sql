-- Padronização sistêmica do histórico (inventários anteriores ao fluxo auditado) nas premissas atuais:
--  • SKU sem divergência na 1ª contagem → CONFORME.
--  • SKU divergente sem 2ª contagem → 2ª REPLICADA da 1ª (origem_c2 = 'replicado') → 1ª = 2ª → DIVERGÊNCIA CONFIRMADA.
--  • SKU com 1ª = 2ª (total) → DIVERGÊNCIA CONFIRMADA.
--  • SKU com 1ª ≠ 2ª e 3ª lançada → RESOLVIDO NA 3ª.
--  • SKU com 1ª ≠ 2ª sem 3ª → 3ª REPLICADA da decisão final registrada (final − faturado; origem_c3 = 'replicado').
-- Não altera qtd_final, saldo, fechamento oficial nem movimentações: só completa a trilha e marca o que foi replicado.
-- Reversível: UPDATE inv_itens SET qtd_recontagem = NULL, origem_c2 = NULL WHERE origem_c2 = 'replicado' (idem 3ª).
DO $$
DECLARE v record; r record; n2 integer; n3 integer;
BEGIN
  FOR v IN SELECT id, numero FROM inv_inventarios WHERE NOT fluxo_auditado AND status = 'finalizado' ORDER BY numero LOOP
    n2 := 0; n3 := 0;
    -- 2ª replicada onde a recontagem não aconteceu
    UPDATE inv_itens i SET qtd_recontagem = i.qtd_contagem, origem_c2 = 'replicado'
     WHERE i.inventario_id = v.id AND i.divergente IS TRUE AND i.qtd_recontagem IS NULL AND i.qtd_contagem IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM inv_itens o WHERE o.inventario_id = v.id AND o.codigo_produto = i.codigo_produto AND o.qtd_recontagem IS NOT NULL AND COALESCE(o.origem_c2, '') <> 'replicado');
    GET DIAGNOSTICS n2 = ROW_COUNT;
    UPDATE inv_itens SET origem_c2 = 'contagem' WHERE inventario_id = v.id AND qtd_recontagem IS NOT NULL AND origem_c2 IS NULL;
    UPDATE inv_itens SET origem_c3 = 'contagem' WHERE inventario_id = v.id AND qtd_terceira IS NOT NULL AND origem_c3 IS NULL;
    FOR r IN
      SELECT codigo_produto, bool_or(divergente IS TRUE) div, sum(COALESCE(qtd_contagem, 0)) c1, sum(COALESCE(qtd_recontagem, qtd_contagem, 0)) c2,
             bool_or(qtd_recontagem IS NOT NULL) tem2, bool_or(qtd_terceira IS NOT NULL) tem3
        FROM inv_itens WHERE inventario_id = v.id GROUP BY codigo_produto
    LOOP
      IF NOT r.div THEN
        UPDATE inv_itens SET etapa_auditoria = 'CONFORME' WHERE inventario_id = v.id AND codigo_produto = r.codigo_produto;
      ELSIF r.tem3 THEN
        UPDATE inv_itens SET etapa_auditoria = 'RESOLVIDO_TERCEIRA' WHERE inventario_id = v.id AND codigo_produto = r.codigo_produto;
      ELSIF r.c1 = r.c2 THEN
        UPDATE inv_itens SET etapa_auditoria = 'DIVERGENCIA_CONFIRMADA' WHERE inventario_id = v.id AND codigo_produto = r.codigo_produto;
      ELSE
        UPDATE inv_itens SET qtd_terceira = COALESCE(qtd_final, 0) - COALESCE(qtd_faturada, 0), origem_c3 = 'replicado',
               terceira_obs = COALESCE(terceira_obs, 'Padronização histórica: 3ª replicada da decisão final (regra anterior: contagem mais próxima do sistema)'),
               etapa_auditoria = 'RESOLVIDO_TERCEIRA'
         WHERE inventario_id = v.id AND codigo_produto = r.codigo_produto;
        n3 := n3 + 1;
      END IF;
    END LOOP;
    INSERT INTO inv_eventos (inventario_id, evento, detalhe, usuario)
    VALUES (v.id, 'PADRONIZACAO_HISTORICA', jsonb_build_object('lotes_c2_replicados', n2, 'skus_c3_replicados', n3, 'regra', 'C2 = C1 quando não houve recontagem; C3 = final registrado quando 1ª ≠ 2ª sem 3ª'), NULL);
  END LOOP;
END $$;
