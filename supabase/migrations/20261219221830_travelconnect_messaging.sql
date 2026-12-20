-- Adds messaging objects only; the existing public.profiles table is a prerequisite.
begin;

do $preflight$
declare
  v_profiles_id_type text;
  v_profiles_discovery_type text;
  v_profile_text_columns integer;
  v_publication_all_tables boolean;
  v_publication_insert boolean;
begin
  if to_regclass('public.profiles') is null then
    raise exception 'public.profiles must exist before messaging can be installed';
  end if;

  select data_type
    into v_profiles_id_type
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'profiles'
     and column_name = 'id';

  if v_profiles_id_type is distinct from 'uuid' then
    raise exception 'public.profiles.id must be UUID';
  end if;

  select data_type
    into v_profiles_discovery_type
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'profiles'
     and column_name = 'discovery_enabled';

  if v_profiles_discovery_type is distinct from 'boolean' then
    raise exception 'public.profiles.discovery_enabled must be BOOLEAN';
  end if;

  if not exists (
    select 1
      from pg_catalog.pg_constraint as con
      join pg_catalog.pg_attribute as att
        on att.attrelid = con.conrelid
       and att.attnum = con.conkey[1]
     where con.conrelid = 'public.profiles'::regclass
       and con.contype in ('p', 'u')
       and array_length(con.conkey, 1) = 1
       and att.attname = 'id'
  ) then
    raise exception 'public.profiles.id must be a primary key or unique';
  end if;

  select count(*)::integer
    into v_profile_text_columns
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'profiles'
     and data_type = 'text'
     and column_name = any (array['username', 'display_name', 'avatar']);

  if v_profile_text_columns <> 3 then
    raise exception
      'public.profiles must provide text username, display_name, and avatar columns';
  end if;

  if to_regclass('public.connection_requests') is not null
     or to_regclass('public.connections') is not null
     or to_regclass('public.conversations') is not null
     or to_regclass('public.conversation_members') is not null
     or to_regclass('public.messages') is not null then
    raise exception
      'One or more messaging relations already exist; inspect and reconcile them before applying this migration';
  end if;

  if exists (
    select 1
      from pg_catalog.pg_class as c
      join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('i', 'I')
       and c.relname::text = any (array[
         'connection_requests_one_pending_pair',
         'connection_requests_recipient_status_created_idx',
         'connection_requests_sender_status_created_idx',
         'connections_user_high_idx',
         'conversation_members_user_conversation_idx',
         'messages_conversation_created_id_idx'
       ]::text[])
  ) then
    raise exception
      'One or more messaging index names already exist; inspect and reconcile them before applying this migration';
  end if;

  if exists (
    select 1
      from pg_catalog.pg_proc as p
      join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname::text = any (array[
         'is_conversation_member',
         'send_connection_request',
         'respond_to_connection_request',
         'start_direct_conversation',
         'mark_conversation_read',
         'list_my_conversations',
         'touch_conversation_after_message'
       ]::text[])
  ) then
    raise exception
      'One or more messaging functions already exist; inspect and reconcile them before applying this migration';
  end if;

  select puballtables, pubinsert
    into v_publication_all_tables, v_publication_insert
    from pg_catalog.pg_publication
   where pubname = 'supabase_realtime';

  if not found then
    raise exception 'The supabase_realtime publication must exist';
  end if;

  if v_publication_all_tables then
    raise exception
      'supabase_realtime publishes all tables; review its scope before installing messaging';
  end if;

  if not v_publication_insert then
    raise exception
      'supabase_realtime must publish INSERT events before messaging can be installed';
  end if;
end;
$preflight$;

create table public.connection_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connection_requests_distinct_users
    check (sender_id <> recipient_id)
);

create unique index connection_requests_one_pending_pair
  on public.connection_requests (
    least(sender_id, recipient_id),
    greatest(sender_id, recipient_id)
  )
  where status = 'pending';

create index connection_requests_recipient_status_created_idx
  on public.connection_requests (recipient_id, status, created_at desc);

create index connection_requests_sender_status_created_idx
  on public.connection_requests (sender_id, status, created_at desc);

create table public.connections (
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_low, user_high),
  constraint connections_canonical_pair check (user_low < user_high)
);

create index connections_user_high_idx
  on public.connections (user_high, user_low);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_canonical_pair check (user_low < user_high),
  constraint conversations_creator_is_member
    check (created_by = user_low or created_by = user_high),
  constraint conversations_one_per_pair unique (user_low, user_high),
  constraint conversations_id_pair_unique unique (id, user_low, user_high)
);

create table public.conversation_members (
  conversation_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_low uuid not null,
  user_high uuid not null,
  last_read_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id),
  constraint conversation_members_canonical_pair check (user_low < user_high),
  constraint conversation_members_is_participant
    check (user_id = user_low or user_id = user_high),
  constraint conversation_members_conversation_fk
    foreign key (conversation_id, user_low, user_high)
    references public.conversations (id, user_low, user_high)
    on delete cascade
);

create index conversation_members_user_conversation_idx
  on public.conversation_members (user_id, conversation_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
    references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null
    check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint messages_sender_is_member
    foreign key (conversation_id, sender_id)
    references public.conversation_members (conversation_id, user_id)
    on delete cascade
);

create index messages_conversation_created_id_idx
  on public.messages (conversation_id, created_at desc, id desc);

create function public.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.conversation_members as cm
      join public.conversations as c
        on c.id = cm.conversation_id
      join public.connections as cn
        on cn.user_low = c.user_low
       and cn.user_high = c.user_high
     where cm.conversation_id = p_conversation_id
       and cm.user_id = (select auth.uid())
  );
$$;

create function public.send_connection_request(p_recipient_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_request_id uuid;
  v_recipient_discovery_enabled boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_recipient_id is null or p_recipient_id = v_user_id then
    raise exception 'A different recipient is required' using errcode = '22023';
  end if;

  if not exists (
    select 1
      from public.profiles as p
     where p.id = v_user_id
  ) then
    raise exception 'Complete your profile before sending a request'
      using errcode = '42501';
  end if;

  select p.discovery_enabled
    into v_recipient_discovery_enabled
    from public.profiles as p
   where p.id = p_recipient_id
   for share;

  if not found then
    raise exception 'Recipient not found' using errcode = 'P0002';
  end if;

  if v_recipient_discovery_enabled is not true then
    raise exception 'Recipient has disabled Nearby Discovery'
      using errcode = '42501';
  end if;

  if exists (
    select 1
      from public.connections as c
     where c.user_low = least(v_user_id, p_recipient_id)
       and c.user_high = greatest(v_user_id, p_recipient_id)
  ) then
    raise exception 'Users are already connected' using errcode = '23505';
  end if;

  if exists (
    select 1
      from public.connection_requests as cr
     where cr.status = 'pending'
       and least(cr.sender_id, cr.recipient_id)
         = least(v_user_id, p_recipient_id)
       and greatest(cr.sender_id, cr.recipient_id)
         = greatest(v_user_id, p_recipient_id)
  ) then
    raise exception 'A connection request is already pending'
      using errcode = '23505';
  end if;

  insert into public.connection_requests (sender_id, recipient_id)
  values (v_user_id, p_recipient_id)
  returning id into v_request_id;

  return v_request_id;
end;
$$;

create function public.respond_to_connection_request(
  p_request_id uuid,
  p_accept boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_request public.connection_requests%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_accept is null then
    raise exception 'An accept or decline decision is required'
      using errcode = '22023';
  end if;

  select cr.*
    into v_request
    from public.connection_requests as cr
   where cr.id = p_request_id
     and cr.recipient_id = v_user_id
     and cr.status = 'pending'
   for update;

  if not found then
    raise exception 'Pending request not found' using errcode = 'P0002';
  end if;

  update public.connection_requests as cr
     set status = case when p_accept then 'accepted' else 'declined' end,
         updated_at = clock_timestamp()
   where cr.id = v_request.id;

  if p_accept then
    update public.connection_requests as cr
       set status = 'declined',
           updated_at = clock_timestamp()
     where cr.id <> v_request.id
       and cr.status = 'pending'
       and least(cr.sender_id, cr.recipient_id)
         = least(v_request.sender_id, v_request.recipient_id)
       and greatest(cr.sender_id, cr.recipient_id)
         = greatest(v_request.sender_id, v_request.recipient_id);

    insert into public.connections (user_low, user_high)
    values (
      least(v_request.sender_id, v_request.recipient_id),
      greatest(v_request.sender_id, v_request.recipient_id)
    )
    on conflict (user_low, user_high) do nothing;
  end if;

  return case when p_accept then 'accepted' else 'declined' end;
end;
$$;

create function public.start_direct_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_user_low uuid;
  v_user_high uuid;
  v_conversation_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_other_user_id is null or p_other_user_id = v_user_id then
    raise exception 'A different participant is required' using errcode = '22023';
  end if;

  v_user_low := least(v_user_id, p_other_user_id);
  v_user_high := greatest(v_user_id, p_other_user_id);

  if not exists (
    select 1
      from public.connections as c
     where c.user_low = v_user_low
       and c.user_high = v_user_high
  ) then
    raise exception 'An accepted connection is required before messaging'
      using errcode = '42501';
  end if;

  insert into public.conversations (user_low, user_high, created_by)
  values (v_user_low, v_user_high, v_user_id)
  on conflict (user_low, user_high) do nothing;

  select c.id
    into v_conversation_id
    from public.conversations as c
   where c.user_low = v_user_low
     and c.user_high = v_user_high;

  if v_conversation_id is null then
    raise exception 'Unable to create the conversation'
      using errcode = '40001';
  end if;

  insert into public.conversation_members (
    conversation_id,
    user_id,
    user_low,
    user_high
  )
  values
    (v_conversation_id, v_user_low, v_user_low, v_user_high),
    (v_conversation_id, v_user_high, v_user_low, v_user_high)
  on conflict (conversation_id, user_id) do nothing;

  return v_conversation_id;
end;
$$;

create function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  update public.conversation_members as cm
     set last_read_at = greatest(
       coalesce(cm.last_read_at, '-infinity'::timestamptz),
       clock_timestamp()
     )
   where cm.conversation_id = p_conversation_id
     and cm.user_id = v_user_id
     and public.is_conversation_member(p_conversation_id);

  if not found then
    raise exception 'Conversation membership not found'
      using errcode = '42501';
  end if;
end;
$$;

create function public.list_my_conversations()
returns table (
  conversation_id uuid,
  other_user_id uuid,
  username text,
  display_name text,
  avatar text,
  last_message text,
  last_message_at timestamptz,
  unread_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  return query
  select
    c.id,
    other_profile.id,
    other_profile.username,
    other_profile.display_name,
    other_profile.avatar,
    latest.body,
    latest.created_at,
    (
      select count(*)::bigint
        from public.messages as unread
       where unread.conversation_id = c.id
         and unread.sender_id <> v_user_id
         and (
           me.last_read_at is null
           or unread.created_at > me.last_read_at
         )
    )
  from public.conversation_members as me
  join public.conversations as c
    on c.id = me.conversation_id
  join public.connections as cn
    on cn.user_low = c.user_low
   and cn.user_high = c.user_high
  join public.conversation_members as other_member
    on other_member.conversation_id = c.id
   and other_member.user_id <> v_user_id
  join public.profiles as other_profile
    on other_profile.id = other_member.user_id
  left join lateral (
    select m.body, m.created_at
      from public.messages as m
     where m.conversation_id = c.id
     order by m.created_at desc, m.id desc
     limit 1
  ) as latest on true
  where me.user_id = v_user_id
  order by latest.created_at desc nulls last, c.created_at desc;
end;
$$;

create function public.touch_conversation_after_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
     set updated_at = clock_timestamp()
   where id = new.conversation_id;

  return new;
end;
$$;

create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation_after_message();

alter table public.connection_requests enable row level security;
alter table public.connections enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

create policy connection_requests_participant_read
  on public.connection_requests
  for select to authenticated
  using (
    sender_id = (select auth.uid())
    or recipient_id = (select auth.uid())
  );

create policy connections_participant_read
  on public.connections
  for select to authenticated
  using (
    user_low = (select auth.uid())
    or user_high = (select auth.uid())
  );

create policy conversations_member_read
  on public.conversations
  for select to authenticated
  using (public.is_conversation_member(id));

create policy conversation_members_self_read
  on public.conversation_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  );

create policy messages_member_read
  on public.messages
  for select to authenticated
  using (public.is_conversation_member(conversation_id));

create policy messages_member_insert
  on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  );

revoke all on table
  public.connection_requests,
  public.connections,
  public.conversations,
  public.conversation_members,
  public.messages
from public, anon, authenticated;

grant select on table
  public.connection_requests,
  public.connections,
  public.conversations,
  public.conversation_members,
  public.messages
to authenticated;

grant insert (conversation_id, sender_id, body)
  on table public.messages to authenticated;

revoke all on function public.is_conversation_member(uuid)
  from public, anon, authenticated;
revoke all on function public.send_connection_request(uuid)
  from public, anon, authenticated;
revoke all on function public.respond_to_connection_request(uuid, boolean)
  from public, anon, authenticated;
revoke all on function public.start_direct_conversation(uuid)
  from public, anon, authenticated;
revoke all on function public.mark_conversation_read(uuid)
  from public, anon, authenticated;
revoke all on function public.list_my_conversations()
  from public, anon, authenticated;
revoke all on function public.touch_conversation_after_message()
  from public, anon, authenticated;

grant execute on function public.is_conversation_member(uuid)
  to authenticated;
grant execute on function public.send_connection_request(uuid)
  to authenticated;
grant execute on function public.respond_to_connection_request(uuid, boolean)
  to authenticated;
grant execute on function public.start_direct_conversation(uuid)
  to authenticated;
grant execute on function public.mark_conversation_read(uuid)
  to authenticated;
grant execute on function public.list_my_conversations()
  to authenticated;

do $realtime$
begin
  if not exists (
    select 1
      from pg_catalog.pg_publication_tables as pt
     where pt.pubname = 'supabase_realtime'
       and pt.schemaname = 'public'
       and pt.tablename = 'messages'
  ) then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end;
$realtime$;

commit;
