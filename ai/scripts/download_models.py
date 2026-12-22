"""DM-Font 원본 코드(clovaai/dmfont, 커밋 고정)와 한국어 손글씨 체크포인트를 받는다. 둘 다 저장소에는 넣지 않는다(.gitignore).
  python scripts/download_models.py
받는 위치는 configs/paths.yaml 의 dmfont_dir, ckpt (환경변수 AI_DMFONT_DIR, AI_DMFONT_CKPT 로 바꿀 수 있다)."""
import subprocess
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.paths import load_paths

REPO = "https://github.com/clovaai/dmfont"
COMMIT = "488a8e823920d94ea3f544bad9fe8e34929d8c04"     # 이 커밋으로 시험했다
CKPT_URL = "https://github.com/clovaai/dmfont/releases/download/v1.0.0/korean-handwriting.pth"
CKPT_SIZE = 192362333                                    # 바이트 (받은 파일 크기 확인용)


def git(*a, cwd):
    subprocess.run(["git", *a], cwd=cwd, check=True)


def fetch_code(dst):
    """dmfont 원본 코드를 COMMIT 으로 받는다 (이미 있으면 건너뜀)."""
    if (dst / "models").is_dir():
        print("DM-Font 코드가 이미 있음:", dst); return
    dst.mkdir(parents=True, exist_ok=True)
    git("init", "-q", cwd=dst)
    git("remote", "add", "origin", REPO, cwd=dst)
    git("fetch", "--depth", "1", "origin", COMMIT, cwd=dst)
    git("checkout", "-q", "FETCH_HEAD", cwd=dst)
    print("DM-Font 코드 받음:", dst)


def fetch_ckpt(dst):
    """체크포인트(192MB)를 받는다 (크기가 맞는 파일이 이미 있으면 건너뜀)."""
    if dst.is_file() and dst.stat().st_size == CKPT_SIZE:
        print("체크포인트가 이미 있음:", dst); return
    dst.parent.mkdir(parents=True, exist_ok=True)
    print("체크포인트 받는 중 (192MB)...")
    urllib.request.urlretrieve(CKPT_URL, dst)
    if dst.stat().st_size != CKPT_SIZE:
        raise SystemExit(f"받은 파일 크기가 다름({dst.stat().st_size} != {CKPT_SIZE}). 다시 시도하세요.")
    print("체크포인트 받음:", dst)


if __name__ == "__main__":
    p = load_paths()
    fetch_code(p["dmfont_dir"]); fetch_ckpt(p["ckpt"])
