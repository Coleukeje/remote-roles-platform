-- Overall years of experience, set with a slider rather than typed.
--
-- Free text was the problem: "2", "2yrs", "about two", "Jan 2024 - Aug 2025"
-- all arrived in the same field and none of them sort or filter. A plain
-- integer does both, and the slider makes it the quickest thing on the form
-- instead of the one people abandon.

alter table public.trainee_profiles
  add column if not exists years_experience smallint;

comment on column public.trainee_profiles.years_experience is
  'Total years of work experience, 0-20. 20 means "20 or more".';

-- Keep it honest: a negative or absurd figure is a bug, not a career.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'trainee_profiles_years_experience_range'
  ) then
    alter table public.trainee_profiles
      add constraint trainee_profiles_years_experience_range
      check (years_experience is null or (years_experience >= 0 and years_experience <= 20));
  end if;
end $$;
