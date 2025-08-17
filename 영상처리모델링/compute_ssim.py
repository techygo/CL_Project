import os
import cv2
import numpy as np
from mk_frame import mk_frame as mf
from skimage.metrics import structural_similarity as ssim

# ─────────────────────────────
# SSIM 기반 유사도 계산 함수
# ─────────────────────────────
def compute_ssim(img1, img2):
    gray1 = cv2.cvtColor(img1, cv2.COLOR_BGR2GRAY)
    gray2 = cv2.cvtColor(img2, cv2.COLOR_BGR2GRAY)
    score, _ = ssim(gray1, gray2, full=True)
    return score

# ─────────────────────────────
# 프레임 이미지 불러오기 및 정렬
# ─────────────────────────────
def get_sorted_frame_paths(frame_dir):
    files = [f for f in os.listdir(frame_dir) if f.startswith("frame_") and f.endswith(".jpg")]
    files.sort(key=lambda x: int(x.split('_')[1].split('.')[0]))  # count 기준 정렬
    return [os.path.join(frame_dir, f) for f in files]

# ─────────────────────────────
# 유사한 프레임 제거
# ─────────────────────────────
def remove_similar_frames(frame_dir, threshold=0.95):
    paths = get_sorted_frame_paths(frame_dir)
    if not paths:
        print("No frames found.")
        return

    prev_img = cv2.imread(paths[0])  # 첫 프레임은 무조건 유지
    kept_count = 1
    min_chk = 1
    for path in paths[1:]:
        curr_img = cv2.imread(path)
        if curr_img is None:
            continue

        similarity = compute_ssim(prev_img, curr_img)

        if similarity >= threshold:
            # print(f"삭제됨: {path} (SSIM={similarity:.4f}), {threshold}")
            os.remove(path)
        else:
            # print(f"유지됨: {path} (SSIM={similarity:.4f})")
            if(min_chk>similarity):
                min_chk=similarity
            prev_img = curr_img
            kept_count += 1

    print(f"최종 유지된 프레임 수: {kept_count}")
    print(f"가장 낮은 유사도: SSIM={min_chk:.4f}")

# ─────────────────────────────
# 실행
# ─────────────────────────────
if __name__ == "__main__":
    mf('historyvideo.mp4')
    remove_similar_frames("craft/images", threshold=0.7)
