# PAIPU SELECT

Mobile/desktop Mahjong Soul replay selection for NAGA custom analysis.
The single application directory is `PAIPU_SELECT_Mobile_Web_FullStack_v2`.
Both `python server.py` from the repository root and from that directory start
that same application. Render currently uses that directory as its Root Directory.

## License

PAIPU SELECT's original source code and documentation are licensed under the
[MIT License](LICENSE). The project name, wordmark, mascot, favicon, and contact
artwork are outside this grant.

Bundled third-party materials retain their own licenses and notices:

- [Mahjong Replay Converter](PAIPU_SELECT_Mobile_Web_FullStack_v2/paipu_vendor/NOTICE.md)
  and the [converter test fixture](PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/LICENSE-converter-fixture)
  each have their own MIT notices.
- The bundled convlog JavaScript and WebAssembly are licensed under
  [Apache 2.0](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/convlog-LICENSE.txt).
- The fonts retain the licenses for
  [NanumSquareRound](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/NanumSquareRound-LICENSE.txt),
  [Nunito](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/Nunito-OFL.txt),
  and [Zen Maru Gothic](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/ZenMaruGothic-OFL.txt).

## Run

    python -m pip install -r requirements.txt
    python server.py

Open http://localhost:8765. Reviewed converter helper code is bundled, with its
MIT license, rather than importing an unpinned Git main branch at runtime.
Render's old extra install command is redundant; the bundled namespace prevents
it from replacing the reviewed helpers. The tracked render.yaml pins that extra
installation for future blueprint syncs.

## Usage statistics

For daily operator statistics on a PostgreSQL-backed deployment, apply
[`sql/daily_usage.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/daily_usage.sql).
The operator dashboard shows today's, selected-period, and all-time summed daily
unique browsers alongside replay attempts and successes by source, plus a daily
graph of unique browsers, replay attempts and successful imports over the last 7,
30, 90 or 365 days in Korea time. This view uses the tracking data already stored
by the app. The viewing period does not limit how long records are kept. Replay
contents and IP addresses are not stored by the statistics feature.

## Verification

See `PAIPU_SELECT_Mobile_Web_FullStack_v2/AUTH_REVIEW.md` for exact verified and
unverified boundaries. `/api/health` reports the executing source commit, version,
and the separate unauthenticated gateway probe result. Version names do not
indicate successful account login.

Personal browser login sessions expire after two idle hours. Shared replay-account
credentials are encrypted in the configured external session vault and restored
after restarts; an expired or revoked provider token requires email verification.
No password is requested. NAGA's final paid submission remains under user control.
