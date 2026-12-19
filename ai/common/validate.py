"""불량 칸 검사 자리. 검사 모델은 채현님 담당이라 아직 연결하지 않았다 (configs/pipeline.yaml check.model_connected: false).
반환 형식은 BE의 bad_cells 와 같다: [{"codepoint": "U+B9CE", "reason": "faint"}, ...]  (reason 예: faint, empty)
retry_of 가 있으면(이미 다시 쓴 작업) 검사 없이 통과시킨다."""


def validate_cells(job, hangul_cells):
    """hangul_cells: {'U+XXXX': 회색조 이미지} (한글 칸만). 불량 칸 목록을 돌려준다 (없으면 [])."""
    if job.retry_of is not None:
        return []
    # TODO(채현님): 여기에 한글 칸 불량 검사 모델을 연결하고, 연결하면 pipeline.yaml 의 check.model_connected 를 true 로 바꾼다.
    return []
