-- Encerrar a 2ª contagem (recontagem) pelo Administrador: nem todo SKU divergente é recontado.
-- Os SKUs que ainda aguardam recontagem passam a valer a última contagem disponível (2ª do lote, se houver; senão a 1ª),
-- marcados como FINAL_FORCADO com a justificativa na trilha. A marcação fica gravada no item (recontagem_encerrada_em),
-- então reavaliações posteriores (atualização de saldo, correções) não devolvem o SKU para a fila da 2ª.
-- O Administrador pode reabrir a recontagem de um SKU; e ainda pode abrir a 3ª contagem dele (a 3ª sempre decide).

ALTER TABLE public.inv_itens
  ADD COLUMN IF NOT EXISTS recontagem_encerrada_em timestamptz,
  ADD COLUMN IF NOT EXISTS recontagem_encerrada_por uuid,
  ADD COLUMN IF NOT EXISTS recontagem_encerrada_just text;

CREATE OR REPLACE FUNCTION public._inv_avaliar_sku(p_inv uuid, p_codigo text, p_encerrar boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; s record; dest uuid; dentro boolean;
BEGIN
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv;
  IF NOT FOUND OR NOT v.fluxo_auditado THEN RETURN NULL; END IF;
  SELECT count(*) n, sum(qtd_sistema) sis,
         bool_or(qtd_contagem IS NULL) falta1, sum(COALESCE(qtd_contagem, 0)) c1,
         bool_or(qtd_recontagem IS NULL) falta2, bool_or(qtd_recontagem IS NOT NULL) algum2, sum(COALESCE(qtd_recontagem, 0)) c2,
         bool_or(qtd_terceira IS NULL) falta3, bool_or(qtd_terceira IS NOT NULL) algum3,
         bool_or(recontagem_liberada_em IS NOT NULL) lib2, bool_or(terceira_liberada_em IS NOT NULL) lib3,
         bool_or(recontagem_encerrada_em IS NOT NULL) enc2,
         max(dupla_recontagem_id::text)::uuid dest2
    INTO s FROM inv_itens WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
  IF s.n = 0 THEN RETURN NULL; END IF;

  -- 3ª contagem iniciada: só ela decide
  IF s.lib3 AND s.algum3 THEN
    IF s.falta3 THEN
      UPDATE inv_itens SET qtd_final = NULL, etapa_auditoria = 'AGUARDANDO_TERCEIRA' WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
      RETURN 'AGUARDANDO_TERCEIRA';
    END IF;
    UPDATE inv_itens SET qtd_final = qtd_terceira + COALESCE(qtd_faturada, 0), etapa_auditoria = 'RESOLVIDO_TERCEIRA', final_forcado = false
     WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
    RETURN 'RESOLVIDO_TERCEIRA';
  END IF;

  -- Recontagem encerrada pelo Administrador sem recontagem completa: vale a última contagem de cada lote (2ª → 1ª)
  IF s.lib2 AND s.enc2 AND (NOT s.algum2 OR s.falta2) THEN
    UPDATE inv_itens SET qtd_final = COALESCE(qtd_recontagem, qtd_contagem, 0) + COALESCE(qtd_faturada, 0),
           etapa_auditoria = 'FINAL_FORCADO', final_forcado = true
     WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
    RETURN 'RECONTAGEM_ENCERRADA';
  END IF;

  -- Recontagem iniciada
  IF s.lib2 AND s.algum2 THEN
    IF s.falta2 THEN
      UPDATE inv_itens SET qtd_final = NULL, etapa_auditoria = 'AGUARDANDO_RECONTAGEM' WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
      RETURN 'AGUARDANDO_RECONTAGEM';
    END IF;
    IF s.c1 = s.c2 THEN
      UPDATE inv_itens SET qtd_final = qtd_recontagem + COALESCE(qtd_faturada, 0), etapa_auditoria = 'DIVERGENCIA_CONFIRMADA', final_forcado = false,
             terceira_liberada_em = NULL, dupla_terceira_id = NULL
       WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
      PERFORM _inv_evento(p_inv, p_codigo, 'DIVERGENCIA_CONFIRMADA', jsonb_build_object('sistema', s.sis, 'c1', s.c1, 'c2', s.c2));
      RETURN 'CONFIRMADA';
    END IF;
    IF NOT s.lib3 THEN PERFORM _inv_evento(p_inv, p_codigo, 'LIBERADO_TERCEIRA', jsonb_build_object('sistema', s.sis, 'c1', s.c1, 'c2', s.c2, 'responsavel', v.terceira_dupla_id)); END IF;
    UPDATE inv_itens SET qtd_final = NULL, etapa_auditoria = 'AGUARDANDO_TERCEIRA',
           terceira_liberada_em = COALESCE(terceira_liberada_em, now()), dupla_terceira_id = COALESCE(dupla_terceira_id, v.terceira_dupla_id)
     WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
    RETURN 'TERCEIRA';
  END IF;

  -- 1ª contagem
  IF s.falta1 AND NOT p_encerrar THEN
    UPDATE inv_itens SET etapa_auditoria = 'PENDENTE_CONTAGEM' WHERE inventario_id = p_inv AND codigo_produto = p_codigo AND NOT COALESCE(recontagem_liberada_em IS NOT NULL, false);
    RETURN 'PENDENTE';
  END IF;
  dentro := CASE WHEN s.sis = 0 THEN s.c1 = 0 ELSE abs(s.c1 - s.sis) / abs(s.sis) * 100 <= v.tolerancia_pct END AND NOT s.falta1;
  IF dentro THEN
    IF s.lib2 THEN PERFORM _inv_evento(p_inv, p_codigo, 'RECONTAGEM_CANCELADA', jsonb_build_object('motivo', '1ª contagem corrigida antes da recontagem', 'sistema', s.sis, 'c1', s.c1)); END IF;
    UPDATE inv_itens SET divergente = false, recontagem_liberada_em = NULL, dupla_recontagem_id = NULL,
           recontagem_encerrada_em = NULL, recontagem_encerrada_por = NULL, recontagem_encerrada_just = NULL,
           qtd_final = COALESCE(qtd_contagem, 0) + COALESCE(qtd_faturada, 0), etapa_auditoria = 'CONFORME', final_forcado = false
     WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
    RETURN 'OK';
  END IF;
  dest := COALESCE(s.dest2, _inv_destino_recontagem(p_inv, p_codigo));
  IF NOT s.lib2 THEN PERFORM _inv_evento(p_inv, p_codigo, 'LIBERADO_RECONTAGEM', jsonb_build_object('sistema', s.sis, 'c1', s.c1, 'dupla', dest, 'lotes_sem_contagem', s.falta1)); END IF;
  UPDATE inv_itens SET divergente = true, recontagem_liberada_em = COALESCE(recontagem_liberada_em, now()), dupla_recontagem_id = COALESCE(dupla_recontagem_id, dest),
         qtd_final = NULL, etapa_auditoria = 'AGUARDANDO_RECONTAGEM'
   WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
  RETURN 'DIVERGENTE';
END $function$;

-- Finalização: SKU com recontagem encerrada pelo Administrador já tem resultado (não pede nova justificativa)
CREATE OR REPLACE FUNCTION public.inv_finalizar(p_inv uuid, p_forcar boolean DEFAULT false, p_justificativa text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; r record; pend integer := 0; just text := nullif(btrim(p_justificativa), '');
BEGIN
  IF NOT public.inv_sou_admin() THEN RAISE EXCEPTION 'Somente o Administrador finaliza o inventário'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv FOR UPDATE;
  IF v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'O inventário não está aberto'; END IF;
  IF v.fluxo_auditado THEN
    FOR r IN SELECT DISTINCT codigo_produto FROM inv_itens WHERE inventario_id = p_inv LOOP PERFORM _inv_avaliar_sku(p_inv, r.codigo_produto, true); END LOOP;
    SELECT count(DISTINCT codigo_produto) INTO pend FROM inv_itens WHERE inventario_id = p_inv
       AND COALESCE(etapa_auditoria, '') NOT IN ('CONFORME','DIVERGENCIA_CONFIRMADA','RESOLVIDO_TERCEIRA')
       AND NOT (etapa_auditoria = 'FINAL_FORCADO' AND recontagem_encerrada_em IS NOT NULL);
  ELSE
    SELECT count(DISTINCT codigo_produto) INTO pend FROM inv_itens WHERE inventario_id = p_inv AND divergente AND qtd_recontagem IS NULL;
  END IF;
  IF pend > 0 AND NOT p_forcar THEN RAISE EXCEPTION 'Há % SKU(s) com recontagem ou 3ª contagem pendente', pend; END IF;
  IF pend > 0 AND (just IS NULL OR length(just) < 10) THEN RAISE EXCEPTION 'Informe a justificativa (mín. 10 caracteres) para finalizar com % SKU(s) pendente(s)', pend; END IF;
  IF v.fluxo_auditado THEN
    FOR r IN SELECT codigo_produto, max(etapa_auditoria) etapa FROM inv_itens WHERE inventario_id = p_inv
              AND COALESCE(etapa_auditoria, '') NOT IN ('CONFORME','DIVERGENCIA_CONFIRMADA','RESOLVIDO_TERCEIRA')
              AND NOT (etapa_auditoria = 'FINAL_FORCADO' AND recontagem_encerrada_em IS NOT NULL) GROUP BY codigo_produto LOOP
      UPDATE inv_itens SET qtd_final = COALESCE(qtd_terceira, qtd_recontagem, qtd_contagem, 0) + COALESCE(qtd_faturada, 0), final_forcado = true, etapa_auditoria = 'FINAL_FORCADO'
       WHERE inventario_id = p_inv AND codigo_produto = r.codigo_produto;
      PERFORM _inv_evento(p_inv, r.codigo_produto, 'FINAL_FORCADO', jsonb_build_object('etapa', r.etapa, 'justificativa', just));
    END LOOP;
  ELSE
    UPDATE inv_itens SET qtd_final = COALESCE(qtd_contagem, 0) WHERE inventario_id = p_inv AND qtd_final IS NULL;
  END IF;
  UPDATE inv_inventarios SET status = 'finalizado', finalizado_em = now(), finalizado_por = auth.uid(), justificativa_finalizacao = just WHERE id = p_inv;
  PERFORM _inv_evento(p_inv, NULL, 'FINALIZADO', jsonb_build_object('pendentes_forcados', pend, 'justificativa', just));
  INSERT INTO auditoria (entidade, entidade_id, acao, usuario, dados_depois, observacao)
  VALUES ('inv_inventarios', p_inv::text, 'FINALIZACAO', auth.uid(), jsonb_build_object('pendentes_forcados', pend), just);
  RETURN pend;
END $function$;

-- Administrador encerra a 2ª contagem (todos os SKUs na fila da 2ª, ou só os informados)
CREATE OR REPLACE FUNCTION public.inv_encerrar_recontagem(p_inv uuid, p_justificativa text, p_skus text[] DEFAULT NULL)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; r record; n integer := 0; just text := nullif(btrim(p_justificativa), '');
BEGIN
  IF NOT public.inv_sou_admin() THEN RAISE EXCEPTION 'Somente o Administrador encerra a 2ª contagem'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inventário não encontrado'; END IF;
  IF v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'O inventário não está aberto'; END IF;
  IF NOT v.fluxo_auditado THEN RAISE EXCEPTION 'Disponível apenas no fluxo auditado'; END IF;
  IF just IS NULL OR length(just) < 10 THEN RAISE EXCEPTION 'Informe a justificativa (mín. 10 caracteres)'; END IF;
  FOR r IN SELECT codigo_produto, bool_or(qtd_recontagem IS NOT NULL) algum2
             FROM inv_itens WHERE inventario_id = p_inv AND etapa_auditoria = 'AGUARDANDO_RECONTAGEM'
              AND (p_skus IS NULL OR codigo_produto = ANY (p_skus))
            GROUP BY codigo_produto LOOP
    UPDATE inv_itens SET recontagem_encerrada_em = now(), recontagem_encerrada_por = auth.uid(), recontagem_encerrada_just = just
     WHERE inventario_id = p_inv AND codigo_produto = r.codigo_produto;
    PERFORM _inv_evento(p_inv, r.codigo_produto, 'RECONTAGEM_ENCERRADA',
      jsonb_build_object('justificativa', just, 'vale', CASE WHEN r.algum2 THEN '2ª dos lotes recontados; 1ª nos demais' ELSE '1ª contagem' END));
    PERFORM _inv_avaliar_sku(p_inv, r.codigo_produto, false);
    n := n + 1;
  END LOOP;
  IF n > 0 THEN
    INSERT INTO auditoria (entidade, entidade_id, acao, usuario, dados_depois, observacao)
    VALUES ('inv_inventarios', p_inv::text, 'RECONTAGEM_ENCERRADA', auth.uid(), jsonb_build_object('skus', n), just);
  END IF;
  RETURN n;
END $function$;

-- Administrador reabre a recontagem de um SKU encerrado
CREATE OR REPLACE FUNCTION public.inv_reabrir_recontagem(p_inv uuid, p_codigo text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; res text;
BEGIN
  IF NOT public.inv_sou_admin() THEN RAISE EXCEPTION 'Somente o Administrador reabre a 2ª contagem'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv;
  IF v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'O inventário não está aberto'; END IF;
  IF NOT EXISTS (SELECT 1 FROM inv_itens WHERE inventario_id = p_inv AND codigo_produto = p_codigo AND recontagem_encerrada_em IS NOT NULL) THEN
    RAISE EXCEPTION 'A recontagem deste SKU não está encerrada'; END IF;
  UPDATE inv_itens SET recontagem_encerrada_em = NULL, recontagem_encerrada_por = NULL, recontagem_encerrada_just = NULL, final_forcado = false
   WHERE inventario_id = p_inv AND codigo_produto = p_codigo;
  PERFORM _inv_evento(p_inv, p_codigo, 'RECONTAGEM_REABERTA', '{}'::jsonb);
  res := _inv_avaliar_sku(p_inv, p_codigo, false);
  RETURN res;
END $function$;

-- Depois de encerrada, a 2ª contagem do SKU não aceita lançamentos (até o Administrador reabrir)
CREATE OR REPLACE FUNCTION public.inv_trg_bloquear_recontagem_encerrada()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND OLD.recontagem_encerrada_em IS NOT NULL AND NEW.recontagem_encerrada_em IS NOT NULL
     AND NEW.qtd_recontagem IS DISTINCT FROM OLD.qtd_recontagem THEN
    RAISE EXCEPTION 'A 2ª contagem deste SKU foi encerrada pelo Administrador';
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS inv_itens_bloquear_recontagem_encerrada ON public.inv_itens;
CREATE TRIGGER inv_itens_bloquear_recontagem_encerrada BEFORE UPDATE OF qtd_recontagem ON public.inv_itens
  FOR EACH ROW EXECUTE FUNCTION public.inv_trg_bloquear_recontagem_encerrada();

GRANT EXECUTE ON FUNCTION public.inv_encerrar_recontagem(uuid, text, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inv_reabrir_recontagem(uuid, text) TO authenticated;
