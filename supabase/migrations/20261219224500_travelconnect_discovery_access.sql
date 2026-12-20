-- Adds narrowly scoped discovery and connection-request RPCs.
-- Does not alter profiles, messaging tables, policies, or existing RPCs.
-- Discovery returns opt-in profile cards only; it does not read or expose location.
begin;

do $preflight$
declare
  v_profiles_rls boolean;
  v_requests_rls boolean;
  v_role_bypasses_rls boolean;
begin
  if pg_catalog.to_regclass('public.profiles') is null then
    raise exception 'public.profiles must exist before discovery can be installed';
  end if;

  if pg_catalog.to_regclass('public.connection_requests') is null then
    raise exception 'public.connection_requests must exist before request listing can be installed';
  end if;

  if exists (
    select 1
      from (
        values
          ('profiles', 'id', 'uuid', 'uuid'),
          ('profiles', 'username', 'text', 'text'),
          ('profiles', 'display_name', 'text', 'text'),
          ('profiles', 'avatar', 'text', 'text'),
          ('profiles', 'bio', 'text', 'text'),
          ('profiles', 'interests', 'ARRAY', '_text'),
          ('profiles', 'discovery_enabled', 'boolean', 'bool'),
          ('connection_requests', 'id', 'uuid', 'uuid'),
          ('connection_requests', 'sender_id', 'uuid', 'uuid'),
          ('connection_requests', 'recipient_id', 'uuid', 'uuid'),
          ('connection_requests', 'status', 'text', 'text'),
          (
            'connection_requests',
            'created_at',
            'timestamp with time zone',
            'timestamptz'
          )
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
      'Required profiles or connection_requests columns are missing or have unexpected types';
  end if;

  select c.relrowsecurity
    into v_profiles_rls
    from pg_catalog.pg_class as c
   where c.oid = 'public.profiles'::regclass;

  if v_profiles_rls is distinct from true then
    raise exception 'RLS must be enabled on public.profiles';
  end if;

  select c.relrowsecurity
    into v_requests_rls
    from pg_catalog.pg_class as c
   where c.oid = 'public.connection_requests'::regclass;

  if v_requests_rls is distinct from true then
    raise exception 'RLS must be enabled on public.connection_requests';
  end if;

  select r.rolsuper or r.rolbypassrls
    into v_role_bypasses_rls
    from pg_catalog.pg_roles as r
   where r.rolname = current_user;

  if v_role_bypasses_rls is distinct from true then
    raise exception
      'Apply this migration using a role that bypasses RLS so the SECURITY DEFINER functions can enforce their own row filters';
  end if;

  if pg_catalog.to_regprocedure('public.send_connection_request(uuid)') is null
     or pg_catalog.to_regprocedure('public.respond_to_connection_request(uuid,boolean)') is null then
    raise exception
      'The deployed send_connection_request and respond_to_connection_request RPCs are required';
  end if;

  if exists (
    select 1
      from pg_catalog.pg_proc as p
      join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname::text = any (array[
         'search_discoverable_profiles',
         'list_my_connection_requests'
       ]::text[])
  ) then
    raise exception
      'A discovery access RPC already exists; inspect and reconcile it before applying this migration';
  end if;
end;
$preflight$;

create function public.search_discoverable_profiles(
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar text,
  bio text,
  interests text[]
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

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'Result limit must be between 1 and 50'
      using errcode = '22023';
  end if;

  if p_offset is null or p_offset < 0 or p_offset > 1000 then
    raise exception 'Result offset must be between 0 and 1000'
      using errcode = '22023';
  end if;

  return query
  select
    p.id,
    p.username,
    p.display_name,
    p.avatar,
    p.bio,
    p.interests
  from public.profiles as p
  where p.discovery_enabled is true
    and p.id <> v_user_id
  order by pg_catalog.lower(p.display_name), pg_catalog.lower(p.username), p.id
  limit p_limit
  offset p_offset;
end;
$$;

create function public.list_my_connection_requests(
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  request_id uuid,
  direction text,
  other_user_id uuid,
  username text,
  display_name text,
  avatar text,
  created_at timestamptz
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

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'Result limit must be between 1 and 50'
      using errcode = '22023';
  end if;

  if p_offset is null or p_offset < 0 or p_offset > 1000 then
    raise exception 'Result offset must be between 0 and 1000'
      using errcode = '22023';
  end if;

  return query
  select
    cr.id,
    case
      when cr.recipient_id = v_user_id then 'incoming'::text
      else 'outgoing'::text
    end,
    other_profile.id,
    other_profile.username,
    other_profile.display_name,
    other_profile.avatar,
    cr.created_at
  from public.connection_requests as cr
  join public.profiles as other_profile
    on other_profile.id = case
      when cr.recipient_id = v_user_id then cr.sender_id
      else cr.recipient_id
    end
  where cr.status = 'pending'
    and (cr.recipient_id = v_user_id or cr.sender_id = v_user_id)
  order by cr.created_at desc, cr.id desc
  limit p_limit
  offset p_offset;
end;
$$;

revoke all on function public.search_discoverable_profiles(integer, integer)
  from public, anon, authenticated;
revoke all on function public.list_my_connection_requests(integer, integer)
  from public, anon, authenticated;

grant execute on function public.search_discoverable_profiles(integer, integer)
  to authenticated;
grant execute on function public.list_my_connection_requests(integer, integer)
  to authenticated;

commit;
