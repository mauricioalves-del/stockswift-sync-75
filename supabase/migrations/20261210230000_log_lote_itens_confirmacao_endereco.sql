-- Confirmação manual dos dados da entrega na auditoria endereço × CEP (a gestão aceita o endereço e a entrega entra no planejamento).
alter table public.log_lote_itens add column if not exists geo_confirmado_em timestamptz;
alter table public.log_lote_itens add column if not exists geo_confirmado_por uuid;
