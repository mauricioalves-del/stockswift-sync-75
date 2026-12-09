-- Controle Logístico · cotação em lote: a planilha de endereços vira um lote; cada endereço é cotado no Melhor Envio
-- (SP e fora) e, em SP, na Lalamove (API). A opção mais barata vem sugerida e o gestor pode trocar. Fluxo recorrente.

create table if not exists public.log_lotes_cotacao (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  nome text not null,
  arquivo text,
  parametros jsonb not null default '{}'::jsonb,   -- peso_kg, volumes, altura, largura, comprimento, valor_declarado (padrão por entrega)
  criado_por uuid default auth.uid(),
  criado_por_nome text,
  criado_em timestamptz not null default now()
);

create table if not exists public.log_lote_itens (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.log_lotes_cotacao(id) on delete cascade,
  linha int not null,
  cliente text,
  pedido text,
  endereco text not null,
  numero text,
  complemento text,
  bairro text,
  cidade text,
  uf text,
  cep text not null,
  peso_kg numeric,
  volumes int,
  valor numeric,
  lat double precision,
  lng double precision,
  status text not null default 'PENDENTE' check (status in ('PENDENTE','COTADO','ERRO')),
  erro text,
  cotacoes jsonb not null default '[]'::jsonb,       -- [{fonte, servico, transportadora, preco, prazo, distancia_km, erro}]
  escolha_fonte text,
  escolha_servico text,
  escolha_preco numeric,
  escolha_prazo int,
  escolha_manual boolean not null default false,
  cotado_em timestamptz
);
create index if not exists log_lote_itens_lote on public.log_lote_itens (lote_id, linha);

do $$
declare t text;
begin
  foreach t in array array['log_lotes_cotacao','log_lote_itens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_gestao', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_gestor(auth.uid())) with check (public.is_gestor(auth.uid()))', t || '_gestao', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
