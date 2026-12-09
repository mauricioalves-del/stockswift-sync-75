-- Cotação em lote · pedido no Melhor Envio direto da tela.
-- Destinatário completo por entrega (telefone, e-mail, CPF/CNPJ, chave da NF-e) e acompanhamento do pedido
-- (ids no carrinho, status, rastreio). Remetente (Mágio) em app_config.log_remetente.
alter table public.log_lote_itens
  add column if not exists telefone text,
  add column if not exists email text,
  add column if not exists documento text,
  add column if not exists nf_chave text,
  add column if not exists me_pedidos jsonb not null default '[]'::jsonb,
  add column if not exists me_status text,
  add column if not exists me_erro text,
  add column if not exists me_rastreio text;

create index if not exists log_lote_itens_me_status on public.log_lote_itens (lote_id, me_status);

insert into public.app_config (chave, valor)
values ('log_remetente', jsonb_build_object(
  'nome', 'Mágio Chocolates', 'endereco', 'Rua Ministro Jesuíno Cardoso', 'numero', '105', 'complemento', '',
  'bairro', 'Vila Nova Conceição', 'cidade', 'São Paulo', 'uf', 'SP', 'cep', '04544050',
  'telefone', '', 'email', '', 'cnpj', '', 'ie', '', 'cnae', '', 'documento_fiscal', 'DECLARACAO'))
on conflict (chave) do nothing;
