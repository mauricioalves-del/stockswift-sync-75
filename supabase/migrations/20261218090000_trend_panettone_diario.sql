-- Trend diária de Shelf dos Panettones no Slack (Edge Function trend-panettone-diario).
-- Todos os dias às 9h, uma Trend nova (mensagem principal no canal) recebe como resposta o link do sistema,
-- os responsáveis em cópia e a tabela de Shelf de cada panettone.

CREATE TABLE IF NOT EXISTS public.trend_panettone (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero serial NOT NULL,
  canal text NOT NULL,
  thread_ts text,
  link text,
  aberta boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.trend_panettone_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trend_id uuid REFERENCES public.trend_panettone(id) ON DELETE SET NULL,
  data date NOT NULL,
  resposta_ts text,
  resumo jsonb,
  erro text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trend_panettone_envios_data_idx ON public.trend_panettone_envios (data DESC);

-- Leitura para usuários autenticados (a tela Premium mostra o link); escrita só pela Edge Function (service_role).
ALTER TABLE public.trend_panettone ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trend_panettone_envios ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.trend_panettone, public.trend_panettone_envios TO authenticated;
GRANT ALL ON public.trend_panettone, public.trend_panettone_envios TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.trend_panettone_numero_seq TO service_role;
DROP POLICY IF EXISTS trend_panettone_select ON public.trend_panettone;
CREATE POLICY trend_panettone_select ON public.trend_panettone FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS trend_panettone_envios_select ON public.trend_panettone_envios;
CREATE POLICY trend_panettone_envios_select ON public.trend_panettone_envios FOR SELECT TO authenticated USING (true);

-- Configurações (editáveis em app_config sem reimplantar). Não sobrescreve valores já ajustados.
INSERT INTO public.app_config (chave, valor) VALUES
  ('trend_panettone_cron_secret', to_jsonb(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))),
  ('trend_panettone_canal', to_jsonb('#comercial-pdv'::text)),
  ('trend_panettone_modo', to_jsonb('diaria'::text)),
  ('trend_panettone_titulo', to_jsonb('[Shelf Premium - Panettone Chocolate :gift:]'::text)),
  ('trend_panettone_link', to_jsonb('https://stockswift-sync-75.lovable.app/shelf-life/premium'::text)),
  ('trend_panettone_termos', '["panettone", "panetone"]'::jsonb),
  ('trend_panettone_responsaveis', '["Alex Adjiman", "Pedro Parente", "Lívia Figueiredo", "Maíra Terena", "Leandro Silva"]'::jsonb)
ON CONFLICT (chave) DO NOTHING;

-- Agendamento: todos os dias às 9h de Brasília (12h UTC).
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
SELECT cron.unschedule('trend-panettone-diario')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'trend-panettone-diario');
SELECT cron.schedule(
  'trend-panettone-diario',
  '0 12 * * *',
  $$
  SELECT net.http_post(
    url := 'https://pxbgyfdhbufwualiztwr.supabase.co/functions/v1/trend-panettone-diario',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT valor #>> '{}' FROM public.app_config WHERE chave = 'trend_panettone_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
