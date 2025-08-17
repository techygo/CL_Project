import os
import torch
import numpy as np
import imgproc
import craft_utils
from torch.autograd import Variable
from PIL import Image
import cv2
from itertools import groupby
from operator import itemgetter
from transformers import TrOCRProcessor, VisionEncoderDecoderModel, AutoTokenizer
from craft import CRAFT
from craft_utils import getDetBoxes
from easyocr import Reader as EasyOCRReader
from collections import OrderedDict
import re

if __name__ == "__main__":

    # ========== 설정 ==========
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    image_dir = "./images"  # 처리할 이미지 폴더

    # gpu사용시
    # torch.cuda.set_per_process_memory_fraction(0.7, device=0) 

    

    print("[INFO] CUDA 사용 가능 여부:", torch.cuda.is_available())
    print("[INFO] 현재 사용중인 디바이스:", device)
    print("[INFO] GPU 이름:", torch.cuda.get_device_name(0) if torch.cuda.is_available() else "N/A")

    # ========== CRAFT 모델 로드 ==========
    craft_model = CRAFT().to(device)
    state_dict = torch.load("./weights/craft_mlt_25k.pth", map_location=device)
    new_state_dict = OrderedDict((k.replace("module.", ""), v) for k, v in state_dict.items())
    # craft_model.load_state_dict(torch.load("./weights/craft_mlt_25k.pth", map_location=device))

    # Load into model
    craft_model.load_state_dict(new_state_dict)

    craft_model.eval()

    # ========== 이미지파일 리사이징 ==========
    def resize_img_for_craft(image_np, target_size=1280):
        h, w = image_np.shape[:2]
        ratio = target_size / max(h, w)
        new_size = (int(w * ratio), int(h * ratio))
        resized = cv2.resize(image_np, new_size)
        return resized
    
    # ───────── 0. 전처리 함수 추가 ─────────

    def preprocess_crop(img_pil: Image.Image) -> np.ndarray:
        """
        PIL 이미지 → numpy(BGR) 로 변환 후
        ① 그레이스케일  ② 히스토그램 평활화(대비 상승)
        ③ 적응형 threshold ④ 노이즈 제거(median) ⑤ 팽창/침식
        결과: 1-채널 이진 이미지(ndarray uint8: 0/255)
        """
        # PIL → BGR ndarray
        bgr = cv2.cvtColor(np.array(img_pil), cv2.COLOR_RGB2BGR)

        # 1) gray
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

        # 2) contrast stretching (CLAHE가 더 안정적)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        gray = clahe.apply(gray)

        # 3) adaptive threshold
        th = cv2.adaptiveThreshold(gray, 255,
                                cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                cv2.THRESH_BINARY, 15, 9)

        # 4) median filter로 salt-pepper 제거
        th = cv2.medianBlur(th, 3)

        # 5) morphology (얇은 획 살리기)
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
        th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, kernel, iterations=1)
        return th

    # ========== 텍스트 박스 검출 ==========
    def detect_text_boxes(image_np):

        # resize
        img_resized, target_ratio, size_heatmap = imgproc.resize_aspect_ratio(
            image_np, square_size=1280, interpolation=cv2.INTER_LINEAR, mag_ratio=1.5)
        ratio_h = ratio_w = 1 / target_ratio

        # preprocessing
        image_tensor = imgproc.normalizeMeanVariance(img_resized)
        image_tensor = torch.from_numpy(image_tensor).permute(2, 0, 1)
        image_tensor = Variable(image_tensor.unsqueeze(0)).to(device)
        
        with torch.no_grad():
            y, _ = craft_model(image_tensor)
        # y = y[0].detach().cpu().numpy().transpose(1, 2, 0)  # (H, W, 2)
        region_score = y[0, :, :, 0].cpu().data.numpy()
        affinity_score = y[0, :, :, 1].cpu().data.numpy()
        boxes, _ = getDetBoxes(region_score, affinity_score, text_threshold=0.5, link_threshold=0.2, low_text=0.2)
        boxes = craft_utils.adjustResultCoordinates(boxes, ratio_w, ratio_h)
        # print(f"boxes : {boxes}\nratio_w : {ratio_w}\nratio_h : {ratio_h}")
        return boxes

    # ========== OCR 유형 분류 ==========
    ocr_reader = EasyOCRReader(['en', 'ko'])

    MATH_TOKENS = r"[0-9\+\-\=\*/\^_%√∑∫∞π≈≠≤≥<>⋅×÷∂∇(){}\[\]|\\]"
    MATH_RE      = re.compile(MATH_TOKENS)
    MULTI_CHAR   = re.compile(r"\S{3,}")

    def classify_box_text(full_img_pil: Image.Image,
                        box: np.ndarray, math_first=True) -> str:
        """
        full_img_pil : 원본(PIL) 이미지
        box          : CRAFT가 돌려준 4-point polygon (np.ndarray shape=(4,2))
        -> 해당 박스의 crop 을 만들어서 eng / kor / math 분류
        """
        # ----- 1) 박스 영역 잘라내기 -----
        x_min = int(box[:,0].min());  y_min = int(box[:,1].min())
        x_max = int(box[:,0].max());  y_max = int(box[:,1].max())
        crop_pil   = full_img_pil.crop((x_min, y_min, x_max, y_max))
        # crop_bin = preprocess_crop(crop_pil)
        # ----- 2) EasyOCR 로 대략적인 텍스트 추출 -----
        text_list = ocr_reader.readtext(np.array(crop_pil), detail=0)
        # text_list = ocr_reader.readtext(crop_bin, detail=0)
        text = text_list[0] if text_list else ""

        # ----- 3) simple rule-based language / math 구분 -----
        # --- 0. 비어 있거나 1글자 이하면 판단 불가 ---
        if len(text) < 1:
            return "unknown"
        
        digits = sum(ch.isdigit() for ch in text)
        alpha = sum(ch.isalpha() for ch in text)

        if any('\uac00' <= ch <= '\ud7af' for ch in text):
            return "kor"
        elif alpha / len(text) > 0.6:
            return "eng"
        elif math_first:
            # (a) 특수기호가 하나라도 있으면 수식
            if MATH_RE.search(text):
                return "math"
            # (b) 공백 없이 3자 이상 + 숫자 비중 ≥ 40 %
            if MULTI_CHAR.match(text) and digits / len(text) >= 0.4:
                return "math"
        return "unknown"

    # ========== OCR 모델 준비 ==========
    def load_tr_ocr(model_name, tokenizer_name=None):
        processor = TrOCRProcessor.from_pretrained(model_name)
        if tokenizer_name:
            tokenizer = AutoTokenizer.from_pretrained(tokenizer_name)
            processor.tokenizer = tokenizer
        model = VisionEncoderDecoderModel.from_pretrained(model_name).to(device)
        return processor, model

    eng_proc, eng_model = load_tr_ocr("microsoft/trocr-base-printed")
    # kor_proc, kor_model = load_tr_ocr("ddobokki/ko-trocr", tokenizer_name="snunlp/KR-BERT-char16424")

    # ========== Pix2Tex 함수 (수식용) ==========
    from pix2text import Pix2Text           # Pix2Text v1.0
    p2t = Pix2Text(device="cuda" if torch.cuda.is_available() else "cpu")

    def run_math_ocr(image_crop: Image.Image) -> str:
        # Pix2Text 는 내부에서 감지·인코딩까지 모두 수행
        return p2t.recognize(image_crop, return_format='latex')
    # ========== OCR 실행 ==========
    def run_ocr_by_type(image_crop, typ):
        if typ == "eng":
            inputs = eng_proc(images=image_crop, return_tensors="pt").to(device)
            ids = eng_model.generate(inputs["pixel_values"], do_sample=True, temperature=1.2)
            return eng_proc.batch_decode(ids, skip_special_tokens=True)[0]
        elif typ == "kor":
            text_list = ocr_reader.readtext(np.array(image_crop), detail=0)
            return text_list[0].strip() if text_list else ""
            # inputs = kor_proc(images=image_crop, return_tensors="pt").to(device)
            # ids = kor_model.generate(inputs["pixel_values"], do_sample=True, temperature=1.2)
            # return kor_proc.batch_decode(ids, skip_special_tokens=True)[0]
        elif typ == "math":
            latex = run_math_ocr(image_crop)
            latex = latex.strip().replace(' ','')               # 앞뒤 공백 제거
            if latex.startswith("$$") and latex.endswith("$$"):
                latex = latex[2:-2].strip()     # 맨 앞·뒤 $$ 잘라내기
            elif latex.startswith("$") and latex.endswith("$"):
                latex = latex[1:-1].strip()
            return latex
        return ""

    # ========== 전체 파이프라인 ==========
    results = []

    for image_name in os.listdir(image_dir):
        if not image_name.lower().endswith((".jpg", ".jpeg", ".png")):
            continue

        image_path = os.path.join(image_dir, image_name)
        image = cv2.imread(image_path)

        if image is None:
            print(f"[경고] 이미지를 불러올 수 없습니다: {image_path}")
            continue

        # image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB) # 원래
        image_rgb = imgproc.loadImage(image_path)
        image_pil = Image.fromarray(image_rgb) # 원래
        

        boxes = detect_text_boxes(image_rgb)
        
        if len(boxes) == 0:
            print(f"[정보] 박스 없음 → {image_name}")
            continue

        for box in boxes:
            # typ 을 얻기 위해 원본이미지와 box 만 전달
            typ = classify_box_text(image_pil, box)

            # 필요하면 그 뒤에 OCR 실행을 위해 crop 도 얻음
            x_min = int(box[:,0].min());  y_min = int(box[:,1].min())
            x_max = int(box[:,0].max());  y_max = int(box[:,1].max())
            crop  = image_pil.crop((x_min, y_min, x_max, y_max))

            text = run_ocr_by_type(crop, typ)
            results.append((image_name, typ, text, (x_min, y_min)))

    # ========== 결과 정렬 및 출력 ==========
    results.sort(key=lambda x: (x[0], x[3][1], x[3][0]))

    def row_key_of(y, avg_h):
        return int(y // (avg_h * 0.6))

    if not results:
        print("[⚠️] 결과 없음: 이미지가 없거나 텍스트 박스를 찾지 못함.")

    # for image_name, group in groupby(results, key=itemgetter(0)):
    #     group = list(group)
    #     prt_text = []
    #     text_dic = {}             
    #     print(f"\n■■ {image_name} ({len(group)} boxes)\n")

    #     for _, typ, text, (x_min, y_min) in group:
    #         prt_text.append(text)

    #     text_dic[image_name] = prt_text
    #     s = ' '.join(map(str, text_dic[image_name]))
    #     print(s)

    for img_name, group in groupby(sorted(results, key=itemgetter(0)),
                               key=itemgetter(0)):
        group = list(group)
        # ▸ 평균 박스 높이 계산
        heights = [abs(b[3][1] - b[3][0]) for b in group]   # (y_max - y_min)
        avg_h   = np.mean(heights) if heights else 20

        rows = dict()
        for rec in group:
            _, _, _, (x, y) = rec
            rk = row_key_of(y, avg_h)
            rows.setdefault(rk, []).append(rec)

        print(f"\n■■ {img_name}\n")

        for rk in sorted(rows):
            line = sorted(rows[rk], key=lambda r: r[3][0])
            print(''.join(r[2] for r in line))