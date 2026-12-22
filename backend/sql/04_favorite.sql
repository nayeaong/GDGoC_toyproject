-- 즐겨찾기 : documents에 즐겨찾기 칸 추가
-- Supabase → SQL Editor에 통째로 붙여넣고 Run (여러 번 눌러도 괜찮음)
-- 서버 배포하기 전에 먼저 실행!!

-- 1. 즐겨찾기 -> 처음엔 다 false
alter table documents add column if not exists is_favorite boolean not null default false;

-- 2. 새로 만든 칸 API에 바로 반영
notify pgrst, 'reload schema';
