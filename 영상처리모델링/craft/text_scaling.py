
import re
from typing import Dict, List, Tuple

def normalize_timestamp_dict(
    ts_dict: Dict[str, List[str]]
) -> Dict[str, List[str]]:
    """
    Parameters
    ----------
    ts_dict : Dict[str, List[str]]
        {
          '00:05:51,666': ['제1차 세계 대전', '윌슨의 민족자결주의 (파리 강화회의)'],
          '00:06:44,666': ['대한민국 임시정부 (상하이)'],
          ...
        }

    Returns
    -------
    Dict[str, List[str]]
        각 타임스탬프마다 공백 단위로 분해·정제된 단어 리스트
        예)
        {
          '00:05:51,666': ['제1차', '세계', '대전', '윌슨의', '민족자결주의', '(파리', '강화회의)'],
          ...
        }
    """
    normalized: Dict[str, List[str]] = {}

    for ts, phrases in ts_dict.items():
        if not phrases:
            continue

        words: List[str] = []
        for phrase in phrases:
            if not phrase:
                continue
            # 공백(여러 칸 포함) 기준으로 분리
            words.extend(re.split(r"\s+", phrase.strip()))

        # 빈 문자열 제거
        words = [w for w in words if w]

        normalized[ts] = words

    return normalized

def _time_to_seconds(ts: str) -> float:
    """'HH:MM:SS,mmm' → 초(float)"""
    hh, mm, rest = ts.split(":")
    ss, ms = rest.split(",")
    return int(hh) * 3600 + int(mm) * 60 + int(ss) + int(ms) / 1000.0


def _seconds_to_time(sec: float) -> str:
    """초(float) → 'HH:MM:SS,mmm' (밀리초 세 자리)"""
    # 반올림하여 ms가 1000 되는 경우 보정
    total_ms = int(round(sec * 1000))
    hh, ms_rem = divmod(total_ms, 3600_000)
    mm, ms_rem = divmod(ms_rem, 60_000)
    ss, ms    = divmod(ms_rem, 1_000)
    return f"{hh:02}:{mm:02}:{ss:02},{ms:03}"


def compute_word_exposure(
    ts_words: Dict[str, List[str]],
    last_ts: str | None = None
) -> Dict[str, str]:
    """
    Parameters
    ----------
    ts_words : {'HH:MM:SS,mmm': [word1, ...]}
    last_ts  : 종료 시각. None이면 마지막 구간을 0초로 간주.

    Returns
    -------
    {word: 'HH:MM:SS,mmm'} ─ 단어별 누적 노출 시간
    """
    # 시간순 정렬
    time_points: List[Tuple[str, float]] = sorted(
        ((ts, _time_to_seconds(ts)) for ts in ts_words),
        key=lambda x: x[1]
    )
    end_boundary = (
        _time_to_seconds(last_ts) if last_ts is not None else None
    )

    word_sec: Dict[str, float] = {}

    for i, (ts, t0) in enumerate(time_points):
        # 다음 시점 또는 종료 시점까지의 구간 길이
        if i + 1 < len(time_points):
            interval = time_points[i + 1][1] - t0
        else:
            interval = max(end_boundary - t0, 0.0) if end_boundary else 0.0

        for w in set(ts_words[ts]):          # 중복 방지
            word_sec[w] = word_sec.get(w, 0.0) + interval

    # 초 → HH:MM:SS,mmm 로 변환
    return {w: _seconds_to_time(sec) for w, sec in word_sec.items()}
