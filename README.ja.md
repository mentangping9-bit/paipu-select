# PAIPU SELECT

[한국어](README.ko.md) | [English](README.md) | **日本語**

雀魂（Mahjong Soul）の牌譜を読み込み、**NAGA**カスタム牌譜用の局別URLへの変換や、**Epsilon-Prism**向けのMJAI JSONL・全局天鳳JSONの保存ができるモバイル・PC対応Webツールです。

- **公開URL:** https://paipu-select.onrender.com
- **アプリケーションディレクトリ:** [`PAIPU_SELECT_Mobile_Web_FullStack_v2`](PAIPU_SELECT_Mobile_Web_FullStack_v2)（リポジトリ直下とこのディレクトリのどちらから `python server.py` を実行しても同じアプリが起動します。RenderのRoot Directoryにもこのディレクトリを指定しています。）

> 非公式のファン制作ツールです。雀魂（Mahjong Soul）・天鳳・NAGAとは提携していません。

---

## 主な機能

- **雀魂牌譜の直接取得（四人麻雀・三人麻雀）**
  - 雀魂の共有URLだけでなく、日本語・한국어・Englishでコピーした共有テキスト全体をそのまま貼り付けて読み込めます。
  - 通常の四麻・三麻卓に加え、**「天上の戦」**（四麻・三麻の東風戦／半荘戦、モード `501`〜`504`）に対応しています。今後新しい対局モード・段位・役が追加されても変換が止まらないフォールバック処理を備えています。
- **局別選択とNAGA提出用URLの生成（四人麻雀）**
  - 東場・南場や本場を区別して必要な局だけを選択でき（全選択／東場／南場／解除）、プレイヤー名の匿名化にも対応しています。
  - モバイル・PC双方で扱いやすいコピー導線（Android・PC向けプレーンテキストコピー、iPhone向け手動コピー案内、改行崩れ確認、URL TXT／選択局JSONの保存）を備えています。
  - 最終的な有料解析の申し込みとNP消費は、利用者自身がNAGA上で行います。
- **全局JSON・Epsilon-Prism用JSONLの保存（三麻・四麻）**
  - 四人麻雀・三人麻雀ともに全局の天鳳JSON保存に対応しています。
  - ブラウザー内で完結する **Epsilon-Prism** 向けMJAI `.jsonl` 変換・保存が可能です（四麻は同梱の `convlog` WebAssembly、三麻は内蔵の三麻コンバーターを使用）。
- **その他の牌譜入力**
  - **Miai**・**極雀（Gokujan）**の結果リンク、**Mortal Classic** の結果URL／局ごとのJSON／保存済みHTML、牌譜データを含む**天鳳URL**、ローカルの `.html` / `.json` / `.txt` / `.jsonl` ファイルに対応しています。
  - ローカルファイルは外部送信せず、ブラウザー内でのみ処理します。
- **3言語UI対応**
  - 画面上部から **한국어 / English / 日本語** を切り替えられます。言語を切り替えても牌譜データや選択状態は変更されません。
- **待機列（FIFO）と運営者ダッシュボード（`/?setup=1`）**
  - 同一牌譜のリクエストを統合し、混雑時はFIFO待機列（`PAIPU_REPLAY_QUEUE_ENABLED=true`、最大30件・最大待機30分）でアカウントスケジューラーの間隔に合わせて順番に処理します。
  - 運営者ダッシュボードでは雀魂の直接取得状況とサイト全体の訪問・入力元統計を分けて表示し、取得制限（`limited`）を変換失敗と分離して集計します。

---

## ディレクトリ構成

```text
.
├── server.py                               # アプリディレクトリへ委譲するルート起動ファイル
├── requirements.txt                        # アプリ側の requirements.txt を参照
├── render.yaml                             # Render サービスブループリント
├── LICENSE                                 # MIT License
└── PAIPU_SELECT_Mobile_Web_FullStack_v2/   # 単一のWeb・APIアプリケーションディレクトリ
    ├── server.py                           # HTTP API・待機列・認証・静的配信
    ├── public/                             # フロントエンド HTML/CSS/JS・i18n・WASM・アセット
    ├── paipu_vendor/                       # レビュー済みの同梱牌譜パーサー／変換補助コード
    ├── sql/                                # PostgreSQL スキーマ（ボルト・キャッシュ・日別統計）
    ├── tests/                              # Python pytest・Node.js 検証テスト
    └── build-static.js                     # 静的フロントエンド用ビルドスクリプト
```

---

## ローカル実行

Python 3.12以上が必要です（フロントエンド検証・静的ビルドにはNode.js 22以上を推奨）。

```bash
python -m pip install -r requirements.txt
python server.py
```

ブラウザーで `http://localhost:8765` を開きます。

レビュー済みの変換補助コードは、実行時に未固定のGit `main` ブランチへ依存せず、MITライセンスとともに [`paipu_vendor`](PAIPU_SELECT_Mobile_Web_FullStack_v2/paipu_vendor/NOTICE.md) へ同梱しています。[`render.yaml`](render.yaml) の追加インストール手順はブループリント同期のために固定コミットを指定しており、同梱された名前空間によってレビュー済みコードが上書きされない設計です。

静的フロントエンド（`PAIPU_SELECT_Mobile_Web_FullStack_v2/static-dist`）をビルドする場合：

```bash
node PAIPU_SELECT_Mobile_Web_FullStack_v2/build-static.js
```

---

## テストの実行

[`.github/workflows/check.yml`](.github/workflows/check.yml) と同じオフラインのPython / JavaScriptテストを実行できます。

```bash
python -m pip install -r requirements.txt pytest pytest-asyncio
python -m pytest PAIPU_SELECT_Mobile_Web_FullStack_v2/tests -q
node PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/check.js
node PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/check-share.js
```

その他のフロントエンド検証スクリプト（`check-i18n.js`、`check-epsilon.js`、`check-operator-dashboard.js`、`check-clipboard.js`、`check-backend.js`、`check-classic.js`、`check-mortal.js`、`check-service-status.js`）は `PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/` にあり、`PAIPU_SELECT_Mobile_Web_FullStack_v2` ディレクトリから `node` で実行できます。

---

## デプロイ・利用統計

- Render設定: [`render.yaml`](render.yaml)（Python 3.12、`PUBLIC_HTTPS=1`、`PAIPU_REPLAY_QUEUE_ENABLED=true`、ヘルスチェック `/api/health`）
- PostgreSQLを用いた本番運用向けSQLスキーマ:
  - 暗号化セッションボルト: [`sql/session_vault.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/session_vault.sql)（20スロット拡張時は [`sql/expand_session_vault.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/expand_session_vault.sql)）
  - 永続暗号化牌譜キャッシュ: [`sql/replay_cache.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/replay_cache.sql)
  - 日別利用統計: [`sql/daily_usage.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/daily_usage.sql)（既存DBに取得制限の分離集計カラムを追加する場合は [`sql/add_usage_limits.sql`](PAIPU_SELECT_Mobile_Web_FullStack_v2/sql/add_usage_limits.sql) を適用）

運営者ダッシュボード（`/?setup=1`）では、韓国時間（KST）基準で当日・選択期間・累計の日別ユニークブラウザー数、入力元別の入力数・成功数・取得制限数、直近7／30／90／365日の推移グラフを確認できます。表示期間の切り替えによって記録の保存期間が制限されることはありません。**利用統計機能は牌譜の内容やIPアドレスを保存しません。**

---

## 検証範囲とセキュリティ境界

- 検証済み・未検証の境界や運用手順の詳細は [`AUTH_REVIEW.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/AUTH_REVIEW.md)、[`SECURITY_REVIEW.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/SECURITY_REVIEW.md)、[`DIRECT_RETRIEVAL_OPERATIONS.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/DIRECT_RETRIEVAL_OPERATIONS.md)、[`PAIPU_SELECT_Mobile_Web_FullStack_v2/README.md`](PAIPU_SELECT_Mobile_Web_FullStack_v2/README.md) を参照してください。
- `/api/health` は稼働中のソースコミット、バージョン、取得プロバイダー、待機列状態、および未認証のゲートウェイ疎通確認結果を返します。バージョン表示はアカウントログイン成功を示すものではありません。
- 個人ブラウザーのログインセッションは **無操作2時間** で失効します。
- 共有取得用アカウントの認証情報は設定された外部の暗号化セッションボルトに保存され、再起動後に復元されます。期限切れまたは無効化されたトークンにはメール認証による再登録が必要です。
- パスワード入力は求めません。NAGAの最終的な有料解析の提出は利用者の管理下で行われます。

---

## ライセンス

PAIPU SELECTのオリジナルソースコードおよびドキュメントは [MIT License](LICENSE) のもとで公開されています。プロジェクト名、ワードマーク、マスコット、ファビコン、連絡先アートワークはこの許諾の対象外です。

同梱されているサードパーティ素材はそれぞれのライセンスおよび表記を保持します。

- [Mahjong Replay Converter](PAIPU_SELECT_Mobile_Web_FullStack_v2/paipu_vendor/NOTICE.md) および [コンバーター用テストフィクスチャ](PAIPU_SELECT_Mobile_Web_FullStack_v2/tests/LICENSE-converter-fixture) にはそれぞれMITライセンス表記が含まれます。
- 同梱の `convlog` JavaScript および WebAssembly は [Apache 2.0](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/convlog-LICENSE.txt) ライセンスです。
- 同梱フォントは [NanumSquareRound](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/NanumSquareRound-LICENSE.txt)、[Nunito](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/Nunito-OFL.txt)、[Zen Maru Gothic](PAIPU_SELECT_Mobile_Web_FullStack_v2/public/assets/ZenMaruGothic-OFL.txt) の各ライセンスに従います。
