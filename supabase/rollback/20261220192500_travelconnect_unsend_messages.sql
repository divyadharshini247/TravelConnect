begin;

do $rollback_preflight$
begin
  if exists (
    select 1
      from public.messages
     where deleted_at is not null
  ) then
    raise exception
      'Cannot fully roll back unsend: message bodies have been irreversibly replaced. Keep this migration installed or perform a data-aware rollback.';
  end if;
end;
$rollback_preflight$;

drop function public.unsend_message(uuid);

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

alter table public.messages
  drop column deleted_at;

commit;
