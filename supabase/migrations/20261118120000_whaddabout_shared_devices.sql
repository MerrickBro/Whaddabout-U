-- --== SCHEMA ==--
create table public.whaddabout_device_keys (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.whaddabout_devices (id) on delete cascade,
  secret_hash text not null,
  created_at timestamptz not null default now()
);
create index whaddabout_device_keys_lookup on public.whaddabout_device_keys (device_id, secret_hash);

create table public.whaddabout_invites (
  code text primary key,
  device_id uuid not null references public.whaddabout_devices (id) on delete cascade,
  expires_at timestamptz not null
);

alter table public.whaddabout_device_keys enable row level security;
alter table public.whaddabout_invites enable row level security;
revoke all on public.whaddabout_device_keys, public.whaddabout_invites from anon, authenticated;

-- --== HELPERS ==--

-- -= Device =-
create or replace function public.whaddabout_device(p_device uuid, p_secret text)
returns public.whaddabout_devices
language plpgsql
security definer
set search_path = ''
as $$
declare
  found public.whaddabout_devices;
  hashed text := public.whaddabout_hash(p_secret);
begin
  select d.* into found from public.whaddabout_devices d
  where d.id = p_device
    and (d.secret_hash = hashed
      or exists (select 1 from public.whaddabout_device_keys k where k.device_id = d.id and k.secret_hash = hashed));
  if found.id is null then
    raise exception 'unknown device' using errcode = 'P0002';
  end if;
  return found;
end;
$$;

-- --== API ==--

-- -= Invite =-
create function public.whaddabout_invite(p_device uuid, p_secret text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.whaddabout_devices := public.whaddabout_device(p_device, p_secret);
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  new_code text;
  expires timestamptz := now() + interval '10 minutes';
begin
  delete from public.whaddabout_invites where device_id = me.id or expires_at < now();
  loop
    select string_agg(substr(alphabet, 1 + (get_byte(b, i) % length(alphabet)), 1), '')
      into new_code
      from (select extensions.gen_random_bytes(6) as b) r, generate_series(0, 5) i;
    exit when not exists (select 1 from public.whaddabout_invites where code = new_code);
  end loop;
  insert into public.whaddabout_invites (code, device_id, expires_at) values (new_code, me.id, expires);
  return json_build_object('code', new_code, 'expires_at', expires);
end;
$$;

-- -= Claim =-
create function public.whaddabout_claim(p_code text, p_secret text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.whaddabout_invites;
  pair_channel text;
begin
  if length(p_secret) < 32 then
    raise exception 'secret too short';
  end if;
  delete from public.whaddabout_invites where code = upper(trim(p_code)) and expires_at > now()
    returning * into invite;
  if invite.code is null then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  insert into public.whaddabout_device_keys (device_id, secret_hash)
    values (invite.device_id, public.whaddabout_hash(p_secret));
  select p.channel into pair_channel
    from public.whaddabout_devices d join public.whaddabout_pairs p on p.id = d.pair_id
    where d.id = invite.device_id;
  return json_build_object('device', invite.device_id, 'channel', pair_channel);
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
    'poked_at', partner.poked_at,
    'partner_received_at', partner.received_at,
    'my_mood', me.mood,
    'my_mood_at', me.mood_at,
    'my_received_at', me.received_at,
    'my_key', me.key
  );
end;
$$;

-- --== GRANTS ==--
revoke execute on function public.whaddabout_invite(uuid, text), public.whaddabout_claim(text, text)
from public, anon, authenticated;
grant execute on function public.whaddabout_invite(uuid, text), public.whaddabout_claim(text, text)
to anon, authenticated;
