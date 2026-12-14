do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hardware_devices'
      and policyname = 'hardware_devices_public_read'
  ) then
    create policy hardware_devices_public_read
      on public.hardware_devices
      for select
      to anon, authenticated
      using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hardware_telemetry'
      and policyname = 'hardware_telemetry_public_read'
  ) then
    create policy hardware_telemetry_public_read
      on public.hardware_telemetry
      for select
      to anon, authenticated
      using (true);
  end if;
end
$$;
