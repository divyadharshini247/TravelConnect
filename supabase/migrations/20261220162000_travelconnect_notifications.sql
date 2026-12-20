-- Adds persistent in-app notifications without changing messaging objects.
-- Notification payloads contain identifiers only, never message text or location.
begin;

do $preflight$
begin
  if pg_catalog.to_regclass('public.profiles') is null
     or pg_catalog.to_regclass('public.connection_requests') is null
     or pg_catalog.to_regclass('public.conversation_members') is null
     or pg_catalog.to_regclass('public.messages') is null then
    raise exception
      'Profiles and messaging tables must exist before notifications can be installed';
  end if;

  if pg_catalog.to_regclass('public.notifications') is not null then
    raise exception
      'public.notifications already exists; inspect and reconcile it before applying this migration';
  end if;

  if exists (
    select 1
      from (
        values
          ('profiles', 'id', 'uuid', 'uuid'),
          ('connection_requests', 'id', 'uuid', 'uuid'),
          ('connection_requests', 'sender_id', 'uuid', 'uuid'),
          ('connection_requests', 'recipient_id', 'uuid', 'uuid'),
          ('connection_requests', 'status', 'text', 'text'),
          ('conversation_members', 'conversation_id', 'uuid', 'uuid'),
          ('conversation_members', 'user_id', 'uuid', 'uuid'),
          ('messages', 'id', 'uuid', 'uuid'),
          ('messages', 'conversation_id', 'uuid', 'uuid'),
          ('messages', 'sender_id', 'uuid', 'uuid')
      ) as required(table_name, column_name, expected_type, expected_udt)
      left join information_schema.columns as actual
        on actual.table_schema = 'public'
       and actual.table_name = required.table_name
       and actual.column_name = required.column_name
     where actual.column_name is null
        or actual.data_type is distinct from required.expected_type
        or actual.udt_name is distinct from required.expected_udt
  ) then
    raise exception
      'Required profile or messaging columns are missing or have unexpected types';
  end if;

  if pg_catalog.to_regprocedure(
       'public.create_connection_request_notification()'
     ) is not null
     or pg_catalog.to_regprocedure(
       'public.create_connection_accepted_notification()'
     ) is not null
     or pg_catalog.to_regprocedure(
       'public.create_new_message_notification()'
     ) is not null
     or exists (
       select 1
         from pg_catalog.pg_trigger as trigger_row
         join pg_catalog.pg_class as relation
           on relation.oid = trigger_row.tgrelid
         join pg_catalog.pg_namespace as relation_schema
           on relation_schema.oid = relation.relnamespace
        where not trigger_row.tgisinternal
          and relation_schema.nspname = 'public'
          and trigger_row.tgname::text = any (array[
            'connection_requests_notification_after_insert',
            'connection_requests_notification_after_accept',
            'messages_notification_after_insert'
          ]::text[])
     ) then
    raise exception
      'A notification trigger or trigger function already exists; inspect and reconcile it before applying this migration';
  end if;
end;
$preflight$;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null
    references public.profiles(id) on delete cascade,
  notification_type text not null
    check (
      notification_type in (
        'connection_request',
        'connection_accepted',
        'new_message'
      )
    ),
  actor_id uuid references public.profiles(id) on delete set null,
  reference_id uuid not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint notifications_event_once
    unique (user_id, notification_type, reference_id)
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc, id desc);

create index notifications_unread_user_created_idx
  on public.notifications (user_id, created_at desc)
  where read_at is null;

comment on table public.notifications is
  'Persistent in-app event notifications; stores no message body or location.';

comment on column public.notifications.reference_id is
  'Source request or message UUID; intentionally has no foreign key so notifications remain after source cleanup.';

alter table public.notifications enable row level security;

create policy notifications_select_own
  on public.notifications
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_update_read_own
  on public.notifications
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy notifications_delete_own
  on public.notifications
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.notifications
  from public, anon, authenticated;

grant select, delete on table public.notifications
  to authenticated;

grant update (read_at) on table public.notifications
  to authenticated;

create function public.create_connection_request_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'pending' then
    insert into public.notifications (
      user_id,
      notification_type,
      actor_id,
      reference_id
    )
    values (
      new.recipient_id,
      'connection_request',
      new.sender_id,
      new.id
    )
    on conflict (user_id, notification_type, reference_id) do nothing;
  end if;

  return new;
end;
$$;

create function public.create_connection_accepted_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status = 'accepted' then
    insert into public.notifications (
      user_id,
      notification_type,
      actor_id,
      reference_id
    )
    values (
      new.sender_id,
      'connection_accepted',
      new.recipient_id,
      new.id
    )
    on conflict (user_id, notification_type, reference_id) do nothing;
  end if;

  return new;
end;
$$;

create function public.create_new_message_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (
    user_id,
    notification_type,
    actor_id,
    reference_id
  )
  select
    member.user_id,
    'new_message',
    new.sender_id,
    new.id
  from public.conversation_members as member
  where member.conversation_id = new.conversation_id
    and member.user_id <> new.sender_id
  on conflict (user_id, notification_type, reference_id) do nothing;

  return new;
end;
$$;

revoke all on function public.create_connection_request_notification()
  from public, anon, authenticated;
revoke all on function public.create_connection_accepted_notification()
  from public, anon, authenticated;
revoke all on function public.create_new_message_notification()
  from public, anon, authenticated;

create trigger connection_requests_notification_after_insert
  after insert on public.connection_requests
  for each row
  when (new.status = 'pending')
  execute function public.create_connection_request_notification();

create trigger connection_requests_notification_after_accept
  after update of status on public.connection_requests
  for each row
  when (old.status = 'pending' and new.status = 'accepted')
  execute function public.create_connection_accepted_notification();

create trigger messages_notification_after_insert
  after insert on public.messages
  for each row
  execute function public.create_new_message_notification();

commit;
