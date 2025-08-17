"""
OCR Router – PaddleOCR only (Kor / Eng)
======================================
* **Detection**: PP‑OCRv5 detector (server model)
* **Recognition**:
    * Korean  → `ocr_kor`  (custom Korean rec model)
    * English → `ocr_eng`  (server rec model)

변경 사항
---------
* 경로 상수 추가 (BASE / uploads / images / outputs / font)
* **`ocr_images(file_key)`** : `images/` 폴더에서 *파일명에 `file_key` 가 포함된 모든 이미지* 를 찾아
  한 번에 OCR 수행 → `{img_name: [{box,text,score}, …], …}` 반환.
* Torch·EasyOCR·CRAFT 미사용 → Torch <> Paddle 충돌 없음.
"""
from __future__ import annotations

import cv2
import numpy as np
from pathlib import Path
from typing import Dict, List, Tuple
from paddleocr import PaddleOCR

# ────────────────────────────────────────────────
# 경로 설정
# ────────────────────────────────────────────────
BASE = Path(__file__).resolve().parent
# upload_dir  = BASE.parent.parent.parent / "uploads"
image_dir   = BASE / "images"      # 입력 이미지 폴더
output_dir  = BASE / "outputs"     # (필요 시) 결과 저장 폴더
font_path   = BASE / "fonts/malgun.ttf"  # 한글 TTF (미사용 시 무시)

print(f"BASE : {BASE}")

# # BASE = Path(__file__).resolve().parent
# # upload_dir  = BASE.parent.parent.parent / "uploads"
# image_dir   = "/images"      # 입력 이미지 폴더
# output_dir  = "/outputs"     # (필요 시) 결과 저장 폴더
# font_path   = "/fonts/malgun.ttf"  # 한글 TTF (미사용 시 무시)

# GPU 사용 여부 (외부에서 주입 가능)
USE_GPU = True

# ────────────────────────────────────────────────
# PaddleOCR 인스턴스
# ────────────────────────────────────────────────

ocr_det = PaddleOCR(
    det_model_name="PP-OCRv5_server_det",
    rec=False, cls=False,
    use_gpu=USE_GPU,
)

ocr_eng = PaddleOCR(
    det=False,
    rec_model_name="PP-OCRv5_server_rec",
    use_angle_cls=True,
    lang="en",
    use_gpu=USE_GPU,
)

ocr_kor = PaddleOCR(
    det=False,
    rec_model_name="korean_PP-OCRv5_mobile_rec",
    use_angle_cls=True,
    lang="korean",
    use_gpu=USE_GPU,
)

# ──────────────────────────────
# 유틸 함수
# ──────────────────────────────

KOR_RANGE = ("\uAC00", "\uD7A3")

def is_korean(txt: str) -> bool:
    return any(KOR_RANGE[0] <= ch <= KOR_RANGE[1] for ch in txt)


def load_image(path: Path):
    """경로에 유니코드 문자가 있어도 안전하게 BGR 이미지를 읽는다."""
    import numpy as np, cv2, os
    data = np.fromfile(os.fspath(path), dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR)

# ──────────────────────────────
# 메인
# ──────────────────────────────

def ocr_images(file_key: str = "") -> Dict[str, List[dict]]:
    results: Dict[str, List[dict]] = {}

    # 이미지 폴더가 없는 경우 경고 후 종료
    if not image_dir.exists():
        print(f"[warn] image_dir not found → {image_dir}")
        return {}

    SUPPORTED = {'.jpg', '.jpeg', '.png', '.bmp', '.tif', '.tiff'}
    for img_path in image_dir.iterdir():
        if img_path.suffix.lower() not in SUPPORTED:
            continue
        if file_key and file_key not in img_path.name:
            continue

        img_bgr = load_image(img_path)
        if img_bgr is None:
            print(f"[warn] 읽기 실패 → {img_path}")
            continue

        det_res = ocr_det.ocr(img_bgr, cls=False)
        if not det_res or not det_res[0]:
            results[img_path.name] = []
            continue

        out: List[dict] = []
        for box, _ in det_res[0]:
            pts = np.array(box).astype(int)
            x1, y1 = pts.min(axis=0)
            x2, y2 = pts.max(axis=0)
            crop = img_bgr[y1:y2, x1:x2]

            eng_res = ocr_eng.ocr(crop, det=False, cls=False)
            eng_text, eng_score = ("", 0.0)
            if eng_res and eng_res[0]:
                eng_text, eng_score = eng_res[0][0][1]

            if is_korean(eng_text):
                kor_res = ocr_kor.ocr(crop, det=False, cls=False)
                txt, score = kor_res[0][0][1] if kor_res and kor_res[0] else ("", 0.0)
            else:
                txt, score = eng_text, eng_score

            out.append({"box": box, "text": txt, "score": float(score)})

        results[img_path.name] = out

    print(results)

    return results


# ────────────────────────────────────────────────
# CLI 테스트
# ────────────────────────────────────────────────
if __name__ == "__main__":
    # import sys, json
    # if len(sys.argv) < 2:
    #     print("Usage: python ocr_router.py <file_key>")
    #     sys.exit(1)
    # res = ocr_images(sys.argv[1])
    res = ocr_images("frame")
    # print(json.dumps(res, ensure_ascii=False, indent=2))
