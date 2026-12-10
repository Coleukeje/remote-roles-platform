-- Trainee profiles: the details a graduate presents to employers.
--
-- Kept in its own table rather than bolted onto `profiles`, which carries
-- auth and access state. These columns mirror the fields that the team
-- portal's submit_talent_profile() accepts, so a profile here can be
-- pushed into the HR Talent Pool on rrh-team without reshaping anything.

create table if not exists public.trainee_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,

  -- Contact
  full_name   text,
  phone       text,
  whatsapp    text,
  country     text,
  city        text,

  -- Positioning
  track       text,
  trained_on  date,
  headline    text,
  summary     text,

  -- Capability (plain text arrays; the HR side takes them as-is)
  skills      text[] not null default '{}',
  tools       text[] not null default '{}',
  languages   text[] not null default '{}',

  -- Working conditions
  availability text,
  start_date   date,
  setup        text,

  -- Evidence
  vocaroo_url text,
  resume_url  text,
  linkedin    text,
  photo_url   text,

  -- [{ title, company, industry, years, duties }]
  experience jsonb not null default '[]'::jsonb,

  -- Push state for the HR Talent Pool on rrh-team
  talent_synced_at timestamptz,
  talent_sync_error text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.trainee_profiles enable row level security;

-- A trainee reads and writes only their own row.
drop policy if exists "own profile read" on public.trainee_profiles;
create policy "own profile read" on public.trainee_profiles
  for select using (auth.uid() = user_id);

drop policy if exists "own profile insert" on public.trainee_profiles;
create policy "own profile insert" on public.trainee_profiles
  for insert with check (auth.uid() = user_id);

drop policy if exists "own profile update" on public.trainee_profiles;
create policy "own profile update" on public.trainee_profiles
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Staff read every profile. Written against profiles.role so it follows
-- the same source of truth as getStaffUser().
drop policy if exists "staff read all profiles" on public.trainee_profiles;
create policy "staff read all profiles" on public.trainee_profiles
  for select using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('admin', 'staff')
    )
  );

grant select, insert, update on public.trainee_profiles to authenticated;

create or replace function public.touch_trainee_profiles_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trainee_profiles_updated_at on public.trainee_profiles;
create trigger trainee_profiles_updated_at
  before update on public.trainee_profiles
  for each row execute function public.touch_trainee_profiles_updated_at();

-- Avatars. Public read so the HR portal can show the photo from a plain
-- URL; writes are confined to a folder named for the user's own id.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists "avatar public read" on storage.objects;
create policy "avatar public read" on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists "avatar own write" on storage.objects;
create policy "avatar own write" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatar own update" on storage.objects;
create policy "avatar own update" on storage.objects
  for update to authenticated using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatar own delete" on storage.objects;
create policy "avatar own delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
