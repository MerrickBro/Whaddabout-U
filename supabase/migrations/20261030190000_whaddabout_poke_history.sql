-- --== SCHEMA ==--
alter table public.whaddabout_devices add column poked_at timestamptz;

create table public.whaddabout_history (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.whaddabout_devices (id) on delete cascade,
  mood smallint[] not null,
  at timestamptz not null default now()
);
create index whaddabout_history_device_at on public.whaddabout_history (device_id, at);

alter table public.whaddabout_history enable row level security;
revoke all on public.whaddabout_history from anon, authenticated;

-- --== API ==--

-- -= Push =-
create or replace function public.whaddabout_push(p_device uuid, p_secret text, p_mood smallint[])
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
  insert into public.whaddabout_history (device_id, mood, at) values (me.id, p_mood, stamp);
  delete from public.whaddabout_history where device_id = me.id and at < now() - interval '90 days';
  return stamp;
end;
$$;

-- -= Poke =-
create function public.whaddabout_poke(p_device uuid, p_secret text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.whaddabout_devices := public.whaddabout_device(p_device, p_secret);
  stamp timestamptz := now();
begin
  if me.poked_at > now() - interval '3 seconds' then
    return me.poked_at;
  end if;
  update public.whaddabout_devices set poked_at = stamp where id = me.id;
  return stamp;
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
    'my_mood_at', me.mood_at,
    'my_received_at', me.received_at,
    'my_key', me.key
  );
end;
$$;

-- -= History =-
create function public.whaddabout_history(p_device uuid, p_secret text, p_days integer)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.whaddabout_devices := public.whaddabout_device(p_device, p_secret);
  since timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 90));
begin
  return json_build_object(
    'you', coalesce((
      select json_agg(json_build_object('at', h.at, 'mood', h.mood) order by h.at)
      from public.whaddabout_history h where h.device_id = me.id and h.at >= since
    ), '[]'::json),
    'them', coalesce((
      select json_agg(json_build_object('at', h.at, 'mood', h.mood) order by h.at)
      from public.whaddabout_history h
      join public.whaddabout_devices d on d.id = h.device_id
      where d.pair_id = me.pair_id and d.id <> me.id and h.at >= since
        and h.at <= coalesce(me.received_at, '-infinity'::timestamptz)
    ), '[]'::json)
  );
end;
$$;

-- --== GRANTS ==--
revoke execute on function public.whaddabout_poke(uuid, text), public.whaddabout_history(uuid, text, integer)
from public, anon, authenticated;
grant execute on function public.whaddabout_poke(uuid, text), public.whaddabout_history(uuid, text, integer)
to anon, authenticated;
