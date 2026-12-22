"""작업 정보 객체. 기준은 common/job.py 의 Job (job_id, user_id, retry_of, cells_dir, out_dir).
기호 코드는 그 필드를 가진 객체면 무엇이든 받는다(덕 타이핑). 이 파일은 명령줄·테스트에서 Job 을 만들 때만 쓴다."""
from pathlib import Path

from common.job import Job

_JOB_FIELDS = ("job_id", "cells_dir", "out_dir")


def make_job(cells_dir, out_dir, job_id="local", user_id="local", retry_of=None, cfg=None):
    """로컬 폴더로 Job 을 만든다. job_id 는 font_jobs.id(숫자)나 문자열 모두 가능. (cfg 는 예전 호출과의 호환용으로 받기만 한다)"""
    return Job(job_id=job_id, cells_dir=Path(cells_dir), out_dir=Path(out_dir), user_id=user_id, retry_of=retry_of)


def check_job(job):
    """job 에 필요한 필드가 있는지 확인한다. 없으면 AttributeError(어떤 필드인지 알려 줌)."""
    miss = [f for f in _JOB_FIELDS if not hasattr(job, f)]
    if miss:
        raise AttributeError("job 에 없는 필드: " + ", ".join(miss))
