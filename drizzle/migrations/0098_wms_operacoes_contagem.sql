-- WMS acompanhando as operações de controle (contagem e separação). Referência única: código × lote × almoxarifado
-- (almoxarifado = origem do estoque sistêmico, ex.: Alm_SP_Fabrica).
--  * wms_posicoes / wms_endereco_sugerido: onde está cada código × lote (para mostrar nas telas de contagem e separação).
--  * Inventário: cada item da lista já nasce com o endereço do WMS (trigger) e, ao finalizar, a contagem de cada
--    código × lote atualiza a posição endereçada (sem apagar o que o inventário não contou).
--  * Conferência de lotes / contagens: wms_registrar_contagem fixa o saldo do código × lote no endereço contado.
--  * Separação de requisição: ao separar (RPC separar_requisicao), um trigger retira dos endereços os lotes separados.

ALTER TABLE public.atlas_conf_lotes_itens ADD COLUMN IF NOT EXISTS endereco text;

-- Resolve um texto de local (código do WMS ou texto livre já mapeado) em endereço; cria o endereço se o texto for um código reconhecível.
CREATE OR REPLACE FUNCTION public._wms_resolver_endereco(p_almox text, p_texto text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_cod text; t text := nullif(btrim(coalesce(p_texto, '')), '');
BEGIN
  IF t IS NULL OR p_almox IS NULL THEN RETURN NULL; END IF;
  SELECT id INTO v_id FROM wms_enderecos WHERE almoxarifado = p_almox AND upper(codigo) = upper(t);
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  SELECT endereco_id INTO v_id FROM wms_de_para WHERE almoxarifado = p_almox AND texto = t AND NOT ignorar;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  v_cod := public.wms_normalizar_local(t);
  IF v_cod IS NULL THEN
    INSERT INTO wms_de_para (almoxarifado, texto) VALUES (p_almox, t) ON CONFLICT DO NOTHING;  -- fica pendente de padronização
    RETURN NULL;
  END IF;
  INSERT INTO wms_enderecos (almoxarifado, codigo, tipo, rua, nivel)
    VALUES (p_almox, v_cod, public.wms_tipo_por_codigo(v_cod),
            CASE WHEN v_cod ~ '^[A-Z][0-9]{1,2}$' THEN left(v_cod, 1) END, CASE WHEN v_cod ~ '^[A-Z][0-9]{1,2}$' THEN substr(v_cod, 2) END)
    ON CONFLICT (almoxarifado, codigo) DO NOTHING;
  SELECT id INTO v_id FROM wms_enderecos WHERE almoxarifado = p_almox AND codigo = v_cod;
  INSERT INTO wms_de_para (almoxarifado, texto, endereco_id) VALUES (p_almox, t, v_id)
    ON CONFLICT (almoxarifado, texto) DO UPDATE SET endereco_id = coalesce(wms_de_para.endereco_id, EXCLUDED.endereco_id);
  RETURN v_id;
END $$;

-- Posições endereçadas de um almoxarifado (opcionalmente só de alguns códigos).
CREATE OR REPLACE FUNCTION public.wms_posicoes(p_almox text, p_codigos text[] DEFAULT NULL)
RETURNS TABLE(codigo_produto text, lote text, endereco text, quantidade numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.codigo_produto, s.lote, e.codigo, s.quantidade
  FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id
  WHERE e.almoxarifado = p_almox AND (p_codigos IS NULL OR s.codigo_produto = ANY (p_codigos))
    AND (auth.uid() IS NULL OR public.usuario_aprovado(auth.uid()))
  ORDER BY s.codigo_produto, s.lote, s.quantidade DESC
$$;

-- Endereço de referência de um código × lote × almox: o do próprio lote (maior saldo); sem ele, onde o código costuma ficar.
CREATE OR REPLACE FUNCTION public.wms_endereco_sugerido(p_almox text, p_codigo text, p_lote text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT e.codigo FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id
      WHERE e.almoxarifado = p_almox AND s.codigo_produto = p_codigo AND s.lote = coalesce(p_lote, '') ORDER BY s.quantidade DESC LIMIT 1),
    (SELECT e.codigo FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id
      WHERE e.almoxarifado = p_almox AND s.codigo_produto = p_codigo GROUP BY e.codigo ORDER BY sum(s.quantidade) DESC LIMIT 1))
$$;

-- Núcleo: fixa o saldo de um código × lote no almox = p_qtd, no endereço informado (ou no atual, se não informado).
-- Tira o lote dos demais endereços. Registra movimentos INVENTARIO com a referência da operação.
CREATE OR REPLACE FUNCTION public._wms_fixar_posicao(p_almox text, p_codigo text, p_lote text, p_endereco text, p_qtd numeric,
  p_descricao text, p_referencia text, p_usuario text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lote text := coalesce(btrim(p_lote), ''); v_dest uuid; r record; v_qtd numeric := greatest(coalesce(p_qtd, 0), 0); v_ant numeric;
BEGIN
  v_dest := public._wms_resolver_endereco(p_almox, p_endereco);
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
END $$;

CREATE OR REPLACE FUNCTION public.wms_registrar_contagem(p_almox text, p_codigo text, p_lote text, p_endereco text, p_qtd numeric,
  p_descricao text DEFAULT NULL, p_referencia text DEFAULT NULL) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_nome text;
BEGIN
  IF NOT public.wms_pode_movimentar() THEN RAISE EXCEPTION 'Sem permissão para movimentar o WMS'; END IF;
  SELECT coalesce(nullif(p.nome, ''), u.email) INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
  RETURN public._wms_fixar_posicao(p_almox, p_codigo, p_lote, p_endereco, p_qtd, p_descricao, p_referencia, v_nome);
END $$;

-- Separação: retira do(s) endereço(s) do lote a quantidade separada (maior saldo primeiro). Falta no WMS não bloqueia.
-- Interno: chamado pelo trigger dos itens separados (a separação continua exclusiva do RPC separar_requisicao).
CREATE OR REPLACE FUNCTION public._wms_baixar_lote(p_almox text, p_codigo text, p_lote text, p_qtd numeric, p_referencia text, p_usuario text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lote text := coalesce(btrim(p_lote), ''); falta numeric := greatest(coalesce(p_qtd, 0), 0); r record; tira numeric; feito numeric := 0;
BEGIN
  FOR r IN SELECT s.endereco_id, s.quantidade, s.descricao FROM wms_saldos s JOIN wms_enderecos e ON e.id = s.endereco_id
           WHERE e.almoxarifado = p_almox AND s.codigo_produto = p_codigo AND s.lote = v_lote ORDER BY s.quantidade DESC FOR UPDATE OF s LOOP
    EXIT WHEN falta <= 0;
    tira := least(falta, r.quantidade);
    UPDATE wms_saldos SET quantidade = quantidade - tira, atualizado_em = now() WHERE endereco_id = r.endereco_id AND codigo_produto = p_codigo AND lote = v_lote;
    DELETE FROM wms_saldos WHERE endereco_id = r.endereco_id AND codigo_produto = p_codigo AND lote = v_lote AND quantidade <= 0;
    INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, origem_id, referencia, observacao, usuario_nome)
      VALUES ('SAIDA', p_almox, p_codigo, v_lote, r.descricao, tira, r.endereco_id, p_referencia, 'Separação', p_usuario);
    falta := falta - tira; feito := feito + tira;
  END LOOP;
  RETURN feito;
END $$;

CREATE OR REPLACE FUNCTION public.wms_trg_req_item_separado() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_req record; a jsonb; v_nome text;
BEGIN
  IF NEW.separado_em IS NULL OR NEW.separado_em IS NOT DISTINCT FROM OLD.separado_em OR jsonb_typeof(NEW.lotes_separados) <> 'array' THEN RETURN NEW; END IF;
  BEGIN
    SELECT numero, origem_fornecedora INTO v_req FROM requisicoes WHERE id = NEW.requisicao_id;
    SELECT coalesce(nullif(p.nome, ''), u.email) INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
    FOR a IN SELECT * FROM jsonb_array_elements(NEW.lotes_separados) LOOP
      PERFORM public._wms_baixar_lote(v_req.origem_fornecedora, NEW.id_produto, a->>'lote', nullif(a->>'quantidade', '')::numeric,
                                      'Requisição ' || coalesce(v_req.numero::text, ''), v_nome);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'WMS: falha ao baixar separação do item %: %', NEW.id, SQLERRM;  -- nunca bloqueia a separação
  END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wms_req_item_separado ON public.requisicao_itens;
CREATE TRIGGER wms_req_item_separado AFTER UPDATE OF separado_em ON public.requisicao_itens FOR EACH ROW EXECUTE FUNCTION public.wms_trg_req_item_separado();

-- Inventário: cada item da lista já nasce com o endereço do WMS (código × lote × almox).
CREATE OR REPLACE FUNCTION public.wms_trg_inv_item_endereco() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.local_fisico IS NULL OR btrim(NEW.local_fisico) = '' THEN
    NEW.local_fisico := public.wms_endereco_sugerido((SELECT almoxarifado FROM inv_inventarios WHERE id = NEW.inventario_id), NEW.codigo_produto, NEW.lote);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wms_inv_item_endereco ON public.inv_itens;
CREATE TRIGGER wms_inv_item_endereco BEFORE INSERT ON public.inv_itens FOR EACH ROW EXECUTE FUNCTION public.wms_trg_inv_item_endereco();

-- Preenche os endereços de um inventário já gerado (itens ainda sem local).
CREATE OR REPLACE FUNCTION public.wms_preencher_inventario(p_inv uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_almox text; n int;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role) OR public.is_gestor(auth.uid())) THEN RAISE EXCEPTION 'Somente administrador ou gestão'; END IF;
  SELECT almoxarifado INTO v_almox FROM inv_inventarios WHERE id = p_inv; IF NOT FOUND THEN RAISE EXCEPTION 'Inventário não encontrado'; END IF;
  UPDATE inv_itens i SET local_fisico = public.wms_endereco_sugerido(v_almox, i.codigo_produto, i.lote)
   WHERE i.inventario_id = p_inv AND (i.local_fisico IS NULL OR btrim(i.local_fisico) = '')
     AND public.wms_endereco_sugerido(v_almox, i.codigo_produto, i.lote) IS NOT NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Ao finalizar o inventário, cada código × lote contado atualiza a posição no WMS (o que não foi contado fica como está).
CREATE OR REPLACE FUNCTION public.wms_aplicar_inventario(p_inv uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; r record; res text; ok int := 0; sem int := 0; v_nome text;
BEGIN
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv; IF NOT FOUND THEN RAISE EXCEPTION 'Inventário não encontrado'; END IF;
  SELECT coalesce(nullif(p.nome, ''), u.email, 'sistema') INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
  FOR r IN SELECT i.codigo_produto, coalesce(i.lote, '') AS lote, max(i.descricao) AS descricao, max(btrim(i.local_fisico)) AS loc,
                  sum(coalesce(i.qtd_final, i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem)) AS qtd
           FROM inv_itens i WHERE i.inventario_id = p_inv
             AND coalesce(i.qtd_final, i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem) IS NOT NULL
           GROUP BY 1, 2 LOOP
    res := public._wms_fixar_posicao(v.almoxarifado, r.codigo_produto, r.lote, r.loc, r.qtd, r.descricao, 'Inventário #' || v.numero, v_nome);
    IF res = 'sem_endereco' THEN sem := sem + 1; ELSE ok := ok + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('inventario', v.numero, 'posicoes', ok, 'sem_endereco', sem);
END $$;

CREATE OR REPLACE FUNCTION public.wms_trg_inv_finalizado() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'finalizado' AND OLD.status IS DISTINCT FROM 'finalizado' THEN
    BEGIN PERFORM public.wms_aplicar_inventario(NEW.id);
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'WMS: falha ao aplicar inventário %: %', NEW.numero, SQLERRM; END;  -- nunca bloqueia o fechamento
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wms_inv_finalizado ON public.inv_inventarios;
CREATE TRIGGER wms_inv_finalizado AFTER UPDATE OF status ON public.inv_inventarios FOR EACH ROW EXECUTE FUNCTION public.wms_trg_inv_finalizado();

REVOKE ALL ON FUNCTION public._wms_resolver_endereco(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._wms_fixar_posicao(text, text, text, text, numeric, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wms_aplicar_inventario(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wms_posicoes(text, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.wms_endereco_sugerido(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.wms_registrar_contagem(text, text, text, text, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._wms_baixar_lote(text, text, text, numeric, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wms_preencher_inventario(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wms_posicoes(text, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wms_endereco_sugerido(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wms_registrar_contagem(text, text, text, text, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wms_preencher_inventario(uuid) TO authenticated;
