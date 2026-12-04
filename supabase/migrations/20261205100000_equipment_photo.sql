-- Foto do equipamento, exibida no card. Bucket público (como avatares e logo): as fotos não são sensíveis e
-- os nomes dos arquivos são aleatórios. Só coordenadores escrevem, na pasta do equipamento ("<equipment_id>/<arquivo>").
alter table public.equipment add column if not exists photo_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('equipment-photos', 'equipment-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "coordinators manage equipment photos" on storage.objects
    for all to authenticated
    using (bucket_id = 'equipment-photos' and private.is_coordinator())
    with check (bucket_id = 'equipment-photos' and private.is_coordinator());
