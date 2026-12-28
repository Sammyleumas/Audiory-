-- Audiory — Supabase Storage Buckets & Policies
-- File: supabase/migrations/0002_storage_buckets_and_policies.sql
-- Run AFTER 0001_audiory_initial_schema.sql in the Supabase SQL Editor.

-- 1. Create required storage buckets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'private-books',
    'private-books',
    false,
    26214400, -- 25 MB
    array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/epub+zip',
      'text/plain'
    ]
  ),
  (
    'private-audiobooks',
    'private-audiobooks',
    false,
    104857600, -- 100 MB per chapter/merged audio asset
    array['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp4', 'audio/ogg']
  ),
  (
    'private-attachments',
    'private-attachments',
    false,
    15728640, -- 15 MB (covers, ambience tracks, alignment JSON)
    array['image/png', 'image/jpeg', 'image/webp', 'audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg', 'application/json']
  ),
  (
    'public-avatars',
    'public-avatars',
    true,
    5242880, -- 5 MB
    array['image/png', 'image/jpeg', 'image/webp']
  ),
  (
    'public-community-media',
    'public-community-media',
    true,
    5242880, -- 5 MB
    array['image/png', 'image/jpeg', 'image/webp']
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Path convention for ALL buckets:
--   <bucket>/<auth.uid()>/<filename>
-- Enforces strict per-user folder isolation at the PostgreSQL policy layer.

-- Private original books (strictly owner-only)
drop policy if exists "private_books_select_own" on storage.objects;
create policy "private_books_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'private-books' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "private_books_insert_own" on storage.objects;
create policy "private_books_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'private-books' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "private_books_delete_own" on storage.objects;
create policy "private_books_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'private-books' and (storage.foldername(name))[1] = auth.uid()::text);

-- Private generated audiobooks (strictly owner-only)
drop policy if exists "private_audiobooks_select_own" on storage.objects;
create policy "private_audiobooks_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'private-audiobooks' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "private_audiobooks_insert_own" on storage.objects;
create policy "private_audiobooks_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'private-audiobooks' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "private_audiobooks_delete_own" on storage.objects;
create policy "private_audiobooks_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'private-audiobooks' and (storage.foldername(name))[1] = auth.uid()::text);

-- Private user attachments (covers, ambience tracks, alignment files)
drop policy if exists "private_attachments_select_own" on storage.objects;
create policy "private_attachments_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'private-attachments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "private_attachments_insert_own" on storage.objects;
create policy "private_attachments_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'private-attachments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "private_attachments_delete_own" on storage.objects;
create policy "private_attachments_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'private-attachments' and (storage.foldername(name))[1] = auth.uid()::text);

-- Public avatars (public read, owner-scoped write/delete)
drop policy if exists "public_avatars_read_all" on storage.objects;
create policy "public_avatars_read_all" on storage.objects
  for select using (bucket_id = 'public-avatars');

drop policy if exists "public_avatars_insert_own" on storage.objects;
create policy "public_avatars_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'public-avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "public_avatars_delete_own" on storage.objects;
create policy "public_avatars_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'public-avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Public community media (public read, owner-scoped write/delete)
drop policy if exists "public_community_media_read_all" on storage.objects;
create policy "public_community_media_read_all" on storage.objects
  for select using (bucket_id = 'public-community-media');

drop policy if exists "public_community_media_insert_own" on storage.objects;
create policy "public_community_media_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'public-community-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "public_community_media_delete_own" on storage.objects;
create policy "public_community_media_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'public-community-media' and (storage.foldername(name))[1] = auth.uid()::text);
