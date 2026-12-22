"""작업 정보 객체. 필드는 BE의 font_jobs 형식에 맞춘다. 로컬 실행은 폴더에서, Supabase 실행은 DB 행에서 채운다."""
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Union


@dataclass
class Job:
    job_id: Union[int, str]           # font_jobs.id (숫자). 로컬 테스트는 문자열도 허용
    cells_dir: Path                   # 칸 이미지 폴더 (U+XXXX.png)
    out_dir: Path                     # 이 단계의 출력 폴더
    user_id: str = "local"            # Storage 경로 fonts/{user_id}/... 에 쓴다
    retry_of: Optional[int] = None    # 숫자가 있으면 이미 다시 쓴 작업 -> 불량 칸 검사 건너뜀
