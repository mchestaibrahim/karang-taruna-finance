alter table public.members
  add column if not exists avatar_path text;

comment on column public.members.avatar_path is
  'Path foto profil anggota di bucket karang-taruna-organization-assets.';
