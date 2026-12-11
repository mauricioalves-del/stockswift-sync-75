-- Sentido de cobrança de cada cabine de pedágio (OpenStreetMap "direction": rumo para onde a cabine está virada, de
-- frente para o carro que chega; "10;190" = cobra nos dois sentidos). O cálculo só cobra a praça quando a rota passa
-- por ela nesse sentido — ida e volta à fábrica contam cada uma as praças do seu sentido.
alter table public.log_pedagios add column if not exists sentido text;
