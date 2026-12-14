-- Entrega tirada da rota própria pela gestão (ex.: parada fora de mão → Correios/SEDEX pelo Melhor Envio). Enquanto
-- preenchido, o planejamento não traz a entrega de volta para a rota; marcar como rota própria limpa o campo.
alter table public.log_lote_itens add column if not exists fora_rota_motivo text;
