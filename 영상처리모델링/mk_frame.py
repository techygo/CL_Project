import cv2

def mk_frame(imgname='englishvideo.mp4'):
    path = '../'
    cap = cv2.VideoCapture(path+imgname)
    frame_rate = 10  # 초당 5프레임
    count = 0

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
        if count % frame_rate == 0:
            cv2.imwrite(f'craft/images/frame_{count}.jpg', frame)
        count += 1
    cap.release()


