-- Cadastro de endereço do WMS pela tela de conferência, quando o item está num local fora do mapeamento.
-- Mesma permissão de quem movimenta o WMS; o código é padronizado (wms_normalizar_local) quando possível.
CREATE OR REPLACE FUNCTION public.wms_cadastrar_endereco(p_almox text, p_codigo text, p_tipo text DEFAULT NULL, p_descricao text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := upper(nullif(btrim(coalesce(p_codigo, '')), '')); v_cod text; v_id uuid; v_tipo text;
BEGIN
  IF NOT public.wms_pode_movimentar() THEN RAISE EXCEPTION 'Sem permissão para cadastrar endereço no WMS'; END IF;
  IF p_almox IS NULL OR t IS NULL THEN RAISE EXCEPTION 'Informe o almoxarifado e o código do endereço'; END IF;
  IF length(t) > 40 THEN RAISE EXCEPTION 'Código de endereço muito longo (máx. 40)'; END IF;
  v_cod := coalesce(public.wms_normalizar_local(t), t);
  v_tipo := CASE WHEN p_tipo IN ('estante','porta_palete','camara_fria','area','recebimento','expedicao','quarentena','outro') THEN p_tipo ELSE public.wms_tipo_por_codigo(v_cod) END;
  INSERT INTO wms_enderecos (almoxarifado, codigo, tipo, rua, nivel, descricao, criado_por)
  VALUES (p_almox, v_cod, coalesce(v_tipo, 'outro'),
          CASE WHEN v_cod ~ '^[A-Z][0-9]{1,2}$' THEN left(v_cod, 1) END, CASE WHEN v_cod ~ '^[A-Z][0-9]{1,2}$' THEN substr(v_cod, 2) END,
          nullif(left(btrim(coalesce(p_descricao, '')), 200), ''), auth.uid())
  ON CONFLICT (almoxarifado, codigo) DO UPDATE SET ativo = true, descricao = coalesce(wms_enderecos.descricao, EXCLUDED.descricao)
  RETURNING id INTO v_id;
  INSERT INTO wms_de_para (almoxarifado, texto, endereco_id) VALUES (p_almox, t, v_id)
    ON CONFLICT (almoxarifado, texto) DO UPDATE SET endereco_id = EXCLUDED.endereco_id, ignorar = false, atualizado_em = now();
  RETURN jsonb_build_object('id', v_id, 'codigo', v_cod);
END $$;
REVOKE ALL ON FUNCTION public.wms_cadastrar_endereco(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wms_cadastrar_endereco(text, text, text, text) TO authenticated;
