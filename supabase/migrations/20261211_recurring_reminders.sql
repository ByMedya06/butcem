-- Bütçem: recurring reminder advancement
-- Run once in Supabase SQL Editor on the existing project.
alter table public.reminder_plans
  add column if not exists month_end boolean not null default false;
