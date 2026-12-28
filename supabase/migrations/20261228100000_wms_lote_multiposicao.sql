-- WMS: lote em MAIS DE UMA POSIÇÃO (opcional).
-- O padrão continua: cada SKU+lote fica em um endereço (a última posição registrada).
-- Quando o usuário escolhe distribuir o lote (na contagem de inventário ou no WMS), o lote fica marcado em
-- wms_lotes_multiposicao e:
--   * contagem de inventário: grava todas as posições informadas (principal + adicionais);
--   * conferência de um endereço (conferência de endereços, movimentados, validação): só corrige aquele endereço,
--     sem apagar as outras posições do lote;
--   * se uma contagem posterior informar uma única posição, o lote volta a ter posição única (marcação removida).

CREATE TABLE IF NOT EXISTS public.wms_lotes_multiposicao (
  almoxarifado text NOT NULL,
  codigo_produto text NOT NULL,
  lote text NOT NULL DEFAULT '',
  marcado_por text,
  marcado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (almoxarifado, codigo_produto, lote)
);
ALTER TABLE public.wms_lotes_multiposicao ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wms_multipos_ler ON public.wms_lotes_multiposicao;
CREATE POLICY wms_multipos_ler ON public.wms_lotes_multiposicao FOR SELECT TO authenticated USING ((SELECT public.usuario_aprovado(auth.uid())));
GRANT SELECT ON public.wms_lotes_multiposicao TO authenticated;

-- Posições adicionais informadas na contagem: [{ "local": "B3", "qtd": 10 }, ...]. O restante do contado fica no local principal.
ALTER TABLE public.inv_itens ADD COLUMN IF NOT EXISTS posicoes_extra jsonb;

-- Lista completa de posições de um item contado: local principal (contado − adicionais) + adicionais.
CREATE OR REPLACE FUNCTION public._inv_lista_posicoes(p_local text, p_qtd numeric, p_extras jsonb)
 RETURNS jsonb LANGUAGE sql IMMUTABLE
AS $function$
  WITH x AS (
    SELECT nullif(btrim(e->>'local'), '') AS loc, greatest(coalesce((e->>'qtd')::numeric, 0), 0) AS q
    FROM jsonb_array_elements(coalesce(p_extras, '[]'::jsonb)) e)
  SELECT jsonb_build_array(jsonb_build_object('endereco', p_local, 'qtd', greatest(coalesce(p_qtd, 0) - coalesce((SELECT sum(q) FROM x), 0), 0)))
         || coalesce((SELECT jsonb_agg(jsonb_build_object('endereco', loc, 'qtd', q)) FROM x WHERE q > 0), '[]'::jsonb)
$function$;

-- Define TODAS as posições de um lote (o que não estiver na lista sai do WMS). Marca/desmarca o lote como multiposição.
CREATE OR REPLACE FUNCTION public._wms_definir_posicoes(p_almox text, p_codigo text, p_lote text, p_posicoes jsonb, p_descricao text, p_referencia text, p_usuario text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_lote text := coalesce(btrim(p_lote), ''); r record; v_ant numeric; v_id uuid; n int;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _wdp (endereco_id uuid PRIMARY KEY, qtd numeric) ON COMMIT DROP;
  TRUNCATE _wdp;
  FOR r IN SELECT nullif(btrim(p->>'endereco'), '') AS txt, greatest(coalesce((p->>'qtd')::numeric, 0), 0) AS q
           FROM jsonb_array_elements(coalesce(p_posicoes, '[]'::jsonb)) p LOOP
    IF r.q <= 0 THEN CONTINUE; END IF;
    v_id := public._wms_resolver_endereco(p_almox, r.txt);
    IF v_id IS NULL THEN RETURN 'sem_endereco'; END IF;
    INSERT INTO _wdp VALUES (v_id, r.q) ON CONFLICT (endereco_id) DO UPDATE SET qtd = _wdp.qtd + EXCLUDED.qtd;
  END LOOP;
  FOR r IN SELECT s.endereco_id, s.quantidade FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id
           WHERE e.almoxarifado = p_almox AND s.codigo_produto = p_codigo AND s.lote = v_lote
             AND s.endereco_id NOT IN (SELECT endereco_id FROM _wdp) LOOP
    DELETE FROM wms_saldos WHERE endereco_id = r.endereco_id AND codigo_produto = p_codigo AND lote = v_lote;
    INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, origem_id, referencia, observacao, usuario_nome)
      VALUES ('INVENTARIO', p_almox, p_codigo, v_lote, p_descricao, r.quantidade, r.endereco_id, p_referencia, 'Lote não encontrado neste endereço na contagem', p_usuario);
  END LOOP;
  FOR r IN SELECT * FROM _wdp LOOP
    SELECT quantidade INTO v_ant FROM wms_saldos WHERE endereco_id = r.endereco_id AND codigo_produto = p_codigo AND lote = v_lote;
    INSERT INTO wms_saldos (endereco_id, codigo_produto, lote, descricao, quantidade) VALUES (r.endereco_id, p_codigo, v_lote, p_descricao, r.qtd)
      ON CONFLICT (endereco_id, codigo_produto, lote) DO UPDATE SET quantidade = EXCLUDED.quantidade, descricao = coalesce(EXCLUDED.descricao, wms_saldos.descricao), atualizado_em = now();
    IF coalesce(v_ant, 0) <> r.qtd THEN
      INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, destino_id, referencia, observacao, usuario_nome)
        VALUES ('INVENTARIO', p_almox, p_codigo, v_lote, p_descricao, r.qtd - coalesce(v_ant, 0), r.endereco_id, p_referencia, format('Contagem: %s → %s', coalesce(v_ant, 0), r.qtd), p_usuario);
    END IF;
  END LOOP;
  SELECT count(*) INTO n FROM _wdp;
  IF n > 1 THEN
    INSERT INTO wms_lotes_multiposicao (almoxarifado, codigo_produto, lote, marcado_por) VALUES (p_almox, p_codigo, v_lote, p_usuario)
      ON CONFLICT (almoxarifado, codigo_produto, lote) DO UPDATE SET marcado_por = EXCLUDED.marcado_por, marcado_em = now();
  ELSE
    DELETE FROM wms_lotes_multiposicao WHERE almoxarifado = p_almox AND codigo_produto = p_codigo AND lote = v_lote;
  END IF;
  RETURN 'ok';
END $function$;

-- Posição única (padrão) — agora respeita o lote marcado como multiposição: corrige só o endereço informado.
CREATE OR REPLACE FUNCTION public._wms_fixar_posicao(p_almox text, p_codigo text, p_lote text, p_endereco text, p_qtd numeric, p_descricao text, p_referencia text, p_usuario text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_lote text := coalesce(btrim(p_lote), ''); v_dest uuid; r record; v_qtd numeric := greatest(coalesce(p_qtd, 0), 0); v_ant numeric;
BEGIN
  v_dest := public._wms_resolver_endereco(p_almox, p_endereco);
  IF EXISTS (SELECT 1 FROM wms_lotes_multiposicao f WHERE f.almoxarifado = p_almox AND f.codigo_produto = p_codigo AND f.lote = v_lote) THEN
    IF v_dest IS NOT NULL THEN
      SELECT quantidade INTO v_ant FROM wms_saldos WHERE endereco_id = v_dest AND codigo_produto = p_codigo AND lote = v_lote;
      IF v_qtd = 0 THEN
        DELETE FROM wms_saldos WHERE endereco_id = v_dest AND codigo_produto = p_codigo AND lote = v_lote;
      ELSE
        INSERT INTO wms_saldos (endereco_id, codigo_produto, lote, descricao, quantidade) VALUES (v_dest, p_codigo, v_lote, p_descricao, v_qtd)
          ON CONFLICT (endereco_id, codigo_produto, lote) DO UPDATE SET quantidade = EXCLUDED.quantidade, descricao = coalesce(EXCLUDED.descricao, wms_saldos.descricao), atualizado_em = now();
      END IF;
      IF coalesce(v_ant, 0) <> v_qtd THEN
        INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, destino_id, referencia, observacao, usuario_nome)
          VALUES ('INVENTARIO', p_almox, p_codigo, v_lote, p_descricao, v_qtd - coalesce(v_ant, 0), v_dest, p_referencia, format('Contagem: %s → %s', coalesce(v_ant, 0), v_qtd), p_usuario);
      END IF;
      RETURN 'ok';
    ELSIF v_qtd > 0 THEN
      RETURN 'multi_sem_endereco';  -- lote em várias posições e nenhum endereço informado: não mexe
    END IF;
  END IF;
  IF v_dest IS NULL THEN  -- sem endereço informado: mantém no endereço atual do lote
    SELECT s.endereco_id INTO v_dest FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id
      WHERE e.almoxarifado = p_almox AND s.codigo_produto = p_codigo AND s.lote = v_lote ORDER BY s.quantidade DESC LIMIT 1;
  END IF;
  IF v_dest IS NULL AND v_qtd > 0 THEN RETURN 'sem_endereco'; END IF;
  FOR r IN SELECT s.endereco_id, s.quantidade FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id
           WHERE e.almoxarifado = p_almox AND s.codigo_produto = p_codigo AND s.lote = v_lote AND s.endereco_id IS DISTINCT FROM v_dest LOOP
    DELETE FROM wms_saldos WHERE endereco_id = r.endereco_id AND codigo_produto = p_codigo AND lote = v_lote;
    INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, origem_id, referencia, observacao, usuario_nome)
      VALUES ('INVENTARIO', p_almox, p_codigo, v_lote, p_descricao, r.quantidade, r.endereco_id, p_referencia, 'Lote não encontrado neste endereço na contagem', p_usuario);
  END LOOP;
  DELETE FROM wms_lotes_multiposicao WHERE almoxarifado = p_almox AND codigo_produto = p_codigo AND lote = v_lote;
  IF v_dest IS NULL THEN RETURN 'zerado'; END IF;
  SELECT quantidade INTO v_ant FROM wms_saldos WHERE endereco_id = v_dest AND codigo_produto = p_codigo AND lote = v_lote;
  IF v_qtd = 0 THEN
    DELETE FROM wms_saldos WHERE endereco_id = v_dest AND codigo_produto = p_codigo AND lote = v_lote;
  ELSE
    INSERT INTO wms_saldos (endereco_id, codigo_produto, lote, descricao, quantidade) VALUES (v_dest, p_codigo, v_lote, p_descricao, v_qtd)
      ON CONFLICT (endereco_id, codigo_produto, lote) DO UPDATE SET quantidade = EXCLUDED.quantidade, descricao = coalesce(EXCLUDED.descricao, wms_saldos.descricao), atualizado_em = now();
  END IF;
  IF coalesce(v_ant, 0) <> v_qtd THEN
    INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, destino_id, referencia, observacao, usuario_nome)
      VALUES ('INVENTARIO', p_almox, p_codigo, v_lote, p_descricao, v_qtd - coalesce(v_ant, 0), v_dest, p_referencia,
              format('Contagem: %s → %s', coalesce(v_ant, 0), v_qtd), p_usuario);
  END IF;
  RETURN 'ok';
END $function$;

-- Aplica um item contado no WMS: com posições adicionais → todas as posições; lote multiposição contado num único local
-- → volta a posição única; caso contrário → posição única (como antes).
CREATE OR REPLACE FUNCTION public._inv_aplicar_item_wms(p_almox text, p_codigo text, p_lote text, p_local text, p_qtd numeric, p_extras jsonb, p_descricao text, p_referencia text, p_usuario text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE res text;
BEGIN
  IF jsonb_array_length(coalesce(p_extras, '[]'::jsonb)) > 0 THEN
    RETURN public._wms_definir_posicoes(p_almox, p_codigo, p_lote, public._inv_lista_posicoes(p_local, p_qtd, p_extras), p_descricao, p_referencia, p_usuario);
  END IF;
  IF nullif(btrim(coalesce(p_local, '')), '') IS NOT NULL AND EXISTS (SELECT 1 FROM wms_lotes_multiposicao f WHERE f.almoxarifado = p_almox AND f.codigo_produto = p_codigo AND f.lote = coalesce(btrim(p_lote), '')) THEN
    res := public._wms_definir_posicoes(p_almox, p_codigo, p_lote, jsonb_build_array(jsonb_build_object('endereco', p_local, 'qtd', p_qtd)), p_descricao, p_referencia, p_usuario);
    IF res <> 'sem_endereco' THEN RETURN res; END IF;
  END IF;
  RETURN public._wms_fixar_posicao(p_almox, p_codigo, p_lote, p_local, p_qtd, p_descricao, p_referencia, p_usuario);
END $function$;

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
    IF TG_OP = 'UPDATE' AND NEW.lote IS DISTINCT FROM OLD.lote AND coalesce(OLD.qtd_terceira, OLD.qtd_recontagem, OLD.qtd_contagem) IS NOT NULL
       AND NOT public._wms_tem_mais_recente(v.almoxarifado, OLD.codigo_produto, OLD.lote, greatest(OLD.contado_em, OLD.recontado_em, OLD.terceira_em), v_ref) THEN
      PERFORM public._wms_fixar_posicao(v.almoxarifado, OLD.codigo_produto, OLD.lote, NULL, 0, OLD.descricao, v_ref, v_nome);
    END IF;
    q := coalesce(NEW.qtd_terceira, NEW.qtd_recontagem, NEW.qtd_contagem);
    IF q IS NULL THEN RETURN NEW; END IF;
    PERFORM public._inv_aplicar_item_wms(v.almoxarifado, NEW.codigo_produto, NEW.lote, NEW.local_fisico, q, NEW.posicoes_extra, NEW.descricao, v_ref, v_nome);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'WMS: falha ao atualizar posição do item % do inventário: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS wms_inv_item_contagem ON public.inv_itens;
CREATE TRIGGER wms_inv_item_contagem
  AFTER INSERT OR UPDATE OF local_fisico, posicoes_extra, qtd_contagem, qtd_recontagem, qtd_terceira, lote ON public.inv_itens
  FOR EACH ROW EXECUTE FUNCTION public.wms_trg_inv_item_contagem();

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
    SELECT i.codigo_produto, coalesce(i.lote, '') AS lote, i.descricao, btrim(i.local_fisico) AS loc, i.posicoes_extra AS extras,
           coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem) AS qtd,
           coalesce(greatest(i.contado_em, i.recontado_em, i.terceira_em), v.finalizado_em, v.gerada_em) AS quando
    FROM inv_itens i WHERE i.inventario_id = p_inv AND coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem) IS NOT NULL
  LOOP
    IF public._wms_tem_mais_recente(v.almoxarifado, r.codigo_produto, r.lote, r.quando, v_ref) THEN mantidos := mantidos + 1; CONTINUE; END IF;
    res := public._inv_aplicar_item_wms(v.almoxarifado, r.codigo_produto, r.lote, r.loc, r.qtd, r.extras, r.descricao, v_ref, v_nome);
    IF res IN ('sem_endereco', 'multi_sem_endereco') THEN sem := sem + 1; ELSE ok := ok + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('inventario', v.numero, 'posicoes', ok, 'sem_endereco', sem, 'mantidos_mais_recentes', mantidos);
END $function$;

-- Contagem: grava as posições adicionais do lote (opcional). Lista vazia = só o local principal.
CREATE OR REPLACE FUNCTION public.inv_definir_posicoes(p_item uuid, p_posicoes jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE i record; e jsonb; v jsonb := '[]'::jsonb; loc text; q numeric; soma numeric := 0; contado numeric;
BEGIN
  SELECT * INTO i FROM inv_itens WHERE id = p_item; IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  IF NOT (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role)
          OR COALESCE(i.dupla_id IN (SELECT inv_minhas_duplas(i.inventario_id)), false)
          OR COALESCE(i.dupla_recontagem_id IN (SELECT inv_minhas_duplas(i.inventario_id)), false)
          OR COALESCE(i.dupla_terceira_id IN (SELECT inv_minhas_duplas(i.inventario_id)), false)) THEN
    RAISE EXCEPTION 'Item não está na lista da sua dupla';
  END IF;
  FOR e IN SELECT * FROM jsonb_array_elements(coalesce(p_posicoes, '[]'::jsonb)) LOOP
    loc := nullif(left(btrim(coalesce(e->>'local', '')), 120), '');
    q := nullif(btrim(coalesce(e->>'qtd', '')), '')::numeric;
    IF loc IS NULL OR q IS NULL OR q <= 0 THEN RAISE EXCEPTION 'Cada posição adicional precisa de local e quantidade maior que zero'; END IF;
    v := v || jsonb_build_array(jsonb_build_object('local', loc, 'qtd', q)); soma := soma + q;
  END LOOP;
  contado := coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem);
  IF contado IS NOT NULL AND soma > contado THEN
    RAISE EXCEPTION 'As posições adicionais somam %, mais que o contado do lote (%)', soma, contado;
  END IF;
  UPDATE inv_itens SET posicoes_extra = CASE WHEN jsonb_array_length(v) = 0 THEN NULL ELSE v END WHERE id = p_item;
END $function$;

CREATE OR REPLACE FUNCTION public.inv_posicoes_extra(p_inv uuid)
 RETURNS TABLE(id uuid, posicoes_extra jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT i.id, i.posicoes_extra FROM inv_itens i
  WHERE i.inventario_id = p_inv AND i.posicoes_extra IS NOT NULL
    AND (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role)
         OR i.dupla_id IN (SELECT inv_minhas_duplas(p_inv)) OR i.dupla_recontagem_id IN (SELECT inv_minhas_duplas(p_inv))
         OR i.dupla_terceira_id IN (SELECT inv_minhas_duplas(p_inv)))
$function$;

-- WMS: distribui um lote em uma ou mais posições (todas as posições do lote passam a ser exatamente estas).
CREATE OR REPLACE FUNCTION public.wms_definir_posicoes_lote(p_almox text, p_codigo text, p_lote text, p_posicoes jsonb, p_descricao text DEFAULT NULL, p_referencia text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_nome text; res text; v_desc text := p_descricao; n int;
BEGIN
  IF NOT public.wms_pode_movimentar() THEN RAISE EXCEPTION 'Sem permissão para movimentar o WMS'; END IF;
  IF nullif(btrim(coalesce(p_codigo, '')), '') IS NULL THEN RAISE EXCEPTION 'Informe o SKU'; END IF;
  SELECT count(*) INTO n FROM jsonb_array_elements(coalesce(p_posicoes, '[]'::jsonb)) p WHERE coalesce((p->>'qtd')::numeric, 0) > 0;
  IF n = 0 THEN RAISE EXCEPTION 'Informe ao menos uma posição com quantidade'; END IF;
  IF v_desc IS NULL THEN
    SELECT s.descricao INTO v_desc FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id
      WHERE e.almoxarifado = p_almox AND s.codigo_produto = p_codigo AND s.lote = coalesce(btrim(p_lote), '') AND s.descricao IS NOT NULL LIMIT 1;
  END IF;
  SELECT coalesce(nullif(p.nome, ''), u.email) INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
  res := public._wms_definir_posicoes(p_almox, btrim(p_codigo), p_lote, p_posicoes, v_desc, coalesce(nullif(btrim(p_referencia), ''), 'Distribuição do lote em posições'), v_nome);
  IF res = 'sem_endereco' THEN RAISE EXCEPTION 'Endereço não encontrado neste almoxarifado'; END IF;
  RETURN jsonb_build_object('resultado', res, 'posicoes', n, 'multiposicao', n > 1);
END $function$;

-- WMS: liga/desliga manualmente a opção "lote em mais de uma posição" (ex.: depois de uma transferência parcial).
CREATE OR REPLACE FUNCTION public.wms_marcar_multiposicao(p_almox text, p_codigo text, p_lote text, p_ativo boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_nome text;
BEGIN
  IF NOT public.wms_pode_movimentar() THEN RAISE EXCEPTION 'Sem permissão para movimentar o WMS'; END IF;
  SELECT coalesce(nullif(p.nome, ''), u.email) INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
  IF p_ativo THEN
    INSERT INTO wms_lotes_multiposicao (almoxarifado, codigo_produto, lote, marcado_por) VALUES (p_almox, btrim(p_codigo), coalesce(btrim(p_lote), ''), v_nome)
      ON CONFLICT (almoxarifado, codigo_produto, lote) DO UPDATE SET marcado_por = EXCLUDED.marcado_por, marcado_em = now();
  ELSE
    DELETE FROM wms_lotes_multiposicao WHERE almoxarifado = p_almox AND codigo_produto = btrim(p_codigo) AND lote = coalesce(btrim(p_lote), '');
  END IF;
END $function$;

REVOKE ALL ON FUNCTION public._wms_definir_posicoes(text, text, text, jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._inv_aplicar_item_wms(text, text, text, text, numeric, jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inv_definir_posicoes(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inv_posicoes_extra(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wms_definir_posicoes_lote(text, text, text, jsonb, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wms_marcar_multiposicao(text, text, text, boolean) TO authenticated;

-- Recomposição pela última posição: entende contagens com várias posições e conferências de lote multiposição.
CREATE OR REPLACE FUNCTION public.wms_recompor_posicoes(p_almox text DEFAULT NULL, p_aplicar boolean DEFAULT false)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ev record; c text; res jsonb := '[]'::jsonb; a text; js jsonb; v_nome text; sem int;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role) OR public.is_gestor(auth.uid())) THEN
    RAISE EXCEPTION 'Somente administrador ou gestão';
  END IF;
  CREATE TEMP TABLE IF NOT EXISTS _wr_ev (almox text, sku text, lote text, quando timestamptz, ord int, tipo text, cod text, qtd numeric, descr text, unid text, pos jsonb) ON COMMIT DROP;
  CREATE TEMP TABLE IF NOT EXISTS _wr_st (almox text, sku text, lote text, cod text, qtd numeric, descr text, unid text) ON COMMIT DROP;
  CREATE TEMP TABLE IF NOT EXISTS _wr_sem (almox text, sku text, lote text) ON COMMIT DROP;
  TRUNCATE _wr_ev; TRUNCATE _wr_st; TRUNCATE _wr_sem;

  -- 1) contagens de inventário: a última contagem física do lote, no endereço informado
  INSERT INTO _wr_ev
  SELECT v.almoxarifado, i.codigo_produto, coalesce(i.lote, ''),
         coalesce(greatest(i.contado_em, i.recontado_em, i.terceira_em), v.finalizado_em, v.gerada_em, i.created_at), 1,
         CASE WHEN jsonb_array_length(coalesce(i.posicoes_extra, '[]'::jsonb)) > 0 THEN 'SET' ELSE 'FIX' END,
         public._wms_codigo_local(v.almoxarifado, i.local_fisico), coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem), i.descricao, i.unidade,
         CASE WHEN jsonb_array_length(coalesce(i.posicoes_extra, '[]'::jsonb)) > 0
              THEN public._inv_lista_posicoes(i.local_fisico, coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem), i.posicoes_extra) END
  FROM inv_itens i JOIN inv_inventarios v ON v.id = i.inventario_id
  WHERE v.status NOT IN ('planejado', 'cancelado') AND coalesce(i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem) IS NOT NULL
    AND (p_almox IS NULL OR v.almoxarifado = p_almox);

  -- 2) conferências de movimentados / validações de lote (registradas pelo próprio WMS)
  INSERT INTO _wr_ev
  SELECT m.almoxarifado, m.codigo_produto, m.lote, m.criado_em, 2,
         CASE WHEN EXISTS (SELECT 1 FROM wms_lotes_multiposicao f WHERE f.almoxarifado = m.almoxarifado AND f.codigo_produto = m.codigo_produto AND f.lote = m.lote) THEN 'FIX1' ELSE 'FIX' END, e.codigo,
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
    ELSIF ev.tipo = 'SET' THEN  -- contagem com o lote em mais de uma posição
      DELETE FROM _wr_st st WHERE st.almox = ev.almox AND st.sku = ev.sku AND st.lote = ev.lote;
      INSERT INTO _wr_st
        SELECT ev.almox, ev.sku, ev.lote, x.cod, sum(x.q), ev.descr, ev.unid
        FROM (SELECT public._wms_codigo_local(ev.almox, p->>'endereco') AS cod, (p->>'qtd')::numeric AS q FROM jsonb_array_elements(ev.pos) p) x
        WHERE x.cod IS NOT NULL AND x.q > 0 GROUP BY x.cod;
      DELETE FROM _wr_sem x WHERE x.almox = ev.almox AND x.sku = ev.sku AND x.lote = ev.lote;
    ELSIF ev.tipo = 'FIX1' THEN  -- conferência de um endereço de lote em mais de uma posição: só aquele endereço
      IF ev.cod IS NOT NULL THEN
        DELETE FROM _wr_st st WHERE st.almox = ev.almox AND st.sku = ev.sku AND st.lote = ev.lote AND st.cod = ev.cod;
        IF coalesce(ev.qtd, 0) > 0 THEN INSERT INTO _wr_st VALUES (ev.almox, ev.sku, ev.lote, ev.cod, ev.qtd, ev.descr, ev.unid); END IF;
      END IF;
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
