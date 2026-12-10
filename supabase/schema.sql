-- Bütçem Web Push bildirim altyapısı
-- Bu şema finansal işlem/hesap verilerini içermez; yalnızca bildirim ayarları,
-- planlı ödemelerin sıradaki vadesi ve cihaz push aboneliği tutulur.

create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  lead_days integer not null default 0 check (lead_days between 0 and 14),
  timezone text not null default 'Europe/Istanbul',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create table if not exists public.reminder_plans (
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null,
  title text not null,
  start_date date not null,
  due_date date not null,
  frequency text not null check (frequency in ('once', 'daily', 'weekly', 'monthly', 'yearly')),
  every_n integer not null default 1 check (every_n between 1 and 365),
  end_date date,
  occurrence_limit integer not null default 0 check (occurrence_limit >= 0),
  completed_occurrences integer not null default 0 check (completed_occurrences >= 0),
  month_end boolean not null default false,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, plan_id)
);

create table if not exists public.sent_reminders (
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null,
  due_date date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, plan_id, due_date)
);

create index if not exists reminder_plans_due_date_idx
  on public.reminder_plans (due_date) where enabled = true;
create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions (user_id);

alter table public.notification_settings enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reminder_plans enable row level security;
alter table public.sent_reminders enable row level security;

drop policy if exists "Users manage own notification settings" on public.notification_settings;
create policy "Users manage own notification settings"
  on public.notification_settings for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own reminder plans" on public.reminder_plans;
create policy "Users manage own reminder plans"
  on public.reminder_plans for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Sent reminder rows are server-managed only. No client policy is created.

-- Data API izinleri: RLS politikaları kullanıcıların yalnızca kendi satırlarına erişmesini sağlar.
grant select, insert, update, delete on public.notification_settings to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.reminder_plans to authenticated;
-- sent_reminders tablosu istemciye açılmaz; yalnızca sunucu tarafı yönetir.
