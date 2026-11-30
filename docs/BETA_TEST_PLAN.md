# ODIT Private Beta 테스트 계획

상태: 준비 중

시작 시각: 미정

종료 시각: 미정

이 문서는 제한적 베타테스트의 운영·측정 계획이다. 제품 계약은 `SPEC.md`, 인증·배포 경계는 `PRIVATE_BETA_POLICY.md`, 이벤트 계약과 계산식은 `EVENTS.md` 및 `ADMIN_DASHBOARD.md`를 따른다.

## 목적과 범위

소수의 초대 참여자가 홈 피드 탐색, 옷장 등록, 저장 코디 비교, 오늘의 룩 추천, Action Chatbot, 재방문 알림을 실제로 사용할 수 있는지 확인한다. 이번 베타는 정식 출시 성과를 주장하기 위한 실험이 아니라 기능 안정성, 사용성 병목, 다음 행동 도달 여부를 확인하는 제한적 검증이다.

Kakao·Google 로그인, 공개 회원가입, 계정 이전 자동화, 정식 계정 삭제 UI, 사진별 영구 채팅 기록, 앱스토어 출시는 범위에서 제외한다.

## 참여자와 계정 운영

- 실제 참여자는 자동 가입 시 기본 `participant` cohort로 분류한다.
- 팀원은 `team`, 자동화·배포 검증 계정은 `synthetic`으로 운영자가 Auth UUID 기준으로 분류한다.
- 근거가 없는 기존 계정은 `unclassified`로 유지하며 임의로 참여자에 포함하지 않는다.
- cohort 변경은 service-role을 사용하는 `npm run analytics:set-cohort -- <auth-uuid> <cohort>` 방식으로만 수행한다. 일반 사용자는 조회하거나 변경할 수 없다.
- 검증용 신규 계정은 테스트 직후 `synthetic`으로 분류한다. 운영 데이터 삭제가 필요한 경우 Auth UUID와 생성 목적을 확인한 뒤 해당 synthetic 데이터만 대상으로 한다.
- 기존 닉네임+4자리 PIN UX, JWT 기반 사용자 격리, 5회 실패·15분 잠금, 자동 가입 rate limit과 전체 상한을 유지한다.

## 핵심 시나리오

1. 신규 자동 가입 → 추구미 온보딩 → 홈 진입
2. 기존 계정 로그인 → 기존 옷장·저장 코디 보존 확인
3. 옷장 등록 → 피드 사진 저장 → 옷장 비교 및 판정 근거 확인
4. 추천 화면 진입 → 실제 추천 노출 → 다른 조합 또는 특정 옷 선택 → 코디 확정
5. 챗봇 질문 → 응답 → Action 노출·클릭 → 실제 목적지 진입 → 목표 행동 완료
6. 알림 동의·예약·취소 및 사용자별 구독 격리
7. 로그아웃·재로그인·새로고침 후 세션과 사용자 데이터 유지

## 측정 계획

새 이벤트는 `analytics_version=2026-11-29-beta-v2`로 기록하며 과거 행을 수정하거나 소급 변환하지 않는다.

- 추천 핵심 퍼널: 화면 진입 → 실제 추천 노출 → 코디 확정
- 추천 보조 지표: 첫 추천 확정률, 다른 조합 탐색률, 특정 옷 기반 확정률, 추천 유형별 확정률, 후보 없음·오류, 노출부터 확정까지 경과 시간
- 챗봇 핵심 퍼널: 질문 → Intent 분류 → 응답 → Action 제안 → 클릭 → 목적지 진입 → 목표 행동 완료
- 챗봇 보조 지표: Intent별 응답 성공률, 전체 응답 대비 Action 제공률, Action 필요 응답 대비 제공률, Action 유형별 클릭·이동·완료율
- 가입 지표: `login_success.account_created`로 자동 가입과 기존 로그인을 구분하고, `taste_done|taste_later`로 신규 가입 온보딩 전환을 확인한다.
- 기본 베타 분석은 `participant`만 포함한다. `team`, `synthetic`, `unclassified`는 필터를 명시한 경우에만 포함한다.
- 모든 비율은 분자·분모와 함께 표시하며, 분모가 없거나 연결 근거가 부족하면 `N/A`로 표시한다.

CTA를 선택하지 않은 행동, 관측 기간 종료, 이벤트 누락을 사용자 실패나 서비스 이탈로 단정하지 않는다. 표본 수가 작으므로 초기 결과는 방향성 근거로만 사용한다.

## 개인정보와 데이터 보호

- 닉네임, PIN, 인증 토큰, 채팅 원문, 사진 경로·Base64, 정확한 위치는 analytics event에 저장하지 않는다.
- 사용자 식별은 서버가 검증한 JWT `sub`를 사용하고 body/query의 다른 `user_id` 요청은 거부한다.
- 관리자 대시보드는 localhost 전용으로 유지하며 service-role key를 브라우저에 전달하지 않는다.
- 기존 사용자 데이터와 과거 이벤트는 삭제·수정하지 않는다.
- 참여자의 삭제 요청은 현재 운영 절차에 따라 Auth UUID로 관련 DB·Storage·알림 데이터를 식별하고 팀 담당자가 수동 처리한다.

## 배포 전·후 점검

배포 전에는 정확한 Git SHA, Production DB 백업, migration dry-run, API/DB 하위 호환성, CI, 모바일 typecheck/lint, Expo artifact preflight를 확인한다. 변경된 계층만 배포하고 notifications Function과 운영 Secret은 관련 변경이 없으면 유지한다.

배포 후에는 다음을 확인한다.

- API `/health` release SHA와 승인된 main SHA 일치
- 기존 로그인, 데이터 보존, 신규 가입과 participant cohort 생성
- 추천·챗봇 v2 이벤트의 실제 `user_events` 저장
- 관리자 대시보드의 participant 기본 필터와 analytics version 필터
- team/synthetic 기본 분석 제외
- Production 웹 artifact, 실제 Network 목적지, Service Worker·Cache Storage 정합성

실패 시 DB migration, API, Expo를 계층별로 구분하여 이전 정상 버전으로 복구한다. DB migration은 Edge Function 롤백만으로 되돌리지 않으며 적용 전 백업과 역방향 SQL 가능 여부를 별도로 기록한다.

## 종료와 결과 기록

베타 시작·종료 시각은 팀이 참여자 모집 일정을 확정한 뒤 기록한다. 종료 후 표본 수, 분자·분모, 관측 기간, 장애·데이터 누락, 정성 피드백을 함께 보고한다. 측정되지 않은 개선 효과는 `미측정`으로 남긴다.
