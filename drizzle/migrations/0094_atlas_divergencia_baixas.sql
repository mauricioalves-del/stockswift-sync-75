-- Vínculo baixa ↔ divergência do Atlas. Quando a baixa vinculada é faturada (NF de baixa registrada) ou executada,
-- a divergência é resolvida automaticamente, com a hipótese do motivo da baixa e o registro na auditoria do Atlas.
CREATE TABLE IF NOT EXISTS public.atlas_divergencia_baixas (
  divergencia_id bigint NOT NULL REFERENCES public.atlas_divergencias(id) ON DELETE CASCADE,
  baixa_id uuid NOT NULL REFERENCES public.baixa_operacional(id) ON DELETE CASCADE,
  vinculado_por uuid DEFAULT auth.uid(), vinculado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (divergencia_id, baixa_id)
);
CREATE INDEX IF NOT EXISTS atlas_div_baixas_baixa_idx ON public.atlas_divergencia_baixas (baixa_id);
ALTER TABLE public.atlas_divergencia_baixas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS div_baixas_ler ON public.atlas_divergencia_baixas;
CREATE POLICY div_baixas_ler ON public.atlas_divergencia_baixas FOR SELECT TO authenticated USING ((SELECT public.usuario_aprovado(auth.uid())));
DROP POLICY IF EXISTS div_baixas_vincular ON public.atlas_divergencia_baixas;
CREATE POLICY div_baixas_vincular ON public.atlas_divergencia_baixas FOR INSERT TO authenticated WITH CHECK ((SELECT public.usuario_aprovado(auth.uid())));
DROP POLICY IF EXISTS div_baixas_desvincular ON public.atlas_divergencia_baixas;
CREATE POLICY div_baixas_desvincular ON public.atlas_divergencia_baixas FOR DELETE TO authenticated USING ((SELECT public.usuario_aprovado(auth.uid())));

CREATE OR REPLACE FUNCTION public.atlas_resolver_por_baixa(p_baixa uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b record; hip text; n integer := 0; d record;
BEGIN
  SELECT * INTO b FROM baixa_operacional WHERE id = p_baixa;
  IF NOT FOUND OR NOT (b.status_fluxo = 'EXECUTADA' OR nullif(btrim(coalesce(b.nfe_baixa_numero, '')), '') IS NOT NULL) THEN RETURN 0; END IF;
  hip := CASE b.motivo_baixa_id::text
    WHEN '9717e486-c7a0-4b3d-9515-272f28adbebd' THEN 'Avaria_Perda' WHEN '4ec6b21a-0744-44c7-a435-fba22872112d' THEN 'Cortesia_Amostra'
    WHEN '11a201ee-9bd3-4eb9-80a7-cd7727d358b6' THEN 'Degustacao_Amostra' WHEN '55187d01-d362-4a9f-9a5f-ad8b5cf9925f' THEN 'Descarte_Operacional'
    WHEN 'e5e043a9-20a5-43ea-9cc5-80de2e903bfd' THEN 'Envio_Laboratorio_Analise' WHEN '2490f52b-9f3b-4045-9eb0-f65ce33788b7' THEN 'Perda_Furto_Registrado'
    WHEN '94fae356-5f30-4d9d-a273-bcd552a396f4' THEN 'Uso_Consumo_Interno' WHEN 'de203fd3-dd2b-4662-bbdc-633c7412d48b' THEN 'Vencimento_Produto'
    WHEN '484912e6-d10e-48fe-8d73-987fe0b53dd0' THEN 'Amostra_Sensorial_Inovacao' ELSE 'Avaria_Perda' END;
  FOR d IN SELECT a.* FROM atlas_divergencias a JOIN atlas_divergencia_baixas v ON v.divergencia_id = a.id WHERE v.baixa_id = p_baixa AND a.status <> 'Resolvida' LOOP
    UPDATE atlas_divergencias SET status = 'Resolvida', hipotese_confirmada = coalesce(hipotese_confirmada, hip), resolvido_em = now(),
      responsavel = coalesce(responsavel, 'Automático · baixa faturada'),
      tempo_resolucao_minutos = greatest(0, round(extract(epoch FROM now() - coalesce(criado_em, now())) / 60)),
      solucao_aplicada = concat_ws(' · ', 'Baixa operacional faturada', coalesce(b.quantidade::text || ' ' || coalesce(b.unidade, 'un'), NULL),
        CASE WHEN b.nfe_baixa_numero IS NOT NULL THEN 'NF de baixa ' || b.nfe_baixa_numero || coalesce('/' || b.nfe_baixa_serie, '') END,
        coalesce(to_char(coalesce(b.nfe_baixa_data, b.data_execucao), 'DD/MM/YYYY'), to_char(now(), 'DD/MM/YYYY')))
    WHERE id = d.id;
    INSERT INTO atlas_log_auditoria (username, acao, entidade, entidade_id, detalhes, criado_em)
      VALUES ('sistema', 'resolucao_automatica_baixa', 'divergencia', d.id::text, jsonb_build_object('baixa_id', p_baixa, 'hipotese', hip, 'nf', b.nfe_baixa_numero, 'status_baixa', b.status_fluxo), now());
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Gatilho na baixa: ao ser faturada (NF de baixa) ou executada
CREATE OR REPLACE FUNCTION public.atlas_baixa_faturada_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.status_fluxo = 'EXECUTADA' AND OLD.status_fluxo IS DISTINCT FROM 'EXECUTADA')
     OR (nullif(btrim(coalesce(NEW.nfe_baixa_numero, '')), '') IS NOT NULL AND nullif(btrim(coalesce(OLD.nfe_baixa_numero, '')), '') IS NULL) THEN
    PERFORM public.atlas_resolver_por_baixa(NEW.id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS atlas_baixa_faturada ON public.baixa_operacional;
CREATE TRIGGER atlas_baixa_faturada AFTER UPDATE OF status_fluxo, nfe_baixa_numero ON public.baixa_operacional FOR EACH ROW EXECUTE FUNCTION public.atlas_baixa_faturada_trg();

-- Gatilho no vínculo: se a baixa já estiver faturada, resolve na hora
CREATE OR REPLACE FUNCTION public.atlas_vinculo_baixa_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.atlas_resolver_por_baixa(NEW.baixa_id); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS atlas_vinculo_baixa ON public.atlas_divergencia_baixas;
CREATE TRIGGER atlas_vinculo_baixa AFTER INSERT ON public.atlas_divergencia_baixas FOR EACH ROW EXECUTE FUNCTION public.atlas_vinculo_baixa_trg();

REVOKE ALL ON FUNCTION public.atlas_resolver_por_baixa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atlas_resolver_por_baixa(uuid) TO authenticated;
