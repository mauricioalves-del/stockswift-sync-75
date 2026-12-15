-- WMS: a posição de cada SKU+lote é a da ÚLTIMA atualização, automaticamente:
--  * contagem/recontagem/3ª ou endereço informado em contagem de inventário (cíclica ou geral) → aplica na hora;
--  * conferência de movimentados Fabril e validação de lotes (wms_registrar_contagem) → já aplicavam na hora;
--  * movimentações do WMS (entrada, saída, transferência, ajuste, separação) → incrementais.
-- A finalização do inventário só reaplica um lote se não houver atualização mais recente no WMS.
-- A carga manual por inventário (que apagava todas as posições do almoxarifado) fica desativada.

-- Endereço (código) a partir de um texto de local, sem efeitos colaterais.
CREATE OR REPLACE FUNCTION public._wms_codigo_local(p_almox text, p_texto text)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT coalesce(
    (SELECT e.codigo FROM wms_enderecos e WHERE e.almoxarifado = p_almox AND upper(e.codigo) = upper(btrim(p_texto)) LIMIT 1),
    (SELECT e.codigo FROM wms_de_para d JOIN wms_enderecos e ON e.id = d.endereco_id WHERE d.almoxarifado = p_almox AND d.texto = btrim(p_texto) AND NOT d.ignorar LIMIT 1),
    public.wms_normalizar_local(p_texto))
  WHERE nullif(btrim(coalesce(p_texto, '')), '') IS NOT NULL
$function$;

-- Há atualização do lote no WMS mais recente que p_quando, vinda de outra origem que não p_ref?
CREATE OR REPLACE FUNCTION public._wms_tem_mais_recente(p_almox text, p_codigo text, p_lote text, p_quando timestamptz, p_ref text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p_quando IS NOT NULL AND EXISTS (
    SELECT 1 FROM wms_movimentos m
    WHERE m.almoxarifado = p_almox AND m.codigo_produto = p_codigo AND m.lote = coalesce(btrim(p_lote), '')
      AND m.criado_em > p_quando AND m.referencia IS DISTINCT FROM p_ref
      AND coalesce(m.observacao, '') NOT LIKE 'Carga do saldo%')
$function$;

-- Gatilho: cada contagem/endereço informado na contagem de inventário atualiza a posição do lote na hora.
CREATE OR REPLACE FUNCTION public.wms_trg_inv_item_contagem()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v record; q numeric; v_nome text; v_ref text;
BEGIN
  BEGIN
    SELECT almoxarifado, numero, status INTO v FROM inv_inventarios WHERE id = NEW.inventario_id;
    IF NOT FOUND OR v.status IN ('planejado', 'cancelado') THEN RETURN NEW; END IF;
    v_ref := 'Inventário #' || v.numero;
    SELECT coalesce(nullif(p.nome, ''), u.email, 'sistema') INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
    -- lote corrigido: o lote antigo deixa de estar onde foi contado (se nada mais recente no WMS)
    IF TG_OP = 'UPDATE' AND NEW.lote IS DISTINCT FROM OLD.lote AND coalesce(OLD.qtd_terceira, OLD.qtd_recontagem, OLD.qtd_contagem) IS NOT NULL
       AND NOT public._wms_tem_mais_recente(v.almoxarifado, OLD.codigo_produto, OLD.lote, greatest(OLD.contado_em, OLD.recontado_em, OLD.terceira_em), v_ref) THEN
      PERFORM public._wms_fixar_posicao(v.almoxarifado, OLD.codigo_produto, OLD.lote, NULL, 0, OLD.descricao, v_ref, v_nome);
    END IF;
    q := coalesce(NEW.qtd_terceira, NEW.qtd_recontagem, NEW.qtd_contagem);  -- última contagem física
    IF q IS NULL THEN RETURN NEW; END IF;
    PERFORM public._wms_fixar_posicao(v.almoxarifado, NEW.codigo_produto, NEW.lote, NEW.local_fisico, q, NEW.descricao, v_ref, v_nome);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'WMS: falha ao atualizar posição do item % do inventário: %', NEW.id, SQLERRM;  -- nunca bloqueia a contagem
  END;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS wms_inv_item_contagem ON public.inv_itens;
CREATE TRIGGER wms_inv_item_contagem
  AFTER INSERT OR UPDATE OF local_fisico, qtd_contagem, qtd_recontagem, qtd_terceira, lote ON public.inv_itens
  FOR EACH ROW EXECUTE FUNCTION public.wms_trg_inv_item_contagem();

-- Finalização: só reaplica lotes sem atualização mais recente no WMS (não volta posições que já mudaram depois).
CREATE OR REPLACE FUNCTION public.wms_aplicar_inventario(p_inv uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v record; r record; res text; ok int := 0; sem int := 0; mantidos int := 0; v_nome text; v_ref text;
BEGIN
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inventário não encontrado'; END IF;
  v_ref := 'Inventário #' || v.numero;
  SELECT coalesce(nullif(p.nome, ''), u.email, 'sistema') INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
  FOR r IN
    SELECT i.codigo_produto, coalesce(i.lote, '') AS lote, i.descricao, btrim(i.local_fisico) AS loc,
           coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem) AS qtd,
           coalesce(greatest(i.contado_em, i.recontado_em, i.terceira_em), v.finalizado_em, v.gerada_em) AS quando
    FROM inv_itens i WHERE i.inventario_id = p_inv AND coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem) IS NOT NULL
  LOOP
    IF public._wms_tem_mais_recente(v.almoxarifado, r.codigo_produto, r.lote, r.quando, v_ref) THEN mantidos := mantidos + 1; CONTINUE; END IF;
    res := public._wms_fixar_posicao(v.almoxarifado, r.codigo_produto, r.lote, r.loc, r.qtd, r.descricao, v_ref, v_nome);
    IF res = 'sem_endereco' THEN sem := sem + 1; ELSE ok := ok + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('inventario', v.numero, 'posicoes', ok, 'sem_endereco', sem, 'mantidos_mais_recentes', mantidos);
END $function$;

-- Carga manual (apagava todas as posições do almoxarifado): desativada.
CREATE OR REPLACE FUNCTION public.wms_carregar_inventario(p_inv uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'A carga manual por inventário foi desativada: o WMS se atualiza sozinho pela última posição de cada lote (contagens, conferências e movimentações).';
END $function$;

CREATE TABLE IF NOT EXISTS public.wms_saldos_backup (
  snapshot_em timestamptz NOT NULL DEFAULT now(),
  motivo text,
  almoxarifado text,
  endereco text,
  endereco_id uuid,
  codigo_produto text,
  lote text,
  descricao text,
  unidade text,
  quantidade numeric,
  atualizado_em timestamptz
);
ALTER TABLE public.wms_saldos_backup ENABLE ROW LEVEL SECURITY;

-- Recompõe as posições pela última atualização de cada SKU+lote, reproduzindo em ordem cronológica:
--  contagens de inventário (com o endereço informado), conferências/validações (wms_registrar_contagem) e movimentações.
-- p_aplicar = false: só simula e devolve a diferença; true: guarda backup, aplica e registra cada mudança.
CREATE OR REPLACE FUNCTION public.wms_recompor_posicoes(p_almox text DEFAULT NULL, p_aplicar boolean DEFAULT false)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ev record; c text; res jsonb := '[]'::jsonb; a text; js jsonb; v_nome text; sem int;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role) OR public.is_gestor(auth.uid())) THEN
    RAISE EXCEPTION 'Somente administrador ou gestão';
  END IF;
  CREATE TEMP TABLE IF NOT EXISTS _wr_ev (almox text, sku text, lote text, quando timestamptz, ord int, tipo text, cod text, qtd numeric, descr text, unid text) ON COMMIT DROP;
  CREATE TEMP TABLE IF NOT EXISTS _wr_st (almox text, sku text, lote text, cod text, qtd numeric, descr text, unid text) ON COMMIT DROP;
  CREATE TEMP TABLE IF NOT EXISTS _wr_sem (almox text, sku text, lote text) ON COMMIT DROP;
  TRUNCATE _wr_ev; TRUNCATE _wr_st; TRUNCATE _wr_sem;

  -- 1) contagens de inventário: a última contagem física do lote, no endereço informado
  INSERT INTO _wr_ev
  SELECT v.almoxarifado, i.codigo_produto, coalesce(i.lote, ''),
         coalesce(greatest(i.contado_em, i.recontado_em, i.terceira_em), v.finalizado_em, v.gerada_em, i.created_at), 1, 'FIX',
         public._wms_codigo_local(v.almoxarifado, i.local_fisico), coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem), i.descricao, i.unidade
  FROM inv_itens i JOIN inv_inventarios v ON v.id = i.inventario_id
  WHERE v.status NOT IN ('planejado', 'cancelado') AND coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem) IS NOT NULL
    AND (p_almox IS NULL OR v.almoxarifado = p_almox);

  -- 2) conferências de movimentados / validações de lote (registradas pelo próprio WMS)
  INSERT INTO _wr_ev
  SELECT m.almoxarifado, m.codigo_produto, m.lote, m.criado_em, 2, 'FIX', e.codigo,
         nullif(btrim(substring(m.observacao from '→\s*(.*)$')), '')::numeric, m.descricao, NULL
  FROM wms_movimentos m LEFT JOIN wms_enderecos e ON e.id = m.destino_id
  WHERE m.tipo = 'INVENTARIO' AND m.observacao LIKE 'Contagem:%' AND coalesce(m.referencia, '') NOT LIKE 'Inventário #%'
    AND coalesce(m.referencia, '') <> 'Recomposição pela última posição'
    AND (p_almox IS NULL OR m.almoxarifado = p_almox);

  -- 3) movimentações (incrementais)
  INSERT INTO _wr_ev
  SELECT m.almoxarifado, m.codigo_produto, m.lote, m.criado_em, 3, 'DELTA', eo.codigo, -m.quantidade, m.descricao, NULL
  FROM wms_movimentos m JOIN wms_enderecos eo ON eo.id = m.origem_id
  WHERE m.tipo IN ('SAIDA', 'TRANSFERENCIA') AND (p_almox IS NULL OR m.almoxarifado = p_almox);
  INSERT INTO _wr_ev
  SELECT m.almoxarifado, m.codigo_produto, m.lote, m.criado_em, 4, 'DELTA', ed.codigo, m.quantidade, m.descricao, NULL
  FROM wms_movimentos m JOIN wms_enderecos ed ON ed.id = m.destino_id
  WHERE m.tipo IN ('ENTRADA', 'TRANSFERENCIA', 'AJUSTE') AND (p_almox IS NULL OR m.almoxarifado = p_almox);

  -- reprodução cronológica por SKU+lote
  FOR ev IN SELECT * FROM _wr_ev ORDER BY almox, sku, lote, quando, ord LOOP
    IF ev.tipo = 'FIX' THEN
      c := ev.cod;
      IF c IS NULL THEN
        SELECT st.cod INTO c FROM _wr_st st WHERE st.almox = ev.almox AND st.sku = ev.sku AND st.lote = ev.lote ORDER BY st.qtd DESC LIMIT 1;
      END IF;
      IF c IS NULL AND coalesce(ev.qtd, 0) > 0 THEN
        INSERT INTO _wr_sem VALUES (ev.almox, ev.sku, ev.lote); CONTINUE;
      END IF;
      DELETE FROM _wr_st st WHERE st.almox = ev.almox AND st.sku = ev.sku AND st.lote = ev.lote;
      IF coalesce(ev.qtd, 0) > 0 THEN INSERT INTO _wr_st VALUES (ev.almox, ev.sku, ev.lote, c, ev.qtd, ev.descr, ev.unid); END IF;
      DELETE FROM _wr_sem x WHERE x.almox = ev.almox AND x.sku = ev.sku AND x.lote = ev.lote;
    ELSE
      UPDATE _wr_st st SET qtd = st.qtd + ev.qtd WHERE st.almox = ev.almox AND st.sku = ev.sku AND st.lote = ev.lote AND st.cod = ev.cod;
      IF NOT FOUND THEN INSERT INTO _wr_st VALUES (ev.almox, ev.sku, ev.lote, ev.cod, ev.qtd, ev.descr, ev.unid); END IF;
      DELETE FROM _wr_st st WHERE st.almox = ev.almox AND st.sku = ev.sku AND st.lote = ev.lote AND st.cod = ev.cod AND st.qtd <= 0;
    END IF;
  END LOOP;

  SELECT coalesce(nullif(p.nome, ''), u.email, 'sistema') INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();

  FOR a IN SELECT DISTINCT almox FROM _wr_ev ORDER BY 1 LOOP
    SELECT count(DISTINCT (sku, lote)) INTO sem FROM _wr_sem WHERE almox = a;
    WITH atual AS (
      SELECT e.codigo AS cod, s.codigo_produto AS sku, s.lote, s.quantidade AS qtd FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id WHERE e.almoxarifado = a),
    novo AS (SELECT cod, sku, lote, qtd FROM _wr_st WHERE almox = a),
    j AS (SELECT coalesce(n.cod, t.cod) cod, coalesce(n.sku, t.sku) sku, coalesce(n.lote, t.lote) lote, t.qtd antes, n.qtd depois
          FROM novo n FULL JOIN atual t ON t.cod = n.cod AND t.sku = n.sku AND t.lote = n.lote)
    SELECT jsonb_build_object('almoxarifado', a,
      'posicoes_atuais', count(*) FILTER (WHERE antes IS NOT NULL),
      'posicoes_recompostas', count(*) FILTER (WHERE depois IS NOT NULL),
      'iguais', count(*) FILTER (WHERE antes = depois),
      'novas', count(*) FILTER (WHERE antes IS NULL),
      'removidas', count(*) FILTER (WHERE depois IS NULL),
      'qtd_alterada', count(*) FILTER (WHERE antes <> depois),
      'lotes_sem_endereco', sem,
      'exemplos', coalesce((SELECT jsonb_agg(x) FROM (SELECT jsonb_build_object('end', cod, 'sku', sku, 'lote', lote, 'antes', antes, 'depois', depois) x FROM j j2 WHERE antes IS DISTINCT FROM depois ORDER BY sku, lote LIMIT 25) z), '[]'::jsonb))
    INTO js FROM j;
    res := res || jsonb_build_array(js);

    IF p_aplicar THEN
      INSERT INTO wms_saldos_backup (motivo, almoxarifado, endereco, endereco_id, codigo_produto, lote, descricao, unidade, quantidade, atualizado_em)
      SELECT 'Antes da recomposição pela última posição', a, e.codigo, s2.endereco_id, s2.codigo_produto, s2.lote, s2.descricao, s2.unidade, s2.quantidade, s2.atualizado_em
      FROM wms_saldos s2 JOIN wms_enderecos e ON e.id = s2.endereco_id WHERE e.almoxarifado = a;
      -- registra cada diferença e aplica
      INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, origem_id, destino_id, referencia, observacao, usuario_nome)
      SELECT 'INVENTARIO', a, d.sku, d.lote, d.descr, coalesce(d.depois, 0) - coalesce(d.antes, 0),
             CASE WHEN d.depois IS NULL THEN d.end_id END, CASE WHEN d.depois IS NOT NULL THEN d.end_id END,
             'Recomposição pela última posição', format('Recomposição: %s → %s', coalesce(d.antes, 0), coalesce(d.depois, 0)), v_nome
      FROM (
        SELECT coalesce(n.sku, t.sku) sku, coalesce(n.lote, t.lote) lote, coalesce(n.descr, t.descr) descr, t.qtd antes, n.qtd depois,
               coalesce(t.endereco_id, public._wms_resolver_endereco(a, n.cod)) end_id
        FROM (SELECT * FROM _wr_st WHERE almox = a) n
        FULL JOIN (SELECT e.codigo cod, s3.endereco_id, s3.codigo_produto sku, s3.lote, s3.quantidade qtd, s3.descricao descr FROM wms_saldos s3 JOIN wms_enderecos e ON e.id = s3.endereco_id WHERE e.almoxarifado = a) t
          ON t.cod = n.cod AND t.sku = n.sku AND t.lote = n.lote
        WHERE t.qtd IS DISTINCT FROM n.qtd) d
      WHERE d.end_id IS NOT NULL;
      DELETE FROM wms_saldos s4 USING wms_enderecos e WHERE e.id = s4.endereco_id AND e.almoxarifado = a;
      INSERT INTO wms_saldos (endereco_id, codigo_produto, lote, descricao, unidade, quantidade)
      SELECT public._wms_resolver_endereco(a, n.cod), n.sku, n.lote, n.descr, n.unid, n.qtd FROM _wr_st n WHERE n.almox = a AND public._wms_resolver_endereco(a, n.cod) IS NOT NULL
      ON CONFLICT (endereco_id, codigo_produto, lote) DO UPDATE SET quantidade = EXCLUDED.quantidade, atualizado_em = now();
    END IF;
  END LOOP;
  RETURN jsonb_build_object('aplicado', p_aplicar, 'almoxarifados', res);
END $function$;
