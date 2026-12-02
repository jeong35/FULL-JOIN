# 운영 trace export

`logs/trace.jsonl`은 Supabase의 `llm_request_traces`에서 익명화된 요청 trace를 export한 스냅샷이다.
Edge Function의 비영속 파일 시스템에는 직접 기록하지 않는다.

```bash
npm run export:traces -- --source all --output logs/trace.jsonl
```

- `operational`: 일반 제품 요청
- `synthetic`: `TRACE_SYNTHETIC_TOKEN`을 검증한 로컬·staging 평가 요청
- API 키, JWT, PIN, 연락처, 원문 질문·답변, 이미지 원본·경로, URL, 사용자 식별자는 DB와 export에 저장하지 않는다.
- 실제 사용 기록과 합성 테스트 기록은 `trace_source`로 구분한다.
