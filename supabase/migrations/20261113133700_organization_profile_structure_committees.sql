create table if not exists public.organization_profiles (
  id smallint primary key default 1 check (id = 1),
  organization_name text not null,
  logo_path text,
  area text,
  founded_year integer check (founded_year between 1800 and 2200),
  active_period text,
  vision text,
  mission text,
  contact text,
  additional_info text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.organization_officers (
  id uuid primary key default gen_random_uuid(),
  member_id bigint references public.members(id) on delete set null,
  person_name text not null check (length(trim(person_name)) > 0),
  position_title text not null check (length(trim(position_title)) > 0),
  division text,
  term text not null check (length(trim(term)) > 0),
  starts_on date not null,
  ends_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  check (ends_on is null or ends_on >= starts_on)
);

create index if not exists organization_officers_term_dates_idx
  on public.organization_officers (term, starts_on desc, ends_on);

create table if not exists public.organization_activities (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  activity_date date,
  location text,
  description text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create index if not exists organization_activities_date_idx
  on public.organization_activities (activity_date desc)
  where archived_at is null;

create table if not exists public.organization_committee_assignments (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.organization_activities(id) on delete restrict,
  member_id bigint references public.members(id) on delete set null,
  person_name text not null check (length(trim(person_name)) > 0),
  position text not null check (length(trim(position)) > 0),
  division text,
  task text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create index if not exists organization_committee_assignments_activity_idx
  on public.organization_committee_assignments (activity_id, position, division);

alter table public.organization_profiles enable row level security;
alter table public.organization_officers enable row level security;
alter table public.organization_activities enable row level security;
alter table public.organization_committee_assignments enable row level security;

grant select on public.organization_profiles, public.organization_officers,
  public.organization_activities, public.organization_committee_assignments
  to authenticated;
grant insert, update on public.organization_profiles to authenticated;
grant insert, update, delete on public.organization_officers,
  public.organization_activities, public.organization_committee_assignments
  to authenticated;

drop policy if exists organization_profiles_read on public.organization_profiles;
create policy organization_profiles_read on public.organization_profiles
  for select to authenticated
  using (public.has_finance_role(array['member', 'bendahara', 'pengurus']));

drop policy if exists organization_profiles_manage on public.organization_profiles;
create policy organization_profiles_manage on public.organization_profiles
  for all to authenticated
  using (public.has_finance_role(array['bendahara', 'pengurus']))
  with check (public.has_finance_role(array['bendahara', 'pengurus']));

drop policy if exists organization_officers_read on public.organization_officers;
create policy organization_officers_read on public.organization_officers
  for select to authenticated
  using (public.has_finance_role(array['member', 'bendahara', 'pengurus']));

drop policy if exists organization_officers_manage on public.organization_officers;
create policy organization_officers_manage on public.organization_officers
  for all to authenticated
  using (public.has_finance_role(array['bendahara', 'pengurus']))
  with check (public.has_finance_role(array['bendahara', 'pengurus']));

drop policy if exists organization_activities_read on public.organization_activities;
create policy organization_activities_read on public.organization_activities
  for select to authenticated
  using (public.has_finance_role(array['member', 'bendahara', 'pengurus']));

drop policy if exists organization_activities_manage on public.organization_activities;
create policy organization_activities_manage on public.organization_activities
  for all to authenticated
  using (public.has_finance_role(array['bendahara', 'pengurus']))
  with check (public.has_finance_role(array['bendahara', 'pengurus']));

drop policy if exists organization_committee_assignments_read
  on public.organization_committee_assignments;
create policy organization_committee_assignments_read
  on public.organization_committee_assignments
  for select to authenticated
  using (public.has_finance_role(array['member', 'bendahara', 'pengurus']));

drop policy if exists organization_committee_assignments_manage
  on public.organization_committee_assignments;
create policy organization_committee_assignments_manage
  on public.organization_committee_assignments
  for all to authenticated
  using (public.has_finance_role(array['bendahara', 'pengurus']))
  with check (public.has_finance_role(array['bendahara', 'pengurus']));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'karang-taruna-organization-assets',
  'karang-taruna-organization-assets',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists organization_assets_public_read on storage.objects;
create policy organization_assets_public_read on storage.objects
  for select to public
  using (bucket_id = 'karang-taruna-organization-assets');

drop policy if exists organization_assets_manager_insert on storage.objects;
create policy organization_assets_manager_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'karang-taruna-organization-assets'
    and name like 'profile/%'
    and public.has_finance_role(array['bendahara', 'pengurus'])
  );

drop policy if exists organization_assets_manager_update on storage.objects;
create policy organization_assets_manager_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'karang-taruna-organization-assets'
    and name like 'profile/%'
    and public.has_finance_role(array['bendahara', 'pengurus'])
  )
  with check (
    bucket_id = 'karang-taruna-organization-assets'
    and name like 'profile/%'
    and public.has_finance_role(array['bendahara', 'pengurus'])
  );

drop policy if exists organization_assets_manager_delete on storage.objects;
create policy organization_assets_manager_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'karang-taruna-organization-assets'
    and name like 'profile/%'
    and public.has_finance_role(array['bendahara', 'pengurus'])
  );
