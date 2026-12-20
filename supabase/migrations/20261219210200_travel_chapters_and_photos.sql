begin;

do $preflight$
declare
  profiles_id_type text;
  storage_objects_rls boolean;
begin
  if to_regclass('public.profiles') is null then
    raise exception 'public.profiles must exist before TravelConnect chapters can be installed';
  end if;

  select data_type
    into profiles_id_type
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'profiles'
     and column_name = 'id';

  if profiles_id_type is distinct from 'uuid' then
    raise exception 'public.profiles.id must be UUID';
  end if;

  if to_regclass('public.travel_chapters') is not null
     or to_regclass('public.travel_chapter_photos') is not null then
    raise exception 'TravelConnect chapter tables already exist; reconcile them before applying this migration';
  end if;

  if to_regclass('storage.objects') is null
     or to_regclass('storage.buckets') is null then
    raise exception 'Supabase Storage must be enabled before installing chapter photo policies';
  end if;

  select relrowsecurity
    into storage_objects_rls
    from pg_class
   where oid = to_regclass('storage.objects');

  if storage_objects_rls is distinct from true then
    raise exception 'RLS must already be enabled on storage.objects';
  end if;

  if exists (
    select 1
      from storage.buckets
     where id = 'travel-chapter-photos'
  ) then
    raise exception 'The travel-chapter-photos bucket already exists; review its privacy and policies before applying this migration';
  end if;
end;
$preflight$;

create table public.travel_chapters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null
    check (length(trim(title)) between 1 and 60),
  story text not null
    check (length(trim(story)) between 1 and 1500),
  trip_date date,
  location text
    check (location is null or length(trim(location)) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint travel_chapters_id_user_unique unique (id, user_id)
);

create index travel_chapters_owner_date_idx
  on public.travel_chapters (user_id, trip_date desc nulls last, created_at desc);

create table public.travel_chapter_photos (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic')),
  created_at timestamptz not null default now(),
  constraint travel_chapter_photos_owner_fk
    foreign key (chapter_id, user_id)
    references public.travel_chapters(id, user_id)
    on delete cascade,
  constraint travel_chapter_photos_owner_path_check
    check (
      storage_path like user_id::text || '/' || chapter_id::text || '/%'
      and array_length(string_to_array(storage_path, '/'), 1) = 3
      and split_part(storage_path, '/', 3) <> ''
    )
);

create index travel_chapter_photos_chapter_created_idx
  on public.travel_chapter_photos (chapter_id, created_at);

alter table public.travel_chapters enable row level security;
alter table public.travel_chapter_photos enable row level security;

create policy travel_chapters_owner_only
  on public.travel_chapters
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy travel_chapter_photos_owner_only
  on public.travel_chapter_photos
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy travel_chapters_owner_guard
  on public.travel_chapters
  as restrictive
  for all
  to public
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy travel_chapter_photos_owner_guard
  on public.travel_chapter_photos
  as restrictive
  for all
  to public
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.travel_chapters, public.travel_chapter_photos
  from public, anon, authenticated;

grant select, insert, update, delete
  on public.travel_chapters, public.travel_chapter_photos
  to authenticated;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'travel-chapter-photos',
  'travel-chapter-photos',
  false,
  6291456,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
);

-- Keep other buckets unchanged while preventing broad existing policies from
-- granting access to objects in this private bucket.
create policy travel_chapter_storage_owner_guard
  on storage.objects
  as restrictive
  for all
  to public
  using (
    bucket_id <> 'travel-chapter-photos'
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and exists (
        select 1
          from public.travel_chapters chapter
         where chapter.id::text = (storage.foldername(name))[2]
           and chapter.user_id = (select auth.uid())
      )
    )
  )
  with check (
    bucket_id <> 'travel-chapter-photos'
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and exists (
        select 1
          from public.travel_chapters chapter
         where chapter.id::text = (storage.foldername(name))[2]
           and chapter.user_id = (select auth.uid())
      )
    )
  );

create policy travel_chapter_storage_select_owner
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'travel-chapter-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
        from public.travel_chapters chapter
       where chapter.id::text = (storage.foldername(name))[2]
         and chapter.user_id = (select auth.uid())
    )
  );

create policy travel_chapter_storage_insert_owner
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'travel-chapter-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
        from public.travel_chapters chapter
       where chapter.id::text = (storage.foldername(name))[2]
         and chapter.user_id = (select auth.uid())
    )
  );

create policy travel_chapter_storage_update_owner
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'travel-chapter-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
        from public.travel_chapters chapter
       where chapter.id::text = (storage.foldername(name))[2]
         and chapter.user_id = (select auth.uid())
    )
  )
  with check (
    bucket_id = 'travel-chapter-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
        from public.travel_chapters chapter
       where chapter.id::text = (storage.foldername(name))[2]
         and chapter.user_id = (select auth.uid())
    )
  );

create policy travel_chapter_storage_delete_owner
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'travel-chapter-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
        from public.travel_chapters chapter
       where chapter.id::text = (storage.foldername(name))[2]
         and chapter.user_id = (select auth.uid())
    )
  );

commit;
