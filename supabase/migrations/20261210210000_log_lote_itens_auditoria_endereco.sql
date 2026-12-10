-- Auditoria de endereço das entregas do lote: rua da planilha × CEP (Correios/ViaCEP) e como a entrega foi localizada.
alter table public.log_lote_itens add column if not exists geo_status text;      -- OK | DIVERGENTE | CIDADE_DIVERGENTE | CEP_INVALIDO | CEP_GERAL
alter table public.log_lote_itens add column if not exists geo_obs text;
alter table public.log_lote_itens add column if not exists geo_fonte text;       -- número | rua | CEP
alter table public.log_lote_itens add column if not exists cep_logradouro text;
alter table public.log_lote_itens add column if not exists cep_bairro text;
alter table public.log_lote_itens add column if not exists cep_cidade text;
