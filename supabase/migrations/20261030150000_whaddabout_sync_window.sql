-- --== SYNC WINDOW ==--

-- -= Sync =-
create or replace function public.whaddabout_sync(p_secret text, p_preset text, p_knobs text)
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
    and created_at > now() - interval '4 seconds'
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

-- -= Sync Cancel =-
create function public.whaddabout_sync_cancel(p_request uuid, p_secret text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.whaddabout_sync_requests;
begin
  perform pg_advisory_xact_lock(hashtext('whaddabout_sync'));
  select * into r from public.whaddabout_sync_requests
  where id = p_request and secret_hash = public.whaddabout_hash(p_secret);
  if r.id is null then
    return json_build_object('cancelled', true);
  end if;
  delete from public.whaddabout_sync_requests where id = r.id;
  if r.device_id is not null then
    return json_build_object('device', r.device_id, 'channel', r.channel);
  end if;
  return json_build_object('cancelled', true);
end;
$$;

revoke execute on function public.whaddabout_sync_cancel(uuid, text) from public, anon, authenticated;
grant execute on function public.whaddabout_sync_cancel(uuid, text) to anon, authenticated;
