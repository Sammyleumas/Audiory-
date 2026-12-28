-- Audiory — Initial PostgreSQL Schema & Row Level Security Migration
-- File: supabase/migrations/0001_audiory_initial_schema.sql
-- Safe to run on a fresh Supabase project (uses IF NOT EXISTS where practical).
-- Review carefully before executing in the Supabase SQL Editor.

create extension if not exists "pgcrypto";

-- ============================================================
-- HELPER FUNCTIONS & TRIGGERS
-- ============================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Returns true if the caller is an authenticated admin user.
-- Never rely on client-supplied flags; checked against profiles.role.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.is_disabled = false
  );
$$;

-- Returns true if the caller's email is verified in Supabase Auth.
create or replace function public.is_verified_user()
returns boolean
language sql
stable
security definer
set search_path = auth
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
  );
$$;

-- Returns true if the caller's public profile is suspended.
create or replace function public.is_community_suspended(target_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select pp.is_suspended
    from public.public_profiles pp
    where pp.id = target_uid
  ), false);
$$;

-- ============================================================
-- 1. PRIVATE USER PROFILES (linked 1:1 to auth.users)
-- ============================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default 'Reader',
  photo_url text not null default '',
  role text not null default 'user' check (role in ('user', 'moderator', 'admin')),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  default_voice text not null default 'Kore' check (default_voice in ('Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr')),
  default_mode text not null default 'natural' check (default_mode in ('natural', 'immersive')),
  default_speed numeric(3,2) not null default 1.00 check (default_speed between 0.50 and 3.00),
  default_narration_volume numeric(3,2) not null default 1.00 check (default_narration_volume between 0 and 1),
  default_ambience_volume numeric(3,2) not null default 0.25 check (default_ambience_volume between 0 and 1),
  default_ambience_enabled boolean not null default true,
  copyright_acknowledged boolean not null default false,
  reading_preferences jsonb not null default '{
    "theme": "light",
    "fontFamily": "serif",
    "fontSize": 18,
    "lineHeight": 1.75,
    "paragraphSpacing": 1.0,
    "readingWidth": "medium",
    "textAlign": "left"
  }'::jsonb,
  notification_preferences jsonb not null default '{
    "follows": true,
    "likes": true,
    "comments": true,
    "reshares": true,
    "publications": true,
    "newPosts": true
  }'::jsonb,
  is_disabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Prevent users from self-escalating role or un-disabling themselves
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
as $$
begin
  if not public.is_admin() then
    new.role = old.role;
    new.is_disabled = old.is_disabled;
    new.email = old.email;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect on public.profiles;
create trigger trg_profiles_protect
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_fields();

-- ============================================================
-- 2. PUBLIC CREATOR PROFILES (zero email / private PII)
-- ============================================================

create table if not exists public.public_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null default 'Reader' check (char_length(display_name) <= 80),
  bio text not null default '' check (char_length(bio) <= 400),
  photo_url text not null default '',
  banner_url text not null default '',
  interests text[] not null default '{}',
  allow_follows boolean not null default true,
  show_public_snippets boolean not null default true,
  followers_count integer not null default 0 check (followers_count >= 0),
  following_count integer not null default 0 check (following_count >= 0),
  posts_count integer not null default 0 check (posts_count >= 0),
  is_suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_public_profiles_username on public.public_profiles (username);

drop trigger if exists trg_public_profiles_updated_at on public.public_profiles;
create trigger trg_public_profiles_updated_at
  before update on public.public_profiles
  for each row execute function public.set_updated_at();

create or replace function public.protect_public_profile_fields()
returns trigger
language plpgsql
as $$
begin
  if not public.is_admin() then
    new.is_suspended = old.is_suspended;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_public_profiles_protect on public.public_profiles;
create trigger trg_public_profiles_protect
  before update on public.public_profiles
  for each row execute function public.protect_public_profile_fields();

-- Auto-create private profile on new auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display text;
begin
  v_display := coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, 'Reader'), '@', 1), 'Reader');
  insert into public.profiles (id, email, display_name, photo_url)
  values (new.id, coalesce(new.email, ''), left(v_display, 80), coalesce(new.raw_user_meta_data ->> 'avatar_url', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- 3. PERSONAL BOOK LIBRARY (strictly owner-scoped)
-- ============================================================

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 240),
  author text not null default 'Unknown Author' check (char_length(author) <= 160),
  original_filename text not null default '',
  file_type text not null check (file_type in ('pdf', 'docx', 'epub', 'txt')),
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  category text not null default 'General',
  description text not null default '' check (char_length(description) <= 2000),
  language text not null default 'English',
  cover_storage_path text not null default '',
  cover_url text not null default '',
  original_storage_path text not null default '',
  has_original_file boolean not null default false,
  -- Reading processing & progress (strictly separate from audio)
  processing_status text not null default 'processing' check (processing_status in ('processing', 'ready', 'error')),
  reading_status text not null default 'none' check (reading_status in ('none', 'processing', 'ready', 'error')),
  has_reading_content boolean not null default false,
  total_pages integer not null default 0 check (total_pages >= 0),
  chapter_count integer not null default 0 check (chapter_count >= 0),
  has_chapters boolean not null default false,
  total_word_count integer not null default 0 check (total_word_count >= 0),
  reading_chapter_index integer not null default 0 check (reading_chapter_index >= 0),
  reading_block_index integer not null default 0 check (reading_block_index >= 0),
  reading_progress_percent numeric(5,2) not null default 0 check (reading_progress_percent between 0 and 100),
  reading_finished boolean not null default false,
  last_read_at timestamptz,
  total_reading_time_sec integer not null default 0 check (total_reading_time_sec >= 0),
  -- Audio generation & listening progress (strictly separate from reading)
  audio_status text not null default 'none' check (audio_status in ('none', 'queued', 'generating', 'ready', 'error')),
  error_message text not null default '',
  audio_mode text not null default 'natural' check (audio_mode in ('natural', 'immersive')),
  voice_name text not null default 'Kore' check (voice_name in ('Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr')),
  ambience_preset text not null default 'warm-library',
  custom_ambience_path text not null default '',
  custom_ambience_name text not null default '',
  estimated_duration_sec integer not null default 0 check (estimated_duration_sec >= 0),
  actual_duration_sec integer not null default 0 check (actual_duration_sec >= 0),
  current_chapter_index integer not null default 0 check (current_chapter_index >= 0),
  current_position_sec numeric(10,2) not null default 0 check (current_position_sec >= 0),
  progress_percent numeric(5,2) not null default 0 check (progress_percent between 0 and 100),
  last_played_at timestamptz,
  is_liked boolean not null default false,
  is_finished boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_books_owner_created on public.books (owner_id, created_at desc);
create index if not exists idx_books_owner_last_read on public.books (owner_id, last_read_at desc nulls last);
create index if not exists idx_books_owner_last_played on public.books (owner_id, last_played_at desc nulls last);

drop trigger if exists trg_books_updated_at on public.books;
create trigger trg_books_updated_at
  before update on public.books
  for each row execute function public.set_updated_at();

-- ============================================================
-- 4. STRUCTURED BOOK CHAPTERS & CONTENT BLOCKS
-- ============================================================

create table if not exists public.book_chapters (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  chapter_index integer not null check (chapter_index >= 0),
  title text not null check (char_length(title) <= 240),
  content_text text not null default '',
  -- Structured headings, paragraphs, lists, tables, blockquotes, page markers
  blocks jsonb not null default '[]'::jsonb,
  page_start integer,
  page_end integer,
  word_count integer not null default 0 check (word_count >= 0),
  estimated_duration_sec integer not null default 0 check (estimated_duration_sec >= 0),
  actual_duration_sec integer not null default 0 check (actual_duration_sec >= 0),
  extraction_status text not null default 'ready' check (extraction_status in ('pending', 'processing', 'ready', 'error')),
  audio_status text not null default 'none' check (audio_status in ('none', 'generating', 'ready', 'error')),
  audio_storage_path text not null default '',
  alignment_storage_path text not null default '',
  audio_size_bytes bigint not null default 0 check (audio_size_bytes >= 0),
  error_message text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (book_id, chapter_index)
);

create index if not exists idx_book_chapters_book_order on public.book_chapters (book_id, chapter_index asc);
create index if not exists idx_book_chapters_owner on public.book_chapters (owner_id);

drop trigger if exists trg_book_chapters_updated_at on public.book_chapters;
create trigger trg_book_chapters_updated_at
  before update on public.book_chapters
  for each row execute function public.set_updated_at();

-- ============================================================
-- 5. PRIVATE READING NOTES, HIGHLIGHTS & BOOKMARKS
-- ============================================================

create table if not exists public.reading_annotations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  chapter_id uuid references public.book_chapters(id) on delete cascade,
  chapter_index integer not null default 0 check (chapter_index >= 0),
  chapter_title text not null default '',
  block_index integer not null default 0 check (block_index >= 0),
  start_offset integer not null default 0 check (start_offset >= 0),
  end_offset integer not null default 0 check (end_offset >= 0),
  type text not null check (type in ('bookmark', 'highlight', 'note')),
  color text not null default 'none' check (color in ('none', 'amber', 'coral', 'sage', 'sky')),
  selected_text text not null default '' check (char_length(selected_text) <= 2000),
  note text not null default '' check (char_length(note) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reading_annotations_owner_book on public.reading_annotations (owner_id, book_id, chapter_index);

drop trigger if exists trg_reading_annotations_updated_at on public.reading_annotations;
create trigger trg_reading_annotations_updated_at
  before update on public.reading_annotations
  for each row execute function public.set_updated_at();

create table if not exists public.audio_bookmarks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  chapter_id uuid references public.book_chapters(id) on delete cascade,
  chapter_index integer not null default 0 check (chapter_index >= 0),
  chapter_title text not null default '',
  position_sec numeric(10,2) not null default 0 check (position_sec >= 0),
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_audio_bookmarks_owner_book on public.audio_bookmarks (owner_id, book_id, position_sec);

-- ============================================================
-- 6. BACKGROUND PROCESSING QUEUE (Extraction, OCR, Audiobook)
-- ============================================================

create table if not exists public.audio_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  book_title text not null default '',
  job_type text not null default 'audiobook' check (job_type in ('extraction', 'ocr', 'summary', 'audiobook', 'assembly')),
  audio_mode text not null default 'natural' check (audio_mode in ('natural', 'immersive')),
  voice_name text not null default 'Kore' check (voice_name in ('Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr')),
  ambience_preset text not null default 'warm-library',
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  total_chapters integer not null default 0 check (total_chapters >= 0),
  completed_chapters integer not null default 0 check (completed_chapters >= 0),
  total_chunks integer not null default 0 check (total_chunks >= 0),
  completed_chunks integer not null default 0 check (completed_chunks >= 0),
  current_step text not null default '',
  error_message text not null default '',
  retry_count integer not null default 0 check (retry_count between 0 and 10),
  idempotency_key text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prevent duplicate active jobs of the same type for the same book
create unique index if not exists idx_audio_jobs_active_dedupe
  on public.audio_jobs (book_id, job_type)
  where status in ('pending', 'processing');

create index if not exists idx_audio_jobs_owner_status on public.audio_jobs (owner_id, status, created_at desc);

drop trigger if exists trg_audio_jobs_updated_at on public.audio_jobs;
create trigger trg_audio_jobs_updated_at
  before update on public.audio_jobs
  for each row execute function public.set_updated_at();

-- ============================================================
-- 7. PUBLIC COMMUNITY & PUBLISHING (strictly separate from private library)
-- ============================================================

create table if not exists public.publications (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,48}$'),
  title text not null check (char_length(title) between 2 and 120),
  description text not null default '' check (char_length(description) <= 600),
  logo_url text not null default '',
  banner_url text not null default '',
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_username text not null default '',
  owner_name text not null default '',
  contributor_ids uuid[] not null default '{}',
  topics text[] not null default '{}',
  followers_count integer not null default 0 check (followers_count >= 0),
  articles_count integer not null default 0 check (articles_count >= 0),
  status text not null default 'active' check (status in ('active', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_publications_status_followers on public.publications (status, followers_count desc);

drop trigger if exists trg_publications_updated_at on public.publications;
create trigger trg_publications_updated_at
  before update on public.publications
  for each row execute function public.set_updated_at();

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_username text not null default '',
  author_name text not null default '',
  author_photo_url text not null default '',
  type text not null check (type in ('snippet', 'reflection', 'article', 'recommendation', 'reading-update')),
  status text not null default 'draft' check (status in ('draft', 'published', 'removed')),
  title text not null default '' check (char_length(title) <= 200),
  subtitle text not null default '' check (char_length(subtitle) <= 320),
  content text not null default '' check (char_length(content) <= 60000),
  excerpt text not null default '' check (char_length(excerpt) <= 1000),
  snippet_data jsonb,
  book_attribution jsonb,
  publication_id uuid references public.publications(id) on delete set null,
  publication_slug text not null default '',
  publication_title text not null default '',
  tags text[] not null default '{}',
  cover_image_url text not null default '',
  reshare_of_post_id uuid references public.community_posts(id) on delete set null,
  reshare_meta jsonb,
  allow_comments boolean not null default true,
  likes_count integer not null default 0 check (likes_count >= 0),
  comments_count integer not null default 0 check (comments_count >= 0),
  reshares_count integer not null default 0 check (reshares_count >= 0),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_community_posts_feed on public.community_posts (status, published_at desc nulls last);
create index if not exists idx_community_posts_author on public.community_posts (author_id, status, created_at desc);
create index if not exists idx_community_posts_pub on public.community_posts (publication_id, status, published_at desc nulls last);
create index if not exists idx_community_posts_tags on public.community_posts using gin (tags);

drop trigger if exists trg_community_posts_updated_at on public.community_posts;
create trigger trg_community_posts_updated_at
  before update on public.community_posts
  for each row execute function public.set_updated_at();

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  post_author_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_username text not null default '',
  author_name text not null default '',
  author_photo_url text not null default '',
  parent_comment_id uuid references public.community_comments(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  status text not null default 'active' check (status in ('active', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_community_comments_post on public.community_comments (post_id, status, created_at asc);

drop trigger if exists trg_community_comments_updated_at on public.community_comments;
create trigger trg_community_comments_updated_at
  before update on public.community_comments
  for each row execute function public.set_updated_at();

create table if not exists public.community_likes (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.community_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.community_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.community_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.publication_follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  pub_id uuid not null references public.publications(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, pub_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default '',
  actor_username text not null default '',
  actor_photo_url text not null default '',
  type text not null check (type in ('follow', 'like', 'comment', 'reply', 'reshare', 'publication', 'new_post', 'moderation')),
  target_type text not null check (target_type in ('post', 'comment', 'profile', 'publication')),
  target_id text not null,
  message text not null check (char_length(message) <= 400),
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient on public.notifications (recipient_id, read, created_at desc);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reporter_name text not null default '',
  target_type text not null check (target_type in ('post', 'comment', 'profile', 'publication')),
  target_id text not null,
  target_label text not null default '',
  category text not null check (category in ('spam', 'harassment', 'impersonation', 'copyright', 'inappropriate', 'misinformation', 'other')),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'resolved', 'dismissed')),
  resolution_note text not null default '',
  reviewed_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_config (
  config_id text primary key,
  title text not null default 'Community Guidelines',
  rules_text text not null default '',
  snippet_max_chars integer not null default 600 check (snippet_max_chars between 100 and 1500),
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

-- ============================================================
-- 8. SUBSCRIPTIONS, 7-DAY TRIAL & IMMUTABLE BILLING LOGS
--    Written exclusively by server-side service role / webhooks.
-- ============================================================

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_hash text not null,
  status text not null default 'trial' check (status in ('trial', 'active', 'trial_expired', 'cancelled', 'past_due', 'expired')),
  plan_code text,
  provider text,
  provider_customer_id text,
  provider_subscription_id text,
  trial_started_at timestamptz not null default now(),
  trial_expires_at timestamptz not null default (now() + interval '7 days'),
  current_period_end timestamptz,
  cancelled_at timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trial_records (
  email_hash text primary key,
  source_user_id uuid,
  trial_started_at timestamptz not null default now(),
  trial_expires_at timestamptz not null default (now() + interval '7 days'),
  consumed boolean not null default true
);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email_hash text not null,
  provider text not null,
  provider_reference text not null unique,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null default 'NGN',
  status text not null check (status in ('succeeded', 'failed', 'refunded')),
  event_type text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.webhook_events (
  event_id text primary key,
  provider text not null,
  event_type text not null,
  verified boolean not null default false,
  outcome text not null default '',
  processed_at timestamptz not null default now()
);

-- ============================================================
-- 9. ADMIN GOVERNANCE & AUDIT LOGS
-- ============================================================

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_uid uuid references auth.users(id) on delete set null,
  actor_email text not null default '',
  action text not null,
  target_type text not null,
  target_id text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.legal_issues (
  issue_id text primary key,
  compliance_status text not null,
  decision text not null,
  lawyer_review_required boolean not null default false,
  lawyer_review_status text not null default 'pending',
  assigned_owner text not null default '',
  review_date text not null default '',
  checklist_done_ids text[] not null default '{}',
  resolution_notes text not null default '',
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.legal_documents (
  doc_id text primary key,
  status text not null,
  draft_url text not null default '',
  owner text not null default '',
  last_reviewed_date text not null default '',
  notes text not null default '',
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.legal_jurisdictions (
  code text primary key,
  active boolean not null default false,
  notes text not null default '',
  review_date text not null default '',
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.legal_assessments (
  id uuid primary key default gen_random_uuid(),
  proposal_text text not null,
  target_jurisdiction text not null default 'NG',
  risk_level text not null default 'unknown',
  decision text not null default 'PAUSE',
  summary text not null default '',
  affected_laws text[] not null default '{}',
  copyright_analysis text not null default '',
  privacy_analysis text not null default '',
  consumer_and_platform_risks text not null default '',
  potential_complainant text not null default '',
  required_permissions_or_licenses text[] not null default '{}',
  safer_alternatives text[] not null default '{}',
  restrictions text[] not null default '{}',
  implementation_checklist text[] not null default '{}',
  lawyer_review_required boolean not null default false,
  disclaimer text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

-- ============================================================
-- 10. ENABLE ROW LEVEL SECURITY ON EVERY TABLE
-- ============================================================

alter table public.profiles enable row level security;
alter table public.public_profiles enable row level security;
alter table public.books enable row level security;
alter table public.book_chapters enable row level security;
alter table public.reading_annotations enable row level security;
alter table public.audio_bookmarks enable row level security;
alter table public.audio_jobs enable row level security;
alter table public.publications enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_likes enable row level security;
alter table public.community_saves enable row level security;
alter table public.community_follows enable row level security;
alter table public.publication_follows enable row level security;
alter table public.notifications enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_config enable row level security;
alter table public.subscriptions enable row level security;
alter table public.trial_records enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.webhook_events enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.legal_issues enable row level security;
alter table public.legal_documents enable row level security;
alter table public.legal_jurisdictions enable row level security;
alter table public.legal_assessments enable row level security;

-- ============================================================
-- 11. ROW LEVEL SECURITY POLICIES
-- ============================================================

-- profiles (strictly private to owner + admin)
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles_update_own_or_admin" on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- public_profiles (free public read of approved non-PII fields; owner write)
create policy "public_profiles_read_all" on public.public_profiles
  for select using (true);
create policy "public_profiles_insert_own" on public.public_profiles
  for insert with check (id = auth.uid() and public.is_verified_user() and is_suspended = false);
create policy "public_profiles_update_own_or_admin" on public.public_profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- books (strictly private owner-only)
create policy "books_all_own" on public.books
  for all using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- book_chapters (strictly private owner-only)
create policy "book_chapters_all_own" on public.book_chapters
  for all using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- reading_annotations (strictly private owner-only)
create policy "reading_annotations_all_own" on public.reading_annotations
  for all using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- audio_bookmarks (strictly private owner-only)
create policy "audio_bookmarks_all_own" on public.audio_bookmarks
  for all using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- audio_jobs (owner read/create/cancel; server updates status via service role)
create policy "audio_jobs_select_own_or_admin" on public.audio_jobs
  for select using (owner_id = auth.uid() or public.is_admin());
create policy "audio_jobs_insert_own" on public.audio_jobs
  for insert with check (owner_id = auth.uid());
create policy "audio_jobs_delete_own_or_admin" on public.audio_jobs
  for delete using (owner_id = auth.uid() or public.is_admin());

-- publications (free public read of active publications; verified owner writes)
create policy "publications_read_active_or_owner" on public.publications
  for select using (status = 'active' or owner_id = auth.uid() or public.is_admin());
create policy "publications_insert_verified" on public.publications
  for insert with check (owner_id = auth.uid() and public.is_verified_user() and not public.is_community_suspended(auth.uid()) and status = 'active');
create policy "publications_update_owner_or_admin" on public.publications
  for update using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());
create policy "publications_delete_owner_or_admin" on public.publications
  for delete using (owner_id = auth.uid() or public.is_admin());

-- community_posts (free public read of published posts; drafts remain private)
create policy "community_posts_read" on public.community_posts
  for select using (status = 'published' or author_id = auth.uid() or public.is_admin());
create policy "community_posts_insert_verified" on public.community_posts
  for insert with check (
    author_id = auth.uid()
    and public.is_verified_user()
    and not public.is_community_suspended(auth.uid())
    and status in ('draft', 'published')
  );
create policy "community_posts_update_author_or_admin" on public.community_posts
  for update using (author_id = auth.uid() or public.is_admin())
  with check ((author_id = auth.uid() and status in ('draft', 'published')) or public.is_admin());
create policy "community_posts_delete_author_or_admin" on public.community_posts
  for delete using (author_id = auth.uid() or public.is_admin());

-- community_comments (free public read of active comments)
create policy "community_comments_read" on public.community_comments
  for select using (status = 'active' or author_id = auth.uid() or public.is_admin());
create policy "community_comments_insert_verified" on public.community_comments
  for insert with check (author_id = auth.uid() and public.is_verified_user() and not public.is_community_suspended(auth.uid()) and status = 'active');
create policy "community_comments_update_author_or_admin" on public.community_comments
  for update using (author_id = auth.uid() or public.is_admin())
  with check (author_id = auth.uid() or public.is_admin());
create policy "community_comments_delete_author_or_admin" on public.community_comments
  for delete using (author_id = auth.uid() or public.is_admin());

-- community_likes
create policy "community_likes_read_own" on public.community_likes
  for select using (user_id = auth.uid());
create policy "community_likes_insert_own" on public.community_likes
  for insert with check (user_id = auth.uid() and public.is_verified_user());
create policy "community_likes_delete_own" on public.community_likes
  for delete using (user_id = auth.uid());

-- community_saves (strictly private bookmarks)
create policy "community_saves_all_own" on public.community_saves
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- community_follows (public graph read; owner write)
create policy "community_follows_read_all" on public.community_follows
  for select using (true);
create policy "community_follows_insert_own" on public.community_follows
  for insert with check (follower_id = auth.uid() and public.is_verified_user());
create policy "community_follows_delete_own" on public.community_follows
  for delete using (follower_id = auth.uid());

-- publication_follows
create policy "publication_follows_read_all" on public.publication_follows
  for select using (true);
create policy "publication_follows_insert_own" on public.publication_follows
  for insert with check (user_id = auth.uid() and public.is_verified_user());
create policy "publication_follows_delete_own" on public.publication_follows
  for delete using (user_id = auth.uid());

-- notifications (strictly recipient read/update/delete; server/verified actor creates)
create policy "notifications_select_own" on public.notifications
  for select using (recipient_id = auth.uid());
create policy "notifications_insert_verified" on public.notifications
  for insert with check (actor_id = auth.uid() and public.is_verified_user());
create policy "notifications_update_own" on public.notifications
  for update using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());
create policy "notifications_delete_own" on public.notifications
  for delete using (recipient_id = auth.uid());

-- community_reports (reporter inserts; admin reads & moderates)
create policy "community_reports_insert_verified" on public.community_reports
  for insert with check (reporter_id = auth.uid() and public.is_verified_user() and status = 'open');
create policy "community_reports_admin_all" on public.community_reports
  for select using (public.is_admin());
create policy "community_reports_admin_update" on public.community_reports
  for update using (public.is_admin())
  with check (public.is_admin());

-- community_config (public read; admin write)
create policy "community_config_read_all" on public.community_config
  for select using (true);
create policy "community_config_admin_write" on public.community_config
  for all using (public.is_admin())
  with check (public.is_admin());

-- subscriptions & billing (strictly read-only for owning user; writes ONLY via server service role)
create policy "subscriptions_select_own_or_admin" on public.subscriptions
  for select using (user_id = auth.uid() or public.is_admin());
create policy "payment_transactions_select_own_or_admin" on public.payment_transactions
  for select using (user_id = auth.uid() or public.is_admin());
-- trial_records & webhook_events intentionally have NO client policies (service role only).

-- admin governance & audit logs (admin only)
create policy "admin_audit_logs_admin_only" on public.admin_audit_logs
  for all using (public.is_admin()) with check (public.is_admin());
create policy "legal_issues_admin_only" on public.legal_issues
  for all using (public.is_admin()) with check (public.is_admin());
create policy "legal_documents_admin_only" on public.legal_documents
  for all using (public.is_admin()) with check (public.is_admin());
create policy "legal_jurisdictions_admin_only" on public.legal_jurisdictions
  for all using (public.is_admin()) with check (public.is_admin());
create policy "legal_assessments_admin_only" on public.legal_assessments
  for all using (public.is_admin()) with check (public.is_admin());

-- Seed default Community Guidelines row safely
insert into public.community_config (config_id, title, rules_text, snippet_max_chars, updated_by)
values (
  'guidelines',
  'Audiory Community Guidelines',
  'Share thoughtful commentary, essays, and brief attributed quotes (up to 600 characters). Never post full chapters, pirated books, harassment, or spam. Browsing Community is free for everyone.',
  600,
  'system'
)
on conflict (config_id) do nothing;
