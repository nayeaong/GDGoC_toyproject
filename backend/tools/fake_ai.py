# 가짜 AI -> 진짜 AI 노트북 오기 전에 흐름 확인용
# AI가 DB · Storage에 하는 일을 그대로 흉내냄 (상태 바꾸기, 폰트 올리기)
# 실행 : backend 폴더에서
#   .venv\Scripts\python tools\fake_ai.py 작업번호 -> 폰트 완성 (DONE, v1 READY)
#   .venv\Scripts\python tools\fake_ai.py 작업번호 bad -> 불량 칸 있음 (NEEDS_REWRITE)

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.supabase_client import supabase

FONT = "C:/Windows/Fonts/malgun.ttf"  # 진짜 손글씨 폰트 대신 맑은 고딕 (테스트용)


def set_job(job_id: int, **values):
    supabase.table("font_jobs").update(values).eq("id", job_id).execute()
    print("font_jobs 바꿈 ->", values)


def main():
    job_id = int(sys.argv[1])
    mode = sys.argv[2] if len(sys.argv) > 2 else "done"
    job = supabase.table("font_jobs").select("*").eq("id", job_id).execute().data[0]
    print(f"작업 {job_id} 지금 상태 : {job['status']}")

    # 1. 작업 가져가기 -> QUEUED일 때만 (AI 2개가 같은 작업 잡는 것 막기)
    taken = (supabase.table("font_jobs").update({"status": "PREPROCESSING", "progress": 5})
             .eq("id", job_id).eq("status", "QUEUED").execute().data)
    if not taken:
        print("QUEUED 상태가 아니라서 못 가져감")
        return
    print("font_jobs 바꿈 -> PREPROCESSING (작업 시작)")

    # 2. 불량 칸 검사
    if mode == "bad":
        set_job(job_id, status="NEEDS_REWRITE", progress=20,
                bad_cells=[{"codepoint": "U+C0C8", "reason": "faint"},  # 새
                           {"codepoint": "U+002B", "reason": "empty"}])  # +
        print("-> 프론트는 GET /font-jobs 에서 badCells 보고 다시 쓰기 화면으로")
        return

    # 3. 생성 -> 폰트 만들기
    set_job(job_id, status="GENERATING", progress=50)
    set_job(job_id, status="BUILDING_FONT", progress=90)

    # 4. 폰트 파일 올리기 -> fonts 표 v1 READY
    path = f"{job['user_id']}/{job_id}_v1.ttf"
    supabase.storage.from_("fonts").upload(path, Path(FONT).read_bytes(),
                                           {"content-type": "font/ttf", "upsert": "true"})
    print("Storage fonts 올림 ->", path)
    supabase.table("fonts").update({"status": "READY", "file_path": path}) \
        .eq("job_id", job_id).eq("version", "v1").execute()
    print("fonts 바꿈 -> v1 READY")

    # 5. 끝
    set_job(job_id, status="DONE", progress=100)
    print("-> 이제 GET /fonts 하면 v1 주소 나옴")


if __name__ == "__main__":
    main()
