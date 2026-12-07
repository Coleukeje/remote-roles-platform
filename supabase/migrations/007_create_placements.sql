-- ============================================================
-- Remote Roles Hub — Placements
--
-- One row = one opportunity sent to one trainee. The trainee's
-- "placement status" is just the set of rows addressed to them, each
-- with its own stage, so there is no separate status to keep in step.
--
-- Run this in the Supabase SQL Editor. Safe to re-run.
-- ============================================================

create table if not exists public.placements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,

  -- What the role is
  role_title text not null,
  client_name text,                   -- nullable: you may not want to name the client yet
  engagement_type text not null default 'direct_hire'
    check (engagement_type in ('direct_hire', 'outsourced', 'contract', 'trial')),
  description text not null,          -- what the job is, in your words
  responsibilities text,              -- what they'd actually do day to day
  schedule text,                      -- "9am-5pm EST, Mon-Fri"
  compensation text,                  -- free text: currencies and structures vary too much to model
  location text,                      -- "Remote (US client)"

  -- Where it stands
  status text not null default 'shared'
    check (status in ('shared', 'interested', 'declined',
                      'submitted', 'interviewing', 'offer', 'placed', 'closed')),
  trainee_note text,                  -- what the trainee said when responding
  admin_note text,                    -- your running note; never shown to the trainee
  status_message text,                -- the one-line update the trainee sees under the status

  responded_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_placements_user on public.placements(user_id, created_at desc);
create index if not exists idx_placements_status on public.placements(status);

alter table public.placements enable row level security;

-- A trainee reads only the opportunities addressed to them.
drop policy if exists "Users read own placements" on public.placements;
create policy "Users read own placements"
  on public.placements for select
  using (auth.uid() = user_id);

-- A trainee may accept or decline, and nothing else. They cannot move
-- themselves to "interviewing", rewrite the role, or read admin_note —
-- every other change goes through the service role.
drop policy if exists "Users respond to own placements" on public.placements;
create policy "Users respond to own placements"
  on public.placements for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and status in ('interested', 'declined')
    and role_title = (select p.role_title from public.placements p where p.id = placements.id)
    and description = (select p.description from public.placements p where p.id = placements.id)
    and admin_note is not distinct from
        (select p.admin_note from public.placements p where p.id = placements.id)
  );

grant select, update on public.placements to authenticated;
grant all on public.placements to service_role;

-- Keep updated_at honest without relying on the app to remember.
create or replace function public.touch_placements_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists placements_touch_updated_at on public.placements;
create trigger placements_touch_updated_at
  before update on public.placements
  for each row execute function public.touch_placements_updated_at();
