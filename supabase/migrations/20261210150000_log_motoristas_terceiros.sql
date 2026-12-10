-- Rota própria com motoristas terceiros (Grande SP): cadastro de motorista + veículo (motor, combustível, consumo,
-- capacidade de carga) e preço dos combustíveis, para calcular o custo de cada rota e comparar com o Melhor Envio.
create table if not exists public.log_motoristas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text,
  documento text,                      -- CPF/CNPJ (opcional)
  pix text,                            -- chave PIX para pagamento (opcional)
  veiculo_modelo text,                 -- ex.: Fiat Mobi, Fiorino
  placa text,
  tipo_veiculo text not null default 'CARRO',   -- CARRO | UTILITARIO | VAN | MOTO
  motor text not null default '1.0',            -- 1.0, 1.3, 1.4, 1.6, 1.8, 2.0, ...
  combustivel text not null default 'GASOLINA', -- GASOLINA | ETANOL | DIESEL
  consumo_km_l numeric not null default 11,     -- km/l na cidade, carregado
  capacidade_kg numeric not null default 250,
  capacidade_litros numeric not null default 400, -- volume útil de carga (porta-malas + banco rebatido etc.)
  valor_hora numeric not null default 35,       -- remuneração do motorista por hora de rota
  diaria_minima numeric not null default 150,   -- mínimo por rota/dia
  custo_km_desgaste numeric not null default 0.35, -- pneus, óleo, manutenção, depreciação (R$/km)
  extras_rota numeric not null default 0,       -- estacionamento/pedágio médio por rota
  ativo boolean not null default true,
  observacao text,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);

alter table public.log_motoristas enable row level security;
drop policy if exists log_motoristas_gestao on public.log_motoristas;
create policy log_motoristas_gestao on public.log_motoristas for all to authenticated
  using (public.is_gestor(auth.uid())) with check (public.is_gestor(auth.uid()));
grant select, insert, update, delete on public.log_motoristas to authenticated;

-- motorista de cada rota própria planejada (nulo = quem estiver definido no lote)
alter table public.log_lote_rotas add column if not exists motorista_id uuid references public.log_motoristas(id) on delete set null;

-- preço dos combustíveis (R$/litro) — padrão: ANP, São Paulo capital, semana 15–21/11/2026
insert into public.app_config (chave, valor)
values ('log_combustivel', jsonb_build_object('gasolina', 6.35, 'etanol', 4.14, 'diesel', 7.22, 'fonte', 'ANP · São Paulo (capital) · 15–21/11/2026'))
on conflict (chave) do nothing;
