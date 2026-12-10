-- Rotas da rota própria: região (Grande SP ou Interior — o planejamento nunca mistura as duas) e quando os pedágios
-- foram calculados (nulo = calcular automaticamente ao abrir o lote).
alter table public.log_lote_rotas add column if not exists regiao text;
alter table public.log_lote_rotas add column if not exists pedagios_em timestamptz;
