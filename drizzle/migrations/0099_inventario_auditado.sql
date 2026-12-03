-- Inventário auditado (boas práticas de contagem independente):
--  1) 1ª contagem por SKU: ao fechar todos os lotes do SKU, dentro da tolerância → CONFORME (final = 1ª);
--     fora da tolerância → vai NA HORA para a fila de recontagem de OUTRA dupla (sem esperar a gestão encerrar a contagem).
--  2) Recontagem (2ª) cega e independente: quem fez a 1ª contagem do item não reconta. Duplas que já concluíram a 1ª
--     contagem recebem a fila primeiro; no modo "dividir dupla" um membro conta e o outro já reconta.
--  3) 1ª = 2ª (total do SKU) → DIVERGÊNCIA CONFIRMADA (é diferença real de estoque; final = 2ª, sem 3ª contagem).
--     1ª ≠ 2ª → fila da 3ª contagem para o responsável definido no planejamento (dupla independente ou Administrador).
--  4) Só o Administrador finaliza o inventário e gera o fechamento; finalização com pendência exige justificativa.
--  5) Trilha de auditoria imutável (inv_eventos) de cada passo do fluxo.
-- Inventários já finalizados ficam com fluxo_auditado = false (regras antigas preservadas; padronização em 0100).

ALTER TABLE public.inv_inventarios
  ADD COLUMN IF NOT EXISTS fluxo_auditado boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS modo_recontagem text NOT NULL DEFAULT 'outra_dupla',
  ADD COLUMN IF NOT EXISTS terceira_dupla_id uuid REFERENCES public.inv_duplas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS justificativa_finalizacao text;
DO $$ BEGIN
  ALTER TABLE public.inv_inventarios ADD CONSTRAINT inv_inventarios_modo_recontagem_chk CHECK (modo_recontagem IN ('outra_dupla','dividir_dupla'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
UPDATE public.inv_inventarios SET fluxo_auditado = false WHERE status IN ('finalizado','cancelado') AND fluxo_auditado;

ALTER TABLE public.inv_itens
  ADD COLUMN IF NOT EXISTS recontagem_liberada_em timestamptz,
  ADD COLUMN IF NOT EXISTS terceira_liberada_em timestamptz,
  ADD COLUMN IF NOT EXISTS dupla_terceira_id uuid REFERENCES public.inv_duplas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS etapa_auditoria text,
  ADD COLUMN IF NOT EXISTS origem_c2 text,
  ADD COLUMN IF NOT EXISTS origem_c3 text,
  ADD COLUMN IF NOT EXISTS final_forcado boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS inv_itens_sku_idx ON public.inv_itens (inventario_id, codigo_produto);
CREATE INDEX IF NOT EXISTS inv_itens_terc_idx ON public.inv_itens (inventario_id, dupla_terceira_id);

-- Trilha de auditoria (somente leitura para a gestão; gravada apenas pelas funções abaixo)
CREATE TABLE IF NOT EXISTS public.inv_eventos (
  id bigserial PRIMARY KEY,
  inventario_id uuid NOT NULL REFERENCES public.inv_inventarios(id) ON DELETE CASCADE,
  codigo_produto text,
  evento text NOT NULL,
  detalhe jsonb,
  usuario uuid DEFAULT auth.uid(),
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inv_eventos_inv_idx ON public.inv_eventos (inventario_id, em);
ALTER TABLE public.inv_eventos ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.inv_eventos TO authenticated;
GRANT ALL ON public.inv_eventos TO service_role;
DROP POLICY IF EXISTS "gestao le eventos" ON public.inv_eventos;
CREATE POLICY "gestao le eventos" ON public.inv_eventos FOR SELECT TO authenticated USING (public.is_gestor(auth.uid()));

CREATE OR REPLACE FUNCTION public._inv_evento(p_inv uuid, p_codigo text, p_evento text, p_detalhe jsonb DEFAULT NULL) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO inv_eventos (inventario_id, codigo_produto, evento, detalhe, usuario) VALUES (p_inv, p_codigo, p_evento, p_detalhe, auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.inv_sou_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT COALESCE(public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role), false) $$;

-- Dupla que recontará o SKU: a definida no planejamento para a dupla que contou (se independente); senão a dupla
-- livre (já concluiu a 1ª contagem) com menos recontagens pendentes; no modo dividir_dupla a própria dupla pode
-- recontar (a independência fica por pessoa). NULL = fila sem dono (a próxima dupla que concluir assume).
CREATE OR REPLACE FUNCTION public._inv_destino_recontagem(p_inv uuid, p_codigo text) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; cont uuid; pref uuid; esc uuid; nada uuid := '00000000-0000-0000-0000-000000000000';
BEGIN
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv;
  SELECT i.dupla_id INTO cont FROM inv_itens i WHERE i.inventario_id = p_inv AND i.codigo_produto = p_codigo AND i.dupla_id IS NOT NULL
   ORDER BY i.contado_em NULLS LAST LIMIT 1;
  SELECT d.recontada_por INTO pref FROM inv_duplas d WHERE d.id = cont;
  IF pref IS NOT NULL AND (pref IS DISTINCT FROM cont OR v.modo_recontagem = 'dividir_dupla') THEN RETURN pref; END IF;
  SELECT d.id INTO esc FROM inv_duplas d
   WHERE d.inventario_id = p_inv AND d.id <> COALESCE(cont, nada)
     AND (d.reconta OR d.contagem_concluida_em IS NOT NULL OR v.modo_recontagem = 'dividir_dupla')
   ORDER BY (d.contagem_concluida_em IS NULL AND NOT d.reconta),
            (SELECT count(*) FROM inv_itens x WHERE x.inventario_id = p_inv AND x.dupla_recontagem_id = d.id AND x.recontagem_liberada_em IS NOT NULL AND x.qtd_recontagem IS NULL),
            d.nome
   LIMIT 1;
  IF esc IS NULL AND v.modo_recontagem = 'dividir_dupla' THEN esc := cont; END IF;
  RETURN esc;
END $$;

-- Avalia o SKU e move o fluxo (1ª → recontagem → divergência confirmada ou 3ª → resolvido).
-- p_encerrar: lotes sem 1ª contagem contam como 0 (encerramento da contagem pela gestão).
CREATE OR REPLACE FUNCTION public._inv_avaliar_sku(p_inv uuid, p_codigo text, p_encerrar boolean DEFAULT false) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; s record; dest uuid; dentro boolean;
BEGIN
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv;
  IF NOT FOUND OR NOT v.fluxo_auditado THEN RETURN NULL; END IF;
  SELECT count(*) n, sum(qtd_sistema) sis,
         bool_or(qtd_contagem IS NULL) falta1, sum(COALESCE(qtd_contagem, 0)) c1,
         bool_or(qtd_recontagem IS NULL) falta2, bool_or(qtd_recontagem IS NOT NULL) algum2, sum(COALESCE(qtd_recontagem, 0)) c2,
         bool_or(qtd_terceira IS NULL) falta3, bool_or(qtd_terceira IS NOT NULL) algum3,
         bool_or(recontagem_liberada_em IS NOT NULL) lib2, bool_or(terceira_liberada_em IS NOT NULL) lib3,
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
END $$;

-- Quando uma dupla conclui a 1ª contagem, assume a fila de recontagem sem dono e a de duplas que ainda estão contando
CREATE OR REPLACE FUNCTION public._inv_rebalancear(p_inv uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; dest uuid; n integer := 0;
BEGIN
  FOR r IN
    SELECT i.codigo_produto, max(i.dupla_recontagem_id::text)::uuid atual
      FROM inv_itens i
     WHERE i.inventario_id = p_inv AND i.recontagem_liberada_em IS NOT NULL
     GROUP BY i.codigo_produto
    HAVING bool_and(i.qtd_recontagem IS NULL)
  LOOP
    IF r.atual IS NOT NULL AND EXISTS (SELECT 1 FROM inv_duplas d WHERE d.id = r.atual AND (d.contagem_concluida_em IS NOT NULL OR d.reconta)) THEN CONTINUE; END IF;
    UPDATE inv_itens SET dupla_recontagem_id = NULL WHERE inventario_id = p_inv AND codigo_produto = r.codigo_produto;
    dest := _inv_destino_recontagem(p_inv, r.codigo_produto);
    IF dest IS NOT DISTINCT FROM r.atual THEN
      UPDATE inv_itens SET dupla_recontagem_id = r.atual WHERE inventario_id = p_inv AND codigo_produto = r.codigo_produto; CONTINUE;
    END IF;
    UPDATE inv_itens SET dupla_recontagem_id = dest WHERE inventario_id = p_inv AND codigo_produto = r.codigo_produto;
    PERFORM _inv_evento(p_inv, r.codigo_produto, 'RECONTAGEM_REDISTRIBUIDA', jsonb_build_object('de', r.atual, 'para', dest));
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Tarefas da minha dupla: contagem, recontagem (só SKUs liberados e que não contei) e 3ª contagem
CREATE OR REPLACE FUNCTION public.inv_minhas_tarefas(p_inv uuid, p_fase text)
RETURNS TABLE (id uuid, codigo_produto text, descricao text, lote text, grupo text, unidade text, origem_item text, qtd numeric, identificado boolean,
               registrado_em timestamptz, dupla text, sistema numeric, observacao text, criado_por_mim boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT i.id, i.codigo_produto, i.descricao, i.lote, i.grupo, i.unidade, i.origem_item,
         CASE p_fase WHEN 'recontagem' THEN i.qtd_recontagem WHEN 'terceira' THEN i.qtd_terceira ELSE i.qtd_contagem END,
         CASE WHEN p_fase = 'recontagem' THEN i.identificado_recontagem ELSE NULL END,
         CASE p_fase WHEN 'recontagem' THEN i.recontado_em WHEN 'terceira' THEN i.terceira_em ELSE i.contado_em END,
         d.nome,
         CASE WHEN public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role) THEN i.qtd_sistema END,
         CASE WHEN p_fase = 'terceira' THEN i.terceira_obs ELSE i.observacao END, i.created_by = auth.uid()
  FROM inv_itens i
  JOIN inv_inventarios v ON v.id = i.inventario_id
  JOIN inv_duplas d ON d.id = CASE p_fase WHEN 'recontagem' THEN i.dupla_recontagem_id WHEN 'terceira' THEN i.dupla_terceira_id ELSE i.dupla_id END
  WHERE i.inventario_id = p_inv AND d.id IN (SELECT inv_minhas_duplas(p_inv))
    AND (p_fase <> 'recontagem' OR (CASE WHEN v.fluxo_auditado THEN i.recontagem_liberada_em IS NOT NULL ELSE i.divergente IS TRUE END))
    AND (p_fase <> 'terceira' OR i.terceira_liberada_em IS NOT NULL)
    -- independência: quem contou (ou recontou) um lote do SKU não vê o SKU na etapa seguinte
    AND (p_fase = 'contagem' OR NOT v.fluxo_auditado OR NOT EXISTS (
          SELECT 1 FROM inv_itens o WHERE o.inventario_id = p_inv AND o.codigo_produto = i.codigo_produto
             AND (o.contado_por = auth.uid() OR (p_fase = 'terceira' AND o.recontado_por = auth.uid()))))
  ORDER BY i.grupo NULLS LAST, i.codigo_produto, i.lote
$$;

-- Registro de contagem / recontagem / 3ª contagem
CREATE OR REPLACE FUNCTION public.inv_registrar(p_item uuid, p_fase text, p_qtd numeric, p_identificado boolean DEFAULT NULL, p_obs text DEFAULT NULL) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i record; v record; minha boolean; res text;
BEGIN
  SELECT * INTO i FROM inv_itens WHERE id = p_item; IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = i.inventario_id;
  IF p_fase = 'terceira' THEN
    IF p_qtd IS NULL THEN
      UPDATE inv_itens SET terceira_obs = nullif(btrim(p_obs), '') WHERE id = p_item AND (public.inv_sou_admin() OR dupla_terceira_id IN (SELECT inv_minhas_duplas(i.inventario_id)));
      RETURN NULL;
    END IF;
    PERFORM public.inv_registrar_terceira(p_item, p_qtd, p_obs);
    RETURN (SELECT etapa_auditoria FROM inv_itens WHERE id = p_item);
  END IF;
  minha := (CASE WHEN p_fase = 'recontagem' THEN i.dupla_recontagem_id ELSE i.dupla_id END) IN (SELECT inv_minhas_duplas(i.inventario_id));
  IF NOT COALESCE(minha, false) THEN RAISE EXCEPTION 'Item não está na lista da sua dupla'; END IF;
  IF p_qtd IS NULL THEN UPDATE inv_itens SET observacao = nullif(btrim(p_obs), '') WHERE id = p_item; RETURN NULL; END IF;
  IF p_qtd < 0 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;

  IF NOT v.fluxo_auditado THEN -- regra antiga (inventários anteriores ao fluxo auditado)
    IF p_fase = 'recontagem' THEN
      IF v.status <> 'em_recontagem' THEN RAISE EXCEPTION 'A recontagem não está aberta'; END IF;
      IF p_identificado IS NULL THEN RAISE EXCEPTION 'Informe se o produto foi identificado na 2ª contagem'; END IF;
      UPDATE inv_itens SET qtd_recontagem = p_qtd, identificado_recontagem = p_identificado, recontado_por = auth.uid(), recontado_em = now(),
        qtd_final = public.inv_final_item(i.qtd_sistema, i.qtd_contagem, p_qtd, i.qtd_terceira, i.qtd_faturada),
        observacao = COALESCE(nullif(btrim(p_obs), ''), observacao) WHERE id = p_item;
    ELSE
      IF v.status NOT IN ('lista_gerada','em_contagem') THEN RAISE EXCEPTION 'A contagem não está aberta'; END IF;
      UPDATE inv_itens SET qtd_contagem = p_qtd, contado_por = auth.uid(), contado_em = now(), observacao = COALESCE(nullif(btrim(p_obs), ''), observacao) WHERE id = p_item;
      IF v.status = 'lista_gerada' THEN UPDATE inv_inventarios SET status = 'em_contagem' WHERE id = v.id; END IF;
    END IF;
    RETURN public.inv_status_sku(i.inventario_id, i.codigo_produto, p_fase);
  END IF;

  IF p_fase = 'recontagem' THEN
    IF v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'O inventário está fechado'; END IF;
    IF i.recontagem_liberada_em IS NULL THEN RAISE EXCEPTION 'Este SKU não está liberado para recontagem'; END IF;
    IF EXISTS (SELECT 1 FROM inv_itens o WHERE o.inventario_id = i.inventario_id AND o.codigo_produto = i.codigo_produto AND o.contado_por = auth.uid()) THEN
      RAISE EXCEPTION 'Independência da recontagem: quem fez a 1ª contagem deste SKU não pode recontá-lo'; END IF;
    IF EXISTS (SELECT 1 FROM inv_itens o WHERE o.inventario_id = i.inventario_id AND o.codigo_produto = i.codigo_produto AND o.qtd_terceira IS NOT NULL) THEN
      RAISE EXCEPTION 'A 3ª contagem deste SKU já começou; a recontagem está travada para auditoria'; END IF;
    UPDATE inv_itens SET qtd_recontagem = p_qtd, identificado_recontagem = COALESCE(p_identificado, true), recontado_por = auth.uid(), recontado_em = now(),
      origem_c2 = 'contagem', observacao = COALESCE(nullif(btrim(p_obs), ''), observacao) WHERE id = p_item;
    IF i.qtd_recontagem IS NULL THEN PERFORM _inv_evento(i.inventario_id, i.codigo_produto, 'RECONTAGEM', jsonb_build_object('lote', i.lote, 'qtd', p_qtd));
    ELSE PERFORM _inv_evento(i.inventario_id, i.codigo_produto, 'RECONTAGEM_CORRIGIDA', jsonb_build_object('lote', i.lote, 'de', i.qtd_recontagem, 'para', p_qtd)); END IF;
    res := _inv_avaliar_sku(i.inventario_id, i.codigo_produto);
    RETURN CASE res WHEN 'AGUARDANDO_RECONTAGEM' THEN 'PENDENTE' ELSE 'RECONTADO' END;  -- recontagem cega: não revela o resultado
  END IF;

  IF v.status NOT IN ('lista_gerada','em_contagem') THEN RAISE EXCEPTION 'A contagem não está aberta'; END IF;
  IF EXISTS (SELECT 1 FROM inv_itens o WHERE o.inventario_id = i.inventario_id AND o.codigo_produto = i.codigo_produto AND o.qtd_recontagem IS NOT NULL) THEN
    RAISE EXCEPTION 'A recontagem deste SKU já começou; a 1ª contagem está travada para auditoria'; END IF;
  UPDATE inv_itens SET qtd_contagem = p_qtd, contado_por = auth.uid(), contado_em = now(), observacao = COALESCE(nullif(btrim(p_obs), ''), observacao) WHERE id = p_item;
  IF i.qtd_contagem IS NOT NULL AND i.qtd_contagem <> p_qtd THEN
    PERFORM _inv_evento(i.inventario_id, i.codigo_produto, 'CONTAGEM_CORRIGIDA', jsonb_build_object('lote', i.lote, 'de', i.qtd_contagem, 'para', p_qtd)); END IF;
  IF v.status = 'lista_gerada' THEN UPDATE inv_inventarios SET status = 'em_contagem' WHERE id = v.id; END IF;
  res := _inv_avaliar_sku(i.inventario_id, i.codigo_produto);
  RETURN CASE res WHEN 'OK' THEN 'OK' WHEN 'DIVERGENTE' THEN 'DIVERGENTE' ELSE 'PENDENTE' END;
END $$;

-- 3ª contagem: responsável do planejamento (dupla independente) ou Administrador. NULL desfaz a 3ª do lote.
CREATE OR REPLACE FUNCTION public.inv_registrar_terceira(p_item uuid, p_qtd numeric, p_obs text DEFAULT NULL) RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i record; v record; fim numeric; adm boolean := public.inv_sou_admin();
BEGIN
  SELECT * INTO i FROM inv_itens WHERE id = p_item; IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = i.inventario_id;
  IF p_qtd IS NOT NULL AND p_qtd < 0 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  IF NOT v.fluxo_auditado THEN
    IF NOT adm THEN RAISE EXCEPTION 'Somente o Administrador lança a 3ª contagem'; END IF;
    IF v.status <> 'em_recontagem' THEN RAISE EXCEPTION 'A 3ª contagem só pode ser lançada com o inventário em recontagem'; END IF;
    fim := public.inv_final_item(i.qtd_sistema, i.qtd_contagem, i.qtd_recontagem, p_qtd, i.qtd_faturada);
    UPDATE inv_itens SET qtd_terceira = p_qtd, terceira_por = CASE WHEN p_qtd IS NULL THEN NULL ELSE auth.uid() END,
      terceira_em = CASE WHEN p_qtd IS NULL THEN NULL ELSE now() END, terceira_obs = nullif(btrim(p_obs), ''),
      qtd_final = CASE WHEN p_qtd IS NULL AND i.qtd_recontagem IS NULL THEN NULL ELSE fim END
    WHERE id = p_item;
    RETURN fim;
  END IF;

  IF v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'O inventário está fechado'; END IF;
  IF NOT adm THEN
    IF i.terceira_liberada_em IS NULL THEN RAISE EXCEPTION 'Este SKU não está na fila da 3ª contagem'; END IF;
    IF i.dupla_terceira_id IS NULL OR i.dupla_terceira_id NOT IN (SELECT inv_minhas_duplas(i.inventario_id)) THEN
      RAISE EXCEPTION 'A 3ª contagem deste inventário é do responsável definido no planejamento'; END IF;
    IF EXISTS (SELECT 1 FROM inv_itens o WHERE o.inventario_id = i.inventario_id AND o.codigo_produto = i.codigo_produto AND auth.uid() IN (o.contado_por, o.recontado_por)) THEN
      RAISE EXCEPTION 'Independência da 3ª contagem: quem fez a 1ª ou a 2ª contagem deste SKU não pode fazer a 3ª'; END IF;
  ELSIF i.terceira_liberada_em IS NULL THEN
    IF i.recontagem_liberada_em IS NULL THEN RAISE EXCEPTION 'O SKU precisa estar em recontagem para receber a 3ª contagem'; END IF;
    UPDATE inv_itens SET terceira_liberada_em = now(), dupla_terceira_id = v.terceira_dupla_id WHERE inventario_id = i.inventario_id AND codigo_produto = i.codigo_produto;
    PERFORM _inv_evento(i.inventario_id, i.codigo_produto, 'TERCEIRA_POR_DECISAO_ADMIN', jsonb_build_object('lote', i.lote));
  END IF;
  UPDATE inv_itens SET qtd_terceira = p_qtd, terceira_por = CASE WHEN p_qtd IS NULL THEN NULL ELSE auth.uid() END,
    terceira_em = CASE WHEN p_qtd IS NULL THEN NULL ELSE now() END, terceira_obs = COALESCE(nullif(btrim(p_obs), ''), terceira_obs),
    origem_c3 = CASE WHEN p_qtd IS NULL THEN NULL ELSE 'contagem' END
  WHERE id = p_item;
  PERFORM _inv_evento(i.inventario_id, i.codigo_produto, CASE WHEN p_qtd IS NULL THEN 'TERCEIRA_DESFEITA' ELSE 'TERCEIRA' END,
    jsonb_build_object('lote', i.lote, 'de', i.qtd_terceira, 'para', p_qtd, 'obs', nullif(btrim(p_obs), '')));
  PERFORM _inv_avaliar_sku(i.inventario_id, i.codigo_produto);
  SELECT qtd_final INTO fim FROM inv_itens WHERE id = p_item;
  RETURN fim;
END $$;

-- Inclusão manual de lote (fora da lista) em qualquer etapa
CREATE OR REPLACE FUNCTION public.inv_adicionar_manual(p_inv uuid, p_codigo text, p_lote text, p_qtd numeric, p_fase text DEFAULT 'contagem', p_identificado boolean DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; d uuid; d2 uuid; d3 uuid; novo uuid; desc_ text; un text; sist numeric; custo numeric; grp text;
BEGIN
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv; IF NOT FOUND THEN RAISE EXCEPTION 'Inventário não encontrado'; END IF;
  IF p_qtd IS NULL OR p_qtd < 0 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  IF p_fase = 'recontagem' THEN
    IF v.fluxo_auditado THEN
      IF v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'O inventário está fechado'; END IF;
      SELECT max(dupla_recontagem_id::text)::uuid INTO d FROM inv_itens WHERE inventario_id = p_inv AND codigo_produto = p_codigo AND recontagem_liberada_em IS NOT NULL
         AND dupla_recontagem_id IN (SELECT inv_minhas_duplas(p_inv));
      IF d IS NULL THEN RAISE EXCEPTION 'Este SKU não está na sua recontagem'; END IF;
      IF EXISTS (SELECT 1 FROM inv_itens o WHERE o.inventario_id = p_inv AND o.codigo_produto = p_codigo AND (o.contado_por = auth.uid() OR o.qtd_terceira IS NOT NULL)) THEN
        RAISE EXCEPTION 'Recontagem deste SKU indisponível para você (independência ou 3ª contagem iniciada)'; END IF;
    ELSE
      IF v.status <> 'em_recontagem' THEN RAISE EXCEPTION 'A recontagem não está aberta'; END IF;
      SELECT id INTO d FROM inv_duplas WHERE inventario_id = p_inv AND reconta AND id IN (SELECT inv_minhas_duplas(p_inv)) LIMIT 1;
    END IF;
  ELSIF p_fase = 'terceira' THEN
    IF NOT v.fluxo_auditado OR v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'A 3ª contagem não está aberta'; END IF;
    SELECT max(dupla_recontagem_id::text)::uuid, max(dupla_terceira_id::text)::uuid INTO d2, d3 FROM inv_itens WHERE inventario_id = p_inv AND codigo_produto = p_codigo AND terceira_liberada_em IS NOT NULL;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM inv_itens WHERE inventario_id = p_inv AND codigo_produto = p_codigo AND terceira_liberada_em IS NOT NULL) THEN RAISE EXCEPTION 'Este SKU não está na fila da 3ª contagem'; END IF;
    IF NOT public.inv_sou_admin() AND (d3 IS NULL OR d3 NOT IN (SELECT inv_minhas_duplas(p_inv))) THEN RAISE EXCEPTION 'A 3ª contagem deste SKU é de outro responsável'; END IF;
    d := COALESCE(d3, d2);
  ELSE
    IF v.status NOT IN ('lista_gerada','em_contagem') THEN RAISE EXCEPTION 'A contagem não está aberta'; END IF;
    SELECT id INTO d FROM inv_duplas WHERE inventario_id = p_inv AND conta AND id IN (SELECT inv_minhas_duplas(p_inv)) LIMIT 1;
    IF v.fluxo_auditado AND EXISTS (SELECT 1 FROM inv_itens o WHERE o.inventario_id = p_inv AND o.codigo_produto = p_codigo AND o.qtd_recontagem IS NOT NULL) THEN
      RAISE EXCEPTION 'A recontagem deste SKU já começou; inclua o lote pela recontagem'; END IF;
  END IF;
  IF d IS NULL AND NOT (p_fase = 'terceira' AND public.inv_sou_admin()) THEN RAISE EXCEPTION 'Você não está em uma dupla desta etapa'; END IF;
  IF EXISTS (SELECT 1 FROM inv_itens WHERE inventario_id = p_inv AND codigo_produto = p_codigo AND lote = COALESCE(p_lote, '')) THEN
    RAISE EXCEPTION 'Produto e lote já estão na lista do inventário'; END IF;
  SELECT max(descricao), max(unidade), COALESCE(sum(quantidade), 0), max(custo_unitario) INTO desc_, un, sist, custo
    FROM estoque_sistemico WHERE origem = v.almoxarifado AND id_produto = p_codigo AND COALESCE(lote, '') = COALESCE(p_lote, '');
  IF desc_ IS NULL THEN SELECT descricao, unidade, custo_unitario INTO desc_, un, custo FROM atlas_produtos WHERE sku = p_codigo; END IF;
  IF desc_ IS NULL THEN SELECT max(descricao) INTO desc_ FROM estoque_sistemico WHERE id_produto = p_codigo; END IF;
  IF desc_ IS NULL THEN RAISE EXCEPTION 'Produto % não encontrado no cadastro', p_codigo; END IF;
  SELECT grupo INTO grp FROM grupo_produtos WHERE codigo_produto = p_codigo LIMIT 1;
  INSERT INTO inv_itens (inventario_id, dupla_id, codigo_produto, descricao, lote, grupo, unidade, qtd_sistema, custo_unitario, origem_item)
  VALUES (p_inv, CASE WHEN p_fase = 'contagem' THEN d END, p_codigo, desc_, COALESCE(p_lote, ''), grp, un, COALESCE(sist, 0), custo, 'manual')
  RETURNING id INTO novo;
  IF p_fase = 'recontagem' THEN
    UPDATE inv_itens SET divergente = true, dupla_recontagem_id = d, recontagem_liberada_em = CASE WHEN v.fluxo_auditado THEN now() END,
      qtd_recontagem = p_qtd, identificado_recontagem = COALESCE(p_identificado, true), recontado_por = auth.uid(), recontado_em = now(),
      origem_c2 = 'contagem', qtd_final = CASE WHEN v.fluxo_auditado THEN NULL ELSE p_qtd END WHERE id = novo;
  ELSIF p_fase = 'terceira' THEN
    UPDATE inv_itens SET divergente = true, dupla_recontagem_id = d2, recontagem_liberada_em = now(), terceira_liberada_em = now(), dupla_terceira_id = d3,
      qtd_terceira = p_qtd, terceira_por = auth.uid(), terceira_em = now(), origem_c3 = 'contagem' WHERE id = novo;
  ELSE
    UPDATE inv_itens SET qtd_contagem = p_qtd, contado_por = auth.uid(), contado_em = now() WHERE id = novo;
  END IF;
  IF v.fluxo_auditado THEN
    PERFORM _inv_evento(p_inv, p_codigo, 'LOTE_MANUAL', jsonb_build_object('fase', p_fase, 'lote', COALESCE(p_lote, ''), 'qtd', p_qtd));
    PERFORM _inv_avaliar_sku(p_inv, p_codigo);
  END IF;
  IF v.status = 'lista_gerada' THEN UPDATE inv_inventarios SET status = 'em_contagem' WHERE id = v.id; END IF;
  RETURN novo;
END $$;

CREATE OR REPLACE FUNCTION public.inv_remover_manual(p_item uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i record; v record;
BEGIN
  SELECT * INTO i FROM inv_itens WHERE id = p_item; IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = i.inventario_id;
  IF i.origem_item <> 'manual' THEN RAISE EXCEPTION 'Só é possível remover itens incluídos manualmente'; END IF;
  IF NOT public.is_gestor(auth.uid()) AND NOT (COALESCE(i.dupla_id, i.dupla_recontagem_id) IN (SELECT inv_minhas_duplas(i.inventario_id))) AND i.created_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Item de outra dupla'; END IF;
  IF v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'Inventário fechado'; END IF;
  DELETE FROM inv_itens WHERE id = p_item;
  IF v.fluxo_auditado THEN
    PERFORM _inv_evento(i.inventario_id, i.codigo_produto, 'LOTE_MANUAL_REMOVIDO', jsonb_build_object('lote', i.lote));
    PERFORM _inv_avaliar_sku(i.inventario_id, i.codigo_produto);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.inv_concluir(p_inv uuid, p_fase text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record;
BEGIN
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv;
  IF p_fase = 'recontagem' THEN
    UPDATE inv_duplas SET recontagem_concluida_em = now() WHERE inventario_id = p_inv AND (reconta OR v.fluxo_auditado) AND id IN (SELECT inv_minhas_duplas(p_inv));
  ELSIF p_fase = 'contagem' THEN
    UPDATE inv_duplas SET contagem_concluida_em = now() WHERE inventario_id = p_inv AND conta AND id IN (SELECT inv_minhas_duplas(p_inv));
    IF v.fluxo_auditado THEN
      PERFORM _inv_evento(p_inv, NULL, 'DUPLA_CONCLUIU_CONTAGEM', (SELECT jsonb_agg(nome) FROM inv_duplas WHERE inventario_id = p_inv AND id IN (SELECT inv_minhas_duplas(p_inv))));
      PERFORM _inv_rebalancear(p_inv);
    END IF;
  END IF;
END $$;

-- Encerrar a 1ª contagem (gestão): lotes não contados contam como 0 e o SKU segue para recontagem.
-- No fluxo auditado não finaliza sozinho: a finalização é do Administrador.
CREATE OR REPLACE FUNCTION public.inv_apurar(p_inv uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; r record; n integer := 0; rec uuid[]; it record; k integer := 0; esc uuid;
BEGIN
  IF NOT public.is_gestor(auth.uid()) THEN RAISE EXCEPTION 'Somente a gestão encerra a contagem'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv FOR UPDATE;
  IF v.fluxo_auditado THEN
    IF v.status NOT IN ('lista_gerada','em_contagem') THEN RAISE EXCEPTION 'A 1ª contagem já foi encerrada'; END IF;
    FOR r IN SELECT DISTINCT codigo_produto FROM inv_itens WHERE inventario_id = p_inv LOOP
      PERFORM _inv_avaliar_sku(p_inv, r.codigo_produto, true);
    END LOOP;
    UPDATE inv_inventarios SET status = 'em_recontagem', apurado_em = now() WHERE id = p_inv;
    SELECT count(DISTINCT codigo_produto) INTO n FROM inv_itens WHERE inventario_id = p_inv AND etapa_auditoria IN ('AGUARDANDO_RECONTAGEM','AGUARDANDO_TERCEIRA');
    PERFORM _inv_evento(p_inv, NULL, 'CONTAGEM_ENCERRADA', jsonb_build_object('skus_pendentes', n));
    RETURN n;
  END IF;
  -- regra antiga
  WITH s AS (SELECT codigo_produto, sum(qtd_sistema) sis, sum(COALESCE(qtd_contagem, 0)) cont, bool_or(qtd_contagem IS NULL) falta FROM inv_itens WHERE inventario_id = p_inv GROUP BY codigo_produto)
  UPDATE inv_itens i SET divergente = (s.falta OR CASE WHEN s.sis = 0 THEN s.cont <> 0 ELSE abs(s.cont - s.sis) / abs(s.sis) * 100 > v.tolerancia_pct END)
  FROM s WHERE i.inventario_id = p_inv AND i.codigo_produto = s.codigo_produto;
  UPDATE inv_itens SET qtd_final = qtd_contagem WHERE inventario_id = p_inv AND divergente IS FALSE;
  SELECT array_agg(id ORDER BY nome) INTO rec FROM inv_duplas WHERE inventario_id = p_inv AND reconta;
  IF rec IS NULL THEN RAISE EXCEPTION 'Defina ao menos uma dupla de recontagem'; END IF;
  FOR it IN SELECT i.id, i.dupla_id, d.recontada_por FROM inv_itens i LEFT JOIN inv_duplas d ON d.id = i.dupla_id WHERE i.inventario_id = p_inv AND i.divergente ORDER BY i.grupo, i.codigo_produto LOOP
    esc := it.recontada_por;
    IF esc IS NULL THEN
      FOR j IN 0 .. array_length(rec, 1) - 1 LOOP
        IF rec[((k + j) % array_length(rec, 1)) + 1] IS DISTINCT FROM it.dupla_id THEN esc := rec[((k + j) % array_length(rec, 1)) + 1]; k := k + j + 1; EXIT; END IF;
      END LOOP;
    END IF;
    UPDATE inv_itens SET dupla_recontagem_id = COALESCE(esc, rec[1]) WHERE id = it.id; n := n + 1;
  END LOOP;
  UPDATE inv_inventarios SET status = 'em_recontagem', apurado_em = now() WHERE id = p_inv;
  RETURN n;
END $$;

-- Finalização: só o Administrador. Pendências (sem 2ª, 1ª ≠ 2ª sem 3ª) só com p_forcar + justificativa.
DROP FUNCTION IF EXISTS public.inv_finalizar(uuid, boolean);
CREATE OR REPLACE FUNCTION public.inv_finalizar(p_inv uuid, p_forcar boolean DEFAULT false, p_justificativa text DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; r record; pend integer := 0; just text := nullif(btrim(p_justificativa), '');
BEGIN
  IF NOT public.inv_sou_admin() THEN RAISE EXCEPTION 'Somente o Administrador finaliza o inventário'; END IF;
  SELECT * INTO v FROM inv_inventarios WHERE id = p_inv FOR UPDATE;
  IF v.status NOT IN ('lista_gerada','em_contagem','em_recontagem') THEN RAISE EXCEPTION 'O inventário não está aberto'; END IF;
  IF v.fluxo_auditado THEN
    FOR r IN SELECT DISTINCT codigo_produto FROM inv_itens WHERE inventario_id = p_inv LOOP PERFORM _inv_avaliar_sku(p_inv, r.codigo_produto, true); END LOOP;
    SELECT count(DISTINCT codigo_produto) INTO pend FROM inv_itens WHERE inventario_id = p_inv
       AND COALESCE(etapa_auditoria, '') NOT IN ('CONFORME','DIVERGENCIA_CONFIRMADA','RESOLVIDO_TERCEIRA');
  ELSE
    SELECT count(DISTINCT codigo_produto) INTO pend FROM inv_itens WHERE inventario_id = p_inv AND divergente AND qtd_recontagem IS NULL;
  END IF;
  IF pend > 0 AND NOT p_forcar THEN RAISE EXCEPTION 'Há % SKU(s) com recontagem ou 3ª contagem pendente', pend; END IF;
  IF pend > 0 AND (just IS NULL OR length(just) < 10) THEN RAISE EXCEPTION 'Informe a justificativa (mín. 10 caracteres) para finalizar com % SKU(s) pendente(s)', pend; END IF;
  IF v.fluxo_auditado THEN
    FOR r IN SELECT codigo_produto, max(etapa_auditoria) etapa FROM inv_itens WHERE inventario_id = p_inv
              AND COALESCE(etapa_auditoria, '') NOT IN ('CONFORME','DIVERGENCIA_CONFIRMADA','RESOLVIDO_TERCEIRA') GROUP BY codigo_produto LOOP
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
END $$;

-- Guarda: finalizar e vincular o fechamento oficial são exclusivos do Administrador (vale para qualquer caminho de escrita)
CREATE OR REPLACE FUNCTION public.inv_inventarios_guarda() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.inv_sou_admin() THEN RETURN NEW; END IF;
  IF NEW.status = 'finalizado' AND OLD.status IS DISTINCT FROM 'finalizado' THEN RAISE EXCEPTION 'Somente o Administrador finaliza o inventário'; END IF;
  IF NEW.fechamento_id IS DISTINCT FROM OLD.fechamento_id THEN RAISE EXCEPTION 'Somente o Administrador gera o fechamento oficial do inventário'; END IF;
  IF OLD.status = 'finalizado' AND NEW.status IS DISTINCT FROM 'finalizado' THEN RAISE EXCEPTION 'Somente o Administrador reabre um inventário finalizado'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS inv_inventarios_guarda ON public.inv_inventarios;
CREATE TRIGGER inv_inventarios_guarda BEFORE UPDATE OF status, fechamento_id ON public.inv_inventarios FOR EACH ROW EXECUTE FUNCTION public.inv_inventarios_guarda();

-- Sinalização de lotes e locais passam a enxergar a 3ª contagem
CREATE OR REPLACE FUNCTION public.inv_sinalizacao_lotes(p_inv uuid, p_fase text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.equipe_aprovada_para_leitura(auth.uid()) THEN RAISE EXCEPTION 'acesso negado' USING ERRCODE='42501'; END IF;
 IF p_fase NOT IN ('contagem','recontagem','terceira') OR p_fase IS NULL THEN RAISE EXCEPTION 'fase invalida'; END IF;
 IF p_fase = 'terceira' THEN RETURN '{}'::jsonb; END IF;  -- 3ª contagem é cega até o fechamento
 RETURN (
 WITH tarefas AS (
 SELECT i.id, i.codigo_produto, i.qtd_sistema,
 CASE WHEN p_fase='recontagem' THEN i.qtd_recontagem ELSE i.qtd_contagem END AS qtd
 FROM public.inv_itens i
 WHERE i.inventario_id=p_inv AND (p_fase<>'recontagem' OR i.divergente IS TRUE)
 AND (public.has_role(auth.uid(),'ADMINISTRADOR'::public.app_role)
 OR CASE WHEN p_fase='recontagem' THEN i.dupla_recontagem_id ELSE i.dupla_id END IN (SELECT public.inv_minhas_duplas(p_inv)))
 ), concluidos AS (SELECT codigo_produto FROM tarefas GROUP BY codigo_produto HAVING bool_and(qtd IS NOT NULL))
 SELECT coalesce(jsonb_object_agg(t.id::text, CASE WHEN t.qtd<t.qtd_sistema THEN 'NEG' WHEN t.qtd>t.qtd_sistema THEN 'POS' ELSE 'OK' END),'{}'::jsonb)
 FROM tarefas t JOIN concluidos c USING(codigo_produto) WHERE t.qtd_sistema IS NOT NULL
 );
END $function$;

CREATE OR REPLACE FUNCTION public.inv_locais(p_inv uuid)
RETURNS TABLE(id uuid, local_fisico text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT i.id, i.local_fisico FROM inv_itens i
  WHERE i.inventario_id = p_inv AND i.local_fisico IS NOT NULL
    AND (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role)
         OR i.dupla_id IN (SELECT inv_minhas_duplas(p_inv)) OR i.dupla_recontagem_id IN (SELECT inv_minhas_duplas(p_inv))
         OR i.dupla_terceira_id IN (SELECT inv_minhas_duplas(p_inv)))
$$;

CREATE OR REPLACE FUNCTION public.inv_definir_local(p_item uuid, p_local text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE i record;
BEGIN
  SELECT * INTO i FROM inv_itens WHERE id = p_item; IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  IF NOT (public.has_role(auth.uid(), 'ADMINISTRADOR'::app_role)
          OR COALESCE(i.dupla_id IN (SELECT inv_minhas_duplas(i.inventario_id)), false)
          OR COALESCE(i.dupla_recontagem_id IN (SELECT inv_minhas_duplas(i.inventario_id)), false)
          OR COALESCE(i.dupla_terceira_id IN (SELECT inv_minhas_duplas(i.inventario_id)), false)) THEN
    RAISE EXCEPTION 'Item não está na lista da sua dupla';
  END IF;
  UPDATE inv_itens SET local_fisico = nullif(left(btrim(p_local), 120), '') WHERE id = p_item;
END $$;

-- Painel em tempo real da gestão: resumo do fluxo por etapa (sem esperar as duplas concluírem)
CREATE OR REPLACE FUNCTION public.inv_resumo_fluxo(p_inv uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN NOT public.is_gestor(auth.uid()) THEN NULL ELSE (
    SELECT jsonb_build_object(
      'skus', count(*),
      'etapas', COALESCE((SELECT jsonb_object_agg(e, n) FROM (SELECT COALESCE(etapa, 'PENDENTE_CONTAGEM') e, count(*) n FROM (
                  SELECT codigo_produto, max(etapa_auditoria) etapa FROM inv_itens WHERE inventario_id = p_inv GROUP BY codigo_produto) a GROUP BY 1) b), '{}'::jsonb),
      'ultimo_evento', (SELECT max(em) FROM inv_eventos WHERE inventario_id = p_inv))
    FROM (SELECT DISTINCT codigo_produto FROM inv_itens WHERE inventario_id = p_inv) s) END
$$;

REVOKE ALL ON FUNCTION public._inv_evento(uuid, text, text, jsonb), public._inv_destino_recontagem(uuid, text), public._inv_avaliar_sku(uuid, text, boolean), public._inv_rebalancear(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_finalizar(uuid, boolean, text), public.inv_sou_admin(), public.inv_resumo_fluxo(uuid), public.inv_inventarios_guarda() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inv_finalizar(uuid, boolean, text), public.inv_sou_admin(), public.inv_resumo_fluxo(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inv_minhas_tarefas(uuid, text), public.inv_registrar(uuid, text, numeric, boolean, text), public.inv_registrar_terceira(uuid, numeric, text),
  public.inv_adicionar_manual(uuid, text, text, numeric, text, boolean), public.inv_remover_manual(uuid), public.inv_concluir(uuid, text), public.inv_apurar(uuid) TO authenticated;
