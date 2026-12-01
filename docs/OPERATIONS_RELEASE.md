# Edge Function release metadata 및 배포 절차

> 현재 단계는 `PRIVATE_BETA_POLICY.md`를 따른다. 정식 출시 체크리스트 미완료는 독립 기능 배포 금지 사유가 아니지만 격리·migration 승인·롤백 근거는 필수다.

## 목적

운영 `api` 함수가 어느 Git commit에서 배포됐는지 health 응답과 배포 기록으로 추적한다. 이 문서는 절차 설계이며 현재 작업에서는 secrets 설정이나 배포를 실행하지 않는다.

## metadata 계약

`GET /health`:

```json
{
  "ok": true,
  "release": {
    "git_sha": "40자리 Git SHA 또는 null",
    "released_at": "ISO-8601 UTC 시각 또는 null"
  }
}
```

Edge Function은 `RELEASE_GIT_SHA`, `RELEASED_AT` 환경변수를 읽는다. 비밀 값이 아니며 앱의 오류 보고와 운영 대조를 위해 공개 가능하다. 값이 없으면 거짓 버전을 만들지 않고 `null`을 반환한다.

Supabase Edge Function Secrets는 프로젝트 공통 환경이며 설정 즉시 함수에서 읽힌다. 현재 `notifications` 함수는 두 값을 참조하지 않으므로 값을 바꿔도 알림 예약·발송 로직의 의미는 달라지지 않는다. 그래도 공통 환경 변경이므로 변경 전 notifications 소스의 참조 여부를 다시 검색하고, API health와 notifications smoke를 함께 기록한다.

## 수동 배포 전 체크리스트

1. 배포 대상 branch가 clean인지 확인한다. 사용자의 기존 untracked 파일은 배포 commit에 포함하지 않는다.
2. `git fetch origin` 후 대상 SHA와 `origin/main`의 관계를 기록한다.
3. `npm ci`, `npm run check`, `npm ci --prefix mobile`, `npm run check:mobile`을 통과시킨다.
4. `supabase migration list --remote`로 local/remote 이력을 읽기 전용 확인한다. 불일치는 별도 승인 없이 repair하지 않는다.
5. 배포 SHA와 UTC 시각을 확정한다.
6. 승인된 배포 창에서만 release metadata 환경변수를 설정하고 함수를 배포한다.
7. health 응답의 SHA가 대상 SHA와 같은지 확인한다.
8. 옷장 조회, 저장→비교, 챗 grounded 응답, 이벤트 수락을 smoke test한다.
9. 배포 기록에 project ref, function version, Git SHA, migration 목록, smoke 결과, 실행자를 남긴다.

팀원이 Dashboard/CLI에서 직접 배포할 때도 순서를 바꾸지 않는다. 배포할 checkout의 `git rev-parse HEAD`를 먼저 기록하고, 그 SHA의 함수 파일 목록·내용으로 배포한 뒤 function version과 source bundle hash를 남긴다. `RELEASE_GIT_SHA`에는 실제 소스와 대조된 SHA만, `RELEASED_AT`에는 실제 함수 배포 시각만 넣는다. 이후 `/health`와 배포 소스가 모두 같은 SHA를 가리키는지 확인한다. health 값만 맞추기 위해 검증되지 않은 SHA를 설정하지 않는다.

명령 예시는 실행 전 사람이 값과 권한을 확인한다.

```bash
git rev-parse HEAD
./node_modules/.bin/supabase migration list --remote
./node_modules/.bin/supabase secrets set RELEASE_GIT_SHA=<40자리_SHA> RELEASED_AT=<ISO_UTC>
./node_modules/.bin/supabase functions deploy api --no-verify-jwt
curl https://<project-ref>.supabase.co/functions/v1/api/health
```

`--no-verify-jwt`는 현재 MVP 설정을 재현할 뿐 안전한 최종 설정이라는 뜻이 아니다. 출시 전 전환 조건은 `docs/SECURITY_ACCESS_CONTROL.md`를 따른다.

## 2026-12-01 Production 정합성 점검

- API function version 40의 26개 배포 파일은 `origin/main` `a1a211905a3c7fb99a7f189a2566e56bbe649dee`와 전부 일치했다. 배포 bundle hash는 `84d5293502711af0955ea5268780245ec45c36e45336bb6f15b2a25eaf922905`다.
- `/health`의 `git_sha`는 이전 값 `cb20eca1436efe37aaaac90d60509a6989b877e3`에 머물러 있어 소스 드리프트가 아니라 metadata 드리프트다.
- 별도 승인 후에는 실제 version 40 배포 시각 `2026-12-01T07:37:34Z`와 위 SHA를 metadata로 설정하고 `/health`를 재확인할 수 있다. 현재 작업에서는 Secret을 변경하지 않았다.
- `202611300001_notification_weather_point.sql`은 Production의 `lat/lon` 타입·nullable, validated CHECK 범위, 8인자 SECURITY DEFINER RPC 본문과 기본값, `postgres/service_role`만의 EXECUTE 권한까지 일치한다. 다만 `supabase_migrations.schema_migrations` 이력에만 없다.

이 migration은 SQL을 재실행하거나 파일을 수정하지 않는다. 별도 승인 후 연결 project ref를 재확인하고 다음 history-only repair를 실행한 뒤 remote 목록과 실제 스키마를 다시 대조한다.

```bash
npx supabase migration repair 202611300001 --status applied --project-ref gctbcanltqgcymdlplyr
npx supabase migration list --remote --project-ref gctbcanltqgcymdlplyr
```

repair는 스키마를 생성하는 명령이 아니라 migration history를 정합화하는 명령이다. 스키마 대조가 하나라도 다르면 실행하지 않는다. 잘못 기록했을 때는 원인을 확인한 뒤 `--status reverted`로 history만 되돌릴 수 있지만, 실제 스키마가 존재하는 현재 상태에서는 승인 없이 수행하지 않는다.

## 롤백

- 이전 정상 Git SHA와 함수 version을 배포 기록에서 찾는다.
- DB rollback을 함수 rollback과 자동으로 묶지 않는다. forward-compatible migration을 우선한다.
- 이전 코드 재배포 시 metadata도 그 SHA와 새 배포 시각으로 다시 설정한다.
- health SHA와 smoke 결과가 맞지 않으면 배포 완료로 표시하지 않는다.

## 승인형 자동화

`.github/workflows/release.yml`은 수동 `workflow_dispatch`와 GitHub Environment 승인을 전제로 위 절차를 구현한다. push·PR·merge에는 연결하지 않았다. production은 입력 SHA가 최신 `origin/main`과 같아야 하고, migration은 기본 false인 별도 입력을 승인한 경우에만 적용한다. 설정해야 할 환경·reviewer·secret과 실패 조건은 `docs/APPROVED_RELEASE.md`를 따른다. 기존 `verify.yml`은 계속 검증 전용이며 운영 배포 권한을 갖지 않는다.
