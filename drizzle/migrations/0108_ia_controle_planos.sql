-- IA de Controle (Etapa 2): planos de ação propostos pela IA. Nada vira tarefa sem aprovação de um administrador;
-- ao aprovar, a ação é criada em tarefas_operacionais (Planejamento) e o acompanhamento lê o status de lá.

CREATE TABLE IF NOT EXISTS public.ia_controle_propostas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plano_id uuid NOT NULL,                    -- agrupa as ações geradas juntas
  radar_id uuid REFERENCES public.ia_controle_radar(id) ON DELETE SET NULL,
  chave text NOT NULL DEFAULT '',            -- detector de origem (aprendizado)
  diagnostico text,
  titulo text NOT NULL,
  descricao text NOT NULL,
  area text,
  prioridade text NOT NULL DEFAULT 'Media' CHECK (prioridade IN ('Alta', 'Media', 'Baixa')),
  prazo date,
  indicador text,
  link text,
  status text NOT NULL DEFAULT 'proposta' CHECK (status IN ('proposta', 'aprovada', 'rejeitada')),
  motivo_rejeicao text,
  tarefa_id uuid REFERENCES public.tarefas_operacionais(id) ON DELETE SET NULL,
  criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id),
  decidido_por uuid REFERENCES auth.users(id),
  decidido_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ia_controle_propostas_idx ON public.ia_controle_propostas (status, created_at DESC);

ALTER TABLE public.ia_controle_propostas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ia_controle_propostas FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.ia_controle_propostas TO authenticated;
GRANT ALL ON public.ia_controle_propostas TO service_role;
DROP POLICY IF EXISTS ia_controle_propostas_admin ON public.ia_controle_propostas;
CREATE POLICY ia_controle_propostas_admin ON public.ia_controle_propostas FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'ADMINISTRADOR'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'ADMINISTRADOR'::public.app_role));

-- Decisão é final: uma proposta aprovada ou rejeitada não volta nem muda de conteúdo (histórico do aprendizado).
CREATE OR REPLACE FUNCTION public.ia_controle_propostas_imutavel()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status <> 'proposta' THEN
    IF NEW.tarefa_id IS DISTINCT FROM OLD.tarefa_id AND NEW.status = OLD.status AND OLD.tarefa_id IS NULL THEN
      RETURN NEW; -- vínculo da tarefa logo após a aprovação
    END IF;
    RAISE EXCEPTION 'Proposta já decidida não pode ser alterada.';
  END IF;
  IF NEW.status <> 'proposta' THEN
    NEW.decidido_por := auth.uid();
    NEW.decidido_em := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ia_controle_propostas_imutavel ON public.ia_controle_propostas;
CREATE TRIGGER ia_controle_propostas_imutavel BEFORE UPDATE ON public.ia_controle_propostas
  FOR EACH ROW EXECUTE FUNCTION public.ia_controle_propostas_imutavel();
