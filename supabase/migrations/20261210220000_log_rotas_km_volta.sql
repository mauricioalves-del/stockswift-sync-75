-- Km da volta à fábrica (última entrega → origem). Já está dentro de km_total; guardado à parte para mostrar o custo da volta.
alter table public.log_lote_rotas add column if not exists km_volta numeric;
