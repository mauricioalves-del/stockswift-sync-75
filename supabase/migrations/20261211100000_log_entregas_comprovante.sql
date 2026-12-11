-- Comprovante de entrega da rota própria: foto (bucket privado "entregas-fotos", enviada pelo link do motorista pelo
-- servidor) e documento de quem recebeu. A gestão vê as fotos no acompanhamento (link assinado).
alter table public.log_lote_itens add column if not exists entrega_foto text;        -- caminho no bucket entregas-fotos
alter table public.log_lote_itens add column if not exists entrega_documento text;   -- documento de quem recebeu (opcional)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('entregas-fotos', 'entregas-fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists entregas_fotos_gestao_ler on storage.objects;
create policy entregas_fotos_gestao_ler on storage.objects for select to authenticated
  using (bucket_id = 'entregas-fotos' and public.is_gestor(auth.uid()));
