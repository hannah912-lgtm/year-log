-- Year Log: one-time database setup.
-- Paste this whole file into Supabase → SQL Editor → New query, then click Run.

-- 1. One row per person holding all their records (FRM ticks, climbs, lists...).
create table if not exists public.year_state (
  user_id    uuid primary key references auth.users on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.year_state enable row level security;

drop policy if exists "own row read"   on public.year_state;
drop policy if exists "own row insert" on public.year_state;
drop policy if exists "own row update" on public.year_state;

create policy "own row read"   on public.year_state for select using (auth.uid() = user_id);
create policy "own row insert" on public.year_state for insert with check (auth.uid() = user_id);
create policy "own row update" on public.year_state for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2. Private bucket for photos and videos. Each person only sees files under their own folder.
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "media own read"   on storage.objects;
drop policy if exists "media own insert" on storage.objects;
drop policy if exists "media own update" on storage.objects;
drop policy if exists "media own delete" on storage.objects;

create policy "media own read" on storage.objects for select
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media own insert" on storage.objects for insert
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media own update" on storage.objects for update
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media own delete" on storage.objects for delete
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
