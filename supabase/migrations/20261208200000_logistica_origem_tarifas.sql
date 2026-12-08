-- Logística: origem real da fábrica, tarifas acordadas com o prestador (Nelson) e quem cadastra eventos de ativação.

-- Origem das rotas (roteirização do prestador e eventos de ativação): fábrica Mágio, Vila Nova Conceição.
update public.app_config
set valor = jsonb_build_object('nome', 'Fábrica Mágio (SP)', 'endereco', 'R. Min. Jesuíno Cardoso, 105 - Vila Nova Conceição, São Paulo - SP, 04544-050',
                               'cep', '04544050', 'lat', -23.5919958, 'lng', -46.6793749),
    updated_at = now()
where chave = 'log_origem';

-- Tarifas por km do Nelson: R$ 1/km nas entregas Mágio e R$ 2/km nas ativações.
update public.log_tabelas_frete t set valor_km = 1, observacao = 'R$ 1/km (entregas Mágio)'
from public.log_prestadores p
where p.id = t.prestador_id and p.nome ilike 'nelson%' and t.observacao ilike 'R$ 2/km%';
update public.log_tabelas_frete t set valor_km = 2, observacao = 'Ativação (Kombi) — R$ 2/km'
from public.log_prestadores p
where p.id = t.prestador_id and p.nome ilike 'nelson%' and t.observacao ilike 'Ativação%';
update public.app_config set valor = jsonb_set(valor, '{valor_km}', '2'::jsonb), updated_at = now() where chave = 'ativ_logistica';

-- Cadastro de eventos e pedidos de ativação: perfis Gerente e Administrador (e o gerente comercial signatário).
create or replace function public.ativ_pode_cadastrar(_uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select _uid is not null and coalesce(public.has_role(_uid,'GERENTE') or public.has_role(_uid,'ADMINISTRADOR') or public.ativ_eh_comercial(_uid), false)
$$;
