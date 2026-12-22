"""작업을 계속할 수 없을 때 올리는 예외. run_job.py 가 잡아서 FAILED + error_message 로 기록한다."""


class JobError(Exception):
    """reason: 한 줄 사유(error_message 로 그대로 씀), stage: 어느 단계인지, cause: 원래 예외(있으면)."""

    def __init__(self, reason, stage=None, cause=None):
        super().__init__(reason)
        self.reason = str(reason).replace("\n", " ")[:200]
        self.stage = stage
        self.cause = cause
