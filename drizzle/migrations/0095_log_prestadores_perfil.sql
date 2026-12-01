-- Perfil de entrega da transportadora: tipo de carga (seca/temperatura controlada), limites e se atende a Mágio.
-- Usado para sinalizar/excluir prestadores nas cotações, na cotação automática pelas tabelas e na estimativa por IA.
ALTER TABLE public.log_prestadores
  ADD COLUMN IF NOT EXISTS perfil_carga text NOT NULL DEFAULT 'ambos',
  ADD COLUMN IF NOT EXISTS peso_min_kg numeric, ADD COLUMN IF NOT EXISTS peso_max_kg numeric,
  ADD COLUMN IF NOT EXISTS atende_magio boolean NOT NULL DEFAULT true, ADD COLUMN IF NOT EXISTS perfil_obs text;
UPDATE public.log_prestadores SET perfil_carga = 'seca', atende_magio = false,
  perfil_obs = 'Só transporta carga seca (sem controle de temperatura) — não atende chocolate. Informado pela transportadora em 01/12/2026.'
WHERE lower(nome) LIKE '%jamef%';
UPDATE public.log_prestadores SET atende_magio = false,
  perfil_obs = 'Não atende a volumetria e o peso das cargas da Mágio. Informado pela transportadora em 01/12/2026.'
WHERE lower(nome) LIKE '%braspress%';
