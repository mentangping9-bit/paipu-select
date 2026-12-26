# PAIPU SELECT

**한국어** | [English](README.md) | [日本語](README.ja.md)

작혼(Mahjong Soul) 패보를 불러와 **NAGA** 커스텀 분석용 국별 URL로 변환하거나 **Epsilon-Prism**용 MJAI JSONL 및 전체 천봉 JSON으로 저장할 수 있는 모바일·PC 웹 도구입니다.

- **운영 주소:** https://paipu-select.onrender.com
- **애플리케이션 디렉터리:** [`PAIPU_SELECT_Mobile_Web_FullStack_v2`](PAIPU_SELECT_Mobile_Web_FullStack_v2) (저장소 루트와 해당 디렉터리 어느 쪽에서 `python server.py`를 실행해도 동일한 앱이 실행되며, Render의 Root Directory로 사용됩니다.)

> 비공식 팬 제작 도구이며 작혼(Mahjong Soul), 천봉(Tenhou), NAGA와 제휴하지 않았습니다.

---

## 주요 기능

- **작혼 패보 직접 조회 (4인마작 · 3인마작)**
  - 작혼 공유 URL 또는 한국어·日本語·English 공유 문구 전체를 그대로 붙여넣어 바로 불러올 수 있습니다.
  - 일반 4인마작·3인마작 탁은 물론 **천외천(天上の戦)** 4인·3인 동풍전/반장전(모드 `501`~`504`)을 지원하며, 향후 새로운 대국 모드·단수·역이 추가되어도 변환이 중단되지 않도록 방어 처리되어 있습니다.
- **4인마작 국별 선택 및 NAGA 제출용 URL 생성**
  - 동국·남국과 본장을 구분해 원하는 국만 체크(전체 / 동국 / 남국 / 해제)하고 플레이어 닉네임을 익명화할 수 있습니다.
  - 모바일과 PC 환경에 맞춘 복사 흐름(Android·PC 일반 텍스트 복사, iPhone 수동 복사 안내, 복사한 줄바꿈 확인, URL TXT 및 선택 JSON 저장)을 제공합니다.
  - 최종 분석 신청과 NP 소모는 사용자가 NAGA에서 직접 진행합니다.
- **전체 패보 JSON 및 Epsilon-Prism용 JSONL 저장 (3인 · 4인)**
  - 3인마작과 4인마작 모두 전체 패보 천봉 JSON 저장을 지원합니다.
  - 브라우저 내부에서 바로 **Epsilon-Prism**용 MJAI `.jsonl` 파일로 변환·저장할 수 있습니다(4인마작은 번들된 `convlog` WebAssembly, 3인마작은 내장 3인마작 변환기 사용).
- **다양한 패보 입력 지원**
  - **Miai**, **고쿠잔(Gokujan)** 결과 링크, **모탈(Mortal) Classic** 링크·국별 JSON·저장된 HTML, 패보가 담긴 **천봉 URL**, 로컬 `.html` / `.json` / `.txt` / `.jsonl` 파일을 지원합니다.
  - 로컬 파일은 외부 서버로 전송하지 않고 브라우저 안에서만 처리합니다.
- **3개 국어 UI 지원**
  - 화면 상단에서 **한국어 / English / 日本語**를 즉시 전환할 수 있으며, 언어 변경은 패보 데이터와 선택 상태를 바꾸지 않습니다.
- **조회 대기열 및 운영자 대시보드 (`/?setup=1`)**
  - 동일 패보 요청을 병합하고, 신규 조회 요청이 몰릴 때 FIFO 대기열(`PAIPU_REPLAY_QUEUE_ENABLED=true`, 최대 30건 · 최대 대기 30분)로 계정 스케줄러 간격에 맞춰 순서대로 처리합니다.
  - 운영자 대시보드에서 작혼 직접 조회 현황과 사이트 방문·입력 출처 통계를 구분해 보여주며, 조회 제한(`limited`) 건수를 실제 변환 실패에서 분리해 집계합니다.

---

## 프로젝트 구조

```text
.
├── server.py                               # 앱 디렉터리로 위임하는 루트 진입점
├── requirements.txt                        # 앱 requirements.txt 참조
├── render.yaml                             # Render 서비스 블루프린트
├── LICENSE                                 # MIT 라이선스
└── PAIPU_SELECT_Mobile_Web_FullStack_v2/   # 단일 웹·API 애플리케이션 디렉터리
    ├── server.py                           # HTTP API, 대기열, 인증 및 정적 파일 제공
    ├── public/                             # 프런트엔드 HTML/CSS/JS, i18n, WASM 및 에셋
    ├── paipu_vendor/                       # 검토 후 번들한 패보 파서·변환기 보조 모듈
    ├── sql/                                # PostgreSQL 스키마 (세션 볼트, 캐시, 일별 통계)
    ├── tests/                              # Python pytest 및 Node.js 검증 테스트
    └── build-static.js                     # 정적 프런트엔드 빌드 스크립트
```

---

## 로컬 실행 방법

Python 3.12 이상이 필요합니다(프런트엔드 테스트 및 정적 빌드에는 Node.js 22 이상 권장).

```bash
python -m pip install -r requirements.txt
python server.py
```

브라우저에서 `http://localhost:8765`를 열면 됩니다.

검토를 거친 변환기 보조 코드는 런타임에 고정되지 않은 Git `main` 브랜치를 가져오는 대신 MIT 라이선스와 함께 [`paipu_vendor`](PAIPU_SELECT_Mobile_Web_FullStack_v2/paipu_vendor/NOTICE.md)에 번들되어 있습니다. [`render.yaml`](render.yaml)의 추가 설치 명령은 블루프린트 호환을 위해 특정 커밋에 고정되어 있으며, 번들된 네임스페이스가 검토된 코드를 덮어쓰지 않도록 보호합니다.

정적 프런트엔드(`PAIPU_SELECT_Mobile_Web_FullStack_v2/static-dist`)를 빌드하려면:

```bash
node PAIPU_SELECT_Mobile_Web_FullStack_v2/build-static.js
```

---

## 테스트 실행

[`.github/workflows/check.yml`](.github/workflows/check.yml)과 동일한 오프라인 Python / JavaScript 검증 명령입니다.

```bash
python -m pip install -r requirements.txt pytest pytest-asyncio
python -m pytest PAIPU_SELECT_Mobile_Web_FullStack_v2/tests -q
node PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/check.js
node PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/check-share.js
```

그 외 프런트엔드 검증 스크립트(`check-i18n.js`, `check-epsilon.js`, `check-operator-dashboard.js`, `check-clipboard.js`, `check-backend.js`, `check-classic.js`, `check-mortal.js`, `check-service-status.js`)는 `PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/`에 있으며, `PAIPU_SELECT_Mobile_Web_FullStack_v2` 디렉터리에서 `node`로 실행할 수 있습니다.

---

## 배포 및 이용 통계

- Render 설정: [`render.yaml`](render.yaml) (Python 3.12, `PUBLIC_HTTPS=1`, `PAIPU_REPLAY_QUEUE_ENABLED=true`, 헬스 체크 `/api/health`)
- PostgreSQL 기반 운영 배포 시 적용하는 SQL 스키마:
  - 암호화 세션 볼트: [`sql/session_vault.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/session_vault.sql) (20개 슬롯 확장 시 [`sql/expand_session_vault.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/expand_session_vault.sql))
  - 영속 암호화 패보 캐시: [`sql/replay_cache.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/replay_cache.sql)
  - 일별 이용 통계: [`sql/daily_usage.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/daily_usage.sql) (기존 DB에 조회 제한 분리 컬럼을 추가할 때는 [`sql/add_usage_limits.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/add_usage_limits.sql) 적용)

운영자 대시보드(`/?setup=1`)는 한국 시간(KST) 기준으로 오늘·선택 기간·전체 누적 일별 순 방문 브라우저 수와 출처별 패보 입력 시도·성공·조회 제한 건수, 최근 7/30/90/365일 추이 그래프를 제공합니다. 조회 기간 선택은 실제 보관 기간을 제한하지 않으며, **통계 기능은 패보 내용과 IP 주소를 저장하지 않습니다.**

---

## 검증 및 보안 경계

- 검증된 범위와 미검증 경계, 상세 운영 절차는 [`AUTH_REVIEW.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/AUTH_REVIEW.md), [`SECURITY_REVIEW.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/SECURITY_REVIEW.md), [`DIRECT_RETRIEVAL_OPERATIONS.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/DIRECT_RETRIEVAL_OPERATIONS.md), [`PAIPU_SELECT_Mobile_Web_FullStack_v2/README.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/README.md)에 정리되어 있습니다.
- `/api/health`는 실행 중인 소스 커밋, 버전, 조회 공급자, 대기열 상태 및 비인증 게이트웨이 확인 결과를 반환합니다. 버전 표시는 계정 로그인 성공을 의미하지 않습니다.
- 개인 브라우저 로그인 세션은 **2시간 유휴 상태**가 지나면 만료됩니다.
- 공용 조회 계정의 자격 증명은 설정된 외부 암호화 세션 볼트에 저장되어 서버 재시작 후 복구되며, 만료되거나 해지된 토큰은 이메일 재인증이 필요합니다.
- 비밀번호는 요구하지 않으며, NAGA의 최종 유료 분석 신청은 사용자가 직접 진행합니다.

---

## 라이선스

PAIPU SELECT의 원본 소스코드와 문서는 [MIT 라이선스](LICENSE)를 따릅니다. 프로젝트 이름, 워드마크, 마스코트, 파비콘 및 연락처 아트워크는 이 허가 범위에서 제외됩니다.

포함된 서드파티 자료는 각자의 라이선스와 고지를 유지합니다.

- [Mahjong Replay Converter](PAIPU_SELECT_Mobile_Web_FullStack_v2/paipu_vendor/NOTICE.md) 및 [변환기 테스트 픽스처](PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/LICENSE-converter-fixture)는 각각의 MIT 고지를 유지합니다.
- 번들된 `convlog` JavaScript 및 WebAssembly는 [Apache 2.0](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/convlog-LICENSE.txt) 라이선스를 따릅니다.
- 번들된 폰트는 [나눔스퀘어라운드(NanumSquareRound)](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/NanumSquareRound-LICENSE.txt), [Nunito](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/Nunito-OFL.txt), [Zen Maru Gothic](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/ZenMaruGothic-OFL.txt) 각각의 라이선스를 유지합니다.
