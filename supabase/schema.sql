-- Online-form initial database schema (Supabase SQL Editor)
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null check (role in ('admin','teacher','student')) default 'student',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  status text not null check (status in ('draft','published','closed')) default 'draft',
  access_code text not null,
  duration_minutes integer not null check (duration_minutes between 1 and 600),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  prompt text not null,
  question_type text not null check (question_type in ('choice','text')),
  options jsonb not null default '[]'::jsonb,
  correct_answer text not null,
  points numeric(8,2) not null check (points > 0),
  sort_order integer not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id),
  student_id uuid not null references public.profiles(id),
  status text not null check (status in ('in_progress','submitted')) default 'in_progress',
  grading_status text not null check (grading_status in ('pending','graded')) default 'pending',
  auto_score numeric(10,2) not null default 0,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  unique(exam_id,student_id)
);

create table if not exists public.responses (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  answer_text text not null default '',
  score numeric(10,2),
  status text not null check (status in ('pending','marked')) default 'pending',
  created_at timestamptz not null default now(),
  unique(attempt_id,question_id)
);

create or replace function public.current_role()
returns text language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() and active=true $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path=public
as $$ select coalesce(public.current_role() in ('admin','teacher'),false) $$;

alter table public.profiles enable row level security;
alter table public.exams enable row level security;
alter table public.questions enable row level security;
alter table public.attempts enable row level security;
alter table public.responses enable row level security;

drop policy if exists "profile self read" on public.profiles;
create policy "profile self read" on public.profiles for select to authenticated using (id=auth.uid() or public.current_role()='admin');
drop policy if exists "admin manage profiles" on public.profiles;
create policy "admin manage profiles" on public.profiles for all to authenticated using (public.current_role()='admin') with check (public.current_role()='admin');

drop policy if exists "staff read exams" on public.exams;
create policy "staff read exams" on public.exams for select to authenticated using (public.is_staff());
drop policy if exists "students read published exams" on public.exams;
create policy "students read published exams" on public.exams for select to authenticated using (status='published' and public.current_role()='student');
drop policy if exists "staff create exams" on public.exams;
create policy "staff create exams" on public.exams for insert to authenticated with check (public.is_staff() and created_by=auth.uid());
drop policy if exists "staff update exams" on public.exams;
create policy "staff update exams" on public.exams for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "staff delete exams" on public.exams;
create policy "staff delete exams" on public.exams for delete to authenticated using (public.is_staff());

drop policy if exists "staff read questions" on public.questions;
create policy "staff read questions" on public.questions for select to authenticated using (public.is_staff());
drop policy if exists "students read published questions" on public.questions;
create policy "students read published questions" on public.questions for select to authenticated using (public.current_role()='student' and exists(select 1 from public.exams e where e.id=exam_id and e.status='published'));
drop policy if exists "staff manage questions" on public.questions;
create policy "staff manage questions" on public.questions for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "student own attempts" on public.attempts;
create policy "student own attempts" on public.attempts for select to authenticated using (student_id=auth.uid() or public.is_staff());
drop policy if exists "student create own attempt" on public.attempts;
create policy "student create own attempt" on public.attempts for insert to authenticated with check (student_id=auth.uid() and public.current_role()='student');
drop policy if exists "student update own attempt" on public.attempts;
create policy "student update own attempt" on public.attempts for update to authenticated using (student_id=auth.uid() and status='in_progress') with check (student_id=auth.uid());

drop policy if exists "responses own or staff read" on public.responses;
create policy "responses own or staff read" on public.responses for select to authenticated using (public.is_staff() or exists(select 1 from public.attempts a where a.id=attempt_id and a.student_id=auth.uid()));
drop policy if exists "student insert own responses" on public.responses;
create policy "student insert own responses" on public.responses for insert to authenticated with check (exists(select 1 from public.attempts a where a.id=attempt_id and a.student_id=auth.uid() and a.status='in_progress') and exists(select 1 from public.questions q where q.id=question_id));
drop policy if exists "staff mark responses" on public.responses;
create policy "staff mark responses" on public.responses for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- Create the first administrator in Supabase Auth, then run:
-- update public.profiles set role='admin' where id='AUTH_USER_UUID';
-- A profile trigger is recommended for automatically provisioning new users.
