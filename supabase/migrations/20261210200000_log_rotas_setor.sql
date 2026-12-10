-- Setor da rota própria: NORTE / LESTE / SUL / OESTE (Grande SP) ou INTERIOR — planejamento "por região".
alter table public.log_lote_rotas add column if not exists setor text;
