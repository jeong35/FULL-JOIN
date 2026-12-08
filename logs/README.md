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
- 최종평가 operational 실패 `op1`은 request ID `bf28f827-9463-44e4-8a4b-ee56143878dc`로 연결된다. 이 레코드는 정상 팀원 사용에서 synthetic header 없이 생성됐고, export에는 원문 대신 길이·context 여부·intent/action 경로·개수·지연·버전만 남는다.
- 개인정보가 없는 재현 입력·실제 응답과 승인된 기대 결과는 `evals/fixtures/chat/op1.json` 및 `evals/evalset.jsonl`의 `op1`에 둔다. trace 자체에 원문을 다시 넣지 않는다.
