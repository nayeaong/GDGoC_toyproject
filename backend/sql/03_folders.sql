-- 폴더 기능 : folders 표 + documents에 폴더 번호
-- Supabase → SQL Editor에 통째로 붙여넣고 Run (여러 번 눌러도 괜찮음)
-- 서버 배포하기 전에 먼저 실행!!

-- 1. 폴더
create table if not exists folders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  name text not null,
  created_at timestamptz not null default now()
);
alter table folders enable row level security;  -- 서버(비밀 키)로만 접근

-- 2. 문서가 들어있는 폴더 -> 비어 있으면 폴더 없음, 폴더 지우면 문서는 남고 폴더만 빠짐
alter table documents add column if not exists folder_id bigint references folders(id) on delete set null;

-- 3. 새로 만든 표 · 칸 API에 바로 반영
notify pgrst, 'reload schema';
