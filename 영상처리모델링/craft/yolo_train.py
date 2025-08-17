"""
craft2yolo_textonly.py  (COCO 제외, text 1 클래스)

• images/             ─ 원본 이미지(jpg/png)만 두세요
• weights/craft_mlt_25k.pth
• images/{train,val}/ ─ 스크립트가 자동 생성해 복사
• labels/{train,val}/        "
• text_only.yaml              "
• runs_text_only/             "
"""

import random, yaml, cv2, torch, shutil, warnings
from pathlib import Path
import numpy as np
from tqdm import tqdm
from collections import OrderedDict

# ────── 사용자 설정 ─────────────────────────────
ROOT      = Path(__file__).parent
RAW_DIR   = ROOT/"images"              # ★ 원본이 바로 images/
IMG_DIR   = ROOT/"images"              # train·val도 여기에
LABEL_DIR = ROOT/"labels"
WEIGHTS   = ROOT/"weights"/"craft_mlt_25k.pth"
NEW_ID    = 0
EPOCHS, BATCH, IMG_SZ = 50, 16, 640
MODEL_PT  = "yolo11s.pt"
DEVICE    = 0 if torch.cuda.is_available() else "cpu"
# ───────────────────────────────────────────────

# ── torchvision 0.15+ 호환 몽키패치 ─────────────
import torchvision.models.vgg as _vgg
if not hasattr(_vgg, "model_urls"):
    _vgg.model_urls = {"vgg16_bn":
        "https://download.pytorch.org/models/vgg16_bn-6c64b313.pth"}

# ── CRAFT 로드 (멀티‑GPU prefix 제거) ────────────
from craft import CRAFT
from craft_utils import getDetBoxes
from imgproc import resize_aspect_ratio, normalizeMeanVariance

net = CRAFT()
sd  = torch.load(WEIGHTS, map_location="cpu")
sd  = OrderedDict((k.replace("module.", ""), v) for k, v in sd.items())
net.load_state_dict(sd, strict=True)
net = net.to(DEVICE).eval()

@torch.no_grad()
def detect_text(img, t_th=0.7, l_th=0.4, low=0.4):
    canvas, ratio, _ = resize_aspect_ratio(img, 1280, 0.7, cv2.INTER_LINEAR)
    r = 1/ratio
    x = normalizeMeanVariance(canvas.astype(np.float32))
    x = torch.from_numpy(x).permute(2,0,1).unsqueeze(0).to(DEVICE)
    y, _ = net(x)
    s_txt, s_link = y[0,...,0].cpu().numpy(), y[0,...,1].cpu().numpy()
    boxes, _ = getDetBoxes(s_txt, s_link, t_th, l_th, low)
    return [[b[:,0].min()*r, b[:,1].min()*r, b[:,0].max()*r, b[:,1].max()*r] for b in boxes]

def to_yolo(box,w,h):  # NEW_ID == 0
    x1,y1,x2,y2 = box
    return f"0 {(x1+x2)/2/w:.6f} {(y1+y2)/2/h:.6f} {(x2-x1)/w:.6f} {(y2-y1)/h:.6f}\n"

# ── 폴더 준비 ───────────────────────────────────
for s in ("train","val"):
    (IMG_DIR/s).mkdir(parents=True, exist_ok=True)
    (LABEL_DIR/s).mkdir(parents=True, exist_ok=True)

files = [p for p in RAW_DIR.iterdir() if p.suffix.lower() in {".jpg",".png",".jpeg"}]
random.shuffle(files); split = int(len(files)*0.9)
splits = {"train":files[:split], "val":files[split:]}

print("★ CRAFT 라벨 생성 중")
for phase, lst in splits.items():
    for p in tqdm(lst, desc=phase):
        dst = IMG_DIR/phase/p.name          # images/train/xxx.jpg
        shutil.copy2(p, dst)

        img = cv2.imread(str(p))            # 원본 파일을 바로 읽음
        if img is None:                     # 읽기 실패 → 건너뜀
            warnings.warn(f"Cannot read {p.name}, skipped")
            continue

        h,w = img.shape[:2]
        lines = [to_yolo(b,w,h) for b in detect_text(img)]
        with open(LABEL_DIR/phase/f"{p.stem}.txt","w") as f:
            f.writelines(lines)

# ── YAML(text 단일 클래스) ──────────────────────
yaml_path = ROOT/"text_only.yaml"
yaml_path.write_text(yaml.dump({
    "path": ".",
    "train": str(IMG_DIR/"train"),
    "val":   str(IMG_DIR/"val"),
    "nc": 1,
    "names": {0:"text"}
}, sort_keys=False))
print("★ text_only.yaml 저장")

# ── YOLO v11 fine‑tune ─────────────────────────
from ultralytics import YOLO
model = YOLO(MODEL_PT)
model.train(
    data=str(yaml_path),
    epochs=EPOCHS,
    imgsz=IMG_SZ,
    batch=BATCH,
    device=DEVICE,
    project="runs_text_only",
    name="yolo11_text"
)
print("★ YOLO text‑only fine‑tune 완료")
