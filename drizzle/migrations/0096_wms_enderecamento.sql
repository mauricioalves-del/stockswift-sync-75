-- WMS · Endereçamento de estoque a partir dos locais físicos registrados nas contagens de inventário.
-- Endereço = almoxarifado + código (ex.: Fábrica · rua B, nível 2 = "B2"; áreas: CAMARA-FRIA, ILHA, RECEBIMENTO).
-- Saldo por endereço (SKU + lote + endereço) e movimentos com trilha completa (quem, quando, de onde, para onde).

CREATE TABLE IF NOT EXISTS public.wms_enderecos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  almoxarifado text NOT NULL,
  codigo text NOT NULL,
  tipo text NOT NULL DEFAULT 'estante' CHECK (tipo IN ('estante','porta_palete','camara_fria','area','recebimento','expedicao','quarentena','outro')),
  rua text, nivel text, descricao text,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(), criado_por uuid DEFAULT auth.uid(),
  UNIQUE (almoxarifado, codigo)
);

-- De-para: texto livre digitado na contagem -> endereço padronizado
CREATE TABLE IF NOT EXISTS public.wms_de_para (
  almoxarifado text NOT NULL,
  texto text NOT NULL,
  endereco_id uuid REFERENCES public.wms_enderecos(id) ON DELETE SET NULL,
  ignorar boolean NOT NULL DEFAULT false,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (almoxarifado, texto)
);

CREATE TABLE IF NOT EXISTS public.wms_saldos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endereco_id uuid NOT NULL REFERENCES public.wms_enderecos(id) ON DELETE CASCADE,
  codigo_produto text NOT NULL, lote text NOT NULL DEFAULT '',
  descricao text, unidade text,
  quantidade numeric NOT NULL DEFAULT 0,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (endereco_id, codigo_produto, lote)
);
CREATE INDEX IF NOT EXISTS wms_saldos_prod_idx ON public.wms_saldos (codigo_produto, lote);

CREATE TABLE IF NOT EXISTS public.wms_movimentos (
  id bigserial PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('ENTRADA','TRANSFERENCIA','SAIDA','AJUSTE','INVENTARIO')),
  almoxarifado text NOT NULL,
  codigo_produto text NOT NULL, lote text NOT NULL DEFAULT '', descricao text,
  quantidade numeric NOT NULL,
  origem_id uuid REFERENCES public.wms_enderecos(id) ON DELETE SET NULL,
  destino_id uuid REFERENCES public.wms_enderecos(id) ON DELETE SET NULL,
  referencia text, observacao text,
  usuario_id uuid DEFAULT auth.uid(), usuario_nome text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wms_mov_prod_idx ON public.wms_movimentos (codigo_produto, lote, criado_em DESC);
CREATE INDEX IF NOT EXISTS wms_mov_data_idx ON public.wms_movimentos (almoxarifado, criado_em DESC);

ALTER TABLE public.wms_enderecos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wms_de_para ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wms_saldos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wms_movimentos ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['wms_enderecos','wms_de_para','wms_saldos','wms_movimentos'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS wms_ler ON public.%I', t);
    EXECUTE format('CREATE POLICY wms_ler ON public.%I FOR SELECT TO authenticated USING ((SELECT public.usuario_aprovado(auth.uid())))', t);
  END LOOP;
  -- cadastro de endereços e de-para: administrador ou gestão
  FOREACH t IN ARRAY ARRAY['wms_enderecos','wms_de_para'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS wms_gestao ON public.%I', t);
    EXECUTE format('CREATE POLICY wms_gestao ON public.%I FOR ALL TO authenticated USING ((SELECT public.has_role(auth.uid(), ''ADMINISTRADOR''::app_role)) OR (SELECT public.is_gestor(auth.uid()))) WITH CHECK ((SELECT public.has_role(auth.uid(), ''ADMINISTRADOR''::app_role)) OR (SELECT public.is_gestor(auth.uid())))', t);
  END LOOP;
END $$;
-- saldos e movimentos só mudam pelas funções abaixo (SECURITY DEFINER)

-- Normaliza o texto livre do inventário para um código de endereço (NULL quando não reconhece)
CREATE OR REPLACE FUNCTION public.wms_normalizar_local(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN t ~ '^(PRATELEIRA\s+)?[A-Z]\s*[0-9]{1,2}$' THEN regexp_replace(regexp_replace(t, '^PRATELEIRA\s+', ''), '\s+', '', 'g')
    WHEN t ~ '^[A-Z][0-9]{1,2}([ ,;/+]+[A-Z][0-9]{1,2})+$' THEN substring(t from '^([A-Z][0-9]{1,2})')
    WHEN t ~ 'C[AÂ]MARA\s*FRIA' THEN 'CAMARA-FRIA'
    WHEN t ~ '^ILHA' THEN 'ILHA'
    WHEN t ~ '^RECEBIMENTO' THEN 'RECEBIMENTO'
    WHEN t ~ '^EXPEDI' THEN 'EXPEDICAO'
    ELSE NULL END
  FROM (SELECT upper(btrim(coalesce(p, ''))) AS t) x
$$;

CREATE OR REPLACE FUNCTION public.wms_tipo_por_codigo(c text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN c = 'CAMARA-FRIA' THEN 'camara_fria' WHEN c = 'ILHA' THEN 'area' WHEN c = 'RECEBIMENTO' THEN 'recebimento'
              WHEN c = 'EXPEDICAO' THEN 'expedicao' WHEN c ~ '^[A-Z][0-9]{1,2}$' THEN 'estante' ELSE 'outro' END
$$;

-- Usuário com escrita no WMS: qualquer usuário aprovado que não seja só consulta
CREATE OR REPLACE FUNCTION public.wms_pode_movimentar() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_aprovado(auth.uid()) AND NOT public.has_role(auth.uid(), 'CONSULTA'::app_role)
$$;

-- Movimentar: ENTRADA (destino), SAIDA (origem), TRANSFERENCIA (origem -> destino), AJUSTE (destino, quantidade com sinal)
CREATE OR REPLACE FUNCTION public.wms_movimentar(p_tipo text, p_produto text, p_lote text, p_qtd numeric, p_origem uuid, p_destino uuid,
  p_descricao text DEFAULT NULL, p_unidade text DEFAULT NULL, p_referencia text DEFAULT NULL, p_obs text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lote text := coalesce(btrim(p_lote), ''); v_almox text; s numeric; v_id bigint; v_nome text; eo record; ed record;
BEGIN
  IF NOT public.wms_pode_movimentar() THEN RAISE EXCEPTION 'Sem permissão para movimentar no WMS'; END IF;
  IF p_produto IS NULL OR btrim(p_produto) = '' THEN RAISE EXCEPTION 'Informe o SKU'; END IF;
  IF p_qtd IS NULL OR p_qtd = 0 OR (p_tipo <> 'AJUSTE' AND p_qtd < 0) THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  IF p_tipo IN ('SAIDA','TRANSFERENCIA') AND p_origem IS NULL THEN RAISE EXCEPTION 'Informe o endereço de origem'; END IF;
  IF p_tipo IN ('ENTRADA','TRANSFERENCIA','AJUSTE') AND p_destino IS NULL THEN RAISE EXCEPTION 'Informe o endereço de destino'; END IF;
  IF p_tipo = 'TRANSFERENCIA' AND p_origem = p_destino THEN RAISE EXCEPTION 'Origem e destino iguais'; END IF;
  IF p_origem IS NOT NULL THEN SELECT * INTO eo FROM wms_enderecos WHERE id = p_origem; IF NOT FOUND THEN RAISE EXCEPTION 'Endereço de origem não existe'; END IF; END IF;
  IF p_destino IS NOT NULL THEN SELECT * INTO ed FROM wms_enderecos WHERE id = p_destino; IF NOT FOUND OR NOT ed.ativo THEN RAISE EXCEPTION 'Endereço de destino inexistente ou inativo'; END IF; END IF;
  IF p_tipo = 'TRANSFERENCIA' AND eo.almoxarifado <> ed.almoxarifado THEN RAISE EXCEPTION 'Transferência entre almoxarifados é feita no ERP; aqui só entre endereços do mesmo almoxarifado'; END IF;
  v_almox := coalesce(eo.almoxarifado, ed.almoxarifado);
  IF p_tipo IN ('SAIDA','TRANSFERENCIA') THEN
    SELECT quantidade INTO s FROM wms_saldos WHERE endereco_id = p_origem AND codigo_produto = p_produto AND lote = v_lote FOR UPDATE;
    IF coalesce(s, 0) < p_qtd THEN RAISE EXCEPTION 'Saldo insuficiente no endereço de origem (disponível: %)', coalesce(s, 0); END IF;
    UPDATE wms_saldos SET quantidade = quantidade - p_qtd, atualizado_em = now() WHERE endereco_id = p_origem AND codigo_produto = p_produto AND lote = v_lote;
    DELETE FROM wms_saldos WHERE endereco_id = p_origem AND codigo_produto = p_produto AND lote = v_lote AND quantidade <= 0;
  END IF;
  IF p_tipo IN ('ENTRADA','TRANSFERENCIA','AJUSTE') THEN
    INSERT INTO wms_saldos (endereco_id, codigo_produto, lote, descricao, unidade, quantidade)
      VALUES (p_destino, p_produto, v_lote, p_descricao, p_unidade, p_qtd)
      ON CONFLICT (endereco_id, codigo_produto, lote) DO UPDATE SET quantidade = wms_saldos.quantidade + EXCLUDED.quantidade,
        descricao = coalesce(EXCLUDED.descricao, wms_saldos.descricao), unidade = coalesce(EXCLUDED.unidade, wms_saldos.unidade), atualizado_em = now();
    SELECT quantidade INTO s FROM wms_saldos WHERE endereco_id = p_destino AND codigo_produto = p_produto AND lote = v_lote;
    IF s < 0 THEN RAISE EXCEPTION 'Ajuste deixaria saldo negativo no endereço (%).', s; END IF;
    DELETE FROM wms_saldos WHERE endereco_id = p_destino AND codigo_produto = p_produto AND lote = v_lote AND quantidade = 0;
  END IF;
  SELECT coalesce(nullif(p.nome, ''), u.email) INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
  INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, origem_id, destino_id, referencia, observacao, usuario_nome)
    VALUES (p_tipo, v_almox, p_produto, v_lote, p_descricao, p_qtd, p_origem, p_destino, nullif(btrim(p_referencia), ''), nullif(btrim(p_obs), ''), v_nome)
    RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- Cria endereços a partir dos locais digitados nas contagens (reconhecidos automaticamente) e registra o de-para.
CREATE OR REPLACE FUNCTION public.wms_sincronizar_locais() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n_end int; n_dp int; n_pend int;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role) OR public.is_gestor(auth.uid()) OR auth.uid() IS NULL) THEN RAISE EXCEPTION 'Somente administrador ou gestão'; END IF;
  WITH l AS (
    SELECT DISTINCT v.almoxarifado, btrim(i.local_fisico) AS texto, public.wms_normalizar_local(i.local_fisico) AS cod
    FROM inv_itens i JOIN inv_inventarios v ON v.id = i.inventario_id WHERE nullif(btrim(i.local_fisico), '') IS NOT NULL)
  INSERT INTO wms_enderecos (almoxarifado, codigo, tipo, rua, nivel, descricao)
  SELECT DISTINCT almoxarifado, cod, public.wms_tipo_por_codigo(cod),
    CASE WHEN cod ~ '^[A-Z][0-9]{1,2}$' THEN left(cod, 1) END, CASE WHEN cod ~ '^[A-Z][0-9]{1,2}$' THEN substr(cod, 2) END,
    CASE cod WHEN 'CAMARA-FRIA' THEN 'Câmara fria' WHEN 'ILHA' THEN 'Ilha central' WHEN 'RECEBIMENTO' THEN 'Área de recebimento' WHEN 'EXPEDICAO' THEN 'Área de expedição' END
  FROM l WHERE cod IS NOT NULL ON CONFLICT (almoxarifado, codigo) DO NOTHING;
  GET DIAGNOSTICS n_end = ROW_COUNT;
  INSERT INTO wms_de_para (almoxarifado, texto, endereco_id)
  SELECT DISTINCT v.almoxarifado, btrim(i.local_fisico), e.id
  FROM inv_itens i JOIN inv_inventarios v ON v.id = i.inventario_id
  LEFT JOIN wms_enderecos e ON e.almoxarifado = v.almoxarifado AND e.codigo = public.wms_normalizar_local(i.local_fisico)
  WHERE nullif(btrim(i.local_fisico), '') IS NOT NULL
  ON CONFLICT (almoxarifado, texto) DO UPDATE SET endereco_id = coalesce(wms_de_para.endereco_id, EXCLUDED.endereco_id);
  GET DIAGNOSTICS n_dp = ROW_COUNT;
  SELECT count(*) INTO n_pend FROM wms_de_para WHERE endereco_id IS NULL AND NOT ignorar;
  RETURN jsonb_build_object('enderecos_criados', n_end, 'textos', n_dp, 'pendentes', n_pend);
END $$;

-- Carga do saldo por endereço a partir de um inventário (quantidade final de cada lote no local registrado).
-- Substitui o saldo endereçado do almoxarifado e registra movimentos INVENTARIO.
CREATE OR REPLACE FUNCTION public.wms_carregar_inventario(p_inv uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; n int := 0; sem int := 0; r record; v_nome text;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role) OR public.is_gestor(auth.uid()) OR auth.uid() IS NULL) THEN RAISE EXCEPTION 'Somente administrador ou gestão'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv; IF NOT FOUND THEN RAISE EXCEPTION 'Inventário não encontrado'; END IF;
  PERFORM public.wms_sincronizar_locais();
  SELECT coalesce(nullif(p.nome, ''), u.email, 'sistema') INTO v_nome FROM auth.users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = auth.uid();
  DELETE FROM wms_saldos s USING wms_enderecos e WHERE e.id = s.endereco_id AND e.almoxarifado = v.almoxarifado;
  FOR r IN
    SELECT dp.endereco_id, i.codigo_produto, coalesce(i.lote, '') AS lote, max(i.descricao) AS descricao, max(i.unidade) AS unidade,
           sum(coalesce(i.qtd_final, i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem, 0)) AS qtd
    FROM inv_itens i JOIN wms_de_para dp ON dp.almoxarifado = v.almoxarifado AND dp.texto = btrim(i.local_fisico)
    WHERE i.inventario_id = p_inv AND dp.endereco_id IS NOT NULL AND NOT dp.ignorar
    GROUP BY 1, 2, 3 HAVING sum(coalesce(i.qtd_final, i.qtd_terceira, i.qtd_recontagem, i.qtd_contagem, 0)) > 0
  LOOP
    INSERT INTO wms_saldos (endereco_id, codigo_produto, lote, descricao, unidade, quantidade) VALUES (r.endereco_id, r.codigo_produto, r.lote, r.descricao, r.unidade, r.qtd);
    INSERT INTO wms_movimentos (tipo, almoxarifado, codigo_produto, lote, descricao, quantidade, destino_id, referencia, observacao, usuario_nome)
      VALUES ('INVENTARIO', v.almoxarifado, r.codigo_produto, r.lote, r.descricao, r.qtd, r.endereco_id, 'Inventário #' || v.numero, 'Carga do saldo endereçado pelo inventário', v_nome);
    n := n + 1;
  END LOOP;
  SELECT count(*) INTO sem FROM inv_itens i LEFT JOIN wms_de_para dp ON dp.almoxarifado = v.almoxarifado AND dp.texto = btrim(i.local_fisico)
    WHERE i.inventario_id = p_inv AND coalesce(i.qtd_final, i.qtd_contagem, 0) > 0 AND (dp.endereco_id IS NULL OR dp.ignorar);
  RETURN jsonb_build_object('inventario', v.numero, 'almoxarifado', v.almoxarifado, 'saldos', n, 'itens_sem_endereco', sem);
END $$;

REVOKE ALL ON FUNCTION public.wms_movimentar(text, text, text, numeric, uuid, uuid, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.wms_sincronizar_locais() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.wms_carregar_inventario(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wms_movimentar(text, text, text, numeric, uuid, uuid, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wms_sincronizar_locais() TO authenticated;
GRANT EXECUTE ON FUNCTION public.wms_carregar_inventario(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wms_pode_movimentar() TO authenticated;
GRANT SELECT ON public.wms_enderecos, public.wms_de_para, public.wms_saldos, public.wms_movimentos TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.wms_enderecos, public.wms_de_para TO authenticated;
