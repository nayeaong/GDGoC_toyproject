-- 2주차 0단계 : AI 파트랑 Supabase로 주고받기 위한 DB 변경
-- Supabase → SQL Editor에 통째로 붙여넣고 Run (여러 번 눌러도 괜찮게 만들어둠)
-- Storage 보관함(cells, reports)은 코드로 만들어서 여기엔 없음

-- 1. samples : 어떤 템플릿 양식으로 쓴 사진인지 -> 칸 좌표 찾을 때 씀
alter table samples add column if not exists template_version int not null default 1;

-- 2. font_jobs : AI가 쓰는 칸 + 백이 쓰는 칸 추가
alter table font_jobs add column if not exists cells_path text;                          -- 백 : 자른 칸 이미지 폴더 (cells/{jobId}/)
alter table font_jobs add column if not exists bad_cells jsonb not null default '[]';    -- AI : 불량 칸 목록
alter table font_jobs add column if not exists retry_of bigint references font_jobs(id); -- 백 : 재입력이면 원래 작업 번호

-- 처음 만들 땐 CROPPING -> 칸 다 올린 뒤에 QUEUED로 바꿈 (AI가 덜 올라간 작업 집어가는 거 방지)
alter table font_jobs alter column status set default 'CROPPING';

-- 상태값은 정해진 것만 들어가게 -> AI가 오타 내도 DB가 막아줌
alter table font_jobs drop constraint if exists font_jobs_status_check;
alter table font_jobs add constraint font_jobs_status_check check (status in (
  'CROPPING', 'QUEUED', 'PREPROCESSING', 'NEEDS_REWRITE',
  'GENERATING', 'BUILDING_FONT', 'DONE', 'FAILED'
));

-- 3. fonts : 버전 상태도 정해진 것만
alter table fonts drop constraint if exists fonts_status_check;
alter table fonts add constraint fonts_status_check check (status in ('PENDING', 'READY', 'FAILED'));

-- 4. 상태 바뀐 시각 자동 기록 -> "QUEUED 너무 오래됨", "60분 넘음" 계산할 때 씀
--    (AI가 updated_at 안 적어도 DB가 알아서 넣어줌)
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists font_jobs_updated_at on font_jobs;
create trigger font_jobs_updated_at before update on font_jobs
  for each row execute function set_updated_at();
