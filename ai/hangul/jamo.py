"""자모 분해와 커버리지 검사. DM-Font는 참조에 없는 자모가 들어간 글자를 만들 수 없다."""
N_CHO, N_JUNG, N_JONG = 19, 21, 28


def ks2350():
    """KS X 1001 한글 2,350자 (EUC-KR 0xB0A1~0xC8FE)."""
    return sorted(bytes([a, b]).decode("euc-kr") for a in range(0xB0, 0xC9) for b in range(0xA1, 0xFF))


def decompose(ch):
    """글자 -> (초성, 중성, 종성) 번호. 종성 0 = 받침 없음."""
    c = ord(ch) - 0xAC00
    return c // (N_JUNG * N_JONG), (c // N_JONG) % N_JUNG, c % N_JONG


def comps(ch):
    """글자 -> {('cho',i), ('jung',j), ('jong',k)}"""
    a, b, c = decompose(ch)
    return {("cho", a), ("jung", b), ("jong", c)}


ALL = {("cho", i) for i in range(N_CHO)} | {("jung", i) for i in range(N_JUNG)} | {("jong", i) for i in range(N_JONG)}


def coverage(refs):
    """참조 글자들이 덮은 자모와 빠진 자모를 돌려준다. -> (have, missing)"""
    have = set().union(*(comps(r) for r in refs)) if refs else set()
    return have, ALL - have


def split_targets(refs, targets):
    """targets 중 만들 수 있는 글자 / 못 만드는 글자(빠진 자모 포함)로 나눈다."""
    have, _ = coverage(refs)
    ok = [c for c in targets if comps(c) <= have]
    bad = {c: sorted(comps(c) - have) for c in targets if not comps(c) <= have}
    return ok, bad


def pick_cover(pool, n_total=40, seed=2, tries=200):
    """pool 글자 중 모든 자모를 덮는 참조 글자 n_total개를 고른다 (무작위 탐욕법 tries회 중 가장 짧은 것, 고정 시드).
    덮고 남는 자리는 무작위 글자로 채운다. 반환: (refs, 덮지 못한 자모)"""
    import random
    rng = random.Random(seed)
    pool = sorted(c for c in pool if "가" <= c <= "힣")
    freq = {x: 0 for x in ALL}
    for c in pool:
        for x in comps(c):
            freq[x] += 1
    w = {x: 1.0 / max(f, 1) ** 0.5 for x, f in freq.items()}  # 드문 자모(겹받침 등)부터 덮는다
    best = None
    for _ in range(tries):
        need, refs, rest = set(ALL), [], pool[:]
        rng.shuffle(rest)
        while need:
            b = max(rest, key=lambda c: sum(w[x] for x in comps(c) & need), default=None)
            if b is None or not comps(b) & need:
                break
            refs.append(b); need -= comps(b); rest.remove(b)
        if best is None or (len(need), len(refs)) < (len(best[1]), len(best[0])):
            best = (refs, need)
    refs, need = best
    if len(refs) < n_total:
        rest = [c for c in pool if c not in refs]; rng.shuffle(rest); refs += rest[:n_total - len(refs)]
    return refs, need
