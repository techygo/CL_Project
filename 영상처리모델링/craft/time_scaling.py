import re
from datetime import timedelta
import cv2

def time_from_filename(filename: str, fps: float = 5) -> str:
    """
    frame_{count}.jpg → HH:MM:SS.mmm
    """
    m = re.search(r"frame_(\d+)\.jpg$", filename)
    if not m:
        raise ValueError(f"잘못된 파일 이름: {filename}")

    count = int(m.group(1))          # 프레임 번호
    seconds = count / fps            # 소수점 포함 초 단위
    td = timedelta(seconds=seconds)  # timedelta로 변환

    # HH:MM:SS.mmm 로 포맷팅
    total = td.total_seconds()
    hh = int(total // 3600)
    mm = int((total % 3600) // 60)
    ss = int(total % 60)
    ms = int((total - int(total)) * 1000)

    return f"{hh:02d}:{mm:02d}:{ss:02d},{ms:03d}"

def get_fps_opencv(path: str) -> float:
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise IOError(f"열 수 없는 파일: {path}")
    fps = cap.get(cv2.CAP_PROP_FPS)   # 고정 FPS(CFR)일 때만 정확
    cap.release()
    return fps