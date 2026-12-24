# PAIPU SELECT 작혼 직접 조회 운영 안내서

2026-12-17 기준 · 앱 디렉터리에서 실행 · Render와 로컬 단일 계정 검증용

## 1. 운영 전 확인

- 직접 조회에는 `PAIPU_REPLAY_PROVIDER=direct`를 지정한다. 기본값도 direct다. `/api/health`에서 `replay_provider`와 `build_commit`을 확인하고, 현재 점검 여부는 `/api/service/status`의 `maintenance`로 확인한다.
- Render 배포 직후에는 점검 상태로 유지한다. 운영자 화면 `/?setup=1`에서 **패보 테스트를 한 번만** 실행하고 결과를 확인한 뒤 점검을 해제한다. 헬스 체크나 캐시 적중만으로 인증 성공을 판단할 수 없다.
- 문제가 생기면 먼저 직접 조회를 점검 상태로 전환한다. 거부 응답을 받은 경우 자동 재시도, 다른 계정·호스트로의 우회, 반복 OTP 발송을 하지 않는다.
- 기록은 시각과 시간대, 배포 해시, 지역, 익명 슬롯 번호, 공급자, 단계, 상태 코드, 소요 시간, 국 수와 캐시 여부로 제한한다. 요청·응답 원문, 인증 헤더, 이메일, UID, OTP, 세션, 암호화 키, 전체 공유 링크 및 패보 본문은 로그·이슈·스크린샷에 남기지 않는다.

### 확인된 범위

Neon의 Phase 5·6 로컬 실측에서 JP 계정 한 개로 서로 다른 패보 4건을 조회했다. 첫 표본은 9국, 본장 1 이상 6국, 최대 5본장, 미확인 종료 0건, NAGA 링크 9개, MJAI 이벤트 910개였다. 다른 표본은 각각 10·14·11국이었다. 재시작 후 갱신, 동시 중복 요청 병합, 연결 재사용·종료 후 복구, 캐시 적중도 확인했다. 해당 결과는 특정 계정과 표본에 한정된다. Render 송신 환경, 모든 지역의 실계정, 장기 세션 수명은 별도 검증 대상이다.

## 2. 요청 경로와 모듈 책임

브라우저에서 `POST /api/convert`로 공유 문구를 보내면 서버가 공식 링크를 정규화한다. 직접 조회에서는 공용 계정 요청을 패보 ID로 병합하고 캐시를 확인한다. 대기표가 있으면 같은 방문자 정보로 `GET /api/convert/status?job=…`을 조회한다. 패보가 준비되면 브라우저에서 국·본장을 선택하고 천봉 JSON, NAGA용 링크 또는 전체 대국의 Epsilon-Prism JSONL을 만든다.

| 파일 | 확인할 책임 |
|---|---|
| `server.py` | HTTP 라우팅, 점검, 운영자 인증, `fetch_from_mahjongsoul`의 세션 갱신·저장 순서, `check_tenhou`의 결과 검증 |
| `replay_provider.py` | `provider_name`의 허용값 검사와 `direct_replay`의 개인·공용 세션 선택, 큐·동기 실행 분기. 보고서 가져오기 객체를 받지 않는다. |
| `service_account.py` | `ServiceAccount` 등록·복원, `AccountPool`의 사용 가능 슬롯과 제한 관리, `SessionVault`의 암호화 파일 저장 |
| `app_identity.py` | 헬스 체크의 버전과 발신 요청의 앱 식별자 관리 |
| `regional_auth.py` | 지역별 Yostar V4 요청, 이메일 검증, 세션 갱신, 백업 호스트 전환 조건 |
| `version_resolver.py` | Unity 제품 버전·공식 배포 해시·리소스 버전 확인, 지역별 300초 캐시 |
| `majsoul_client.py` | 게이트웨이 선택, WebSocket 연결·OAuth, 패보 RPC, UUID·3인/4인 좌석·용량 검사, tensoul 변환 호출 |
| `postgres_vault.py`, `replay_store.py` | DB 세션 잠금과 암호문 저장, 패보 캐시·전역 제한 영속화 |
| `sdk_diagnostics.py` | 허용한 오류 단계·사유·숫자 코드·응답 형식만 추출 |

### 공급자 선택과 외부 전송

| 설정 | 동작 |
|---|---|
| `PAIPU_REPLAY_PROVIDER=direct` | 작혼 직접 조회. 실패 시 오류를 반환한다. Ricochet으로 전송하지 않는다. |
| `PAIPU_REPLAY_PROVIDER=ricochet` | 기존 제3자 변환을 명시적으로 사용한다. 정규화한 공유 URL이 외부에 전달된다. |
| `PAIPU_PRIVATE_ACCESS` | 기존 홈·공유 보고서·접근 정책을 제어한다. 호환 변수 `PAIPU_INVITE_ONLY`도 확인한다. 이 값으로 작혼 공급자를 선택하지 않는다. |
| `PAIPU_REPLAY_QUEUE_ENABLED` | 공용 직접 조회의 큐를 기본 활성화한다. 끄더라도 동기 실행의 요청 제한과 캐시는 유지된다. |

운영에서 Ricochet 의존성을 없애려면 direct를 명시하고 서비스를 재시작한 뒤 헬스 응답과 성공 응답의 `X-Paipu-Source: direct`를 확인한다. 필요하면 송신 정책에서도 Ricochet 도메인을 차단한다. 코드까지 제거할 경우 `server.py`의 전용 분기, `provider_name`의 선택지, `shared_reports.py`의 Ricochet 전용 처리와 UI 출처 표시를 함께 정리한다. Miai·Gokujan도 사용하는 `shared_reports.py` 전체를 삭제하거나 운영에서 `report_importer=None`으로 설정하지 않는다. 후자는 독립성 검사에만 사용한다.

## 3. SDK 통신과 세션

### 애플리케이션 식별

기본 Python UA로 HTTP 403이 재현됐고 `PAIPU-SELECT/3.16.8`로 명시한 뒤 세 지역에서 SDK에 도달했다. 앱 버전을 바꿀 때는 `app_identity.py`에서 관리하고 브라우저 UA를 가장하지 않는다. SDK 버전 4.16.2와 Unity 버전은 각각 별개다. 이 실측만으로 다른 시점의 모든 403을 같은 원인으로 판정할 수 없다.

- KR·JP는 `jp-sdk-api.yostarplat.com`, EN은 `en-sdk-api.yostarplat.com`을 사용한다. 대응하는 백업은 각각 `jp-sdk-api-bk.yostarplat.com`, `en-sdk-api-bk.yostarplat.com`이다.
- `sdk_request`는 요청 전 연결 실패·연결 제한시간 초과에만 모든 단계에서 백업을 최대 한 번 시도한다. TLS 검증 실패는 즉시 중단한다.
- 읽기 전용 `common/config`에 한해 전송 후 연결 끊김, 응답 수신 오류, 시간 초과, HTTP 5xx에도 백업을 허용한다. 전체 시간 예산은 30초다. OTP·로그인·갱신은 이미 처리됐을 가능성이 있어 응답 후 재전송하지 않는다.
- HTTP 403·429는 백업 전환 없이 중단하고 기존 자격을 보존한다. `response_format`은 Content-Type에 따른 html, json, other 분류다. HTML이라는 사실만으로 거부 주체를 특정할 수 없다.

### 등록·복원·회전

1. 계정이 등록된 지역을 선택한다. 링크 호스트와 다를 수 있다. `yostar/send-code` → `yostar/get-auth` → `user/login` 순서로 등록한다. 교환 응답 UID가 누락되거나 null, 빈 문자열, 정수 0이면 앞뒤 공백을 제거한 이메일을 OpenID로 쓴다. 유효한 양의 정수 UID는 문자열로 변환한다.
2. 로컬 `SessionVault`는 Fernet 암호문을 임시 파일에 쓰고 동기화한 뒤 원자적으로 교체한다. Windows에서는 소유자 접근만 허용하는 ACL을 적용한다. 같은 파일을 여러 서버 프로세스에서 동시에 사용하지 않는다.
3. Render의 `PostgresVault`는 고정 행에 암호문을 저장한다. 갱신 전에 세션 단위 advisory lock으로 직렬화하고 최신 상태를 다시 읽는다. TLS 검증을 유지하고 세션 잠금을 지원하는 직접 연결을 사용한다. 암호화 키는 DB와 분리해 보관한다.
4. 등록·갱신 직후 `fresh_token_at` 기준 300초 동안 SDK 세션을 재사용한다. 프로세스 재시작이나 자격 변경 후에는 다음 조회에서 `user/quick-login`을 수행할 수 있다. 300초는 앱의 재사용 기준이며 공급자 만료 시간은 미확정이다.
5. 갱신값은 게임 로그인 전에 저장한다. 저장 실패 시 게임 조회를 중단한다. 공급자 회전과 DB 저장 사이에 프로세스가 종료되면 기존 암호문이 있어도 재등록이 필요할 수 있다. 먼저 DB 연결·잠금·키·저장 공간을 확인한다. 과거 암호문을 최신 행 위에 덮어쓰지 않는다.
6. `GameConnections`는 최대 20개, 유휴 300초, 최대 수명 900초다. 세션 지문·버전 변경, 로그아웃, 소켓 종료 시 연결을 버리고 다음 요청에서 새로 연결한다. 실패한 패보를 무조건 재전송하지 않는다. 캐시 HIT는 상위 연결 검증에 사용할 수 없다.

## 4. Render 배포와 즉시 롤백

### 배포 전

1. 기존 배포 해시, 공급자, 점검 상태, 큐 설정, 정적 사이트와 백엔드의 버전을 기록한다. 이전 정상 빌드로 되돌릴 수 있는지 확인한다. 이전 공급자가 외부 전송을 수반하면 전환 승인 여부도 확인한다.
2. 앱 디렉터리의 `render.yaml`을 기준으로 Python 3.12.15, 기존 빌드 명령과 고정 변환기 의존성, `python server.py`, `PUBLIC_HTTPS=1`, 헬스 경로 `/api/health`를 확인한다. 정적 사이트를 별도 배포하면 `node build-static.js`의 백엔드 주소와 서버의 허용 출처를 대조한다.
3. Render의 보호된 환경 설정에서 `PAIPU_DATABASE_URL`, `PAIPU_ACCOUNT_KEY`, `PAIPU_OPERATOR_KEY`를 확인한다. `PAIPU_ACCOUNT_FILE`은 함께 쓰지 않는다. DB 관리자와 `sql/session_vault.sql`, `expand_session_vault.sql`, `replay_cache.sql`, `daily_usage.sql`의 적용 상태와 런타임 역할 권한을 대조한다. 기존 DB에 초기화 SQL을 무조건 다시 실행하지 않는다.
4. 등록된 슬롯의 지역·준비 상태를 확인한다. 초기 설정은 `PAIPU_SERVICE_EMAIL`, `PAIPU_SERVICE_REGION`과 추가 슬롯의 숫자 접미사로 구성한다. 기존 계정은 불필요하게 재등록하지 않는다. 파일 금고만으로는 운영자 DB 전용 테스트를 실행할 수 없다.
5. 점검 모드를 켜고 `PAIPU_REPLAY_PROVIDER=direct`를 지정한다. DB 저장 모드가 `maintenance.json`의 기본값보다 우선한다. 기동 전 `PAIPU_PRIVATE_REPLAY_CHECK_*`, `PAIPU_REPLAY_DIAGNOSTIC_*`, `PAIPU_SELECTED_CHECK_*`, `PAIPU_REUSE_VALIDATION_*`와 검증 DB 설정이 남아 있지 않은지 확인한다. 특히 private 검사 성공은 점검을 자동 해제할 수 있다. 이전 JP OAuth 실패 슬롯도 기동 시 일회성 진단 대상이 될 수 있다.

### 배포 직후 판정

1. `/api/health`의 배포 해시와 direct, `/api/service/status`의 점검 상태를 확인한다. 점검 응답을 실제로 확인하기 전에는 공개 요청을 받지 않는다.
2. 백엔드 `/?setup=1`에서 운영자 인증 후 로컬에서 검증한 최근 4인 패보로 **한 번만** 테스트한다. `POST /api/operator/replay-test`는 패보 캐시를 읽거나 쓰지 않고 실제 계정으로 직접 조회한다. 기존 SDK 세션이나 게임 연결은 재사용될 수 있다.
3. `ok=true`, 예상 국 수, 좌석·점수·본장·종료 결과, 국별 링크를 확인한다. 첫 표본이라면 9국을 기대한다. Render의 저장 세션 갱신까지 입증하려면 같은 시점의 비식별 `sdk_refresh` 성공 근거가 필요하다. 갱신 여부가 불명확하면 다음 정상 갱신 시점에 확인한다.
4. 통과하면 운영 모드로 전환한다. `/api/service/status`가 HTTP 200을 반환하고 `maintenance` 필드가 생략되며 `paused=false`인지 확인한다. 별도 중지가 있으면 `pause_reason`과 `retry_after`를 확인한다. 대기열과 오류율을 관찰한다. 테스트 실패·시간 초과·409가 나오면 점검을 유지하고 진행 중 작업과 실패 단계를 먼저 확인한다. 점검 중 실제 요청을 반복하지 않는다.

### 장애 발생 시

1. 즉시 점검 모드로 바꾼다. 직접 조회 대기열은 중단되지만 이미 진행 중인 요청은 끝날 수 있다. **명시적 Ricochet 분기는 직접 조회 점검 검사를 거치지 않는다.** 외부 전송까지 중단해야 하면 서비스 진입 트래픽을 먼저 차단한다.
2. 코드 결함이면 Render에서 직전 정상 빌드를 다시 활성화하고 환경 설정도 별도로 대조한다. 이전 버전이 `PAIPU_PRIVATE_ACCESS`와 Ricochet을 결합했던 버전이면 재공개 전에 공급자 동작을 검토한다. DB와 암호화 키, 최신 회전 세션은 유지한다.
3. 외부 변환이 이미 승인된 경우에만 `PAIPU_REPLAY_PROVIDER=ricochet`으로 변경하고 재시작한다. 이는 공급자 전환이며 직접 인증 복구의 증거로 사용하지 않는다. 승인되지 않았다면 direct 점검 상태를 유지한다.
4. 배포 해시, 공급자, 점검 상태, 성공 응답 출처를 다시 확인한다. 직접 조회를 복구할 때는 위 배포 직후 판정을 따른다.

## 5. 오류 대응표

먼저 앱의 HTTP 상태, `stage`, `upstream_status`, `server_code`를 구분한다. 예를 들어 상위 SDK 403은 앱에서 502와 `SDK_RESPONSE_ERROR`로 표시될 수 있다.

| 관측값 | 해석과 첫 조치 |
|---|---|
| HTTP 403 | 앱 출처·운영자 권한과 상위 거부를 구분한다. SDK라면 단계, 응답 형식, 앱 UA, 배포 버전을 대조하고 요청을 중지한다. 지속 시 공급자에 비식별 시각과 현상을 문의한다. IP 차단이나 계정 정지를 단정하지 않는다. |
| HTTP 429 | 앱의 방문자·큐 제한인지 공급자 제한인지 확인한다. Retry-After 또는 운영 화면의 대기 시간을 지킨다. 계정 변경으로 재시도하지 않는다. |
| SDK 300200 | 프로젝트 인식 오류. 지역별 PID와 SDK 호스트를 확인한다. JP는 JP-MJ, KR은 KR-MAJONGSOUL, EN은 US-MAJONGSOUL이다. |
| SDK 100401 | 빈 자격 quick-login에서 관측된 API 오류다. 실계정이면 갱신 단계, 지역, 저장 세션과 장치 정보의 일관성을 점검한다. 임의로 세션을 지우지 않는다. |
| SDK 100403 | 비자격 프로브에서도 관측된 공급자 코드다. HTTP 403과 구분한다. 정확한 정책 의미는 미확인이다. 실계정에서 반복되면 중단하고 공식 지원 경로로 확인한다. |
| Game 110 | 더미 OAuth에서 관측된 거부다. 실계정이면 SDK 갱신 성공 여부와 지역별 OAuth 유형(JP 21, EN 22, KR 23), 계정 연결 상태를 점검한다. |
| Game 151 | 단계에 따라 다르다. 최초 fetch_record에서는 코드가 read_game_record 후 한 번 재조회한다. 지속되거나 로그인 단계라면 제품·리소스와 프로토콜을 점검한다. |
| Game 540 | fetch_record에서 발생하면 해당 계정을 최소 5시간 쉬게 한다. 활성 제한이 17개면 전역 5시간 중단한다. 앱의 보호 정책이므로 수동으로 초기화하지 않는다. |
| Game 541 | 2019년 패보에서 관측됐다. 원본 제공 가능 여부를 확인하고 해당 건은 보류한다. 영구 삭제·인증 만료로 단정하지 않는다. 세션을 보존하고 다음 정상 요청의 결과를 확인한다. |

## 6. Unity 버전 갱신

2026-12-17 기준 제품은 KR 4.0.16, JP 4.0.18, EN 4.0.13이며 리소스는 모두 0.16.302다. 이후에는 아래 결과와 매니페스트를 비교한다.

1. 앱 디렉터리에서 의존성이 설치된 Python의 새 프로세스를 사용한다. 아래 명령은 공개 Unity 배포 자료만 읽는다.

```sh
python -c "import asyncio, version_resolver as v; [print(r, asyncio.run(v.resolve(r))) for r in ('kr','jp','en')]"
```

2. 각 지역의 `product`, `resource`, `bundle_hash`를 확인한다. 같은 제품·해시라면 기준 리소스를 재사용한다. 제품이 바뀌면 GameLoader 설정 위치도 다시 확인한다. `client_versions.json`의 해당 지역 값과 필요 시 `settings_url`, 최상위 `source`와 `checked_at`을 갱신한다. 출력의 `checked_at`은 프로세스 내부 시계이므로 파일에는 실제 확인 날짜를 적는다.
3. 수신 오류·해시 불일치·번들 해석 실패가 있으면 추측값을 넣지 않는다. 새 프로세스로 다시 대조하고 `python -m pytest -q tests/test_versions.py tests/test_protocol.py`를 실행한다. 공개 리소스 해석 성공과 실계정 조회 성공을 별도로 기록한다.

## 7. 로컬 단일 계정 검증

운영 DB와 분리된 로컬 터미널에서만 실행한다. Python 의존성을 설치하고 명령행 기록에 민감정보가 남지 않도록 한다. `verify_direct.py`는 대화형 입력이 필요하며 `PAIPU_`로 시작하는 환경변수가 하나라도 있으면 중단한다. 계정의 실제 등록 지역을 사용한다.

1. 안전한 비밀번호 관리 도구에 독립된 Fernet 키를 준비한다. 32바이트 난수의 URL-safe Base64 형식이다. 키는 세션 파일과 별도로 보관한다. 이메일·키·OTP는 숨김 입력 프롬프트에서만 입력한다.
2. 신규 등록이 승인된 경우에만 아래 첫 명령을 실행한다. JP 계정 예시이며 실제 이메일이 한 번 발송된다. 기존 금고가 있으면 등록을 거부한다.

```sh
python verify_direct.py --region jp --enroll
```

3. 최초 표본을 캐시 없이 직접 조회해 천봉 JSON을 검증하고 국 수를 출력한다. 이후 복원 검증은 같은 계정·지역·키로 다음 명령을 사용한다. 이 과정에서 실제 세션이 회전할 수 있다.

```sh
python verify_direct.py --region jp
```

4. 금고는 앱 아래 `.local/direct.session.enc`다. 동시 실행 방지 파일은 `.local/direct.session.session`이다. 비정상 종료 후 잠금 파일이 남았다면 다른 실행이 없음을 먼저 확인하고 잠금 파일만 정리한다. 금고를 삭제하거나 키를 교체하지 않는다.
5. 이 도구는 지정 표본의 직접 조회와 천봉 구조를 확인한다. 웹 대기열·NAGA 링크·MJAI 내보내기는 별도 검사한다. 회귀 검증 시 Node가 PATH에 있는 상태에서 전체 pytest, `tests/check*.js` 각각, `node build-static.js`, `git diff --check`를 실행한다. 정적 빌드는 기존 `static-dist`를 다시 생성한다.
