-- Pedágios no planejamento da rota própria: praças (OpenStreetMap: barrier=toll_booth / highway=toll_gantry) com o
-- valor por passagem. O planejamento cruza o traçado de cada rota com as praças e soma o pedágio no custo da rota.
-- Valores editáveis na tela (gestão); novas praças encontradas ao planejar entram aqui sem sobrescrever valores editados.
create table if not exists public.log_pedagios (
  id uuid primary key default gen_random_uuid(),
  osm_id text unique,                  -- node/123 (OpenStreetMap); nulo = cadastrada à mão
  nome text not null,
  operador text,
  lat numeric not null,
  lng numeric not null,
  valor_carro numeric,                 -- R$ por passagem, carro de passeio (categoria 1)
  valor_moto numeric,
  ativo boolean not null default true,
  fonte text,
  atualizado_em timestamptz not null default now()
);
create index if not exists log_pedagios_pos on public.log_pedagios (lat, lng);
alter table public.log_pedagios enable row level security;
drop policy if exists log_pedagios_ler on public.log_pedagios;
create policy log_pedagios_ler on public.log_pedagios for select to authenticated using (true);
drop policy if exists log_pedagios_gestao on public.log_pedagios;
create policy log_pedagios_gestao on public.log_pedagios for all to authenticated
  using (public.is_gestor(auth.uid())) with check (public.is_gestor(auth.uid()));
grant select, insert, update, delete on public.log_pedagios to authenticated;

-- praças cruzadas por cada rota planejada (osm_id/nome, na ordem em que aparecem)
alter table public.log_lote_rotas add column if not exists pedagios jsonb not null default '[]'::jsonb;

-- carga inicial: praças da Grande SP e arredores (OpenStreetMap, valores informados no mapa)
insert into public.log_pedagios (osm_id, nome, operador, lat, lng, valor_carro, valor_moto, fonte) values
  ('node/25937851', 'Ecovias Raposo Castello', 'Ecovias Raposo Castello', -23.5102, -46.81727, 4.2, 0, 'OpenStreetMap · 2026-03-30'),
  ('node/25937853', 'Ecovias Raposo Castello', 'Ecovias Raposo Castello', -23.50964, -46.81718, 4.2, 0, 'OpenStreetMap · 2026-03-30'),
  ('node/25937871', 'Ecovias Raposo Castello', 'Ecovias Raposo Castello', -23.51167, -46.80134, 4.2, 0, 'OpenStreetMap · 2026-03-30'),
  ('node/25982356', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.45619, -46.7853, 3.65, 0, 'OpenStreetMap'),
  ('node/25982647', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.45231, -46.78626, 3.65, 0, 'OpenStreetMap'),
  ('node/25983114', 'AutoBAn', 'AutoBAn', -23.41855, -46.79912, 14.5, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/25983119', 'AutoBAn', 'AutoBAn', -23.41904, -46.79946, 14.5, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/26008875', 'AutoBAn', 'AutoBAn', -23.34722, -46.81326, 14.5, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/26166070', 'Ecovias Leste Paulista', 'Ecovias Leste Paulista', -23.46605, -46.36879, 6.1, 3.05, 'OpenStreetMap · 2026-07-01'),
  ('node/26166072', 'Ecovias Leste Paulista', 'Ecovias Leste Paulista', -23.46637, -46.36888, 6.1, 3.05, 'OpenStreetMap · 2026-07-01'),
  ('node/26317263', 'Motiva Minas SP', 'Motiva Minas SP', -23.33039, -46.57772, 3.7, 0, 'OpenStreetMap · 2026-05-12'),
  ('node/26317302', 'Motiva Minas SP', 'Motiva Minas SP', -23.32231, -46.58115, 3.7, 0, 'OpenStreetMap · 2026-05-12'),
  ('node/26705780', 'Ecovias Imigrantes', 'Ecovias Imigrantes', -23.78938, -46.51968, 0, 0, 'OpenStreetMap · 2026-12-09'),
  ('node/29030765', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.42699, -46.76024, 3.65, 0, 'OpenStreetMap'),
  ('node/29264579', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.448, -46.78274, 3.65, 0, 'OpenStreetMap'),
  ('node/32551122', 'Ecovias Raposo Castello', 'Ecovias Raposo Castello', -23.51807, -46.94082, 9.8, 0, 'OpenStreetMap · 2026-03-30'),
  ('node/32656714', 'Autopista Régis Bittencourt', 'Autopista Régis Bittencourt', -23.78761, -46.91413, 4.3, 2.15, 'OpenStreetMap · 2026-01-07'),
  ('node/32657523', 'Autopista Régis Bittencourt', 'Autopista Régis Bittencourt', -23.78769, -46.91369, 4.3, 2.15, 'OpenStreetMap · 2026-01-07'),
  ('node/59827822', 'Ecovias Leste Paulista', 'Ecovias Leste Paulista', -23.38424, -46.15379, 5.7, 2.85, 'OpenStreetMap · 2026-07-01'),
  ('node/59828219', 'Ecovias Leste Paulista', 'Ecovias Leste Paulista', -23.38407, -46.15391, 5.7, 2.85, 'OpenStreetMap · 2026-07-01'),
  ('node/142870254', 'Ecovias Imigrantes', 'Ecovias Imigrantes', -23.93942, -46.46368, 11.4, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/248099590', 'Via Colinas', 'Via Colinas', -23.23526, -47.04269, 11.1, 0, 'OpenStreetMap · 2026-10-14'),
  ('node/248100188', 'Via Colinas', 'Via Colinas', -23.23543, -47.04251, 11.1, 0, 'OpenStreetMap · 2026-10-14'),
  ('node/335655849', 'RioSP', 'RioSP', -23.3024, -46.02527, 8.2, 0, 'OpenStreetMap · 2026-09-01'),
  ('node/335656343', 'RioSP', 'RioSP', -23.30207, -46.02577, 8.2, 0, 'OpenStreetMap · 2026-09-01'),
  ('node/335657070', 'RioSP', 'RioSP', -23.29666, -46.00732, 8.2, 0, 'OpenStreetMap · 2026-09-01'),
  ('node/335657472', 'RioSP', 'RioSP', -23.29641, -46.00755, 8.2, 0, 'OpenStreetMap · 2026-09-01'),
  ('node/396034683', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.50811, -46.82324, 3.65, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/632018316', 'AutoBAn', 'AutoBAn', -23.41819, -46.79895, 14.5, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/656008168', 'Ecovias Imigrantes', 'Ecovias Imigrantes', -23.68241, -46.61051, 3.2, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/656008169', 'Ecovias Imigrantes', 'Ecovias Imigrantes', -23.68169, -46.61114, 3.2, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/656016287', 'Ecovias Imigrantes', 'Ecovias Imigrantes', -23.71804, -46.60591, 6, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/681768391', 'SPMar', 'SPMar', -23.71703, -46.46328, 5.7, 2.85, 'OpenStreetMap · 2026-07-01'),
  ('node/705248692', 'RioSP', 'RioSP', -23.33891, -46.15019, 4.6, 0, 'OpenStreetMap · 2026-09-01'),
  ('node/705249264', 'RioSP', 'RioSP', -23.41332, -46.36098, 4.6, 0, 'OpenStreetMap · 2026-09-01'),
  ('node/1028696676', 'SPMar', 'SPMar', -23.7565, -46.54205, 5.7, 2.85, 'OpenStreetMap · 2026-07-01'),
  ('node/1421270319', 'SPMar', 'SPMar', -23.78108, -46.76286, 5.7, 2.85, 'OpenStreetMap · 2026-07-01'),
  ('node/1421983741', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.60003, -46.81272, 3.65, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/1422021136', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.56445, -46.81918, 3.65, 0, 'OpenStreetMap'),
  ('node/1447461010', 'Ecovias Imigrantes', 'Ecovias Imigrantes', -23.82077, -46.58268, 0, 0, 'OpenStreetMap · 2026-12-09'),
  ('node/1561631306', 'Ecovias Imigrantes', 'Ecovias Imigrantes', -23.89488, -46.30215, 19.2, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/1567912252', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.43946, -46.75826, 3.65, 0, 'OpenStreetMap'),
  ('node/1567912259', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.41677, -46.7375, 3.65, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/1633827885', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.55201, -46.8204, 3.65, 0, 'OpenStreetMap'),
  ('node/1633827891', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.58844, -46.8098, 3.65, 0, 'OpenStreetMap'),
  ('node/1633827895', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.59498, -46.81059, 3.65, 0, 'OpenStreetMap'),
  ('node/1640685437', 'Ecovias Raposo Castello', 'Ecovias Raposo Castello', -23.51226, -46.80156, 4.2, 0, 'OpenStreetMap · 2026-03-30'),
  ('node/1640685501', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.51799, -46.81375, 3.65, 0, 'OpenStreetMap'),
  ('node/2282560723', 'Motiva Minas SP', 'Motiva Minas SP', -23.34118, -46.57365, 3.7, 0, 'OpenStreetMap · 2026-05-12'),
  ('node/2583107959', 'SPMar', 'SPMar', -23.7638, -46.58153, 5.7, 2.85, 'OpenStreetMap'),
  ('node/2586950470', 'Ecopistas', 'Ecopistas', -23.38564, -46.15656, 5.4, 2.7, 'OpenStreetMap · 2025-07-10'),
  ('node/2586950502', 'Ecopistas', 'Ecopistas', -23.46645, -46.367, 5.7, 2.85, 'OpenStreetMap · 2025-07-09'),
  ('node/2629948617', 'Rota das Bandeiras', 'Rota das Bandeiras', -23.19876, -46.17973, 14, 7, 'OpenStreetMap · 2026-07-01'),
  ('node/2629948618', 'Rota das Bandeiras', 'Rota das Bandeiras', -23.19856, -46.18153, 14, 7, 'OpenStreetMap · 2026-07-01'),
  ('node/2931138010', 'RioSP', 'RioSP', -23.4129, -46.36113, 4.6, 0, 'OpenStreetMap · 2026-09-01'),
  ('node/2953633455', 'SPMar', 'SPMar', -23.71612, -46.46431, 5.7, 2.85, 'OpenStreetMap · 2026-07-01'),
  ('node/2953637449', 'SPMar', 'SPMar', -23.71569, -46.46442, 4.3, 2.15, 'OpenStreetMap · 2026-07-01'),
  ('node/3687539636', 'SPMar', 'SPMar', -23.41563, -46.36498, 4.3, 2.15, 'OpenStreetMap'),
  ('node/3888668373', 'Ecovias Imigrantes', 'Ecovias Imigrantes', -23.75246, -46.59528, 9.6, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/4340543319', 'SPMar', 'SPMar', -23.76409, -46.59268, 5.7, 2.85, 'OpenStreetMap'),
  ('node/4615990776', 'Departamento Hidroviário (balsa)', 'Departamento Hidroviário (balsa)', -23.86088, -46.1428, 12.3, 6.2, 'OpenStreetMap'),
  ('node/4689749593', 'SPMar', 'SPMar', -23.4583, -46.34425, 4.3, 2.15, 'OpenStreetMap · 2026-07-01'),
  ('node/4691535046', 'SPMar', 'SPMar', -23.42531, -46.35849, 4.3, 2.15, 'OpenStreetMap · 2026-07-01'),
  ('node/4787631119', 'SPMar', 'SPMar', -23.76547, -46.59383, 5.7, 2.85, 'OpenStreetMap'),
  ('node/4915932757', 'RioSP', 'RioSP', -23.3464, -46.16485, 4.6, 0, 'OpenStreetMap · 2026-09-01'),
  ('node/5122408700', 'PEDAGIO - GUARUJÁ', 'PEDAGIO - GUARUJÁ', -23.98939, -46.28799, 12.3, 6.2, 'OpenStreetMap'),
  ('node/5200709340', 'Rodoanel Oeste', 'Rodoanel Oeste', -23.60202, -46.813, 3.65, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/6051804046', 'Departamento Hidroviário (balsa)', 'Departamento Hidroviário (balsa)', -23.85535, -46.14496, 12.3, 6.2, 'OpenStreetMap'),
  ('node/6225424289', 'SPMar', 'SPMar', -23.7144, -46.45948, 4.3, 2.15, 'OpenStreetMap · 2026-07-01'),
  ('node/6661114507', 'AutoBAn', 'AutoBAn', -23.32289, -46.82324, 14.5, 0, 'OpenStreetMap · 2026-07-01'),
  ('node/8743095970', 'Ecovias Raposo Castello', 'Ecovias Raposo Castello', -23.5119, -46.80142, 4.2, 0, 'OpenStreetMap · 2026-03-30'),
  ('node/8743095971', 'Ecovias Raposo Castello', 'Ecovias Raposo Castello', -23.51202, -46.80146, 4.2, 0, 'OpenStreetMap · 2026-03-30'),
  ('node/9986519949', 'Via Colinas', 'Via Colinas', -23.2354, -47.04254, 11.1, 0, 'OpenStreetMap · 2026-10-14'),
  ('node/9986519962', 'Via Colinas', 'Via Colinas', -23.23537, -47.04257, 11.1, 0, 'OpenStreetMap · 2026-10-14'),
  ('node/9986519972', 'Via Colinas', 'Via Colinas', -23.2353, -47.04265, 11.1, 0, 'OpenStreetMap · 2026-10-14'),
  ('node/9986519988', 'Via Colinas', 'Via Colinas', -23.23533, -47.04262, 11.1, 0, 'OpenStreetMap · 2026-10-14')
on conflict (osm_id) do nothing;
