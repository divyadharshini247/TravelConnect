begin;

do $preflight$
declare
  v_publication_update boolean;
begin
  if to_regclass('public.messages') is null then
    raise exception 'public.messages must exist before unsend can be installed';
  end if;

  if exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'messages'
       and column_name = 'deleted_at'
  ) then
    raise exception
      'public.messages.deleted_at already exists; inspect the existing unsend implementation before applying this migration';
  end if;

  if to_regprocedure('public.unsend_message(uuid)') is not null then
    raise exception
      'public.unsend_message(uuid) already exists; inspect the existing unsend implementation before applying this migration';
  end if;

  if to_regprocedure('public.list_my_conversations()') is null then
    raise exception
      'public.list_my_conversations() must exist before unsend can update its unread handling';
  end if;

  select pubupdate
    into v_publication_update
    from pg_catalog.pg_publication
   where pubname = 'supabase_realtime';

  if not found then
    raise exception 'The supabase_realtime publication must exist';
  end if;

  if not v_publication_update then
    raise exception
      'supabase_realtime must publish UPDATE events for messages before unsend can be installed';
  end if;

  if not exists (
    select 1
      from pg_catalog.pg_publication_tables as pt
     where pt.pubname = 'supabase_realtime'
       and pt.schemaname = 'public'
       and pt.tablename = 'messages'
  ) then
    raise exception
      'public.messages must be included in supabase_realtime before unsend can be installed';
  end if;
end;
$preflight$;

alter table public.messages
  add column deleted_at timestamptz;

comment on column public.messages.deleted_at is
  'Set when the sender unsends a message; body is replaced with the deletion notice.';

create function public.unsend_message(p_message_id uuid)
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

  update public.messages as m
     set body = 'This message was deleted',
         deleted_at = clock_timestamp()
   where m.id = p_message_id
     and m.sender_id = v_user_id
     and m.deleted_at is null;

  if not found then
    raise exception 'Message not found or not available to unsend'
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.unsend_message(uuid)
  from public, anon, authenticated;
grant execute on function public.unsend_message(uuid)
  to authenticated;

create or replace function public.list_my_conversations()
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
         and unread.deleted_at is null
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

revoke all on function public.list_my_conversations()
  from public, anon, authenticated;
grant execute on function public.list_my_conversations()
  to authenticated;

commit;
