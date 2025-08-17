# ensemble_coco_text.py
# ─────────────────────
# ▸ 필요 패키지: ultralytics, torch, torchvision, opencv‑python‑headless

import cv2, torch
from pathlib import Path
from ultralytics import YOLO
from torchvision.ops import nms
from ultralytics.engine.results import Boxes

# ────── 설정만 바꿔 쓰세요 ─────────────────────────
COCO_WEIGHTS  = "yolo11s.pt"           # COCO 80
TEXT_WEIGHTS  = "yolo-text-model.pt"      # ★ 텍스트 전용 nc=1
IMG_DIR       = Path("images")         # 원본 이미지 폴더
OUT_DIR       = Path("outputs")        # 결과 저장 폴더
CONF_THRES    = 0.4                   # 1차 confidence 컷
IOU_THRES     = 0.6                    # 두 모델 합친 뒤 NMS IoU
DEVICE        = 0 if torch.cuda.is_available() else "cpu"
# ────────────────────────────────────────────────

# 모델 로드
coco  = YOLO(COCO_WEIGHTS).to(DEVICE)
tmod  = YOLO(TEXT_WEIGHTS).to(DEVICE)

OUT_DIR.mkdir(exist_ok=True)

def draw(im, box, label, conf):
    x1,y1,x2,y2 = map(int, box)
    cv2.rectangle(im, (x1,y1), (x2,y2), (0,255,0), 2)
    cv2.putText(im, f"{label} {conf:.2f}",
                (x1, max(12,y1-3)),
                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0,255,0), 2)

for img_path in IMG_DIR.iterdir():
    if img_path.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
        continue

    # 1) 두 모델 추론
    r_coco = coco(img_path, conf=CONF_THRES, verbose=False)[0]
    r_txt  = tmod(img_path, conf=CONF_THRES, verbose=False)[0]

    old_boxes = r_txt.boxes
    # 올바른 초기화 방식: Boxes(tensor, orig_shape)
    tensor = torch.cat([
        old_boxes.xyxy.clone(),                      # (N, 4)
        old_boxes.conf.clone().unsqueeze(1),         # (N, 1)
        old_boxes.cls.clone().fill_(80).unsqueeze(1) # (N, 1)
    ], dim=1)

    r_txt.boxes = Boxes(tensor, old_boxes.orig_shape)

    # 3) 박스·점수·라벨 합치기
    boxes  = torch.cat([r_coco.boxes.xyxy, r_txt.boxes.xyxy], 0)
    scores = torch.cat([r_coco.boxes.conf, r_txt.boxes.conf], 0)
    labels = torch.cat([r_coco.boxes.cls , r_txt.boxes.cls ], 0)

    # 4) 최종 NMS
    keep = nms(boxes, scores, IOU_THRES)
    boxes, scores, labels = boxes[keep], scores[keep], labels[keep]

    # 5) 시각화 & 저장
    im = cv2.imread(str(img_path))
    for b, s, c in zip(boxes.cpu(), scores.cpu(), labels.cpu()):
        name = coco.names[int(c)] if int(c) < 80 else "text"
        draw(im, b, name, s)
    cv2.imwrite(str(OUT_DIR/img_path.name), im)
    print(f"[OK] {img_path.name} → outputs/")

print("★ 모든 이미지 처리 완료")
