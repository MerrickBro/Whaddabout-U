-- --== TABLES ==--
create table public.whaddabout_pairs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  channel text not null default encode(extensions.gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now()
);

create table public.whaddabout_devices (
  id uuid primary key default gen_random_uuid(),
  pair_id uuid not null references public.whaddabout_pairs (id) on delete cascade,
  slot text not null check (slot in ('a', 'b')),
  secret_hash text not null,
  mood smallint[] not null default '{50,50,50,50,50}',
  mood_at timestamptz,
  created_at timestamptz not null default now(),
  unique (pair_id, slot)
);

alter table public.whaddabout_pairs enable row level security;
alter table public.whaddabout_devices enable row level security;
revoke all on public.whaddabout_pairs, public.whaddabout_devices from anon, authenticated;

-- --== HELPERS ==--

-- -= Hash =-
create function public.whaddabout_hash(p_secret text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(p_secret, 'sha256'), 'hex');
$$;

-- -= Device =-
create function public.whaddabout_device(p_device uuid, p_secret text)
returns public.whaddabout_devices
language plpgsql
security definer
set search_path = ''
as $$
declare
  found public.whaddabout_devices;
begin
  select * into found from public.whaddabout_devices
  where id = p_device and secret_hash = public.whaddabout_hash(p_secret);
  if found.id is null then
    raise exception 'unknown device' using errcode = 'P0002';
  end if;
  return found;
end;
$$;

-- --== API ==--

-- -= Create Pair =-
create function public.whaddabout_create_pair(p_secret text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  new_code text;
  pair public.whaddabout_pairs;
  device_id uuid;
begin
  if length(p_secret) < 32 then
    raise exception 'secret too short';
  end if;
  loop
    select string_agg(substr(alphabet, 1 + (get_byte(b, i) % length(alphabet)), 1), '')
      into new_code
      from (select extensions.gen_random_bytes(6) as b) r, generate_series(0, 5) i;
    exit when not exists (select 1 from public.whaddabout_pairs where code = new_code);
  end loop;
  insert into public.whaddabout_pairs (code) values (new_code) returning * into pair;
  insert into public.whaddabout_devices (pair_id, slot, secret_hash)
    values (pair.id, 'a', public.whaddabout_hash(p_secret)) returning id into device_id;
  return json_build_object('device', device_id, 'code', pair.code, 'channel', pair.channel);
end;
$$;

-- -= Join Pair =-
create function public.whaddabout_join_pair(p_code text, p_secret text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  pair public.whaddabout_pairs;
  device_id uuid;
begin
  if length(p_secret) < 32 then
    raise exception 'secret too short';
  end if;
  select * into pair from public.whaddabout_pairs
  where code = upper(trim(p_code)) and created_at > now() - interval '7 days';
  if pair.id is null then
    raise exception 'pair code not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.whaddabout_devices where pair_id = pair.id and slot = 'b') then
    raise exception 'pair is already full';
  end if;
  insert into public.whaddabout_devices (pair_id, slot, secret_hash)
    values (pair.id, 'b', public.whaddabout_hash(p_secret)) returning id into device_id;
  return json_build_object('device', device_id, 'code', pair.code, 'channel', pair.channel);
end;
$$;

-- -= Push =-
create function public.whaddabout_push(p_device uuid, p_secret text, p_mood smallint[])
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.whaddabout_devices := public.whaddabout_device(p_device, p_secret);
  stamp timestamptz := now();
begin
  if array_length(p_mood, 1) is distinct from 5 or exists (select 1 from unnest(p_mood) v where v not between 0 and 100) then
    raise exception 'mood must be 5 values from 0 to 100';
  end if;
  update public.whaddabout_devices set mood = p_mood, mood_at = stamp where id = me.id;
  return stamp;
end;
$$;

-- -= Pull =-
create function public.whaddabout_pull(p_device uuid, p_secret text)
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
  return json_build_object('paired', partner.id is not null, 'mood', partner.mood, 'mood_at', partner.mood_at);
end;
$$;

-- -= Leave =-
create function public.whaddabout_leave(p_device uuid, p_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.whaddabout_devices := public.whaddabout_device(p_device, p_secret);
begin
  delete from public.whaddabout_pairs where id = me.pair_id;
end;
$$;

-- --== GRANTS ==--
revoke execute on function
  public.whaddabout_hash(text),
  public.whaddabout_device(uuid, text),
  public.whaddabout_create_pair(text),
  public.whaddabout_join_pair(text, text),
  public.whaddabout_push(uuid, text, smallint[]),
  public.whaddabout_pull(uuid, text),
  public.whaddabout_leave(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.whaddabout_create_pair(text),
  public.whaddabout_join_pair(text, text),
  public.whaddabout_push(uuid, text, smallint[]),
  public.whaddabout_pull(uuid, text),
  public.whaddabout_leave(uuid, text)
to anon, authenticated;
