-- Transferências do Atlas alimentadas pela integração diária do ERP (movimentacoes_erp, carregada via API todo dia).
-- Cada transferência interna aparece no ERP duas vezes com o mesmo Doc: no almoxarifado de origem (saída) e no de
-- destino (entrada). Só a saída = transferência sem entrada (pendente). Substitui a dependência do livro-caixa manual,
-- que parou em 14/08 e fazia o diagnóstico ver "transferência pendente" em tudo.

CREATE OR REPLACE FUNCTION public._erp_almox_atlas(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN t ~ 'processo' THEN 'Almox_SP_Processo'
    WHEN t ~ 'qualidade' THEN 'Almox_SP_Qualidade'
    WHEN t ~ 'degusta' THEN 'Almox_SP_Degustacao'
    WHEN t ~ 'cbkk' THEN 'Almox_SP_CBKK'
    WHEN t ~ 'ibirapuera' THEN 'Almox_SP_Ibirapuera'
    WHEN t ~ '(nacoes|ativacao 2|arivacao 2)' THEN 'Almox_SP_Nacoes'
    WHEN t ~ 'ativa' THEN 'Almox_SP_Ativacao'
    WHEN t ~ 'box ?2' THEN 'Almox_Box_2'
    WHEN t ~ 'box' THEN 'Almox_Box'
    WHEN t ~ 'origin' THEN 'Almox_PA_Origin'
    WHEN t ~ 'eldorado' THEN 'Almox ElDorado'
    WHEN t ~ 'patio' THEN 'Almox_SP_PatioPaulista'
    WHEN t ~ '(\(para\)|^para$| para$|almox - para)' THEN 'Almox_PA_Para'
    WHEN t ~ 'loja' THEN 'Almox_SP_Loja'
    WHEN t ~ 'fr?abrica' THEN 'Almox_SP_Fabrica'
  END
  FROM (SELECT lower(translate(coalesce(p, ''), 'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ', 'aaaaeeiooouc' || 'aaaaeeiooouc')) t) x
$$;

CREATE OR REPLACE FUNCTION public.atlas_sincronizar_transferencias_erp(p_desde date DEFAULT current_date - 120) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE novas integer := 0; atual integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_gestor(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à gestão' USING ERRCODE = '42501'; END IF;
  CREATE TEMP TABLE _tr ON COMMIT DROP AS
  WITH m AS (
    SELECT e.doc, e.id_produto sku, max(e.descricao) descricao, nullif(btrim(coalesce(e.id_lote, '')), '') lote, e.desc_movimento,
           _erp_almox_atlas(split_part(regexp_replace(e.desc_movimento, '-+\s*>', '|'), '|', 1)) origem,
           _erp_almox_atlas(split_part(regexp_replace(e.desc_movimento, '-+\s*>', '|'), '|', 2)) destino,
           _erp_almox_atlas(e.desc_almox) lado, min(e.data) data, sum(abs(e.qtd)) qtd
      FROM movimentacoes_erp e
     WHERE e.data >= p_desde AND e.desc_movimento ~ '-+\s*>' AND e.doc IS NOT NULL AND e.id_produto IS NOT NULL
     GROUP BY e.doc, e.id_produto, nullif(btrim(coalesce(e.id_lote, '')), ''), e.desc_movimento, e.desc_almox)
  SELECT doc documento, sku, max(descricao) descricao, lote, max(origem) almoxarifado_origem, max(destino) almoxarifado_destino,
         min(data) FILTER (WHERE lado = origem) data_saida, min(data) FILTER (WHERE lado = destino) data_entrada,
         coalesce(max(qtd) FILTER (WHERE lado = origem), max(qtd)) quantidade
    FROM m WHERE origem IS NOT NULL AND destino IS NOT NULL AND origem <> destino
   GROUP BY doc, sku, lote;

  UPDATE atlas_transferencias t SET data_entrada = coalesce(t.data_entrada, r.data_entrada), data_saida = coalesce(t.data_saida, r.data_saida),
         almoxarifado_origem = coalesce(t.almoxarifado_origem, r.almoxarifado_origem), almoxarifado_destino = coalesce(t.almoxarifado_destino, r.almoxarifado_destino),
         quantidade = coalesce(t.quantidade, r.quantidade), descricao = coalesce(t.descricao, r.descricao)
    FROM _tr r
   WHERE t.documento = r.documento AND t.sku = r.sku AND coalesce(t.lote, '') = coalesce(r.lote, '')
     AND (t.data_entrada IS DISTINCT FROM coalesce(t.data_entrada, r.data_entrada) OR t.almoxarifado_destino IS NULL OR t.data_saida IS NULL);
  GET DIAGNOSTICS atual = ROW_COUNT;

  INSERT INTO atlas_transferencias (sku, descricao, documento, lote, almoxarifado_origem, almoxarifado_destino, data_saida, data_entrada, quantidade)
  SELECT r.sku, r.descricao, r.documento, r.lote, r.almoxarifado_origem, r.almoxarifado_destino, coalesce(r.data_saida, r.data_entrada), r.data_entrada, r.quantidade
    FROM _tr r
   WHERE NOT EXISTS (SELECT 1 FROM atlas_transferencias t WHERE t.documento = r.documento AND t.sku = r.sku AND coalesce(t.lote, '') = coalesce(r.lote, ''));
  GET DIAGNOSTICS novas = ROW_COUNT;

  RETURN jsonb_build_object('lidas', (SELECT count(*) FROM _tr), 'novas', novas, 'atualizadas', atual,
    'pendentes', (SELECT count(*) FROM _tr WHERE data_entrada IS NULL), 'desde', p_desde);
END $$;
REVOKE ALL ON FUNCTION public.atlas_sincronizar_transferencias_erp(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atlas_sincronizar_transferencias_erp(date) TO authenticated;

-- Todo dia, depois da carga da integração do ERP (≈12h de Brasília)
DO $$ BEGIN
  PERFORM cron.unschedule('atlas-transferencias-erp') FROM cron.job WHERE jobname = 'atlas-transferencias-erp';
  PERFORM cron.schedule('atlas-transferencias-erp', '30 16 * * *', 'select public.atlas_sincronizar_transferencias_erp()');
END $$;
