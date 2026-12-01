# ODIT Private Beta 테스트 계획

상태: 시작 승인됨 — 참여자 첫 사용 직전에 실제 시작 시각 기록

시작 시각: 미정 (`YYYY-MM-DDTHH:mm:ss+09:00`, Asia/Seoul)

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

### 운영자 cohort 확인 및 변경

cohort 운영은 Auth UUID를 기준으로 한다. 닉네임, PIN, access token은 명령 인자나 로그에 남기지 않는다. Production service-role key는 서버 전용 값이며 저장소, 모바일 번들, 브라우저, 채팅에 입력하지 않는다.

현재 분류는 Supabase SQL Editor의 읽기 전용 쿼리로 확인한다. 행이 없는 기존 계정은 대시보드에서 `unclassified`로 취급한다.

```sql
select
  u.id as auth_user_id,
  coalesce(c.cohort, 'unclassified') as cohort,
  c.updated_at
from auth.users u
left join public.analytics_user_cohorts c on c.user_id = u.id
where u.id = '<AUTH_USER_UUID>'::uuid;
```

전체 분류 현황은 다음과 같이 확인한다.

```sql
select coalesce(c.cohort, 'unclassified') as cohort, count(*) as users
from auth.users u
left join public.analytics_user_cohorts c on c.user_id = u.id
group by 1
order by 1;
```

분류 변경은 저장소 루트에서 server-only 환경으로 실행한다. 아래 예시는 키를 shell history에 남기지 않고 현재 shell에만 주입한다.

```bash
export SUPABASE_URL=https://gctbcanltqgcymdlplyr.supabase.co
read -rs "SUPABASE_SERVICE_ROLE_KEY?Production service-role key: "; export SUPABASE_SERVICE_ROLE_KEY; echo

npm run analytics:set-cohort -- <AUTH_USER_UUID> team
# 또는
npm run analytics:set-cohort -- <AUTH_USER_UUID> synthetic

unset SUPABASE_SERVICE_ROLE_KEY SUPABASE_URL
```

명령은 Auth 사용자의 존재를 확인한 뒤 `analytics_user_cohorts`만 upsert한다. `participant | team | synthetic | unclassified`만 허용하며 사용자 데이터나 과거 이벤트를 이동·삭제·재귀속하지 않는다. 변경 후 위 읽기 쿼리와 localhost 관리자 대시보드의 사용자 유형 필터로 결과를 확인한다.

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

## 2026-11-30 Production 베타 시작 기준선

- 최종 main: `d1e0322c75797e82fef05f8239de958b818f4f51`
- P0 기능 커밋: `ccf60ec07d9135df04539f889c45796407250443`, PR `#51`
- Production API: 기존 release `cb20eca1436efe37aaaac90d60509a6989b877e3` 유지. 이번 Hotfix에서 API와 notifications Function은 재배포하지 않았다.
- Production DB: `20261130132823_align_user_events_event_name_check.sql` 적용. 서버 `EVENT_NAMES`와 CHECK constraint가 113/113개로 일치하고 기존 행 validation을 통과했다.
- Expo Production: deployment `31ypi7o1lc`, 이전 복구 후보 `vjbhen8a9a`
- 실제 브라우저에서 추천·챗봇 v2 이벤트 저장과 localhost 관리자 대시보드의 추천/Action 퍼널, analytics version 필터, synthetic 기본 제외를 확인했다.
- 기존 사용자 데이터와 과거 이벤트는 수정·삭제·재귀속하지 않았다.

Outbox Hotfix는 legacy outbox를 계정별로 분리하고 현재 JWT 계정의 이벤트만 보낸다. 400/403 영구 실패는 격리하고 401은 공통 token refresh, 5xx·network 실패는 재시도한다. 실패한 다른 계정 이벤트가 현재 계정 이벤트를 막지 않으며 `client_event_id`를 보존한다.

잔여 검증은 다음과 같다.

- `recommendation_next`: 2026-12-01 운영 `team` 계정의 web UI 한 visit에서 실제 3건(`next_count` 1→2→3)이 저장됐다. 각 행의 from/to 추천 식별자와 직후 `recommendation_view`가 확인됐고, v2/team 필터 집계는 이벤트 3건을 distinct visit 1건으로 계산한다(노출 visit 26건 중 다른 조합 탐색 visit 1건, 3.8%). participant 성과로 합산하지 않으며, 베타 참여자 표본의 탐색률은 별도 측정한다.
- Browser preflight: exact SHA artifact preflight, Production/immutable URL HTML hash 일치, 실제 UI smoke는 통과했다. 사용한 브라우저 자동화 환경이 `navigator.serviceWorker`, Cache Storage 내부 상태를 노출하지 않아 Service Worker·Cache Storage의 엄격한 내부 검사는 미확인이다. 기능 결함으로 단정하지 않고 실제 Safari/Chrome 개발자 도구에서 bundle URL, Network 목적지, SW version/cache를 다음 점검 때 기록한다.

## 2026-12-01 PR #53 이후 운영 기준선

- main/Expo 소스 기준: `a1a211905a3c7fb99a7f189a2566e56bbe649dee`
- Expo Production: deployment UUID `01a2308b-2ad9-7a0e-8ed0-aca778cfce58`, deployment identifier `g8tom49fjb`, production alias `https://odit.expo.app`
- API: function version 40. 배포 소스는 main과 일치하지만 health metadata는 이전 SHA라 별도 정합화가 필요하다.
- notifications: function version 11. 이번 분석 수정 작업에서는 재배포하지 않는다.
- Production weather point 스키마는 migration SQL과 일치하나 `202611300001` history 레코드는 누락되어 있다. repair는 별도 승인 전 수행하지 않는다.
- 과잠은 로컬 DB 트랜잭션에서 `점퍼 / 네이비 / 레귤러 / 모양=과잠 / 팔 색=화이트` 등록→조회→rollback 후 0건을 확인했다. Production 데이터는 만들지 않았다.
- 플리스는 Production 옷장 행은 있으나 비교할 style image 후보가 없어 비교 동작은 계속 미검증이다. 후보를 임의 생성하지 않는다.

## 종료와 결과 기록

참여자에게 접속 링크를 전달하기 직전 이 문서의 `시작 시각`에 KST offset을 포함한 ISO-8601 시각을 기록한다. 예: `2026-12-01T09:00:00+09:00`. 동시에 main SHA, API release SHA, Expo deployment ID, analytics version, participant 수를 시작 기준선으로 남긴다.

종료 시에도 같은 형식으로 `종료 시각`을 기록하고, 관리자 대시보드 조회 범위를 `[시작 시각, 종료 시각)`으로 고정한다. 연장·일시 중단이 있으면 원래 값을 덮어쓰지 않고 아래 형식으로 구간을 추가한다.

```text
- 구간 1: <KST 시작> 이상, <KST 종료> 미만 — 정상 운영
- 제외 구간: <KST 시작> 이상, <KST 종료> 미만 — 장애/내부 시연/데이터 품질 사유
- 배포 경계: <KST 시각> — main/API/Expo SHA 또는 deployment 변경
```

종료 후 표본 수, 분자·분모, 관측 기간, 장애·데이터 누락, cohort 변경 이력, 정성 피드백을 함께 보고한다. 측정되지 않은 개선 효과는 `미측정`으로 남긴다. 원시 이벤트와 기존 사용자 데이터는 보존하며 기간 표시를 위해 과거 행을 수정하지 않는다.
