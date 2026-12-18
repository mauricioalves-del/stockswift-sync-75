-- IA de Controle (Etapa 1): Radar de Atenção diário, chat analista e aprendizado por feedback.
-- Tudo é exclusivo de administradores (ADMINISTRADOR), garantido por RLS — não só pela tela.

CREATE TABLE IF NOT EXISTS public.ia_controle_radar (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data date NOT NULL,
  chave text NOT NULL,                      -- detector (ex.: shelf.vencidos); base do aprendizado
  pilar text NOT NULL,
  titulo text NOT NULL,
  descricao text NOT NULL,
  severidade smallint NOT NULL CHECK (severidade BETWEEN 1 AND 3),
  origem text NOT NULL CHECK (origem IN ('regra', 'anomalia', 'previsao')),
  metrica jsonb NOT NULL DEFAULT '{}'::jsonb,
  link text,
  peso numeric NOT NULL DEFAULT 1,          -- peso aprendido com o feedback no momento do cálculo
  prioridade numeric NOT NULL DEFAULT 1,    -- severidade × peso
  status text NOT NULL DEFAULT 'novo' CHECK (status IN ('novo', 'em_analise', 'resolvido', 'descartado')),
  status_por uuid REFERENCES auth.users(id),
  status_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (data, chave)
);
CREATE INDEX IF NOT EXISTS ia_controle_radar_data_idx ON public.ia_controle_radar (data DESC, prioridade DESC);

CREATE TABLE IF NOT EXISTS public.ia_controle_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data date NOT NULL,
  pontos integer NOT NULL DEFAULT 0,
  resumo text,
  falhas jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ia_controle_execucoes_idx ON public.ia_controle_execucoes (created_at DESC);

-- Feedback dos administradores: 👍 (+1) / 👎 (−1) em pontos do radar e respostas do chat.
CREATE TABLE IF NOT EXISTS public.ia_controle_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alvo_tipo text NOT NULL CHECK (alvo_tipo IN ('radar', 'resposta', 'proposta')),
  alvo_id uuid,
  chave text NOT NULL DEFAULT '',
  nota smallint NOT NULL CHECK (nota IN (-1, 1)),
  comentario text,
  usuario uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ia_controle_feedback_idx ON public.ia_controle_feedback (alvo_tipo, chave, created_at DESC);

-- Memória: orientações que os administradores ensinam à IA (correções viram lições aplicadas em toda análise).
CREATE TABLE IF NOT EXISTS public.ia_controle_memoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  texto text NOT NULL CHECK (length(trim(texto)) BETWEEN 3 AND 600),
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual', 'correcao')),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Histórico do chat analista (por conversa).
CREATE TABLE IF NOT EXISTS public.ia_controle_mensagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversa_id uuid NOT NULL,
  usuario uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  papel text NOT NULL CHECK (papel IN ('user', 'assistant')),
  conteudo text NOT NULL,
  consultas jsonb,                          -- ferramentas usadas na resposta (rastreabilidade dos números)
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ia_controle_mensagens_idx ON public.ia_controle_mensagens (conversa_id, created_at);

-- RLS: somente administradores.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ia_controle_radar','ia_controle_execucoes','ia_controle_feedback','ia_controle_memoria','ia_controle_mensagens'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.has_role(auth.uid(), ''ADMINISTRADOR''::public.app_role)) WITH CHECK (public.has_role(auth.uid(), ''ADMINISTRADOR''::public.app_role))', t || '_admin', t);
  END LOOP;
END $$;

-- Radar e execuções são escritos só pela Edge Function; administradores apenas mudam o status do ponto.
REVOKE INSERT, DELETE ON public.ia_controle_radar, public.ia_controle_execucoes FROM authenticated;
REVOKE UPDATE ON public.ia_controle_execucoes FROM authenticated;
-- Feedback e mensagens não são reescritos depois de gravados (histórico de aprendizado auditável).
REVOKE UPDATE, DELETE ON public.ia_controle_feedback, public.ia_controle_mensagens FROM authenticated;

-- Segredo do agendamento.
INSERT INTO public.app_config (chave, valor) VALUES
  ('ia_controle_cron_secret', to_jsonb(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')))
ON CONFLICT (chave) DO NOTHING;

-- Radar diário às 7h de Brasília (10h UTC), antes da rotina das 9h.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
SELECT cron.unschedule('ia-controle-radar') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ia-controle-radar');
SELECT cron.schedule(
  'ia-controle-radar',
  '0 10 * * *',
  $$
  SELECT net.http_post(
    url := 'https://pxbgyfdhbufwualiztwr.supabase.co/functions/v1/ia-controle-radar',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT valor #>> '{}' FROM public.app_config WHERE chave = 'ia_controle_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
