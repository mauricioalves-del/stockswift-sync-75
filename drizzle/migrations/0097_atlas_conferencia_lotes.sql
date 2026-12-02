-- Conferência de Lotes (Contagem Cíclica): contagem física lote a lote das divergências abertas, no padrão do
-- inventário (Cont1 por lote). Ao confirmar, as divergências do SKU × almox são resolvidas como
-- "Item Ajustado por Inventário" e a planilha Modelo_Inventário fica disponível para o ajuste no ERP.

INSERT INTO public.atlas_hipoteses (codigo, nome, descricao, peso_padrao, ativo)
VALUES ('Item_Ajustado_Inventario', 'Item Ajustado por Inventário',
        'Divergência conferida lote a lote na Conferência de Lotes e ajustada no estoque pelo padrão de inventário (Cont1 por lote).', 20, true)
ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome, descricao = EXCLUDED.descricao, ativo = true;

CREATE TABLE IF NOT EXISTS public.atlas_conf_lotes (
  id bigserial PRIMARY KEY,
  sku text NOT NULL,
  descricao text,
  almoxarifado text NOT NULL,           -- código Atlas (Almox_...)
  origem_estoque text NOT NULL,         -- origem no estoque sistêmico (Alm_...)
  divergencia_ids bigint[] NOT NULL DEFAULT '{}',
  divergencia_qtd numeric NOT NULL DEFAULT 0,  -- soma das divergências apontadas
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'confirmada', 'cancelada')),
  total_sistema numeric,
  total_contado numeric,
  diferenca numeric,
  observacao text,
  criado_por uuid DEFAULT auth.uid(),
  criado_por_nome text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  confirmado_por uuid,
  confirmado_por_nome text,
  confirmado_em timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS atlas_conf_lotes_um_rascunho ON public.atlas_conf_lotes (sku, almoxarifado) WHERE status = 'rascunho';
CREATE INDEX IF NOT EXISTS atlas_conf_lotes_status ON public.atlas_conf_lotes (status, confirmado_em DESC);

CREATE TABLE IF NOT EXISTS public.atlas_conf_lotes_itens (
  id bigserial PRIMARY KEY,
  conferencia_id bigint NOT NULL REFERENCES public.atlas_conf_lotes(id) ON DELETE CASCADE,
  lote text NOT NULL DEFAULT '',
  validade date,
  qtd_sistema numeric NOT NULL DEFAULT 0,
  qtd_contada numeric,                   -- NULL = ainda não contado
  lote_novo boolean NOT NULL DEFAULT false,  -- lote encontrado no físico que não existe no sistema
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conferencia_id, lote)
);

ALTER TABLE public.atlas_conf_lotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atlas_conf_lotes_itens ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.atlas_pode_conferir() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_aprovado(auth.uid()) AND NOT public.has_role(auth.uid(), 'CONSULTA'::app_role)
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['atlas_conf_lotes', 'atlas_conf_lotes_itens'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS conf_ler ON public.%I', t);
    EXECUTE format('CREATE POLICY conf_ler ON public.%I FOR SELECT TO authenticated USING ((SELECT public.usuario_aprovado(auth.uid())))', t);
    EXECUTE format('DROP POLICY IF EXISTS conf_gravar ON public.%I', t);
    EXECUTE format('CREATE POLICY conf_gravar ON public.%I FOR ALL TO authenticated USING ((SELECT public.atlas_pode_conferir())) WITH CHECK ((SELECT public.atlas_pode_conferir()))', t);
  END LOOP;
END $$;
