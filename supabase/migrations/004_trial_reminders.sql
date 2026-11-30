-- Day-23 trial reminder for creators (7 days before the 30-day trial ends).
-- Stores when the reminder went out so the daily job never sends twice.
alter table public.creator_subscriptions
  add column if not exists trial_reminder_sent_at timestamptz;

create index if not exists creator_subscriptions_trial_reminder_idx
  on public.creator_subscriptions (trial_ends_at)
  where status = 'trialing' and trial_reminder_sent_at is null;
