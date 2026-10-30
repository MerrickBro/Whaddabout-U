-- --== SCHEMA ==--
alter table public.whaddabout_pairs alter column code drop not null;

alter table public.whaddabout_devices
  add column received_at timestamptz,
  add column key text[] not null default '{"","","","",""}';

create table public.whaddabout_sync_requests (
  id uuid primary key default gen_random_uuid(),
  secret_hash text not null,
  preset text not null check (preset ~ '^[0-7]{5}$'),
  knobs text not null check (knobs ~ '^[0-7]{5}$'),
  device_id uuid references public.whaddabout_devices (id) on delete cascade,
  channel text,
  created_at timestamptz not null default now()
);

alter table public.whaddabout_sync_requests enable row level security;
revoke all on public.whaddabout_sync_requests from anon, authenticated;

drop function public.whaddabout_create_pair(text);
drop function public.whaddabout_join_pair(text, text);

-- --== API ==--

-- -= Sync =-
create function public.whaddabout_sync(p_secret text, p_preset text, p_knobs text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_hash text := public.whaddabout_hash(p_secret);
  other public.whaddabout_sync_requests;
  pair public.whaddabout_pairs;
  a_id uuid;
  b_id uuid;
  request_id uuid;
begin
  if length(p_secret) < 32 then
    raise exception 'secret too short';
  end if;
  if p_preset !~ '^[0-7]{5}$' or p_knobs !~ '^[0-7]{5}$' then
    raise exception 'invalid pattern';
  end if;
  perform pg_advisory_xact_lock(hashtext('whaddabout_sync'));
  delete from public.whaddabout_sync_requests where created_at < now() - interval '1 minute';

  select * into other from public.whaddabout_sync_requests
  where device_id is null
    and preset = p_knobs
    and knobs = p_preset
    and secret_hash <> my_hash
    and created_at > now() - interval '8 seconds'
  order by created_at
  limit 1;

  if other.id is null then
    insert into public.whaddabout_sync_requests (secret_hash, preset, knobs)
      values (my_hash, p_preset, p_knobs) returning id into request_id;
    return json_build_object('request', request_id);
  end if;

  insert into public.whaddabout_pairs default values returning * into pair;
  insert into public.whaddabout_devices (pair_id, slot, secret_hash)
    values (pair.id, 'a', other.secret_hash) returning id into a_id;
  insert into public.whaddabout_devices (pair_id, slot, secret_hash)
    values (pair.id, 'b', my_hash) returning id into b_id;
  update public.whaddabout_sync_requests set device_id = a_id, channel = pair.channel where id = other.id;
  return json_build_object('device', b_id, 'channel', pair.channel);
end;
$$;

-- -= Sync Poll =-
create function public.whaddabout_sync_poll(p_request uuid, p_secret text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.whaddabout_sync_requests;
begin
  select * into r from public.whaddabout_sync_requests
  where id = p_request and secret_hash = public.whaddabout_hash(p_secret);
  if r.id is null then
    return json_build_object('expired', true);
  end if;
  if r.device_id is not null then
    delete from public.whaddabout_sync_requests where id = r.id;
    return json_build_object('device', r.device_id, 'channel', r.channel);
  end if;
  if r.created_at < now() - interval '12 seconds' then
    delete from public.whaddabout_sync_requests where id = r.id;
    return json_build_object('expired', true);
  end if;
  return json_build_object('waiting', true);
end;
$$;

-- -= Pull =-
create or replace function public.whaddabout_pull(p_device uuid, p_secret text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.whaddabout_devices := public.whaddabout_device(p_device, p_secret);
  partner public.whaddabout_devices;
begin
  select * into partner from public.whaddabout_devices where pair_id = me.pair_id and id <> me.id;
  return json_build_object(
    'paired', partner.id is not null,
    'mood', partner.mood,
    'mood_at', partner.mood_at,
    'key', partner.key,
    'partner_received_at', partner.received_at,
    'my_mood_at', me.mood_at,
    'my_received_at', me.received_at,
    'my_key', me.key
  );
end;
$$;

-- -= Receive =-
create function public.whaddabout_receive(p_device uuid, p_secret text, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.whaddabout_devices := public.whaddabout_device(p_device, p_secret);
begin
  update public.whaddabout_devices set received_at = p_at
  where id = me.id
    and exists (
      select 1 from public.whaddabout_devices p
      where p.pair_id = me.pair_id and p.id <> me.id and p.mood_at >= p_at
    );
end;
$$;

-- -= Set Key =-
create function public.whaddabout_set_key(p_device uuid, p_secret text, p_key text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.whaddabout_devices := public.whaddabout_device(p_device, p_secret);
begin
  if array_length(p_key, 1) is distinct from 5 or exists (select 1 from unnest(p_key) k where k is null or char_length(k) > 12) then
    raise exception 'key must be 5 labels of up to 12 characters';
  end if;
  update public.whaddabout_devices set key = p_key where id = me.id;
end;
$$;

-- --== GRANTS ==--
revoke execute on function
  public.whaddabout_sync(text, text, text),
  public.whaddabout_sync_poll(uuid, text),
  public.whaddabout_receive(uuid, text, timestamptz),
  public.whaddabout_set_key(uuid, text, text[])
from public, anon, authenticated;

grant execute on function
  public.whaddabout_sync(text, text, text),
  public.whaddabout_sync_poll(uuid, text),
  public.whaddabout_receive(uuid, text, timestamptz),
  public.whaddabout_set_key(uuid, text, text[])
to anon, authenticated;
