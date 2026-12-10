-- Bütçem: recurring reminder advancement
-- Run once in Supabase SQL Editor on the existing project.
alter table public.reminder_plans
  add column if not exists start_date date,
  add column if not exists month_end boolean not null default false;

update public.reminder_plans set start_date = due_date where start_date is null;
alter table public.reminder_plans alter column start_date set not null;
