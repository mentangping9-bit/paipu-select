# PAIPU SELECT

[한국어](README.ko.md) | **English** | [日本語](README.ja.md)

Mobile- and desktop-friendly Mahjong Soul replay selector and converter for **NAGA** custom analysis and **Epsilon-Prism** (MJAI JSONL).

- **Live service:** https://paipu-select.onrender.com
- **Application directory:** [`PAIPU_SELECT_Mobile_Web_FullStack_v2`](PAIPU_SELECT_Mobile_Web_FullStack_v2) (both `python server.py` from the repository root and from that directory run the same app; Render uses that directory as its Root Directory)

> Unofficial fan-made tool. Not affiliated with Mahjong Soul, Tenhou, or NAGA.

---

## Features

- **Direct Mahjong Soul replay lookup (4P & 3P)**
  - Paste a raw replay URL or the full share text copied in Korean, Japanese, or English.
  - Supports standard 4-player and 3-player (sanma) rooms as well as **Tenkaiten** (`天上の戦`, modes `501`–`504`), with fallback handling for newly added room modes, ranks, and yaku.
- **Per-round selection for NAGA (4-player)**
  - Separates rounds and honba clearly, with quick filters (All / East / South / Clear) and optional player nickname anonymization.
  - Generates per-hand Tenhou URLs with mobile-friendly clipboard support (Android/PC plain-text copy, iOS manual copy guide, newline verification, and TXT/JSON download).
  - Final paid submission and NP consumption remain entirely under the user's control on NAGA.
- **Full-match JSON & Epsilon-Prism JSONL export (3P & 4P)**
  - Download full-match Tenhou JSON for both 4-player and 3-player games.
  - Convert replays locally in the browser to **Epsilon-Prism** MJAI `.jsonl` (4-player via bundled `convlog` WebAssembly, 3-player via built-in sanma converter).
- **Additional replay inputs**
  - Supports **Miai** and **Gokujan** result links, **Mortal Classic** report links / hand JSON / saved HTML, self-contained **Tenhou URLs**, and local `.html` / `.json` / `.txt` / `.jsonl` files.
  - Local files are processed strictly inside the browser.
- **Trilingual UI & mobile layout**
  - Switch between **한국어**, **English**, and **日本語** directly in the UI without modifying replay payloads.
- **FIFO lookup queue & operator dashboard (`/?setup=1`)**
  - Coalesces duplicate replay lookups and paces uncached requests in FIFO order (`PAIPU_REPLAY_QUEUE_ENABLED=true`, up to 30 jobs, 30-minute wait cap).
  - Separates direct account lookup metrics from site traffic statistics, and tracks rate-limited submissions separately from conversion failures.

---

## Project structure

```text
.
├── server.py                               # Root entry point delegating to the app directory
├── requirements.txt                        # Delegates to app requirements.txt
├── render.yaml                             # Render service blueprint
├── LICENSE                                 # MIT License
└── PAIPU_SELECT_Mobile_Web_FullStack_v2/   # Single web & API application directory
    ├── server.py                           # HTTP API, queue, auth & static serving
    ├── public/                             # Frontend HTML/CSS/JS, i18n, WASM & assets
    ├── paipu_vendor/                       # Reviewed & bundled replay parser/converter helpers
    ├── sql/                                # PostgreSQL schemas (vault, cache, daily usage)
    ├── tests/                              # Python pytest & Node.js verification suites
    └── build-static.js                     # Static frontend build script
```

---

## Run locally

Requires Python 3.12+ (and Node.js 22+ for frontend verification / static builds).

```bash
python -m pip install -r requirements.txt
python server.py
```

Open `http://localhost:8765`.

Reviewed converter helper code is bundled under [`paipu_vendor`](PAIPU_SELECT_Mobile_Web_FullStack_v2/paipu_vendor/NOTICE.md) with its MIT license rather than importing an unpinned Git `main` branch at runtime. Render's extra install command in [`render.yaml`](render.yaml) is pinned for blueprint compatibility while the bundled namespace prevents overriding the reviewed helpers.

To build the static frontend bundle (`PAIPU_SELECT_Mobile_Web_FullStack_v2/static-dist`):

```bash
node PAIPU_SELECT_Mobile_Web_FullStack_v2/build-static.js
```

---

## Tests

Run the offline Python and JavaScript test suites (matching [`.github/workflows/check.yml`](.github/workflows/check.yml)):

```bash
python -m pip install -r requirements.txt pytest pytest-asyncio
python -m pytest PAIPU_SELECT_Mobile_Web_FullStack_v2/tests -q
node PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/check.js
node PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/check-share.js
```

Additional frontend checks (`check-i18n.js`, `check-epsilon.js`, `check-operator-dashboard.js`, `check-clipboard.js`, `check-backend.js`, `check-classic.js`, `check-mortal.js`, `check-service-status.js`) live in `PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/` and can be executed with `node` from `PAIPU_SELECT_Mobile_Web_FullStack_v2`.

---

## Deployment & usage statistics

- Render blueprint: [`render.yaml`](render.yaml) (Python 3.12, `PUBLIC_HTTPS=1`, `PAIPU_REPLAY_QUEUE_ENABLED=true`, health check `/api/health`).
- PostgreSQL schemas for full production deployments:
  - Encrypted session vault: [`sql/session_vault.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/session_vault.sql) (and [`sql/expand_session_vault.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/expand_session_vault.sql) for up to 20 slots)
  - Durable encrypted replay cache: [`sql/replay_cache.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/replay_cache.sql)
  - Daily operator usage statistics: [`sql/daily_usage.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/daily_usage.sql) (for existing databases upgrading to separate limited-request counts, apply [`sql/add_usage_limits.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/add_usage_limits.sql))

The operator dashboard (`/?setup=1`) shows today's, selected-period, and all-time summed daily unique browsers alongside replay attempts, successes, and limited requests by source, plus a daily graph over the last 7, 30, 90, or 365 days in Korea time (KST). The viewing period does not limit how long records are retained. **Replay contents and IP addresses are not stored by the statistics feature.**

---

## Verification & security boundaries

- See [`AUTH_REVIEW.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/AUTH_REVIEW.md), [`SECURITY_REVIEW.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/SECURITY_REVIEW.md), [`DIRECT_RETRIEVAL_OPERATIONS.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/DIRECT_RETRIEVAL_OPERATIONS.md), and [`PAIPU_SELECT_Mobile_Web_FullStack_v2/README.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/README.md) for exact verified and unverified boundaries and release notes.
- `/api/health` reports the executing source commit, version, replay provider, queue state, and the separate unauthenticated gateway probe result. Version names do not indicate successful account login.
- Personal browser login sessions expire after **two idle hours**.
- Shared replay-account credentials are encrypted in the configured external session vault and restored after restarts; an expired or revoked provider token requires email verification.
- No password is requested. NAGA's final paid submission remains under user control.

---

## License

PAIPU SELECT's original source code and documentation are licensed under the [MIT License](LICENSE). The project name, wordmark, mascot, favicon, and contact artwork are outside this grant.

Bundled third-party materials retain their own licenses and notices:

- [Mahjong Replay Converter](PAIPU_SELECT_Mobile_Web_FullStack_v2/paipu_vendor/NOTICE.md) and the [converter test fixture](PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/LICENSE-converter-fixture) each retain their own MIT notices.
- The bundled `convlog` JavaScript and WebAssembly are licensed under [Apache 2.0](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/convlog-LICENSE.txt).
- Bundled fonts retain their licenses for [NanumSquareRound](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/NanumSquareRound-LICENSE.txt), [Nunito](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/Nunito-OFL.txt), and [Zen Maru Gothic](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/ZenMaruGothic-OFL.txt).
