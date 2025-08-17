# ✅ PP-OCR v5 한국어 인식 파이프라인 – "동일 좌표 텍스트 박스, 우측 미러 패널" (Pillow ≥10)
# -----------------------------------------------------------------------------
# • 좌측: 원본(검출 박스만)  /  우측: **원본과 동일 사이즈** 빈 영역에 예측 텍스트 삽입
# • 즉, 두 이미지를 나란히 두되 우측 패널은 \(0,0\) 기준으로 원본 박스 좌표 복사
# -----------------------------------------------------------------------------
# ▶ 환경 구축 (요약)
#   conda create -n ppocr5_env python=3.9 -y
#   conda activate ppocr5_env
#   pip install "numpy<2.0" opencv-python-headless pillow
#   # PaddlePaddle (GPU/CPU)
#   #   GPU: pip install paddlepaddle-gpu==2.6.1 -f https://www.paddlepaddle.org.cn/packages/stable/cu118/
#   #   CPU: pip install paddlepaddle==2.6.1 -i https://pypi.org/simple
#   pip install paddleocr==2.6.1.3
# -----------------------------------------------------------------------------

from paddleocr import PaddleOCR
import paddle, cv2, numpy as np, os, random
from PIL import Image, ImageDraw, ImageFont

# 0. GPU 확인 & 모델 로드
use_gpu = paddle.device.is_compiled_with_cuda() and paddle.device.cuda.device_count() > 0
# ocr = PaddleOCR(
#     det_model_name="PP-OCRv5_server_det model",
#     rec_model_name="korean_PP-OCRv5_mobile_rec",
#     use_angle_cls=True,
#     lang="korean",
#     use_gpu=use_gpu,
# )
ocr = PaddleOCR(
    det_model_name="PP-OCRv5_server_det",
    rec_model_name="PP-OCRv5_server_rec",
    use_angle_cls=True,
    use_gpu=use_gpu,
)

# 1. 경로 설정
image_dir, output_dir = "./images", "./outputs"
os.makedirs(output_dir, exist_ok=True)

# 2. 한글 글꼴 경로
font_path = next((p for p in [
    "C:/Windows/Fonts/malgun.ttf",
    "C:/Windows/Fonts/NanumGothic.ttf",
    "/usr/share/fonts/truetype/nanum/NanumGothic.ttf",
] if os.path.exists(p)), None)
if font_path is None:
    raise FileNotFoundError("한글 TTF 글꼴을 font_path 변수에 지정하세요!")
font_base = ImageFont.truetype(font_path, 20)

# 3. 유틸 함수
rand_color = lambda: (
    random.randint(120, 220),
    random.randint(120, 220),
    random.randint(120, 220),
)

def get_text_size(draw, text, font):
    if hasattr(draw, "textbbox"):
        x0, y0, x1, y1 = draw.textbbox((0, 0), text, font=font)
        return x1 - x0, y1 - y0
    return draw.textsize(text, font=font)

# 4. 이미지 순회
for fname in os.listdir(image_dir):
    if not fname.lower().endswith((".jpg", "jpeg", "png")):
        continue

    in_path = os.path.join(image_dir, fname)
    out_path = os.path.join(output_dir, f"mirror_{fname}")
    print(f"🔍 {fname}")

    # OCR
    ocr_result = ocr.ocr(in_path, cls=True)[0]

    # 원본(BGR) → for left side
    src_bgr = cv2.imread(in_path)
    h, w = src_bgr.shape[:2]

    # --- 좌측: 원본 + 박스만 ---
    left_bgr = src_bgr.copy()
    for box, _ in ocr_result:
        cv2.polylines(left_bgr, [np.array(box).astype(int)], True, (0, 255, 0), 2)

    # --- 우측: 빈 흰색 캔버스 (원본과 동일 크기) ---
    panel_img = Image.new("RGB", (w, h), "white")
    draw_panel = ImageDraw.Draw(panel_img)

    for box, (text, score) in ocr_result:
        pts = np.array(box).astype(int)
        x_min, y_min = pts.min(axis=0)
        x_max, y_max = pts.max(axis=0)
        bg = rand_color()
        draw_panel.rectangle([(x_min, y_min), (x_max, y_max)], fill=bg, outline="black", width=2)
        display = f"{text} ({score:.2f})"
        # 폰트 크기 조절
        font = font_base
        t_w, t_h = get_text_size(draw_panel, display, font)
        if t_w > (x_max - x_min - 4):
            ratio = (x_max - x_min - 4) / t_w
            new_size = max(12, int(font_base.size * ratio))
            font = ImageFont.truetype(font_path, new_size)
        draw_panel.text((x_min + 2, y_min + 2), display, font=font, fill="black")

    # --- 합성 (좌+우)
    comp_w = w * 2
    comp_img = Image.new("RGB", (comp_w, h), "white")
    comp_img.paste(Image.fromarray(cv2.cvtColor(left_bgr, cv2.COLOR_BGR2RGB)), (0, 0))
    comp_img.paste(panel_img, (w, 0))

    # 저장
    cv2.imwrite(out_path, cv2.cvtColor(np.array(comp_img), cv2.COLOR_RGB2BGR))
    print(f"✅ 저장: {out_path}")
