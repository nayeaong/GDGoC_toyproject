"""기호 생성 예외. 호출하는 쪽(run_job.py)이 잡아서 FAILED + error_message 로 기록한다.
기호 코드는 FAILED 를 직접 기록하지 않는다."""


class SymbolError(Exception):
    """기호 생성을 계속할 수 없을 때 올리는 예외.
    reason: 한 줄 사유(그대로 error_message 로 쓸 수 있게 짧게), stage: 어느 단계인지, cause: 원래 예외(있으면)."""

    def __init__(self, reason, stage=None, cause=None):
        super().__init__(reason)
        self.reason = str(reason).replace("\n", " ")[:200]
        self.stage = stage
        self.cause = cause
