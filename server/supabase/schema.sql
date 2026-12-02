-- ============================================================================
-- Carewise database schema for Supabase
-- Run once:  Supabase dashboard → SQL Editor → New query → paste this file → Run
-- Safe to run again (it only creates what is missing).
-- ============================================================================

-- One row per user (id = auth.users.id). Created by the API on first sign-in.
create table if not exists public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  display_name    text        not null default '',
  email           text,
  date_of_birth   date,
  sex             text        check (sex in ('female', 'male', 'other', 'prefer_not_to_say')),
  height_cm       numeric(5,1) check (height_cm between 30 and 260),
  weight_kg       numeric(5,1) check (weight_kg between 2 and 500),
  blood_group     text        check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-','unknown')),
  allergies       text[]      not null default '{}',
  conditions      text[]      not null default '{}',
  last_diagnosis  jsonb,      -- {label, notes, source, basis, reportId, updatedAt}
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.conversations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid        not null references auth.users (id) on delete cascade,
  title       text        not null default 'New conversation',
  preview     text        not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists conversations_user_updated_idx on public.conversations (user_id, updated_at desc);

-- Uploaded medical reports / prescriptions. The photo itself lives in Storage (bucket "reports").
create table if not exists public.reports (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid        not null references auth.users (id) on delete cascade,
  note             text        not null default '',
  analysis         jsonb       not null,
  image_path       text,
  mime_type        text,
  conversation_id  uuid        references public.conversations (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index if not exists reports_user_created_idx on public.reports (user_id, created_at desc);

create table if not exists public.messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid        not null references public.conversations (id) on delete cascade,
  user_id          uuid        not null references auth.users (id) on delete cascade,
  role             text        not null check (role in ('user', 'assistant')),
  text             text        not null,
  red_flag         text        check (red_flag in ('emergency', 'crisis')),
  report_id        uuid        references public.reports (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at);

-- ----------------------------------------------------------------------------
-- Security: all health data is reachable ONLY through the Carewise API.
-- Row Level Security is on and no policy exists, so the browser (publishable key,
-- "anon"/"authenticated" roles) can read and write nothing. The API uses the secret
-- key, which bypasses RLS and always filters by the signed-in user's id.
-- ----------------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.conversations  enable row level security;
alter table public.messages       enable row level security;
alter table public.reports        enable row level security;

revoke all on public.profiles, public.conversations, public.messages, public.reports from anon, authenticated;
grant  all on public.profiles, public.conversations, public.messages, public.reports to service_role;

-- Private bucket for report photos (served only through the API).
insert into storage.buckets (id, name, public)
values ('reports', 'reports', false)
on conflict (id) do nothing;
