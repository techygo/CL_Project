from transformers import AutoTokenizer, AutoModelForCausalLM, pipeline
import torch
from typing import List, Dict

# 모델 및 토크나이저 불러오기
model_name = "bigdefence/Llama-3.1-8B-Ko-bigdefence"
tokenizer = AutoTokenizer.from_pretrained(model_name, use_fast=True)
model = AutoModelForCausalLM.from_pretrained(
    model_name,
    torch_dtype=torch.float16,
    device_map="auto"
)

# 텍스트 생성 파이프라인 설정
generator = pipeline(
    "text-generation",
    model=model,
    tokenizer=tokenizer,
    torch_dtype=torch.float16
)

# 종료 토큰 목록 (선택적 사용)
terminators = [
    tokenizer.convert_tokens_to_ids("<|end_of_text|>"),
    tokenizer.convert_tokens_to_ids("<|eot_id|>")
]

# 프롬프트 생성 함수
def build_prompt(ts: str, phrases: List[str]) -> str:
    input_text = f"{ts} = {phrases}"
    instruction = (
        "다음은 자막 인식 결과입니다. 리스트 내부에는 역사적 사건이나 개념이 포함되어 있으며, "
        "OCR 오류, 띄어쓰기 오류, 순서 혼란, 유사표현 중복 등이 존재합니다. 이를 정제하여, "
        "자연스럽고 정확한 역사적 의미 단위의 구절로 정리해 주세요. 출력은 반드시 "
        f"{ts} = [구절1, 구절2, ...] 형식으로 해 주세요. 필요 없는 단어는 제거하고, 유사 표현은 통합해 주세요."
    )
    return f"{instruction}\n\n자막 인식 결과:\n{input_text}"

# 정제 결과 생성 함수
def generate_cleaned_text(ts: str, phrases: List[str]) -> str:
    prompt = build_prompt(ts, phrases)
    output = generator(
        prompt,
        max_new_tokens=512,
        do_sample=True,
        temperature=0.6,
        top_p=0.95,
        eos_token_id=terminators,
        return_full_text=False
    )
    return output[0]["generated_text"].strip()

# 예시 입력 데이터
subtitle_data: Dict[str, List[str]] = {
    "00:08:26,333" : "['제차 세계 대전', '월수-인족 자설주의다리 강화 회의) 김', '대한인', ' 운동', '임시', '  선언 잇주 대표 3귀인', '내: 도코 독립 선언', '영', '', ' ', '중국의 5']",
    "00:00:54,666" : "['역사는']",
    "00:00:56,333" : "['역사는']",
    "00:00:58,000" : "['수능개육 한', '6:3 3:1']",
    "00:00:58,333" : "['별 별 한국사', '수능개념', '6-3 3·1 운동']"
}

# 실행 및 결과 출력
if __name__ == "__main__":
    for ts, phrases in subtitle_data.items():
        print(generate_cleaned_text(ts, phrases))
        print("-" * 80)
