"""DB 백업 — sqlite3 online backup API (WAL 안전) + 14일 로테이션.

LaunchAgent kr.wemii.backup이 매일 04:30 + 로그인 시(RunAtLoad) 실행.
--skip-if-fresh: 최근 백업이 20시간 이내면 건너뜀 (부팅 시 중복 방지).
수동 실행: .venv/bin/python scripts/backup_db.py  (무조건 백업)
"""
import datetime as dt
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import settings  # noqa: E402

BACKUP_DIR = Path.home() / "wemii-backup"
KEEP_DAYS = 14
FRESH_HOURS = 20  # 새벽 4:30 정기 백업(24h 주기)은 통과, 당일 재부팅은 스킵


def latest_backup_at() -> dt.datetime | None:
    stamps = []
    for f in BACKUP_DIR.glob("wemii_*.db"):
        try:
            stamps.append(dt.datetime.strptime(f.stem.split("_", 1)[1], "%Y%m%d_%H%M"))
        except ValueError:
            pass
    return max(stamps, default=None)


def main() -> None:
    BACKUP_DIR.mkdir(exist_ok=True)

    if "--skip-if-fresh" in sys.argv:
        last = latest_backup_at()
        if last and dt.datetime.now() - last < dt.timedelta(hours=FRESH_HOURS):
            print(f"최근 백업({last:%Y-%m-%d %H:%M})이 신선해서 건너뜀")
            return
    stamp = dt.datetime.now().strftime("%Y%m%d_%H%M")
    dest = BACKUP_DIR / f"wemii_{stamp}.db"

    src = sqlite3.connect(settings.DB_PATH)
    dst = sqlite3.connect(dest)
    with dst:
        src.backup(dst)  # 온라인 백업 — 사용 중에도 일관된 스냅샷
    src.close()
    dst.close()
    size_kb = dest.stat().st_size // 1024
    print(f"백업 완료: {dest} ({size_kb} KB)")

    # 로테이션
    cutoff = dt.datetime.now() - dt.timedelta(days=KEEP_DAYS)
    for f in BACKUP_DIR.glob("wemii_*.db"):
        try:
            ts = dt.datetime.strptime(f.stem.split("_", 1)[1], "%Y%m%d_%H%M")
            if ts < cutoff:
                f.unlink()
                print(f"오래된 백업 삭제: {f.name}")
        except ValueError:
            pass


if __name__ == "__main__":
    main()
