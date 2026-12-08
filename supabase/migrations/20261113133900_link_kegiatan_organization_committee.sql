alter table public.kegiatan
  add column if not exists organization_activity_id uuid;

do $migration$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.kegiatan'::regclass
      and conname = 'kegiatan_organization_activity_id_fkey'
  ) then
    alter table public.kegiatan
      add constraint kegiatan_organization_activity_id_fkey
      foreign key (organization_activity_id)
      references public.organization_activities(id)
      on delete restrict;
  end if;

  if (
    select count(*) from public.kegiatan
    where name = 'MERDEKARYA 17 Agustus 2026'
  ) <> 1 or (
    select count(*) from public.organization_activities
    where title = 'MERDEKARYA 17 Agustus 2026'
  ) <> 1 then
    raise exception 'Pastikan tepat satu kegiatan dan satu panitia MERDEKARYA sebelum menghubungkan datanya.';
  end if;

  if exists (
    select 1
    from public.kegiatan k
    join public.organization_activities a
      on a.title = 'MERDEKARYA 17 Agustus 2026'
    where k.name = 'MERDEKARYA 17 Agustus 2026'
      and k.organization_activity_id is not null
      and k.organization_activity_id <> a.id
  ) then
    raise exception 'Kegiatan MERDEKARYA sudah terhubung ke panitia yang berbeda.';
  end if;

  update public.kegiatan k
  set organization_activity_id = a.id
  from public.organization_activities a
  where k.name = 'MERDEKARYA 17 Agustus 2026'
    and a.title = 'MERDEKARYA 17 Agustus 2026'
    and k.organization_activity_id is null;
end;
$migration$;
