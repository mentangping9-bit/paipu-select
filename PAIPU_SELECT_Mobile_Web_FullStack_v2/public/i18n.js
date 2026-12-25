/* Text-only UI localization; replay JSON, tokens and account region are never changed. */
(() => {
'use strict';
const messages = {
  "작혼 조회 제한": {"en":"Mahjong Soul limits","ja":"雀魂の取得制限"},
  "조회 제한": {"en":"Limited","ja":"取得制限"},
  "누적 조회 제한": {"en":"Total limited","ja":"取得制限の累計"},
  "조회 제한 {n}건": {"en":"Limited {n}","ja":"取得制限 {n}件"},
  "조회 제한은 입력 수에만 포함하고 실패 건수와 성공률 계산에서 제외합니다. 분리 집계 이전의 기록은 그대로 표시합니다.": {"en":"Limited requests count as submissions and are excluded from failures and success rates. Earlier records are unchanged.","ja":"取得制限は入力数に含め、失敗数と成功率の計算から除外します。分別集計前の記録はそのまま表示します。"},
  "접수 순서대로 자동으로 불러옵니다. 이 화면에서 기다려 주세요.": {"en":"Replays load automatically in order. Please keep this page open.","ja":"受付順に自動で読み込みます。この画面のままお待ちください。"},
  "예상 대기 시간 약 {n}초": {"en":"Estimated wait about {n} seconds","ja":"待ち時間の目安は約{n}秒です。"},
  "운영자 업데이트 소식": {"en":"Update notes","ja":"更新のお知らせ"},
  "천외천 지원": {"en":"Tenkaiten","ja":"天上の戦対応"},
  "천외천 탁 패보 변환 지원 및 조회 대기열 복구": {"en":"Tenkaiten replay support and lookup queue restored","ja":"「天上の戦」の牌譜変換に対応・待機列を復旧"},
  "작혼 천외천 4인·3인 동풍전과 반장전 패보 변환을 지원합니다. 앞으로 새 대국 모드가 추가되어도 변환이 멈추지 않도록 보완했고, 요청이 몰릴 때 순서대로 처리되는 조회 대기열을 복구했습니다.": {"en":"Added support for 4-player and 3-player East/South replays from Mahjong Soul’s Tenkaiten room, fallback handling for future room modes, and the lookup queue so busy requests process in order.","ja":"雀魂「天上の戦」の四麻・三麻（東風戦・半荘戦）の牌譜変換に対応しました。今後新しい対局モードが追加されても変換が止まらないよう改善し、混雑時に受付順で処理する待機列も復旧しました。"},
  "3인마작 지원": {"en":"3-player","ja":"三麻対応"},
  "3인마작 패보 및 전체 JSON · Epsilon-Prism JSONL 저장 지원": {"en":"3-player replays, full-match JSON and Epsilon-Prism JSONL export","ja":"三人麻雀の牌譜・全局JSON・Epsilon-Prism用JSONL保存に対応"},
  "작혼 3인마작 패보 불러오기와 3인·4인 전체 패보 JSON 저장, 3인마작 Epsilon-Prism용 JSONL 변환 기능을 추가했습니다.": {"en":"Added 3-player Mahjong Soul replay loading, full-match JSON downloads for 3-player and 4-player games, and 3-player Epsilon-Prism JSONL export.","ja":"雀魂の三人麻雀の牌譜読み込み、三麻・四麻の全局JSON保存、三人麻雀のEpsilon-Prism用JSONL変換機能を追加しました。"},
  "전체 패보": {"en":"Full replay","ja":"全局の牌譜"},
  "4인마작 국별 제출 링크": {"en":"Four-player hand links","ja":"四人麻雀の局別リンク"},
  "3인·4인마작 JSON 저장": {"en":"3P and 4P JSON","ja":"三麻・四麻のJSON保存"},
  "3인·4인마작 JSONL 저장": {"en":"3P and 4P JSONL","ja":"三麻・四麻のJSONL保存"},
  "3인마작 패보": {"en":"Three-player replay","ja":"三人麻雀の牌譜"},
  "전체 패보 JSON 저장 ↓": {"en":"Download full replay as JSON ↓","ja":"全局の牌譜をJSONで保存 ↓"},
  "Epsilon-Prism에서 3인마작 모델로 JSONL 파일을 열어 주세요. NAGA 제출용 링크는 4인마작에서만 만들 수 있습니다.": {"en":"Open the JSONL file with the three-player model in Epsilon-Prism. NAGA links are available for four-player games only.","ja":"JSONLファイルはEpsilon-Prismの三人麻雀用モデルで開いてください。NAGA用のリンクは四人麻雀のみ作成できます。"},
  "3인마작 패보의 진행 순서나 점수를 확인할 수 없습니다.": {"en":"Could not verify the turn order or scores in this three-player replay.","ja":"三人麻雀の手順または点数を確認できません。"},
  "3인마작 패보의 좌석이나 국별 기록을 확인할 수 없습니다.": {"en":"The three-player replay has invalid seat or hand data.","ja":"三人麻雀の座席情報または各局の記録を確認できません。"},
  "작혼에서 요청한 패보와 다른 패보를 반환했습니다.": {"en":"Mahjong Soul returned a different replay.","ja":"雀魂から指定された牌譜とは異なる牌譜が返されました。"},
  "작혼 패보의 대국 인원이나 좌석 정보를 확인할 수 없습니다.": {"en":"Unable to verify the player count or seats in this Mahjong Soul replay.","ja":"雀魂の牌譜の人数または座席情報を確認できません。"},
  "통계 보기": {"en":"Statistics view","ja":"統計の切り替え"},
  "작혼 직접 조회": {"en":"Direct lookups","ja":"雀魂の直接取得"},
  "방문·입력 경로": {"en":"Visits & sources","ja":"訪問・入力元"},
  "사이트 이용 통계": {"en":"Site usage","ja":"サイトの利用状況"},
  "이전 조회 방식과 캐시 사용분을 포함해 사이트에 입력한 패보를 출처별로 집계합니다.": {"en":"Counts replay submissions by source, including the previous lookup method and cached results.","ja":"以前の取得方法やキャッシュの利用分も含め、サイトに入力された牌譜を入力元別に集計します。"},
  "방문 수는 한국 시간 기준으로 브라우저당 하루 한 번 집계합니다.": {"en":"Each browser counts once per day in Korea time (KST).","ja":"訪問数は韓国時間でブラウザごとに1日1回集計します。"},
  "작혼 계정 조회 현황": {"en":"Mahjong Soul account lookups","ja":"雀魂アカウントの取得状況"},
  "오늘 성공률": {"en":"Today's success rate","ja":"今日の成功率"},
  "처리 완료 기준": {"en":"Completed lookups","ja":"処理完了分のみ"},
  "일별 직접 조회": {"en":"Daily direct lookups","ja":"日別の直接取得"},
  "최근 180일": {"en":"Last 180 days","ja":"過去180日"},
  "시도 {a} · 성공 {s} · 실패 {f}": {"en":"Attempts {a} · Successes {s} · Failures {f}","ja":"試行 {a}・成功 {s}・失敗 {f}"},
  "입력 {a} · 성공률 {rate}": {"en":"Submissions {a} · {rate} success","ja":"入力 {a}・成功率 {rate}"},
  "이용 통계를 불러오지 못했습니다.": {"en":"Couldn't load usage statistics.","ja":"利用統計を取得できませんでした。"},
  "KST 기준": {"en":"KST","ja":"韓国時間（KST）"},
  "오늘 방문": {"en":"Visits today","ja":"今日の訪問"},
  "선택 기간 합산 방문": {"en":"Period visit total","ja":"選択期間の合算訪問"},
  "누적 합산 방문": {"en":"All-time visit total","ja":"累計合算訪問"},
  "누적 패보 성공": {"en":"All-time loaded replays","ja":"累計の読み込み成功"},
  "성공률": {"en":"Success rate","ja":"成功率"},
  "비중": {"en":"Share","ja":"割合"},
  "직접 조회": {"en":"Direct lookup","ja":"直接取得"},
  "오늘 직접 조회": {"en":"Direct lookups today","ja":"今日の直接取得"},
  "누적 직접 조회": {"en":"All-time direct lookups","ja":"累計の直接取得"},
  "마지막 직접 조회": {"en":"Last direct lookup","ja":"最終直接取得"},
  "휴식·대기": {"en":"Resting / paced","ja":"休止・待機"},
  "운영 도구": {"en":"Operator tools","ja":"運営ツール"},
  "지역": {"en":"Region","ja":"地域"},
  "조건에 맞는 계정이 없습니다.": {"en":"No accounts match this filter.","ja":"条件に一致するアカウントがありません。"},
  "패보 입력 {a} · 성공 {s} ({rate})": {"en":"Attempts {a} · loaded {s} ({rate})","ja":"入力 {a}・成功 {s}（{rate}）"},
  "WS 활성 {active} · 재사용 {reused}": {"en":"WS active {active} · reused {reused}","ja":"WS稼働 {active}・再利用 {reused}"},
  "DB 캐시": {"en":"DB cache","ja":"DBキャッシュ"},
  "메모리 캐시": {"en":"Memory cache","ja":"メモリキャッシュ"},
  "최근 갱신 {time} KST": {"en":"Updated {time} KST","ja":"最終更新 {time} KST"},
  "성공률 {rate}": {"en":"{rate} success","ja":"成功率 {rate}"},
  "상세 보기": {"en":"Breakdown","ja":"内訳を表示"},
  "전체 누적 합산": {"en":"All-time total","ja":"全期間の累計合算"},
  "선택 기간 합산": {"en":"Selected range total","ja":"選択期間の合算"},
  "일별 순 방문 합산": {"en":"Summed daily browsers","ja":"日別ユニーク訪問の合算"},
  "패보 입력 {a} · 성공 {s}": {"en":"Attempts {a} · loaded {s}","ja":"入力 {a}・成功 {s}"},
  "{n}일 합산 · 입력 {a} · 성공 {s}": {"en":"{n}d total · attempts {a} · loaded {s}","ja":"{n}日合算・入力 {a}・成功 {s}"},
  "{day}부터 {n}일 합산": {"en":"{n}d total since {day}","ja":"{day}から{n}日合算"},
  "기록 없음": {"en":"No records","ja":"記録なし"},
  "합계": {"en":"Total","ja":"合計"},
  "순 방문 브라우저": {"en":"Unique browsers","ja":"ユニークブラウザー数"},
  "패보 출처": {"en":"Replay source","ja":"牌譜の種類"},
  "입력 시도": {"en":"Attempts","ja":"入力件数"},
  "불러오기 성공": {"en":"Loaded","ja":"読み込み成功"},
  "작혼": {"en":"Mahjong Soul","ja":"雀魂"},
  "고쿠잔": {"en":"Gokujan","ja":"極雀"},
  "천봉 링크": {"en":"Tenhou link","ja":"天鳳リンク"},
  "패보 JSON": {"en":"Replay JSON","ja":"牌譜JSON"},
  "모탈": {"en":"Mortal","ja":"Mortal"},
  "Epsilon-Prism용 전체 JSONL 저장": {"en":"Save full JSONL for Epsilon-Prism","ja":"Epsilon-Prism用の全局JSONLを保存"},
  "JSONL 변환 중…": {"en":"Converting JSONL…","ja":"JSONLに変換中…"},
  "JSONL 변환에 실패했습니다.": {"en":"Couldn't convert the replay to JSONL.","ja":"JSONLに変換できませんでした。"},
  "JSONL 변환기를 불러오지 못했습니다.": {"en":"Couldn't load the JSONL converter.","ja":"JSONL変換機を読み込めませんでした。"},
  "JSONL로 변환할 패보가 너무 큽니다.": {"en":"This replay is too large to convert to JSONL.","ja":"牌譜が大きすぎてJSONLに変換できません。"},
  "한 대국의 패보를 불러와 주세요.": {"en":"Load the replay of a single match.","ja":"1対局分の牌譜を読み込んでください。"},
  "화료 기록이 빠진 국은 JSONL로 변환할 수 없습니다.": {"en":"A round is missing its win details and cannot be converted to JSONL.","ja":"和了記録が欠けている局をJSONLに変換できません。"},
  "닫기": {"en":"Close","ja":"閉じる"},
  "비밀번호를 입력하고 입장해 주세요.": {"en":"Enter the password to continue.","ja":"パスワードを入力して入場してください。"},
  "작혼 패보 불러오기 안내": {"en":"Importing Mahjong Soul replays","ja":"雀魂の牌譜を読み込むには"},
  "작혼 패보 직접 조회가 정상적으로 복구되었어요.": {"en":"Direct Mahjong Soul replay lookup is back to normal.","ja":"雀魂の牌譜の直接取得が正常に復旧しました。"},
  "작혼 공유 링크": {"en":"Mahjong Soul share links","ja":"雀魂の共有リンク"},
  "만 그대로 붙여넣어도": {"en":" can now be pasted directly to","ja":"をそのまま貼り付けるだけで、"},
  "바로 변환": {"en":"convert replays","ja":"すぐに変換"},
  "하실 수 있습니다": {"en":" right away","ja":"できます"},
  "그동안 기다려 주셔서 감사합니다. 공유 문구 전체를 붙여넣어도 바로 불러옵니다.": {"en":"Thank you for waiting. You can also paste the full share text directly.","ja":"お待ちいただきありがとうございました。共有テキストをそのまま貼り付けても読み込めます。"},
  "고쿠잔 또는 Miai의 결과 링크를 붙여넣어 주세요.": {"en":"Paste a completed Gokujan or Miai result link.","ja":"極雀またはMiaiの結果リンクを貼り付けてください。"},
  "변환 형식": {"en":"Output formats","ja":"出力形式"},
  "선택한 국의 제출용 URL": {"en":"Submission URLs for selected rounds","ja":"選んだ局の提出用URL"},
  "전체 대국 JSONL 저장": {"en":"Download the full replay as JSONL","ja":"対局全体をJSONLで保存"},
  "패보 붙여넣기": {"en":"Paste a replay","ja":"牌譜を貼り付ける"},
  "패보 불러오기": {"en":"Load a replay","ja":"牌譜を読み込む"},
  "패보 링크 또는 JSON": {"en":"Replay link or JSON","ja":"牌譜リンクまたはJSON"},
  "작혼·Miai·고쿠잔 링크 또는 JSON": {"en":"Mahjong Soul, Miai or Gokujan link, or JSON","ja":"雀魂・Miai・極雀のリンクまたはJSON"},
  "작혼 공유 링크, Miai·고쿠잔 결과 링크, 천봉 편집기 링크나 패보 JSON을 붙여넣으세요.": {"en":"Paste a Mahjong Soul share link, a Miai or Gokujan result link, a Tenhou editor link, or replay JSON.","ja":"雀魂の共有リンク、Miai・極雀の結果リンク、天鳳エディタのリンク、または牌譜JSONを貼り付けてください。"},
  "지원하는 패보 링크나 JSON을 붙여넣어 주세요.": {"en":"Paste a supported replay link or JSON.","ja":"対応する牌譜リンクまたはJSONを貼り付けてください。"},
  "새 작혼 패보는 {time} 후 다시 불러올 수 있습니다.": {"en":"Try loading a new Mahjong Soul replay in {time}.","ja":"新しい雀魂の牌譜は{time}後に読み込めます。"},
  "패보를 가져오는 중…": {"en":"Loading replay…","ja":"牌譜を読み込み中…"},
  "공유 결과를 불러오지 못했습니다.": {"en":"Couldn't load the shared result.","ja":"共有された結果を読み込めませんでした。"},
  "고쿠잔 패보": {"en":"Gokujan replay","ja":"極雀の牌譜"},
  "Miai 패보": {"en":"Miai replay","ja":"Miaiの牌譜"},
  "천봉 패보": {"en":"Tenhou replay","ja":"天鳳の牌譜"},
  "이 브라우저에 패보 저장": {"en":"Save replay in this browser","ja":"このブラウザーに牌譜を保存"},
  "저장했습니다. 같은 브라우저에서 원본 주소로 다시 열 수 있습니다.": {"en":"Saved. Paste the original link in this browser to reopen it.","ja":"保存しました。このブラウザーで元のリンクを貼り付けると再度開けます。"},
  "이 브라우저에서 패보를 저장할 수 없습니다.": {"en":"This browser could not save the replay.","ja":"このブラウザーでは牌譜を保存できません。"},
  "원본이 열리면 💾 버튼으로 전체 패보를 저장할 수 있습니다. 원본에도 ‘Not Found’가 뜨면 해당 주소에는 패보가 없습니다.": {"en":"If the original opens, use its 💾 button to save the whole game. If it says “Not Found”, there is no report at that address.","ja":"元の結果が開けたら、💾ボタンで全局をまとめて保存できます。「Not Found」と表示される場合、そのURLに牌譜はありません。"},
  "모탈 원본 열기": {"en":"Open original report","ja":"Mortalの元の結果を開く"},
  "저장한 패보 열기": {"en":"Open saved replay","ja":"保存した牌譜を開く"},
  "모탈 Classic 패보 변환": {"en": "Convert a Mortal Classic replay", "ja": "Mortal Classicの牌譜変換"},
  "모탈 Classic 패보": {"en": "Mortal Classic replay", "ja": "Mortal Classicの牌譜"},
  "모탈 Classic 링크 또는 국별 JSON": {"en": "Mortal Classic link or hand JSON", "ja": "Mortal Classicのリンク・局ごとのJSON"},
  "Classic 결과 주소나 국별 JSON을 붙여넣으세요. 읽어 온 국의 NAGA 제출용 URL을 바로 만듭니다.": {"en": "Paste a Classic report link or the JSON for one or more hands. NAGA submission URLs appear as soon as the hands load.", "ja": "Classicの結果URLか局ごとのJSONを貼り付けてください。読み込みが終わるとNAGA提出用URLが表示されます。"},
  "Classic 결과에서 국별 패보 JSON을 찾지 못했습니다.": {"en": "No hand JSON was found in this Classic report.", "ja": "このClassic結果には局ごとの牌譜JSONが見つかりません。"},
  "국별 패보 JSON이 잘렸거나 형식이 올바르지 않습니다.": {"en": "The hand JSON is incomplete or invalid.", "ja": "局ごとの牌譜JSONが途中で切れているか、形式が正しくありません。"},
  "이 Classic 주소의 HTML을 브라우저에서 읽을 수 없습니다. Classic의 국별 JSON을 이 칸에 붙여넣거나 저장한 결과 HTML을 열어 주세요.": {"en": "The browser could not read this Classic report URL. Paste the hand JSON from Classic here or open the saved HTML file.", "ja": "このブラウザーからClassicの結果URLを読み込めません。Classicの局ごとのJSONをこの欄に貼り付けるか、保存したHTMLを開いてください。"},
  "작혼 공유 링크 조회는 현재 중단됐습니다.": {"en": "Mahjong Soul share-link lookup is currently paused.", "ja": "雀魂の共有リンクからの取得は現在停止しています。"},
  "저장한 패보 파일 열기": {"en": "Open a saved replay", "ja": "保存した牌譜を開く"},
  "패보 파일 선택": {"en": "Choose a replay file", "ja": "牌譜ファイルを選択"},
  "패보 파일": {"en": "Replay file", "ja": "牌譜ファイル"},
  "저장한 Classic 결과 HTML이나 패보 JSON을 열 수 있습니다. 파일은 이 브라우저 안에서 읽습니다.": {"en": "Open a saved Classic HTML report or replay JSON. Files stay in your browser.", "ja": "保存したClassicのHTMLや牌譜JSONを開けます。ファイルはブラウザー内で読み込みます。"},
  "모탈 결과 링크의 자동 조회도 중단됐습니다. 패보가 담긴 천봉 URL은 바로 열 수 있습니다.": {"en": "Mortal result links are also unavailable. Tenhou links containing replay data still open here.", "ja": "Mortalの結果リンクの自動取得も停止中です。牌譜データを含む天鳳URLはそのまま開けます。"},
  "패보 링크 붙여넣기": {"en": "Paste a replay link", "ja": "牌譜リンクを貼り付け"},
  "파일에서 열기": {"en": "Open a file", "ja": "ファイルから開く"},
  "마작 AI 콤보에서 천봉 URL 복사하는 법": {"en": "How to copy Tenhou URLs in Mahjong AI Combo", "ja": "Mahjong AI Comboで天鳳URLをコピーする方法"},
  "현재 PAIPU에서 모탈 결과 링크를 직접 조회할 수 없습니다.": {"en": "PAIPU cannot currently fetch Mortal result links.", "ja": "現在、PAIPUではMortalの結果リンクを直接取得できません。"},
  "천봉 URL 한 개 또는 여러 개를 붙여넣으면 국 목록이 열립니다.": {"en": "Paste one or more Tenhou URLs to open the hand list.", "ja": "天鳳URLを1つ、またはまとめて貼り付けると局一覧が開きます。"},
  "링크 목록이 너무 큽니다. 파일에서 열어 주세요.": {"en": "This link list is too large. Open it as a file.", "ja": "リンク一覧が大きすぎます。ファイルから開いてください。"},
  "모탈 분석 결과 링크": {"en":"Mortal result link","ja":"Mortalの解析結果リンク"},
  "분석을 마친 모탈 결과 링크를 붙여넣으세요.": {"en":"Paste a completed Mortal result link.","ja":"解析済みのMortalの結果リンクを貼り付けてください。"},
  "천봉 URL 또는 JSON 열기": {"en":"Open Tenhou URLs or JSON","ja":"天鳳URL・JSONを開く"},
  "모탈 분석 결과 링크를 붙여넣어 주세요.": {"en":"Paste a Mortal analysis result link.","ja":"Mortalの解析結果リンクを貼り付けてください。"},
  "모탈 결과 링크를 붙여넣으면 자동으로 국 목록을 불러옵니다. 천봉 URL 목록과 원본 JSON도 넣을 수 있습니다.": {"en":"Paste a Mortal result link to open the hand list. Tenhou URLs and the original JSON are also supported.","ja":"Mortalの結果リンクを貼り付けると局一覧を読み込みます。天鳳URL一覧と元のJSONにも対応しています。"},
  "모탈이 PAIPU 서버의 자동 조회를 허용하지 않았습니다.": {"en":"Mortal did not allow this automated request from PAIPU.","ja":"MortalがPAIPUサーバーからの自動取得を許可しませんでした。"},
  "모탈이 PAIPU 서버의 접근을 거절했습니다.": {"en":"Mortal denied access from the PAIPU server.","ja":"MortalがPAIPUサーバーからのアクセスを拒否しました。"},
  "모탈의 요청 한도에 도달했습니다.": {"en":"Mortal’s request limit has been reached.","ja":"Mortalのリクエスト上限に達しました。"},
  "모탈 서버에서 결과를 받지 못했습니다.": {"en":"The Mortal server did not return a report.","ja":"Mortalサーバーから結果を取得できませんでした。"},
  "모탈 서버의 압축 형식을 읽지 못했습니다.": {"en":"The Mortal response used an unsupported encoding.","ja":"Mortalサーバーの圧縮形式に対応していません。"},
  "모탈 서버의 응답 시간이 초과되었습니다.": {"en":"Mortal did not respond in time.","ja":"Mortalサーバーの応答がタイムアウトしました。"},
  "PAIPU 서버가 모탈에 연결하지 못했습니다.": {"en":"PAIPU could not connect to Mortal.","ja":"PAIPUからMortalに接続できませんでした。"},
  "다른 모탈 패보를 불러오고 있습니다.": {"en":"Another Mortal report is being loaded.","ja":"ほかのMortal牌譜を取得しています。"},
  "작혼 링크 조회가 잠시 중단되었습니다": {"en":"Mahjong Soul link lookup is paused","ja":"雀魂リンクからの取得を一時停止しています"},
  "모탈 결과 링크와 JSON 파일로는 계속 변환할 수 있습니다.": {"en":"You can still convert Mortal result links and JSON files.","ja":"Mortalの解析結果リンクやJSONファイルからは引き続き変換できます。"},
  "모탈 결과 또는 JSON으로 변환": {"en":"Convert a Mortal result or JSON file","ja":"Mortalの結果・JSONから変換"},
  "모탈 결과": {"en":"Mortal result","ja":"Mortalの結果"},
  "모탈 결과 불러오기": {"en":"Import a Mortal result","ja":"Mortalの結果を読み込む"},
  "패보 파일 불러오기": {"en":"Import a replay file","ja":"牌譜ファイルを読み込む"},
  "모탈 결과 링크 또는 천봉 URL 목록": {"en":"Mortal result link or Tenhou URLs","ja":"Mortalの結果リンク・天鳳URL一覧"},
  "KillerDucky (beta) 결과 링크, 콤보에서 복사한 천봉 URL 목록, 원본 모탈 JSON을 넣을 수 있습니다.": {"en":"Paste a KillerDucky (beta) result link, Tenhou URLs copied from Mahjong AI Combo, or the original Mortal JSON.","ja":"KillerDucky (beta)の結果リンク、麻雀AIコンボ解析でコピーした天鳳URL一覧、またはMortalの元のJSONを貼り付けてください。"},
  "천봉 형식 패보와 모탈 결과 JSON을 불러올 수 있습니다. 파일은 브라우저에서 처리합니다.": {"en":"Import Tenhou-format replays or Mortal result JSON. Files are processed in your browser.","ja":"天鳳形式の牌譜とMortalの結果JSONに対応しています。ファイルはブラウザ内で処理されます。"},
  "모탈 분석 패보": {"en":"Replay from Mortal","ja":"Mortalの解析牌譜"},
  "모탈 결과를 가져오는 중…": {"en":"Loading the Mortal result…","ja":"Mortalの結果を読み込み中…"},
  "이 브라우저에서 결과를 직접 읽지 못했습니다.": {"en":"This browser could not read the result directly.","ja":"このブラウザからは結果を直接読み込めませんでした。"},
  "모탈 결과를 열고 ‘PAIPU로 가져오기’ 북마크를 실행하거나, 원본 JSON을 복사해 위 입력칸에 붙여넣으세요.": {"en":"Open Mortal and run the “Import into PAIPU” bookmark, or paste the original JSON into the field above.","ja":"Mortalの結果を開いて「PAIPUに取り込む」ブックマークを実行するか、元のJSONをコピーして上の欄に貼り付けてください。"},
  "모탈 결과 화면 열기": {"en":"Open Mortal result","ja":"Mortalの結果を開く"},
  "원본 JSON 열기": {"en":"Open original JSON","ja":"元のJSONを開く"},
  "모탈 화면에서 한 번에 가져오기 · 최초 설정": {"en":"Import from the Mortal tab · one-time setup","ja":"Mortalの画面から取り込む・初回設定"},
  "PC에서는 아래 ‘PAIPU로 가져오기’를 북마크 바에 끌어다 놓으세요. 스마트폰에서는 이 페이지를 북마크에 추가한 뒤, 저장한 북마크의 이름과 주소를 편집하세요. 이름은 ‘PAIPU로 가져오기’, 주소는 아래 버튼으로 복사한 값을 쓰세요.": {"en":"On a computer, drag “Import into PAIPU” to the bookmarks bar. On a phone, bookmark this page and edit the saved bookmark. Name it “Import into PAIPU” and use the address copied below.","ja":"PCでは「PAIPUに取り込む」をブックマークバーにドラッグしてください。スマホではこのページをブックマークし、名前を「PAIPUに取り込む」に、アドレスを下のボタンでコピーした値に変更してください。"},
  "모탈 결과 화면을 열고 저장한 북마크를 실행하면 국 선택 화면이 열립니다.": {"en":"Open a Mortal result and run the bookmark to open the hand picker.","ja":"Mortalの結果画面で保存したブックマークを実行すると、局を選ぶ画面が開きます。"},
  "PAIPU로 가져오기": {"en":"Import into PAIPU","ja":"PAIPUに取り込む"},
  "북마크 주소 복사": {"en":"Copy bookmark address","ja":"ブックマークのアドレスをコピー"},
  "북마크 주소": {"en":"Bookmark address","ja":"ブックマークのアドレス"},
  "북마크 주소를 복사했습니다.": {"en":"Bookmark address copied.","ja":"ブックマークのアドレスをコピーしました。"},
  "북마크 바에 끌어다 놓거나 주소를 복사하세요.": {"en":"Drag the link to the bookmarks bar or copy its address.","ja":"ブックマークバーにドラッグするか、アドレスをコピーしてください。"},
  "모탈의 KillerDucky (beta) 결과 화면에서 이 북마크를 실행하세요.": {"en":"Run this bookmark on a KillerDucky (beta) result in Mortal.","ja":"MortalのKillerDucky (beta)の結果画面でこのブックマークを実行してください。"},
  "모탈 결과를 가져오지 못했습니다. 원본 JSON을 이용해 주세요.": {"en":"Could not import the Mortal result. Open the original JSON to continue.","ja":"Mortalの結果を取り込めませんでした。元のJSONから読み込んでください。"},
  "모탈의 KillerDucky (beta) 분석 결과 링크를 붙여넣어 주세요.": {"en":"Paste a Mortal KillerDucky (beta) result link.","ja":"MortalのKillerDucky (beta)の解析結果リンクを貼り付けてください。"},
  "모탈 결과가 만료되었거나 찾을 수 없습니다.": {"en":"The Mortal result was not found or has expired.","ja":"Mortalの結果が見つからないか、期限切れです。"},
  "모탈 결과에 변환할 수 있는 4인 패보가 없습니다.": {"en":"This Mortal result does not contain a supported four-player replay.","ja":"このMortalの結果には変換可能な四人麻雀の牌譜がありません。"},
  "모탈 결과 파일이 너무 큽니다.": {"en":"The Mortal result file is too large.","ja":"Mortalの結果ファイルのサイズが大きすぎます。"},
  "모탈 결과를 불러오지 못했습니다.": {"en":"Could not load the Mortal result.","ja":"Mortalの結果を読み込めませんでした。"},
  "서비스를 잠시 중단했습니다": {"ko": "서비스를 잠시 중단했습니다", "en": "Service temporarily unavailable", "ja": "サービスを一時停止しています"},
  "치명적인 오류가 발생해 현재 PAIPU SELECT를 이용할 수 없습니다. 복구 작업을 진행하고 있습니다.": {"ko": "치명적인 오류가 발생해 현재 PAIPU SELECT를 이용할 수 없습니다. 복구 작업을 진행하고 있습니다.", "en": "PAIPU SELECT is unavailable due to a critical error. We are working to restore the service.", "ja": "重大なエラーが発生したため、現在PAIPU SELECTをご利用いただけません。復旧作業を進めています。"},
  "이용에 불편을 드려 죄송합니다.": {"ko": "이용에 불편을 드려 죄송합니다.", "en": "Sorry for the inconvenience.", "ja": "ご不便をおかけして申し訳ありません。"},
  "불러오는 중…": {"ko": "불러오는 중…", "en": "Loading…", "ja": "読み込み中…"},
  "운영자 대시보드": {"ko": "운영자 대시보드", "en": "Operator dashboard", "ja": "運営者ダッシュボード"},
  "조회·새로고침": {"ko": "조회·새로고침", "en": "Load / refresh", "ja": "表示・更新"},
  "오늘 조회": {"ko": "오늘 조회", "en": "Attempts today", "ja": "今日の取得"},
  "누적 조회": {"ko": "누적 조회", "en": "All-time attempts", "ja": "累計取得"},
  "집계 시작 이후": {"ko": "집계 시작 이후", "en": "Since tracking began", "ja": "集計開始以降"},
  "사용 가능 계정": {"ko": "사용 가능 계정", "en": "Available accounts", "ja": "利用可能アカウント"},
  "마지막 조회": {"ko": "마지막 조회", "en": "Last attempt", "ja": "最終取得"},
  "한국시간": {"ko": "한국시간", "en": "Korea time", "ja": "韓国時間"},
  "한국시간 · 조회 시도 기준": {"ko": "한국시간 · 조회 시도 기준", "en": "Korea time · retrieval attempts", "ja": "韓国時間・取得試行数"},
  "조회 기간": {"ko": "조회 기간", "en": "Date range", "ja": "表示期間"},
  "최근 7일": {"ko": "최근 7일", "en": "Last 7 days", "ja": "直近7日"},
  "최근 30일": {"ko": "최근 30일", "en": "Last 30 days", "ja": "直近30日"},
  "최근 90일": {"en":"Last 90 days","ja":"直近90日"},
  "최근 365일": {"en":"Last 365 days","ja":"直近365日"},
  "일별 방문·패보 추이": {"en":"Daily visits and replays","ja":"日別の訪問・牌譜の推移"},
  "날짜별 상세": {"en":"Daily breakdown","ja":"日別の内訳"},
  "그래프에서 날짜를 누르면 출처별 건수가 표시됩니다.": {"en":"Select a day on the chart to see counts by source.","ja":"グラフの日付を選ぶと、種類別の件数が表示されます。"},
  "날짜별 수치 보기": {"ko": "날짜별 수치 보기", "en": "Show daily figures", "ja": "日別の数値を表示"},
  "계정 현황": {"ko": "계정 현황", "en": "Account overview", "ja": "アカウント状況"},
  "계정 필터": {"ko": "계정 필터", "en": "Account filter", "ja": "アカウント絞り込み"},
  "전체 계정": {"ko": "전체 계정", "en": "All accounts", "ja": "すべて"},
  "확인 필요": {"ko": "확인 필요", "en": "Needs attention", "ja": "要確認"},
  "확인이 필요한 계정이 없습니다.": {"ko": "확인이 필요한 계정이 없습니다.", "en": "No accounts need attention.", "ja": "確認が必要なアカウントはありません。"},
  "집계 기준": {"ko": "집계 기준", "en": "Counting rules", "ja": "集計基準"},
  "계정 관리 및 상세 설정": {"ko": "계정 관리 및 상세 설정", "en": "Account management and settings", "ja": "アカウント管理・詳細設定"},
  "계정 인증 및 상세 설정": {"en":"Email verification and settings","ja":"メール認証・詳細設定"},
  "서비스 상태": {"en":"Service status","ja":"サービス状態"},
  "점검 모드": {"en":"Maintenance","ja":"メンテナンス中"},
  "운영 모드": {"en":"Open","ja":"運用中"},
  "운영 모드로 전환": {"en":"Resume service","ja":"運用を再開"},
  "점검 모드로 전환": {"en":"Pause for maintenance","ja":"メンテナンスに切替"},
  "방문자에게 점검 안내를 표시하고 패보 조회를 받지 않습니다.": {"en":"Visitors see a maintenance notice. Replay requests are paused.","ja":"利用者にはメンテナンスのお知らせを表示し、牌譜取得を停止します。"},
  "패보 조회를 받고 있습니다. 작혼 연결 상태는 계정 현황에서 확인할 수 있습니다.": {"en":"Replay requests are open. Check the account list for Mahjong Soul connection status.","ja":"牌譜リクエストを受け付けています。雀魂との接続状況はアカウント一覧をご覧ください。"},
  "점검 모드로 바꿨어요.": {"en":"Maintenance mode is on.","ja":"メンテナンスに切り替えました。"},
  "운영 모드로 바꿨어요.": {"en":"Service is open.","ja":"運用を再開しました。"},
  "{n} / {capacity}개 등록": {"en":"{n} of {capacity} slots in use","ja":"登録済み {n} / {capacity}"},
  "계정 추가": {"en":"Add account","ja":"アカウント追加"},
  "계정 삭제": {"en":"Remove account","ja":"アカウント削除"},
  "지역 선택": {"en":"Select region","ja":"地域を選択"},
  "한국 (KR)": {"en":"Korea (KR)","ja":"韓国 (KR)"},
  "일본 (JP)": {"en":"Japan (JP)","ja":"日本 (JP)"},
  "등록": {"en":"Add","ja":"登録"},
  "등록한 뒤 계정을 선택해 이메일 인증을 진행하세요.": {"en":"Select the new account to complete email verification.","ja":"登録後、そのアカウントを選択してメール認証してください。"},
  "등록된 조회 계정이 없습니다.": {"en":"No replay accounts are registered.","ja":"登録済みの取得用アカウントはありません。"},
  "{email} 계정을 삭제할까요? 저장된 로그인이 삭제됩니다.": {"en":"Remove {email}? Its saved login will be deleted.","ja":"{email} を削除しますか？保存済みのログインも削除されます。"},
  "계정을 등록했습니다.": {"en":"Account added.","ja":"アカウントを登録しました。"},
  "계정을 삭제했습니다.": {"en":"Account removed.","ja":"アカウントを削除しました。"},
  "이미 등록된 이메일입니다.": {"en":"That email address is already registered.","ja":"そのメールアドレスは登録済みです。"},
  "조회 계정 슬롯이 가득 찼습니다.": {"en":"All replay account slots are in use.","ja":"取得用アカウントの登録枠がいっぱいです。"},
  "계정 목록이 변경되었습니다. 새로고침 후 다시 선택해 주세요.": {"en":"The account list changed. Refresh and select the account again.","ja":"アカウント一覧が変わりました。更新して選び直してください。"},
  "조회 계정이 삭제되거나 변경되었습니다. 계정 목록을 새로고침해 주세요.": {"en":"This account was removed or changed. Refresh the account list.","ja":"アカウントが削除または変更されました。一覧を更新してください。"},
  "이 계정의 패보 조회가 진행 중입니다. 처리 후 다시 시도해 주세요.": {"en":"This account is retrieving a replay. Try again after it finishes.","ja":"このアカウントは牌譜取得中です。完了後に再度お試しください。"},
  "최근 삭제한 계정의 조회 보호 시간이 남아 있습니다.": {"en":"This removed account still has a retrieval hold.","ja":"削除したアカウントの取得休止期間がまだ残っています。"},
  "서버 상태를 확인하고 있습니다.": {"en":"Checking service status…","ja":"サービス状態を確認しています。"},
  "패보 조회 테스트": {"en":"Replay lookup test","ja":"牌譜取得テスト"},
  "점검 중에도 조회 계정 하나로 실제 작혼 패보를 가져와 변환합니다. 기존 조회 제한은 그대로 적용됩니다.": {"en":"Fetch and convert a live Mahjong Soul replay during maintenance. The usual lookup limits apply.","ja":"メンテナンス中も取得用アカウント1件で雀魂の牌譜を取得・変換します。通常の取得制限は適用されます。"},
  "실제 조회 테스트": {"en":"Test live lookup","ja":"実際に取得をテスト"},
  "작혼에 패보를 요청하는 중…": {"en":"Requesting the replay from Mahjong Soul…","ja":"雀魂から牌譜を取得しています…"},
  "실제 조회 성공: {n}국 변환": {"en":"Live lookup succeeded: {n} rounds converted","ja":"取得成功：{n}局を変換しました"},
  "조회 계정 {n} / {seconds}초": {"en":"Account {n} / {seconds} s","ja":"取得用アカウント{n}／{seconds}秒"},
  "조회 계정 {n}에서 실패했습니다.": {"en":"Lookup failed on account {n}.","ja":"取得用アカウント{n}で失敗しました。"},
  "조회가 시작되지 않았습니다.": {"en":"The lookup did not start.","ja":"取得を開始できませんでした。"},
  "조회 결과를 확인하지 못했습니다.": {"en":"Couldn't confirm the lookup result.","ja":"取得結果を確認できませんでした。"},
  "전체 조회가 일시 중단돼 테스트할 수 없습니다.": {"en":"The lookup test is unavailable while all retrievals are on hold.","ja":"全体の取得を一時停止しているため、テストできません。"},
  "{time} 후 다시 시도할 수 있습니다.": {"en":"Try again in {time}.","ja":"{time}後に再試行できます。"},
  "변환한 국 보기": {"en":"View converted rounds","ja":"変換した局を見る"},
  "테스트 패보": {"en":"Test replay","ja":"テスト牌譜"},
  "운영자 패보 테스트가 진행 중입니다.": {"en":"A replay test is already running.","ja":"牌譜取得テストは実行中です。"},
  "조회에 사용할 수 있는 계정이 없습니다.": {"en":"No replay account is available for this lookup.","ja":"取得に使用できるアカウントがありません。"},
  "조회 제한 설정": {"en":"Replay lookup limits","ja":"牌譜取得制限の設定"},
  "신규 조회 최소 간격 (초)": {"en":"Minimum lookup interval (sec)","ja":"新規取得の最小間隔（秒）"},
  "간격 저장": {"en":"Save interval","ja":"間隔を保存"},
  "기본 간격": {"en":"Use default","ja":"既定の間隔"},
  "수동 중단 시간 (초)": {"en":"Manual pause duration (sec)","ja":"手動停止時間（秒）"},
  "조회 중단": {"en":"Pause lookups","ja":"新規取得を停止"},
  "수동 중단 즉시 해제": {"en":"End manual pause now","ja":"手動停止を今すぐ解除"},
  "작혼의 조회 제한과 계정별 보호 대기는 그대로 적용됩니다.": {"en":"Mahjong Soul limits and account holds still apply.","ja":"雀魂の取得制限とアカウント別の保護待機は引き続き適用されます。"},
  "수동 중단 {n}초 남음": {"en":"Manual pause: {n}s left","ja":"手動停止：残り{n}秒"},
  "수동 중단 없음": {"en":"No manual pause","ja":"手動停止なし"},
  "작혼 보호 대기 {n}초 남음": {"en":"Mahjong Soul protection: {n}s left","ja":"雀魂の保護待機：残り{n}秒"},
  "조회 간격을 저장했습니다.": {"en":"Lookup interval saved.","ja":"取得間隔を保存しました。"},
  "신규 조회를 일시 중단했습니다.": {"en":"New lookups paused.","ja":"新規取得を一時停止しました。"},
  "수동 중단을 해제했습니다.": {"en":"Manual pause ended.","ja":"手動停止を解除しました。"},
  "운영자가 신규 패보 조회를 일시 중단했습니다.": {"en":"New replay lookups were paused by the operator.","ja":"運営者が新規牌譜の取得を一時停止しました。"},
  "설정된 신규 조회 간격이 아직 지나지 않았습니다.": {"en":"The configured lookup interval hasn't elapsed yet.","ja":"設定した取得間隔がまだ経過していません。"},
  "조회 간격은 20~600초 사이의 정수로 입력해 주세요.": {"en":"Enter a whole number from 20 to 600 seconds for the interval.","ja":"取得間隔は20〜600秒の整数で入力してください。"},
  "중단 시간은 1~18000초 사이의 정수로 입력해 주세요.": {"en":"Enter a whole number from 1 to 18,000 seconds for the pause.","ja":"停止時間は1〜18000秒の整数で入力してください。"},
  "인증 필요": {"ko": "인증 필요", "en": "Verify email", "ja": "認証待ち"},
  "로그인 확인": {"ko": "로그인 확인", "en": "Check login", "ja": "ログイン確認"},
  "540 휴식": {"ko": "540 휴식", "en": "540 hold", "ja": "540休止"},
  "휴식 중": {"ko": "휴식 중", "en": "Resting", "ja": "休止中"},
  "처리 중": {"ko": "처리 중", "en": "Processing", "ja": "処理中"},
  "보호 대기": {"ko": "보호 대기", "en": "Pacing hold", "ja": "保護待機"},
  "정상": {"ko": "정상", "en": "Ready", "ja": "正常"},
  "이메일": {"ko": "이메일", "en": "Email", "ja": "メール"},
  "인증 지역": {"ko": "인증 지역", "en": "Account region", "ja": "認証地域"},
  "오늘 성공 / 실패": {"ko": "오늘 성공 / 실패", "en": "Today: success / failed", "ja": "今日の成功／失敗"},
  "누적 성공 / 실패": {"ko": "누적 성공 / 실패", "en": "All-time: success / failed", "ja": "累計の成功／失敗"},
  "최근 실패": {"ko": "최근 실패", "en": "Last failure", "ja": "最終エラー"},
  "진행 중·결과 미확인": {"ko": "진행 중·결과 미확인", "en": "In progress / unknown", "ja": "処理中・結果未確認"},
  "최근 10분 / 6시간": {"ko": "최근 10분 / 6시간", "en": "Last 10 min / 6 hours", "ja": "直近10分／6時間"},
  "조회 여유 회복 간격": {"ko": "조회 여유 회복 간격", "en": "Budget refill interval", "ja": "取得枠の回復間隔"},
  "계정": {"ko": "계정", "en": "Account", "ja": "番号"},
  "상태": {"ko": "상태", "en": "Status", "ja": "状態"},
  "누적": {"ko": "누적", "en": "All time", "ja": "累計"},
  "최근 조회": {"ko": "최근 조회", "en": "Last attempt", "ja": "最終取得"},
  "날짜": {"ko": "날짜", "en": "Date", "ja": "日付"},
  "계정 {n} 상세": {"ko": "계정 {n} 상세", "en": "Account {n} details", "ja": "アカウント{n}の詳細"},
  "코드 {n}": {"ko": "코드 {n}", "en": "Code {n}", "ja": "コード{n}"},
  "선택한 기간의 기록이 없습니다.": {"ko": "선택한 기간의 기록이 없습니다.", "en": "No records in this range.", "ja": "この期間の記録はありません。"},
  "일별 기록: {day}부터 · 이전 기록 없음": {"ko": "일별 기록: {day}부터 · 이전 기록 없음", "en": "Daily tracking since {day} · earlier data unavailable", "ja": "日別記録：{day}から・それ以前の記録なし"},
  "성공 {s} · 실패 {f}": {"ko": "성공 {s} · 실패 {f}", "en": "Success {s} · failed {f}", "ja": "成功 {s}・失敗 {f}"},
  "대기 {r} · 확인 필요 {a}": {"en":"Waiting {r} · Check {a}","ja":"待機 {r}・要確認 {a}"},
  "신규 조회 중단 · {n}분": {"ko": "신규 조회 중단 · {n}분", "en": "Retrievals paused · {n} min", "ja": "新規取得休止・{n}分"},
  "처리 {slot}": {"ko": "처리 {slot}", "en": "Processing {slot}", "ja": "処理 {slot}"},
  "다음 {slot}": {"ko": "다음 {slot}", "en": "Next {slot}", "ja": "次 {slot}"},
  "조회 간격 {n}초": {"ko": "조회 간격 {n}초", "en": "Retrieval interval {n}s", "ja": "取得間隔 {n}秒"},

  "부하 기록 시작: {time} · 이 시점 이전 요청은 최근 사용량에 포함되지 않습니다.": {"ko": "부하 기록 시작: {time} · 이 시점 이전 요청은 최근 사용량에 포함되지 않습니다.", "en": "Load tracking started: {time} · Earlier requests are not included in recent usage.", "ja": "負荷記録開始：{time}・それ以前のリクエストは直近の利用件数に含まれません。"},
  "계정 보호를 위해 신규 조회를 조절하고 있습니다. {n}초 후 다시 시도해 주세요. 저장된 패보와 JSON 파일은 계속 이용할 수 있습니다.": {"ko": "계정 보호를 위해 신규 조회를 조절하고 있습니다. {n}초 후 다시 시도해 주세요. 저장된 패보와 JSON 파일은 계속 이용할 수 있습니다.", "en": "New retrievals are paced to protect the service accounts. Please try again in {n} seconds. Cached replays and JSON files remain available.", "ja": "アカウント保護のため新規取得を調整しています。{n}秒後に再度お試しください。保存済みの牌譜とJSONファイルは引き続きご利用いただけます。"},
  "현재 신규 조회 간격: {n}초": {"ko": "현재 신규 조회 간격: {n}초", "en": "Current new retrieval interval: {n}s", "ja": "現在の新規取得間隔：{n}秒"},
  "최근 10분 {short}회 · 최근 6시간 {long}회 · 보호 대기 {wait}초": {"ko": "최근 10분 {short}회 · 최근 6시간 {long}회 · 보호 대기 {wait}초", "en": "Last 10 min: {short} · Last 6 hours: {long} · Protection wait: {wait}s", "ja": "直近10分：{short}回・直近6時間：{long}回・保護待機：{wait}秒"},
  "조회 여유 회복 간격: {n}초": {"ko": "조회 여유 회복 간격: {n}초", "en": "Retrieval credit refill interval: {n}s", "ja": "取得余裕の回復間隔：{n}秒"},
  "복귀 후 확인 단계": {"ko": "복귀 후 확인 단계", "en": "Checking after a rest", "ja": "休止後の確認段階"},
  "이용량 증가로 신규 패보 조회가 잠시 중단되었습니다.": {"ko": "이용량 증가로 신규 패보 조회가 잠시 중단되었습니다.", "en": "New replay retrievals are temporarily paused due to high demand.", "ja": "ご利用集中のため、新しい牌譜の取得を一時休止しています。"},
  "안정적인 서비스 제공을 위해 잠시 쉬어갑니다. 이용에 불편을 드려 죄송합니다.": {"ko": "안정적인 서비스 제공을 위해 잠시 쉬어갑니다. 이용에 불편을 드려 죄송합니다.", "en": "We are taking a short break to keep the service stable. We apologize for the inconvenience.", "ja": "安定したサービス提供のため、しばらくお休みします。ご不便をおかけして申し訳ありません。"},
  "조회 재개까지 남은 시간": {"ko": "조회 재개까지 남은 시간", "en": "Time until retrievals can resume", "ja": "取得再開までの残り時間"},
  "재개 상태를 확인하고 있습니다.": {"ko": "재개 상태를 확인하고 있습니다.", "en": "Checking whether retrievals can resume…", "ja": "再開状況を確認しています。"},
  "이미 저장된 패보 조회와 JSON 파일 변환은 계속 이용할 수 있습니다.": {"ko": "이미 저장된 패보 조회와 JSON 파일 변환은 계속 이용할 수 있습니다.", "en": "Cached replays and JSON file conversion remain available.", "ja": "保存済みの牌譜の取得とJSONファイルの変換は引き続きご利用いただけます。"},
  "이용량 증가에 따른 서비스 안내": {"ko":"이용량 증가에 따른 서비스 안내","en":"Service notice: increased usage","ja":"ご利用増加に伴うお知らせ"},
  "PAIPU SELECT를 이용해 주셔서 감사합니다.": {"ko":"PAIPU SELECT를 이용해 주셔서 감사합니다.","en":"Thank you for using PAIPU SELECT.","ja":"PAIPU SELECTをご利用いただき、ありがとうございます。"},
  "안정적인 서비스 제공을 위해 패보 조회·변환 요청의 처리량을 조절하고 있습니다. 이용량에 따라 대기 시간이 발생할 수 있으며, 조회 제한이 누적되면 새로운 패보 조회가 일시적으로 중단될 수 있습니다.": {"ko":"안정적인 서비스 제공을 위해 패보 조회·변환 요청의 처리량을 조절하고 있습니다. 이용량에 따라 대기 시간이 발생할 수 있으며, 조회 제한이 누적되면 새로운 패보 조회가 일시적으로 중단될 수 있습니다.","en":"To keep the service stable, we limit the rate of replay retrieval and conversion requests. You may experience a wait during busy periods. New replay retrievals may be temporarily paused if retrieval limits accumulate.","ja":"安定したサービス提供のため、牌譜の取得・変換の処理件数を制限しています。ご利用状況によりお待ちいただく場合があり、取得制限が重なると、新しい牌譜の取得を一時休止することがあります。"},
  "이용에 불편을 드려 죄송합니다. 너른 양해 부탁드립니다.": {"ko":"이용에 불편을 드려 죄송합니다. 너른 양해 부탁드립니다.","en":"We apologize for the inconvenience and appreciate your understanding.","ja":"ご不便をおかけして申し訳ありません。ご理解のほど、よろしくお願いいたします。"},
  "540 휴식 중인 계정: {n}개 · 17개 이상이면 전체 조회 중단": {"ko":"540 휴식 중인 계정: {n}개 · 17개 이상이면 전체 조회 중단","en":"Accounts resting after 540: {n} · New retrievals pause at 17","ja":"540による休止中アカウント：{n}件・17件以上で新規取得を休止"},
  "안정적인 서비스 제공을 위해 새로운 패보 조회를 일시적으로 중단했습니다. 안내된 시간 이후 다시 이용해 주세요.": {"ko":"안정적인 서비스 제공을 위해 새로운 패보 조회를 일시적으로 중단했습니다. 안내된 시간 이후 다시 이용해 주세요.","en":"New replay retrievals are temporarily paused to keep the service stable. Please try again after the time shown below.","ja":"安定したサービス提供のため、新しい牌譜の取得を一時休止しています。表示された時刻以降に、あらためてご利用ください。"},
  "다시 시도할 수 있는 시간: {time}": {"ko":"다시 시도할 수 있는 시간: {time}","en":"You can try again after: {time}","ja":"再試行できる時刻：{time}"},
  "이전에 불러온 패보와 JSON 파일은 계속 사용할 수 있습니다.": {"ko":"이전에 불러온 패보와 JSON 파일은 계속 사용할 수 있습니다.","en":"Previously retrieved replays and JSON files remain available.","ja":"取得済みの牌譜とJSONファイルは引き続きご利用いただけます。"},
  "전체 분당 {n}건으로 순서대로 처리합니다. 다시 누르지 않아도 됩니다.": {"ko":"전체 분당 {n}건으로 순서대로 처리합니다. 다시 누르지 않아도 됩니다.","en":"Requests are processed in order, up to {n} per minute across all visitors. No need to submit again.","ja":"全体で毎分{n}件まで、受付順に処理します。再送信は不要です。"},
  "신규 조회 일시 중단 · 남은 시간 {n}분": {"ko":"신규 조회 일시 중단 · 남은 시간 {n}분","en":"New retrievals paused · {n} minutes remaining","ja":"新規取得を一時休止中・あと{n}分"},
  "iPhone · 자동 복사 오류 시 사용 안내": {"ko": "iPhone · 자동 복사 오류 시 사용 안내", "en": "iPhone / automatic copy troubleshooting", "ja": "iPhone・自動コピーでうまくいかない場合"},
  "iPhone 또는 자동 복사가 안 되면 이 버튼을 눌러 주세요": {"ko": "iPhone 또는 자동 복사가 안 되면 이 버튼을 눌러 주세요", "en": "Use this for iPhone or if automatic copying fails", "ja": "iPhoneの方・自動コピーでうまくいかない方はこちら"},

  "Android · PC 사용자는 이 버튼을 눌러 주세요": {"ko": "Android · PC 사용자는 이 버튼을 눌러 주세요", "en": "Android / PC users: use this button", "ja": "Android・PCの方はこちらのボタンをご利用ください"},
  "iPhone · Safari 사용 안내": {"ko": "iPhone · Safari 사용 안내", "en": "iPhone · Safari instructions", "ja": "iPhone・Safariをご利用の方へ"},
  "아래 URL 칸을 길게 눌러 ‘전체 선택’ → ‘복사’해 주세요. 그다음 ‘복사 없이 NAGA 열기’를 눌러 붙여넣으세요.": {"ko": "아래 URL 칸을 길게 눌러 ‘전체 선택’ → ‘복사’해 주세요. 그다음 ‘복사 없이 NAGA 열기’를 눌러 붙여넣으세요.", "en": "Press and hold the URL box below, choose Select All → Copy, then open NAGA without copying and paste there.", "ja": "下のURL欄を長押しして「すべて選択」→「コピー」を選んでください。その後「コピーせずNAGAを開く」を押し、貼り付けてください。"},
  "① 국별 천봉 URL · 길게 눌러 전체 복사": {"ko": "① 국별 천봉 URL · 길게 눌러 전체 복사", "en": "① Round URLs · press and hold to copy all", "ja": "① 局別の天鳳URL・長押ししてすべてコピー"},
  "② 복사 없이 NAGA 열기 ↗": {"ko": "② 복사 없이 NAGA 열기 ↗", "en": "② Open NAGA without copying ↗", "ja": "② コピーせずNAGAを開く ↗"},
  "iPhone 사용자는 이 버튼을 눌러 주세요": {"ko": "iPhone 사용자는 이 버튼을 눌러 주세요", "en": "iPhone users: use this button", "ja": "iPhoneの方はこちらのボタンをご利用ください"},
  "이 버튼은 NAGA만 엽니다. 위 URL을 먼저 직접 복사한 뒤, NAGA 입력창에 붙여넣어 주세요.": {"ko": "이 버튼은 NAGA만 엽니다. 위 URL을 먼저 직접 복사한 뒤, NAGA 입력창에 붙여넣어 주세요.", "en": "This button only opens NAGA. Copy the URLs above yourself first, then paste them into the NAGA form.", "ja": "このボタンはNAGAを開くだけです。先に上のURLを手動でコピーし、NAGAの入力欄に貼り付けてください。"},
  "TXT 보기·저장": {"ko": "TXT 보기·저장", "en": "View / save TXT", "ja": "TXT表示・保存"},
  "직접 복사가 어려울 때만 TXT 화면을 이용해 주세요.": {"ko": "직접 복사가 어려울 때만 TXT 화면을 이용해 주세요.", "en": "Use the TXT view if you have trouble copying directly.", "ja": "直接コピーできない場合はTXT表示をご利用ください。"},
  "계정별 조회 통계": {"ko": "계정별 조회 통계", "en": "Replay account usage", "ja": "アカウント別の取得統計"},
  "오늘 총 조회 시도": {"ko": "오늘 총 조회 시도", "en": "Total attempts today", "ja": "今日の合計取得試行"},
  "누적 총 조회 시도": {"ko": "누적 총 조회 시도", "en": "All-time attempts", "ja": "累計取得試行"},
  "마지막 조회 시도": {"ko": "마지막 조회 시도", "en": "Last retrieval attempt", "ja": "最終取得試行"},
  "{n}회": {"ko": "{n}회", "en": "{n}", "ja": "{n}回"},
  "집계 시작: {time} · 한국시간 기준": {"ko": "집계 시작: {time} · 한국시간 기준", "en": "Tracking since {time} · Korea time", "ja": "集計開始：{time}・韓国時間基準"},
  "첫 조회부터 집계됩니다.": {"ko": "첫 조회부터 집계됩니다.", "en": "Tracking starts with the first retrieval.", "ja": "最初の取得から集計されます。"},
  "캐시 재사용·대기열 확인·이메일 인증은 제외됩니다. 성공·실패는 처리 완료일 기준입니다.": {"ko": "캐시 재사용·대기열 확인·이메일 인증은 제외됩니다. 성공·실패는 처리 완료일 기준입니다.", "en": "Cache hits, queue polling and email verification are excluded. Successes and failures use the completion date.", "ja": "キャッシュ利用・待機列確認・メール認証は含みません。成功・失敗は処理完了日で集計します。"},
  "메모리 통계: 서버 재시작 시 초기화됩니다.": {"ko": "메모리 통계: 서버 재시작 시 초기화됩니다.", "en": "Memory-only statistics reset when the server restarts.", "ja": "メモリ上の統計はサーバー再起動時にリセットされます。"},
  "기간": {"ko": "기간", "en": "Period", "ja": "期間"},
  "조회 시도": {"ko": "조회 시도", "en": "Attempts", "ja": "取得試行"},
  "성공": {"ko": "성공", "en": "Success", "ja": "成功"},
  "실패": {"ko": "실패", "en": "Failed", "ja": "失敗"},
  "오늘": {"ko": "오늘", "en": "Today", "ja": "今日"},
  "최근 시도: {time}": {"ko": "최근 시도: {time}", "en": "Last attempt: {time}", "ja": "最終試行：{time}"},
  "진행 중·결과 미확인: {n}": {"ko": "진행 중·결과 미확인: {n}", "en": "In progress / unknown outcome: {n}", "ja": "処理中・結果未確認：{n}"},
  "최근 실패: {time}": {"ko": "최근 실패: {time}", "en": "Last failure: {time}", "ja": "最終失敗：{time}"},

  "아이폰에서 한 줄로 붙여넣어지나요?": {"ko":"아이폰에서 한 줄로 붙여넣어지나요?","en":"Pasting as one line on iPhone?","ja":"iPhoneで1行にまとまってしまいますか？"},
  "TXT 화면에서 전체 선택·복사한 뒤, 아래 링크로 NAGA를 열어 붙여넣어 주세요. 필요한 경우 URL TXT 저장도 사용할 수 있습니다.": {"ko":"TXT 화면에서 전체 선택·복사한 뒤, 아래 링크로 NAGA를 열어 붙여넣어 주세요. 필요한 경우 URL TXT 저장도 사용할 수 있습니다.","en":"Select all and copy in the TXT view, then use the link below to open NAGA and paste. You can also save the URL TXT file if needed.","ja":"TXT表示で全選択・コピーした後、下のリンクでNAGAを開いて貼り付けてください。必要に応じて「URL TXTを保存」も利用できます。"},
  "복사 없이 NAGA 열기 ↗": {"ko":"복사 없이 NAGA 열기 ↗","en":"Open NAGA without copying ↗","ja":"コピーせずNAGAを開く ↗"},
  "TXT 화면 열기 ↗": {"ko":"TXT 화면 열기 ↗","en":"Open TXT view ↗","ja":"TXT表示を開く ↗"},
  "복사한 줄바꿈 확인": {"ko":"복사한 줄바꿈 확인","en":"Check copied line breaks","ja":"コピー後の改行を確認"},
  "URL을 복사한 뒤 아래 칸에 붙여넣으세요. 확인 내용은 외부로 전송되지 않습니다.": {"ko":"URL을 복사한 뒤 아래 칸에 붙여넣으세요. 확인 내용은 외부로 전송되지 않습니다.","en":"Copy the URLs and paste them below. This check stays in your browser.","ja":"URLをコピーして下の欄に貼り付けてください。確認内容は外部に送信されません。"},
  "복사 확인용 붙여넣기": {"ko":"복사 확인용 붙여넣기","en":"Paste to check copying","ja":"コピー確認用の貼り付け欄"},
  "원문과 일치합니다. {n}개 URL의 줄바꿈이 유지됐습니다.": {"ko":"원문과 일치합니다. {n}개 URL의 줄바꿈이 유지됐습니다.","en":"Matches the original. Line breaks for all {n} URLs are preserved.","ja":"元の内容と一致しました。{n}個のURLの改行が維持されています。"},
  "줄바꿈이 사라졌습니다. 원본 {n}줄, 붙여넣기 {m}줄입니다.": {"ko":"줄바꿈이 사라졌습니다. 원본 {n}줄, 붙여넣기 {m}줄입니다.","en":"Line breaks were lost: {n} original lines, {m} pasted lines.","ja":"改行が失われています。元は{n}行、貼り付け後は{m}行です。"},
  "복사한 내용이 원문과 다릅니다. 원본 {n}줄, 붙여넣기 {m}줄입니다.": {"ko":"복사한 내용이 원문과 다릅니다. 원본 {n}줄, 붙여넣기 {m}줄입니다.","en":"The pasted content differs: {n} original lines, {m} pasted lines.","ja":"貼り付けた内容が元と異なります。元は{n}行、貼り付け後は{m}行です。"},
  "패보를 불러와 NAGA 제출용 URL을 만들거나 Epsilon-Prism용 전체 JSONL을 저장하세요.": {"en":"Load a replay to create NAGA submission URLs or download the full replay as JSONL for Epsilon-Prism.","ja":"牌譜を読み込み、NAGA提出用のURLを作成したり、Epsilon-Prism用に対局全体をJSONLで保存したりできます。"},
  "작혼 패보를 NAGA에서 분석할 수 있는 링크로 변환합니다.": {"ko": "작혼 패보를 NAGA에서 분석할 수 있는 링크로 변환합니다.", "en": "Convert Mahjong Soul replays into links you can submit to NAGA for analysis.", "ja": "雀魂の牌譜を、NAGAで解析できるリンクに変換します。"},
  "사용 순서": {"ko": "사용 순서", "en": "How to use", "ja": "使い方"},
  "작혼 공유 링크 붙여넣기": {"ko": "작혼 공유 링크 붙여넣기", "en": "Paste a Mahjong Soul share link", "ja": "雀魂の共有リンクを貼り付ける"},
  "작혼 패보의 공유 문구를 그대로 넣고 불러오세요.": {"ko": "작혼 패보의 공유 문구를 그대로 넣고 불러오세요.", "en": "Paste the full Mahjong Soul replay share text, then select Import.", "ja": "雀魂の牌譜共有テキストをそのまま貼り付け、読み込んでください。"},
  "동국·남국과 본장을 구분해 원하는 국만 체크하세요.": {"ko": "동국·남국과 본장을 구분해 원하는 국만 체크하세요.", "en": "Select the East or South rounds and honba you want to analyze.", "ja": "東場・南場、本場を確認して、解析したい局だけを選んでください。"},
  "NAGA에 URL 제출": {"ko": "NAGA에 URL 제출", "en": "Submit the URLs to NAGA", "ja": "NAGAにURLを提出する"},
  "생성한 URL을 복사해 NAGA 제출창에 붙여넣으세요.": {"ko": "생성한 URL을 복사해 NAGA 제출창에 붙여넣으세요.", "en": "Copy the generated URLs and paste them into the NAGA submission form.", "ja": "生成されたURLをコピーし、NAGAの解析申請画面に貼り付けてください。"},
  "최종 분석 신청과 NP 소모량 확인은 NAGA에서 직접 진행합니다.": {"ko": "최종 분석 신청과 NP 소모량 확인은 NAGA에서 직접 진행합니다.", "en": "Check the NP cost and submit the final analysis request on NAGA.", "ja": "NP消費量の確認と最終的な解析申請は、NAGAで行ってください。"},

  "대기 {waiting}건 · 처리 중 {processing}건": {"ko": "대기 {waiting}건 · 처리 중 {processing}건", "en": "Waiting: {waiting} · Processing: {processing}", "ja": "待機中：{waiting}件・処理中：{processing}件"},
  "연결되지 않는 조회 계정을 건너뛰고 다른 계정으로 다시 시도합니다.": {"ko": "연결되지 않는 조회 계정을 건너뛰고 다른 계정으로 다시 시도합니다.", "en": "Skipping an unavailable replay account and retrying with another account.", "ja": "接続できない取得用アカウントをスキップし、別のアカウントで再試行します。"},

  "작혼 패보 불러오기": {"ko": "작혼 패보 불러오기", "en": "Import replay", "ja": "雀魂牌譜を読み込む"},
  "작혼 링크": {"ko": "작혼 링크", "en": "Replay link", "ja": "雀魂リンク"},
  "불러오기": {"ko": "불러오기", "en": "Import", "ja": "読み込む"},
  "국": {"ko": "국", "en": "Round", "ja": "局"},
  "결과 · 점수": {"ko": "결과 · 점수", "en": "Result · points", "ja": "結果・点数"},
  "동": {"ko": "동", "en": "E", "ja": "東"},
  "남": {"ko": "남", "en": "S", "ja": "南"},
  "서": {"ko": "서", "en": "W", "ja": "西"},
  "북": {"ko": "북", "en": "N", "ja": "北"},
  "한국어·日本語·English로 복사한 작혼 패보 공유 문구 전체를 그대로 붙여넣어도 됩니다.": {"ko": "한국어·日本語·English로 복사한 작혼 패보 공유 문구 전체를 그대로 붙여넣어도 됩니다.", "en": "Paste the entire Mahjong Soul share text in Korean, Japanese or English.", "ja": "韓国語・日本語・英語の雀魂牌譜共有テキストをそのまま貼り付けられます。"},
  "작혼, 천봉, NAGA와 제휴하지 않았습니다. JSON 파일은 브라우저에서만 처리됩니다. 작혼 링크 조회에는 변환 서버를 이용합니다.": {"ko": "작혼, 천봉, NAGA와 제휴하지 않았습니다. JSON 파일은 브라우저에서만 처리됩니다. 작혼 링크 조회에는 변환 서버를 이용합니다.", "en": "Not affiliated with Mahjong Soul, Tenhou or NAGA. JSON files stay in your browser. Replay links are fetched through the conversion server.", "ja": "雀魂・天鳳・NAGAとは提携していません。JSONファイルはブラウザー内で処理され、雀魂リンクの取得には変換サーバーを使用します。"},
  "변환 서버를 준비하고 있습니다. 링크를 붙여넣거나 JSON 파일을 먼저 사용할 수 있습니다.": {"ko":"변환 서버를 준비하고 있습니다. 링크를 붙여넣거나 JSON 파일을 먼저 사용할 수 있습니다.","en":"Starting the conversion server. You can paste a link or use a JSON file now.","ja":"変換サーバーを起動中です。リンクの貼り付けやJSONファイルの読み込みは先に行えます。"},
  "서버 준비에 시간이 걸립니다. 잠시 후 다시 시도해 주세요.": {"ko":"서버 준비에 시간이 걸립니다. 잠시 후 다시 시도해 주세요.","en":"The server is taking longer to start. Please try again shortly.","ja":"サーバーの起動に時間がかかっています。しばらくしてから再試行してください。"},
  "패보 처리 중": {"ko": "패보 처리 중", "en": "Processing replay", "ja": "牌譜を処理中"},
  "대기열 {n}번째": {"ko": "대기열 {n}번째", "en": "Queue position: {n}", "ja": "順番待ち：{n}番目"},
  "작혼 패보를 가져와 변환하고 있습니다.": {"ko": "작혼 패보를 가져와 변환하고 있습니다.", "en": "Fetching and converting your Mahjong Soul replay.", "ja": "雀魂の牌譜を取得・変換しています。"},
  "작혼 조회 제한으로 잠시 쉬는 중입니다. 접수된 순서대로 자동 처리합니다.": {"ko": "작혼 조회 제한으로 잠시 쉬는 중입니다. 접수된 순서대로 자동 처리합니다.", "en": "Pausing for Mahjong Soul’s retrieval limit. Requests resume automatically in order.", "ja": "雀魂の取得制限のため一時休止中です。受付順に自動で処理を再開します。"},
  "전체 분당 10회로 순서대로 처리합니다. 다시 누르지 않아도 됩니다.": {"ko": "전체 분당 10회로 순서대로 처리합니다. 다시 누르지 않아도 됩니다.", "en": "Requests are processed in order, up to 10 per minute across all visitors. No need to submit again.", "ja": "全体で毎分10件まで、受付順に処理します。再送信は不要です。"},
  "조회 간격 대기: {n}초 이상": {"ko": "조회 간격 대기: {n}초 이상", "en": "Retrieval interval wait: at least {n} seconds", "ja": "取得間隔の待ち時間：あと{n}秒以上"},
  "대기 시간이 길어졌습니다. 잠시 후 다시 접수해 주세요.": {"ko": "대기 시간이 길어졌습니다. 잠시 후 다시 접수해 주세요.", "en": "The wait is taking longer than expected. Please submit again later.", "ja": "待ち時間が長くなっています。しばらくしてから再度お申し込みください。"},
  "서버 응답을 기다리는 중 연결이 끊겼습니다. 잠시 후 다시 접수해 주세요.": {"ko": "서버 응답을 기다리는 중 연결이 끊겼습니다. 잠시 후 다시 접수해 주세요.", "en": "The connection timed out. Please submit again shortly.", "ja": "サーバーへの接続がタイムアウトしました。しばらくしてから再度お試しください。"},
  "작혼의 패보 조회 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.": {"ko": "작혼의 패보 조회 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.", "en": "Mahjong Soul’s replay retrieval limit was reached. Please try again later.", "ja": "雀魂の牌譜取得制限に達しました。しばらくしてからお試しください。"},
  "대기 요청이 만료되었거나 서버가 재시작됐습니다. 다시 접수해 주세요.": {"ko": "대기 요청이 만료되었거나 서버가 재시작됐습니다. 다시 접수해 주세요.", "en": "Your queued request expired or the server restarted. Please submit again.", "ja": "待機中のリクエストが期限切れになったか、サーバーが再起動しました。再度お申し込みください。"},
  "대기열이 가득 찼습니다. 잠시 후 다시 접수해 주세요.": {"ko": "대기열이 가득 찼습니다. 잠시 후 다시 접수해 주세요.", "en": "The queue is full. Please submit again shortly.", "ja": "待機列が満員です。しばらくしてから再度お申し込みください。"},
  "이미 접수한 패보를 처리 중입니다. 완료 후 다른 패보를 접수해 주세요.": {"ko": "이미 접수한 패보를 처리 중입니다. 완료 후 다른 패보를 접수해 주세요.", "en": "Your previous replay is still queued or processing. Please wait before submitting another.", "ja": "受付済みの牌譜を処理中です。完了してから別の牌譜をお申し込みください。"},
  "등록할 조회 계정": {"ko": "등록할 조회 계정", "en": "Replay account to register", "ja": "登録する取得用アカウント"},
  "조회 계정 {n}": {"ko": "조회 계정 {n}", "en": "Replay account {n}", "ja": "取得用アカウント{n}"},
  "연결됨": {"ko": "연결됨", "en": "Connected", "ja": "接続済み"},
  "최초 인증 필요": {"ko": "최초 인증 필요", "en": "Initial authentication needed", "ja": "初回認証が必要"},
  "일시 휴식 중": {"ko": "일시 휴식 중", "en": "Temporarily paused", "ja": "一時休止中"},
  "PAIPU SELECT 홈": {"ko": "PAIPU SELECT 홈", "en": "PAIPU SELECT home", "ja": "PAIPU SELECT ホーム"},
  "조회 계정 상태 확인": {"ko": "조회 계정 상태 확인", "en": "Check replay accounts", "ja": "取得用アカウントの状態を確認"},
  "없음": {"ko": "없음", "en": "None", "ja": "なし"},
  "현재 처리 계정: {email}": {"ko": "현재 처리 계정: {email}", "en": "Processing account: {email}", "ja": "現在の処理アカウント：{email}"},
  "최근 조회 계정: {email}": {"ko": "최근 조회 계정: {email}", "en": "Last used account: {email}", "ja": "直前の取得アカウント：{email}"},
  "최근 성공 계정: {email}": {"ko": "최근 성공 계정: {email}", "en": "Last successful account: {email}", "ja": "直近の取得成功アカウント：{email}"},
  "다음 조회 계정: {email}": {"ko": "다음 조회 계정: {email}", "en": "Next account: {email}", "ja": "次の取得アカウント：{email}"},
  "게임 로그인 확인 필요": {"ko": "게임 로그인 확인 필요", "en": "Game login needs attention", "ja": "ゲームログインの確認が必要"},
  "휴식 {n}초": {"ko": "휴식 {n}초", "en": "Paused for {n} seconds", "ja": "あと{n}秒休止"},
  "조회 제한(540) 이력 · 재시도 가능": {"ko": "조회 제한(540) 이력 · 재시도 가능", "en": "Past retrieval limit (540) · eligible to retry", "ja": "取得制限(540)の履歴 · 再試行可能"},
  "패보 조회 성공 확인": {"ko": "패보 조회 성공 확인", "en": "Replay retrieval verified", "ja": "牌譜取得成功を確認済み"},
  "인증 완료 · 조회 확인 전": {"ko": "인증 완료 · 조회 확인 전", "en": "Authenticated; retrieval not yet verified", "ja": "認証済み・取得は未確認"},
  "조회 계정 {n}에서 패보를 가져와 변환하고 있습니다.": {"ko": "조회 계정 {n}에서 패보를 가져와 변환하고 있습니다.", "en": "Fetching and converting with replay account {n}.", "ja": "取得用アカウント{n}で牌譜を取得・変換しています。"},
  "Yostar 인증 서비스의 프로젝트 설정이 올바르지 않습니다. 운영자 점검이 필요합니다.": {"ko": "Yostar 인증 서비스의 프로젝트 설정이 올바르지 않습니다. 운영자 점검이 필요합니다.", "en": "The server’s Yostar project configuration is invalid. The operator needs to fix it.", "ja": "サーバーのYostarプロジェクト設定が正しくありません。運営者による修正が必要です。"},
  "Yostar 인증 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.": {"ko": "Yostar 인증 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.", "en": "The Yostar authentication service returned an unexpected response. Try again later.", "ja": "Yostar認証サービスの応答を確認できませんでした。しばらくしてから再度お試しください。"},
  "Yostar가 서버의 인증 요청을 거부했습니다. 계정 재인증은 보류해 주세요.": {"ko":"Yostar가 서버의 인증 요청을 거부했습니다. 계정 재인증은 보류해 주세요.","en":"Yostar denied the server's request. Hold off on re-verifying accounts.","ja":"Yostarがサーバーからの認証要求を拒否しました。アカウントの再認証はお待ちください。"},
  "Yostar에서 인증 요청 횟수를 제한했습니다. 재전송은 잠시 멈춰 주세요.": {"ko":"Yostar에서 인증 요청 횟수를 제한했습니다. 재전송은 잠시 멈춰 주세요.","en":"Yostar is limiting authentication requests. Please pause resends.","ja":"Yostarの認証リクエスト制限に達しました。しばらく再送をお控えください。"},
  "Yostar가 인증 요청을 접수하지 않았습니다.": {"ko":"Yostar가 인증 요청을 접수하지 않았습니다.","en":"Yostar did not accept the authentication request.","ja":"Yostarが認証要求を受け付けませんでした。"},
  "인증 메일 발송이 확인된 계정이 없습니다.": {"ko":"인증 메일 발송이 확인된 계정이 없습니다.","en":"No verification email request has been accepted for this session.","ja":"このセッションで認証メールの送信は確認できていません。"},
  "선택한 계정의 인증 메일 발송 기록이 없습니다.": {"ko":"선택한 계정의 인증 메일 발송 기록이 없습니다.","en":"No email request is pending for the selected account.","ja":"選択したアカウントには確認待ちの認証メールがありません。"},
  "최근 Yostar 인증 오류": {"ko":"최근 Yostar 인증 오류","en":"Recent Yostar authentication errors","ja":"最近のYostar認証エラー"},
  "메일 발송": {"ko":"메일 발송","en":"Send email","ja":"メール送信"},
  "코드 확인": {"ko":"코드 확인","en":"Verify code","ja":"コード確認"},
  "세션 발급": {"ko":"세션 발급","en":"Issue session","ja":"セッション発行"},
  "자동 로그인": {"ko":"자동 로그인","en":"Automatic sign-in","ja":"自動ログイン"},
  "응답 형식 오류": {"ko":"응답 형식 오류","en":"Unreadable response","ja":"応答形式エラー"},
  "응답 크기 초과": {"ko":"응답 크기 초과","en":"Response too large","ja":"応答サイズ超過"},
  "세션 정보 누락": {"ko":"세션 정보 누락","en":"Missing session data","ja":"セッション情報なし"},
  "응답 시간 초과": {"ko":"응답 시간 초과","en":"Response timed out","ja":"応答タイムアウト"},
  "인증 서버 연결 실패": {"ko":"인증 서버 연결 실패","en":"Connection to the authentication server failed","ja":"認証サーバーへの接続失敗"},
  "필요한 국만 골라서,": {
    "ko": "필요한 국만 골라서,",
    "en": "Choose your rounds.",
    "ja": "必要な局だけ選んで、"
  },
  "NAGA로.": {
    "ko": "NAGA로.",
    "en": "Send to NAGA.",
    "ja": "NAGAへ。"
  },
  "작혼 패보를 불러오고 분석할 동국·남국을 선택하세요.": {
    "ko": "작혼 패보를 불러오고 분석할 동국·남국을 선택하세요.",
    "en": "Import a Mahjong Soul replay and choose the rounds to analyze.",
    "ja": "雀魂の牌譜を読み込み、解析したい東場・南場の局を選択してください。"
  },
  "PC와 모바일에서 똑같이 사용할 수 있어요.": {
    "ko": "PC와 모바일에서 똑같이 사용할 수 있어요.",
    "en": "Works on desktop and mobile.",
    "ja": "PCでもスマートフォンでも使えます。"
  },
  "패보 불러오기": {
    "ko": "패보 불러오기",
    "en": "Import replay",
    "ja": "牌譜を読み込む"
  },
  "분석할 국 선택": {
    "ko": "분석할 국 선택",
    "en": "Choose rounds",
    "ja": "解析する局を選択"
  },
  "NAGA로 전달": {
    "ko": "NAGA로 전달",
    "en": "Send to NAGA",
    "ja": "NAGAへ送る"
  },
  "4인 마작 전용": {
    "ko": "4인 마작 전용",
    "en": "4-player only",
    "ja": "四人麻雀専用"
  },
  "작혼 패보 링크": {
    "ko": "작혼 패보 링크",
    "en": "Mahjong Soul link",
    "ja": "雀魂の牌譜リンク"
  },
  "JSON 파일": {
    "ko": "JSON 파일",
    "en": "JSON file",
    "ja": "JSONファイル"
  },
  "작혼 공유 URL": {
    "ko": "작혼 공유 URL",
    "en": "Mahjong Soul share URL",
    "ja": "雀魂の共有URL"
  },
  "한국어·日本語·English로 복사한 작혼 패보 공유 문구 전체를 그대로 붙여넣어도 됩니다. Yostar 인증은 최초 1회 또는 세션 만료 시 진행합니다.": {
    "ko": "한국어·日本語·English로 복사한 작혼 패보 공유 문구 전체를 그대로 붙여넣어도 됩니다. Yostar 인증은 최초 1회 또는 세션 만료 시 진행합니다.",
    "en": "Paste the full Korean, Japanese or English share text. The operator authenticates once, then again only if the session expires.",
    "ja": "韓国語・日本語・英語の共有文をそのまま貼り付けられます。運営者による認証は初回とセッション失効時に行います。"
  },
  "공용 패보 조회 계정 연결됨": {
    "ko": "공용 패보 조회 계정 연결됨",
    "en": "Replay service connected",
    "ja": "牌譜取得用アカウント接続済み"
  },
  "로그인 없이 작혼 공유 링크를 넣어 주세요.": {
    "ko": "로그인 없이 작혼 공유 링크를 넣어 주세요.",
    "en": "Paste a Mahjong Soul share link. No login needed.",
    "ja": "ログインせずに雀魂の共有リンクを入力できます。"
  },
  "운영자 인증 설정": {
    "ko": "운영자 인증 설정",
    "en": "Operator authentication",
    "ja": "運営者の認証設定"
  },
  "공용 조회 계정 설정": {
    "ko": "공용 조회 계정 설정",
    "en": "Replay service setup",
    "ja": "牌譜取得用アカウントの設定"
  },
  "Yostar 계정 인증": {
    "ko": "Yostar 계정 인증",
    "en": "Yostar authentication",
    "ja": "Yostarアカウント認証"
  },
  "작혼 패보를 읽기 위한 이메일 인증": {
    "ko": "작혼 패보를 읽기 위한 이메일 인증",
    "en": "Email authentication for replay access",
    "ja": "牌譜を取得するためのメール認証"
  },
  "내 Yostar 계정의 인증 지역": {
    "ko": "내 Yostar 계정의 인증 지역",
    "en": "Yostar account region",
    "ja": "Yostarアカウントの地域"
  },
  "한국 (KR) · 한섭": {
    "ko": "한국 (KR) · 한섭",
    "en": "Korea (KR)",
    "ja": "韓国（KR）"
  },
  "일본 (JP) · 일섭": {
    "ko": "일본 (JP) · 일섭",
    "en": "Japan (JP)",
    "ja": "日本（JP）"
  },
  "글로벌 영어 (US/EN)": {
    "ko": "글로벌 영어 (US/EN)",
    "en": "Global English (US/EN)",
    "ja": "グローバル英語（US/EN）"
  },
  "Yostar 로그인 이메일": {
    "ko": "Yostar 로그인 이메일",
    "en": "Yostar email address",
    "ja": "Yostarログインメールアドレス"
  },
  "인증 메일 발송": {
    "ko": "인증 메일 발송",
    "en": "Send verification email",
    "ja": "認証メールを送信"
  },
  "이메일로 받은 인증코드": {
    "ko": "이메일로 받은 인증코드",
    "en": "Email verification code",
    "ja": "メールで届いた認証コード"
  },
  "인증코드": {
    "ko": "인증코드",
    "en": "Verification code",
    "ja": "認証コード"
  },
  "로그인": {
    "ko": "로그인",
    "en": "Sign in",
    "ja": "ログイン"
  },
  "로그아웃": {
    "ko": "로그아웃",
    "en": "Sign out",
    "ja": "ログアウト"
  },
  "Yostar 공식 인증 메일을 사용합니다. 비밀번호는 요구하지 않으며 개인 로그인 세션은 서버 메모리에서 2시간 유지됩니다.": {
    "ko": "Yostar 공식 인증 메일을 사용합니다. 비밀번호는 요구하지 않으며 개인 로그인 세션은 서버 메모리에서 2시간 유지됩니다.",
    "en": "Uses official Yostar email verification. No password is requested. Personal sessions stay in server memory for two hours.",
    "ja": "Yostar公式のメール認証を使用します。パスワードは不要です。個人のログインセッションはサーバーのメモリに2時間保持されます。"
  },
  "패보 자동 변환하고 국 선택하기": {
    "ko": "패보 자동 변환하고 국 선택하기",
    "en": "Convert replay and choose rounds",
    "ja": "牌譜を変換して局を選択"
  },
  "연결 오류": {
    "ko": "연결 오류",
    "en": "Connection error",
    "ja": "接続エラー"
  },
  "JSON 파일 선택": {
    "ko": "JSON 파일 선택",
    "en": "Choose JSON file",
    "ja": "JSONファイルを選択"
  },
  "파일을 누르거나 이곳에 끌어 놓으세요": {
    "ko": "파일을 누르거나 이곳에 끌어 놓으세요",
    "en": "Choose a file or drag it here",
    "ja": "ファイルを選ぶか、ここにドラッグしてください"
  },
  ".json / .txt / 천봉 URL 목록": {
    "ko": ".json / .txt / 천봉 URL 목록",
    "en": ".json / .txt / Tenhou URL list",
    "ja": ".json / .txt / 天鳳URLリスト"
  },
  "빅코치에서 받은 JSON 또는 천봉 형식의 JSON이 지원됩니다. 업로드한 파일은 외부로 전송되지 않습니다.": {
    "ko": "빅코치에서 받은 JSON 또는 천봉 형식의 JSON이 지원됩니다. 업로드한 파일은 외부로 전송되지 않습니다.",
    "en": "Supports BigCoach exports and Tenhou JSON. Files are processed in your browser and are not uploaded.",
    "ja": "BigCoach出力と天鳳形式のJSONに対応しています。ファイルはブラウザ内で処理され、外部には送信されません。"
  },
  "다른 패보 ↗": {
    "ko": "다른 패보 ↗",
    "en": "Another replay ↗",
    "ja": "別の牌譜 ↗"
  },
  "불러온 패보": {
    "ko": "불러온 패보",
    "en": "Imported replay",
    "ja": "読み込んだ牌譜"
  },
  "국": {
    "ko": "국",
    "en": "rounds",
    "ja": "局"
  },
  "대국 목록": {
    "ko": "대국 목록",
    "en": "Rounds",
    "ja": "局一覧"
  },
  "체크한 국만 NAGA용 링크에 포함됩니다.": {
    "ko": "체크한 국만 NAGA용 링크에 포함됩니다.",
    "en": "Only selected rounds are included in the NAGA links.",
    "ja": "選択した局だけがNAGA用リンクに含まれます。"
  },
  "0국 선택": {
    "ko": "0국 선택",
    "en": "0 selected",
    "ja": "0局選択"
  },
  "전체": {
    "ko": "전체",
    "en": "All",
    "ja": "すべて"
  },
  "동국": {
    "ko": "동국",
    "en": "East",
    "ja": "東場"
  },
  "남국": {
    "ko": "남국",
    "en": "South",
    "ja": "南場"
  },
  "해제": {
    "ko": "해제",
    "en": "Clear",
    "ja": "解除"
  },
  "플레이어 닉네임 익명화": {
    "ko": "플레이어 닉네임 익명화",
    "en": "Anonymize player names",
    "ja": "プレイヤー名を匿名化"
  },
  "선택한 국": {
    "ko": "선택한 국",
    "en": "Selected rounds:",
    "ja": "選択した局："
  },
  "개": {
    "ko": "개",
    "en": "",
    "ja": "局"
  },
  "개 국의 URL 생성": {
    "ko": "개 국의 URL 생성",
    "en": "round URLs",
    "ja": "局分のURLを生成"
  },
  "NAGA용 패보 생성": {
    "ko": "NAGA용 패보 생성",
    "en": "Create NAGA replay URLs",
    "ja": "NAGA用牌譜を作成"
  },
  "NAGA 제출용 URL": {
    "ko": "NAGA 제출용 URL",
    "en": "URLs for NAGA",
    "ja": "NAGA提出用URL"
  },
  "국별 천봉 URL (한 줄당 한 국)": {
    "ko": "국별 천봉 URL (한 줄당 한 국)",
    "en": "Tenhou URLs (one round per line)",
    "ja": "局ごとの天鳳URL（1行につき1局）"
  },
  "복사하고 NAGA 열기 ↗": {
    "ko": "복사하고 NAGA 열기 ↗",
    "en": "Copy and open NAGA ↗",
    "ja": "コピーしてNAGAを開く ↗"
  },
  "URL만 복사": {
    "ko": "URL만 복사",
    "en": "Copy URLs",
    "ja": "URLをコピー"
  },
  "NAGA의 커스텀 패보 제출창에 복사한 내용을 붙여넣으세요. 최종 신청은 직접 진행하며 NP가 소모될 수 있습니다.": {
    "ko": "NAGA의 커스텀 패보 제출창에 복사한 내용을 붙여넣으세요. 최종 신청은 직접 진행하며 NP가 소모될 수 있습니다.",
    "en": "Paste into NAGA’s custom replay form. Submit the analysis yourself; NP may be charged.",
    "ja": "NAGAのカスタム牌譜提出欄に貼り付けてください。最終的な解析申請はご自身で行ってください。NPを消費する場合があります。"
  },
  "← 국 다시 선택": {
    "ko": "← 국 다시 선택",
    "en": "← Change selection",
    "ja": "← 局を選び直す"
  },
  "선택한 JSON 저장 ↓": {
    "ko": "선택한 JSON 저장 ↓",
    "en": "Save selected JSON ↓",
    "ja": "選択したJSONを保存 ↓"
  },
  "URL TXT 저장 ↓": {
    "ko": "URL TXT 저장 ↓",
    "en": "Save URL TXT ↓",
    "ja": "URLをTXTで保存 ↓"
  },
  "PAIPU SELECT · 비공식 팬 제작 도구": {
    "ko": "PAIPU SELECT · 비공식 팬 제작 도구",
    "en": "PAIPU SELECT · Unofficial fan tool",
    "ja": "PAIPU SELECT · 非公式ファンツール"
  },
  "작혼, 천봉, NAGA와 제휴하지 않았습니다. JSON 파일은 브라우저에서만 처리됩니다. 로그인 인증은 웹서버를 이용합니다.": {
    "ko": "작혼, 천봉, NAGA와 제휴하지 않았습니다. JSON 파일은 브라우저에서만 처리됩니다. 로그인 인증은 웹서버를 이용합니다.",
    "en": "Not affiliated with Mahjong Soul, Tenhou or NAGA. JSON files stay in your browser. Authentication uses the web server.",
    "ja": "雀魂・天鳳・NAGAとは提携していません。JSONファイルはブラウザ内でのみ処理され、ログイン認証にはWebサーバーを使用します。"
  },
  "작혼 공유 패보": {
    "ko": "작혼 공유 패보",
    "en": "Shared Mahjong Soul replay",
    "ja": "雀魂の共有牌譜"
  },
  "천봉 URL 패보": {
    "ko": "천봉 URL 패보",
    "en": "Tenhou URL replay",
    "ja": "天鳳URL牌譜"
  },
  "화료": {
    "ko": "화료",
    "en": "Win",
    "ja": "和了"
  },
  "유국": {
    "ko": "유국",
    "en": "Draw",
    "ja": "流局"
  },
  "종료 기록 불명": {
    "ko": "종료 기록 불명",
    "en": "Unknown ending",
    "ja": "終了記録不明"
  },
  "결과 미상": {
    "ko": "결과 미상",
    "en": "Unknown result",
    "ja": "結果不明"
  },
  " · 점수 정보 부족": {
    "ko": " · 점수 정보 부족",
    "en": " · Insufficient score data",
    "ja": "・点数情報不足"
  },
  "{n}국 선택": {
    "ko": "{n}국 선택",
    "en": "{n} selected",
    "ja": "{n}局選択"
  },
  "✓ 선택한 {n}개 국의 URL을 만들었습니다.": {
    "ko": "✓ 선택한 {n}개 국의 URL을 만들었습니다.",
    "en": "✓ Created URLs for {n} selected rounds.",
    "ja": "✓ 選択した{n}局のURLを作成しました。"
  },
  "{n}개 국의 타점을 원본 점수 증감에서 복원했습니다. 원본에 없는 부수·판수·역은 추가하지 않았습니다.": {
    "ko": "{n}개 국의 타점을 원본 점수 증감에서 복원했습니다. 원본에 없는 부수·판수·역은 추가하지 않았습니다.",
    "en": "Recovered points for {n} rounds from recorded score changes. No missing fu, han or yaku were invented.",
    "ja": "{n}局の打点を元の点数増減から復元しました。元データにない符・翻・役は追加していません。"
  },
  "{n}개 국은 원본의 점수 정보가 부족하거나 특수 정산을 확정할 수 없어 종료 기록을 '不明'으로 표기했습니다.": {
    "ko": "{n}개 국은 원본의 점수 정보가 부족하거나 특수 정산을 확정할 수 없어 종료 기록을 '不明'으로 표기했습니다.",
    "en": "{n} rounds have insufficient scoring data or ambiguous settlements; their endings are marked unknown (不明).",
    "ja": "{n}局は点数情報が不足しているか特殊な精算を確定できないため、終了記録を「不明」としました。"
  },
  "파일 크기는 10MB 이하여야 합니다.": {
    "ko": "파일 크기는 10MB 이하여야 합니다.",
    "en": "Files must be 10 MB or smaller.",
    "ja": "ファイルは10MB以下にしてください。"
  },
  "패보를 해석하지 못했습니다: ": {
    "ko": "패보를 해석하지 못했습니다: ",
    "en": "Could not parse replay: ",
    "ja": "牌譜を解析できませんでした："
  },
  "파일을 읽는 중 오류: ": {
    "ko": "파일을 읽는 중 오류: ",
    "en": "Could not read file: ",
    "ja": "ファイルの読み込みエラー："
  },
  "URL JSON을 읽을 수 없습니다: ": {
    "ko": "URL JSON을 읽을 수 없습니다: ",
    "en": "Could not read URL JSON: ",
    "ja": "URL内のJSONを読み込めません："
  },
  "서버가 올바른 JSON을 반환하지 않았습니다.": {
    "ko": "서버가 올바른 JSON을 반환하지 않았습니다.",
    "en": "The server did not return valid JSON.",
    "ja": "サーバーから正しいJSONが返されませんでした。"
  },
  "서버 응답에 천봉 JSON이 없습니다.": {
    "ko": "서버 응답에 천봉 JSON이 없습니다.",
    "en": "The response contains no Tenhou JSON.",
    "ja": "サーバー応答に天鳳JSONがありません。"
  },
  "대국 기록을 찾지 못했습니다.": {
    "ko": "대국 기록을 찾지 못했습니다.",
    "en": "No rounds found.",
    "ja": "対局記録が見つかりません。"
  },
  "작혼 패보를 가져오는 중…": {
    "ko": "작혼 패보를 가져오는 중…",
    "en": "Fetching replay…",
    "ja": "牌譜を取得中…"
  },
  "공용 계정 연결 상태를 확인해 주세요.": {
    "ko": "공용 계정 연결 상태를 확인해 주세요.",
    "en": "Check the replay service connection.",
    "ja": "牌譜取得用アカウントの接続状態を確認してください。"
  },
  "Yostar 이메일 인증이 필요합니다.": {
    "ko": "Yostar 이메일 인증이 필요합니다.",
    "en": "Yostar email authentication is required.",
    "ja": "Yostarのメール認証が必要です。"
  },
  "서버 오류 HTTP {n}": {
    "ko": "서버 오류 HTTP {n}",
    "en": "Server error HTTP {n}",
    "ja": "サーバーエラー HTTP {n}"
  },
  "110초 동안 서버 응답이 없습니다.": {
    "ko": "110초 동안 서버 응답이 없습니다.",
    "en": "No server response within 110 seconds.",
    "ja": "110秒以内にサーバーから応答がありませんでした。"
  },
  "변환 서버에 연결할 수 없습니다.": {
    "ko": "변환 서버에 연결할 수 없습니다.",
    "en": "Cannot connect to the conversion server.",
    "ja": "変換サーバーに接続できません。"
  },
  "NAGA용 URL을 복사했어요.": {
    "ko": "NAGA용 URL을 복사했어요.",
    "en": "Copied NAGA URLs.",
    "ja": "NAGA用URLをコピーしました。"
  },
  "URL을 복사했어요.": {
    "ko": "URL을 복사했어요.",
    "en": "Copied URLs.",
    "ja": "URLをコピーしました。"
  },
  "자동 복사가 허용되지 않았습니다. 선택된 URL을 직접 복사해 주세요.": {
    "ko": "자동 복사가 허용되지 않았습니다. 선택된 URL을 직접 복사해 주세요.",
    "en": "Automatic copy was blocked. Copy the selected URLs manually.",
    "ja": "自動コピーが許可されませんでした。選択されたURLを手動でコピーしてください。"
  },
  "공용 계정 인증 메일 발송": {
    "ko": "공용 계정 인증 메일 발송",
    "en": "Send service verification email",
    "ja": "共用アカウントの認証メールを送信"
  },
  " 인증 정보는 외부 DB에 암호화 저장되며 서버 재시작 후 복원됩니다.": {
    "ko": " 인증 정보는 외부 DB에 암호화 저장되며 서버 재시작 후 복원됩니다.",
    "en": " Credentials are encrypted in an external database and restored after server replacement.",
    "ja": " 認証情報は外部DBに暗号化して保存され、サーバー再起動後に復元されます。"
  },
  " 세션은 서버의 암호화 저장 파일에서 복원됩니다.": {
    "ko": " 세션은 서버의 암호화 저장 파일에서 복원됩니다.",
    "en": " The session is restored from an encrypted server file.",
    "ja": " セッションはサーバーの暗号化ファイルから復元されます。"
  },
  " 현재 메모리 저장 모드이므로 서버 재시작 후에는 운영자 재인증이 필요합니다.": {
    "ko": " 현재 메모리 저장 모드이므로 서버 재시작 후에는 운영자 재인증이 필요합니다.",
    "en": " Memory storage is active; the operator must sign in after a restart.",
    "ja": " 現在はメモリ保存のため、サーバー再起動後に運営者の再認証が必要です。"
  },
  "서버에 지정한 공용 계정 이메일로 인증하면 방문자가 로그인 없이 패보를 조회할 수 있습니다.": {
    "ko": "서버에 지정한 공용 계정 이메일로 인증하면 방문자가 로그인 없이 패보를 조회할 수 있습니다.",
    "en": "Verify the configured service email so visitors can fetch replays without signing in.",
    "ja": "サーバー指定の共用メールで認証すると、訪問者はログインせずに牌譜を取得できます。"
  },
  "공용 계정의 최초 인증 또는 재인증이 필요합니다. 운영자 설정 화면에서 연결해 주세요.": {
    "ko": "공용 계정의 최초 인증 또는 재인증이 필요합니다. 운영자 설정 화면에서 연결해 주세요.",
    "en": "The replay service needs initial verification or reauthentication. Use operator settings.",
    "ja": "共用アカウントの初回認証または再認証が必要です。運営者設定から接続してください。"
  },
  "인증 저장소에 연결할 수 없습니다. 인증 정보는 보존되어 있으며 서버의 저장소 설정 확인이 필요합니다. JSON 업로드는 계속 사용할 수 있습니다.": {
    "ko": "인증 저장소에 연결할 수 없습니다. 인증 정보는 보존되어 있으며 서버의 저장소 설정 확인이 필요합니다. JSON 업로드는 계속 사용할 수 있습니다.",
    "en": "Cannot connect to credential storage. Saved credentials are preserved. Check server settings; JSON import is still available.",
    "ja": "認証情報の保存先に接続できません。保存済みの情報は保持されています。サーバー設定を確認してください。JSON読み込みは引き続き利用できます。"
  },
  "지정된 공용 계정만 등록됩니다. 일반 방문자에게 이메일·토큰은 공개되지 않습니다. 인증이 만료되면 운영자가 다시 인증해야 합니다.": {
    "ko": "지정된 공용 계정만 등록됩니다. 일반 방문자에게 이메일·토큰은 공개되지 않습니다. 인증이 만료되면 운영자가 다시 인증해야 합니다.",
    "en": "Only the configured service account can be registered. Its email and tokens are not exposed to visitors. The operator must reauthenticate if the session expires.",
    "ja": "指定された共用アカウントのみ登録できます。訪問者にメールやトークンは公開されません。認証が失効した場合は運営者の再認証が必要です。"
  },
  "로그인됨": {
    "ko": "로그인됨",
    "en": "Signed in",
    "ja": "ログイン済み"
  },
  "공용 조회 계정 연결됨": {
    "ko": "공용 조회 계정 연결됨",
    "en": "Replay service connected",
    "ja": "牌譜取得用アカウント接続済み"
  },
  "공용 계정 최초 인증 필요": {
    "ko": "공용 계정 최초 인증 필요",
    "en": "Service verification required",
    "ja": "共用アカウントの初回認証が必要です"
  },
  "게임 로그인 및 패보 조회 확인됨": {
    "ko": "게임 로그인 및 패보 조회 확인됨",
    "en": "Game login and replay access verified",
    "ja": "ゲームへのログインと牌譜取得を確認済み"
  },
  "이메일 인증 완료 · 게임 로그인은 조회 시 확인": {
    "ko": "이메일 인증 완료 · 게임 로그인은 조회 시 확인",
    "en": "Email verified · Game login checked when fetching",
    "ja": "メール認証済み・牌譜取得時にゲームログインを確認"
  },
  "계정 연결 상태를 확인하지 못했습니다. 페이지를 새로고침해 주세요.": {
    "ko": "계정 연결 상태를 확인하지 못했습니다. 페이지를 새로고침해 주세요.",
    "en": "Could not check the account connection. Reload the page.",
    "ja": "アカウントの接続状態を確認できませんでした。ページを再読み込みしてください。"
  },
  "발송 중…": {
    "ko": "발송 중…",
    "en": "Sending…",
    "ja": "送信中…"
  },
  "Yostar 인증 메일을 확인해 주세요.": {
    "ko": "Yostar 인증 메일을 확인해 주세요.",
    "en": "Check your Yostar verification email.",
    "ja": "Yostarの認証メールを確認してください。"
  },
  "인증 중…": {
    "ko": "인증 중…",
    "en": "Verifying…",
    "ja": "認証中…"
  },
  "인증 성공.": {
    "ko": "인증 성공.",
    "en": "Authentication successful.",
    "ja": "認証に成功しました。"
  },
  "로그아웃했습니다.": {
    "ko": "로그아웃했습니다.",
    "en": "Signed out.",
    "ja": "ログアウトしました。"
  },
  "패보 변환 라이브러리 로딩에 실패했습니다. 서버 설치 상태를 확인해 주세요.": {
    "ko": "패보 변환 라이브러리 로딩에 실패했습니다. 서버 설치 상태를 확인해 주세요.",
    "en": "Replay converter failed to load. Check the server installation.",
    "ja": "牌譜変換ライブラリの読み込みに失敗しました。サーバーのインストール状態を確認してください。"
  },
  "패보 서버가 실행되고 있지 않습니다. 웹서버로 사이트를 열어야 합니다.": {
    "ko": "패보 서버가 실행되고 있지 않습니다. 웹서버로 사이트를 열어야 합니다.",
    "en": "The replay server is unavailable. Open the site through its web server.",
    "ja": "牌譜サーバーを利用できません。Webサーバー経由でサイトを開いてください。"
  },
  "작혼 공유 문구가 너무 길거나 올바르지 않습니다.": {
    "ko": "작혼 공유 문구가 너무 길거나 올바르지 않습니다.",
    "en": "The share text is too long or invalid.",
    "ja": "共有文が長すぎるか、正しくありません。"
  },
  "복사한 내용에서 공식 작혼 패보 링크를 찾지 못했습니다. 공유 문구 전체를 붙여넣어도 됩니다.": {
    "ko": "복사한 내용에서 공식 작혼 패보 링크를 찾지 못했습니다. 공유 문구 전체를 붙여넣어도 됩니다.",
    "en": "No official Mahjong Soul replay link found. You can paste the entire share text.",
    "ja": "公式の雀魂牌譜リンクが見つかりません。共有文全体を貼り付けられます。"
  },
  "천봉 URL에 #json= 데이터가 없습니다. 전적 ID 링크가 아닌 JSON 패보 URL이 필요합니다.": {
    "ko": "천봉 URL에 #json= 데이터가 없습니다. 전적 ID 링크가 아닌 JSON 패보 URL이 필요합니다.",
    "en": "The Tenhou URL has no #json= data. A JSON replay URL is required.",
    "ja": "天鳳URLに#json=データがありません。JSON形式の牌譜URLが必要です。"
  },
  "파일을 텍스트로 읽을 수 없습니다.": {
    "ko": "파일을 텍스트로 읽을 수 없습니다.",
    "en": "Cannot read the file as text.",
    "ja": "ファイルをテキストとして読み込めません。"
  },
  "10MB를 넘는 파일은 지원하지 않습니다.": {
    "ko": "10MB를 넘는 파일은 지원하지 않습니다.",
    "en": "Files over 10 MB are not supported.",
    "ja": "10MBを超えるファイルには対応していません。"
  },
  "파일 내용이 비어 있습니다.": {
    "ko": "파일 내용이 비어 있습니다.",
    "en": "The file is empty.",
    "ja": "ファイルが空です。"
  },
  "JSON이 아니거나 지원하는 천봉 URL 목록이 아닙니다.": {
    "ko": "JSON이 아니거나 지원하는 천봉 URL 목록이 아닙니다.",
    "en": "Not valid JSON or a supported Tenhou URL list.",
    "ja": "JSONまたは対応する天鳳URLリストではありません。"
  },
  "표준 천봉/6 패보의 log 배열을 찾지 못했습니다. 빅코치에서 내려받은 실제 JSON 샘플이 있으면 형식에 맞게 확장할 수 있습니다.": {
    "ko": "표준 천봉/6 패보의 log 배열을 찾지 못했습니다. 빅코치에서 내려받은 실제 JSON 샘플이 있으면 형식에 맞게 확장할 수 있습니다.",
    "en": "No standard Tenhou replay log found. Import Tenhou-compatible JSON.",
    "ja": "標準の天鳳形式のlog配列が見つかりません。天鳳互換のJSONを読み込んでください。"
  },
  "NAGA는 4인 마작 패보만 지원합니다.": {
    "ko": "NAGA는 4인 마작 패보만 지원합니다.",
    "en": "NAGA only supports 4-player replays.",
    "ja": "NAGAは四人麻雀の牌譜のみに対応しています。"
  },
  "NAGA는 3인 마작 패보를 분석하지 못합니다.": {
    "ko": "NAGA는 3인 마작 패보를 분석하지 못합니다.",
    "en": "NAGA cannot analyze 3-player replays.",
    "ja": "NAGAでは三人麻雀の牌譜を解析できません。"
  },
  "천봉 JSON URL이 아닙니다.": {
    "ko": "천봉 JSON URL이 아닙니다.",
    "en": "Not a Tenhou JSON URL.",
    "ja": "天鳳JSON形式のURLではありません。"
  },
  "요청에 실패했습니다. 잠시 후 다시 시도해 주세요.": {
    "ko": "요청에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    "en": "Request failed. Please try again shortly.",
    "ja": "処理に失敗しました。しばらくしてから再度お試しください。"
  },
  "같은 계정의 패보를 조회하고 있습니다. 완료 후 다시 시도해 주세요.": {
    "ko": "같은 계정의 패보를 조회하고 있습니다. 완료 후 다시 시도해 주세요.",
    "en": "Another replay request is in progress. Try again after it finishes.",
    "ja": "別の牌譜を取得中です。完了後にもう一度お試しください。"
  },
  "패보 입력 방법": {
    "ko": "패보 입력 방법",
    "en": "Replay input method",
    "ja": "牌譜の入力方法"
  },
  "작혼 패보의 원하는 국만 골라 NAGA용 천봉 URL을 만드는 모바일 국 선택기": {
    "ko": "작혼 패보의 원하는 국만 골라 NAGA용 천봉 URL을 만드는 모바일 국 선택기",
    "en": "Choose Mahjong Soul replay rounds and create Tenhou JSON URLs for NAGA.",
    "ja": "雀魂の牌譜から必要な局を選び、NAGA用の天鳳JSON URLを作成します。"
  },
  "작혼 패보:https://mahjongsoul.game.yo-star.com/?paipu=...": {
    "ko": "작혼 패보:https://mahjongsoul.game.yo-star.com/?paipu=...",
    "en": "Mahjong Soul Replay: https://game.mahjongsoul.com/?paipu=...",
    "ja": "雀魂牌譜:https://game.mahjongsoul.com/?paipu=..."
  },
  "작혼 서버에서 해당 패보를 읽지 못했습니다.": {
    "ko": "작혼 서버에서 해당 패보를 읽지 못했습니다.",
    "en": "Could not retrieve this replay from Mahjong Soul.",
    "ja": "雀魂サーバーからこの牌譜を取得できませんでした。"
  },
  "작혼 서버 연결 또는 패보 응답 검증에 실패했습니다.": {
    "ko": "작혼 서버 연결 또는 패보 응답 검증에 실패했습니다.",
    "en": "Could not verify the game server connection or replay response.",
    "ja": "ゲームサーバーへの接続または牌譜応答の検証に失敗しました。"
  },
  "이 서버에서 패보를 찾지 못했습니다. 공유 링크와 서버 지역을 확인해 주세요.": {
    "ko": "이 서버에서 패보를 찾지 못했습니다. 공유 링크와 서버 지역을 확인해 주세요.",
    "en": "Replay not found. Check the share link and server region.",
    "ja": "牌譜が見つかりません。共有リンクとサーバー地域を確認してください。"
  },
  "작혼 서버 응답 시간 초과입니다. 잠시 후 다시 시도해 주세요.": {
    "ko": "작혼 서버 응답 시간 초과입니다. 잠시 후 다시 시도해 주세요.",
    "en": "Mahjong Soul timed out. Please try again shortly.",
    "ja": "雀魂サーバーの応答がタイムアウトしました。しばらくしてから再度お試しください。"
  },
  "Yostar가 저장된 세션의 자동 인증을 거부했습니다. 인증 정보는 보존했습니다. 잠시 후 다시 시도하고, 계속 실패하면 운영자 설정에서 이메일 재인증해 주세요.": {
    "ko": "Yostar가 저장된 세션의 자동 인증을 거부했습니다. 인증 정보는 보존했습니다. 잠시 후 다시 시도하고, 계속 실패하면 운영자 설정에서 이메일 재인증해 주세요.",
    "en": "Yostar rejected automatic authentication. Saved credentials are preserved. Retry shortly; if it persists, the operator must verify by email again.",
    "ja": "Yostarが自動認証を拒否しました。保存済みの認証情報は保持されています。再試行しても解決しない場合は、運営者設定でメール認証をやり直してください。"
  },
  "인증 세션이 만료됐습니다. Yostar 인증을 다시 진행해 주세요.": {
    "ko": "인증 세션이 만료됐습니다. Yostar 인증을 다시 진행해 주세요.",
    "en": "The session expired. Verify your Yostar email again.",
    "ja": "認証セッションが失効しました。Yostarの認証をやり直してください。"
  },
  "저장된 인증 세션을 사용할 수 없습니다. 이메일 인증을 다시 진행해 주세요.": {
    "ko": "저장된 인증 세션을 사용할 수 없습니다. 이메일 인증을 다시 진행해 주세요.",
    "en": "The saved session is unavailable. Email verification is required again.",
    "ja": "保存済みの認証セッションを使用できません。メール認証をやり直してください。"
  },
  "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.": {
    "ko": "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
    "en": "Too many requests. Please try again shortly.",
    "ja": "リクエストが多すぎます。しばらくしてから再度お試しください。"
  },
  "운영자 인증키": {
    "ko": "운영자 인증키",
    "en": "Operator access key",
    "ja": "運営者認証キー"
  },
  "운영자만 계정 인증 설정을 변경할 수 있습니다. 인증키는 저장하지 않습니다.": {
    "ko": "운영자만 계정 인증 설정을 변경할 수 있습니다. 인증키는 저장하지 않습니다.",
    "en": "Only the operator can change account authentication. The access key is not saved.",
    "ja": "アカウント認証設定の変更は運営者のみ可能です。認証キーは保存しません。"
  },
  "공용 계정의 인증 설정에는 운영자 인증키가 필요합니다.": {
    "ko": "공용 계정의 인증 설정에는 운영자 인증키가 필요합니다.",
    "en": "An operator access key is required to manage service authentication.",
    "ja": "共用アカウントの認証設定には運営者認証キーが必要です。"
  },
  "150초 동안 서버 응답이 없습니다.": {
    "ko": "150초 동안 서버 응답이 없습니다.",
    "en": "No server response within 150 seconds.",
    "ja": "150秒以内にサーバーから応答がありませんでした。"
  },
  "{n}분": {
    "ko": "{n}분",
    "en": "{n} min",
    "ja": "{n}分"
  },
  "{n}초": {
    "ko": "{n}초",
    "en": "{n} sec",
    "ja": "{n}秒"
  },
  "{time} 후 다시 시도": {
    "ko": "{time} 후 다시 시도",
    "en": "Try again in {time}",
    "ja": "{time}後に再試行"
  },
  "현재 다른 패보를 처리 중입니다. 잠시 후 다시 시도해 주세요.": {
    "ko": "현재 다른 패보를 처리 중입니다. 잠시 후 다시 시도해 주세요.",
    "en": "Other replays are being processed. Please try again shortly.",
    "ja": "現在、他の牌譜を処理中です。しばらくしてから再度お試しください。"
  },
  "짧은 시간에 요청이 많았습니다. 버튼의 대기 시간이 끝나면 다시 이용할 수 있습니다.": {
    "ko": "짧은 시간에 요청이 많았습니다. 버튼의 대기 시간이 끝나면 다시 이용할 수 있습니다.",
    "en": "Too many requests in a short time. Try again when the button countdown finishes.",
    "ja": "短時間にリクエストが集中しました。ボタンの待ち時間が終わると再び利用できます。"
  },
  "현재 패보 조회가 몰리고 있습니다. 버튼의 대기 시간이 끝나면 다시 시도해 주세요.": {
    "ko": "현재 패보 조회가 몰리고 있습니다. 버튼의 대기 시간이 끝나면 다시 시도해 주세요.",
    "en": "Replay requests are unusually high. Try again when the button countdown finishes.",
    "ja": "現在、牌譜の取得が混み合っています。ボタンの待ち時間が終わってから再度お試しください。"
  }
};
const supported = ['ko','en','ja'];
let language = 'ko';
try { const saved=localStorage.getItem('paipu-language'); language=supported.includes(saved)?saved:(supported.find(v=>(navigator.language||'').toLowerCase().startsWith(v))||'ko'); } catch {}
const translate=(key, values={})=>String(messages[key]?.[language]??key).replace(/\{(\w+)\}/g,(_,k)=>String(values[k]??`{${k}}`));
const sources=[];
const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
while(walker.nextNode()){
 const node=walker.currentNode, source=node.nodeValue;
 if(['SCRIPT','STYLE'].includes(node.parentElement?.tagName))continue;
 const trimmed=source.trim();
 if(messages[trimmed])sources.push({node,key:trimmed,before:source.slice(0,source.indexOf(trimmed)),after:source.slice(source.indexOf(trimmed)+trimmed.length)});
}
const attributes=[];
for(const element of document.querySelectorAll('[placeholder],[aria-label],meta[name="description"]'))for(const attr of ['placeholder','aria-label','content']){
 const key=element.getAttribute(attr);if(messages[key])attributes.push({element,attr,key});
}
const apply=()=>{
 document.documentElement.lang=language;
 for(const {node,key,before,after} of sources)if(node.isConnected)node.nodeValue=before+translate(key)+after;
 for(const {element,attr,key} of attributes)element.setAttribute(attr,translate(key));
 document.getElementById('languageSelect').value=language;
};
function setLanguage(value){if(!supported.includes(value))return;language=value;try{localStorage.setItem('paipu-language',value);}catch{}apply();document.dispatchEvent(new Event('paipu-language-change'));}
const error=message=>{
 const text=String(message||'');
 if(messages[text]||language==='ko')return translate(text);
 if(text.startsWith('JSON 문법을 해석할 수 없습니다: '))return language==='ja'?'JSONの形式が正しくありません。':'Invalid JSON syntax.';
 return /[가-힣]/.test(text)?translate('요청에 실패했습니다. 잠시 후 다시 시도해 주세요.'):text;
};
const roundName=(no,honba=0)=>{
 const winds=language==='en'?['East','South','West','North']:language==='ja'?['東','南','西','北']:['동','남','서','북'];
 const base=language==='en'?`${winds[Math.floor(no/4)]} ${no%4+1}`:`${winds[Math.floor(no/4)]}${no%4+1}${language==='ja'?'局':'국'}`;
 return base+(honba?language==='en'?` · ${honba} honba`:language==='ja'?` ${honba}本場`:` ${honba}본장`:'');
};
function sdkDetail(data){
 const steps={send_code:'메일 발송',exchange_code:'코드 확인',sdk_login:'세션 발급',sdk_refresh:'자동 로그인'};
 if(!Object.hasOwn(steps,data.stage))return '';
 const reasons={invalid_json:'응답 형식 오류',response_too_large:'응답 크기 초과',missing_session:'세션 정보 누락',timeout:'응답 시간 초과',network_error:'인증 서버 연결 실패'};
 let reason='';
 if(Number.isInteger(data.upstream_status)&&data.upstream_status>=100&&data.upstream_status<=599)reason='Yostar HTTP '+data.upstream_status;
 else if(Number.isInteger(data.server_code))reason='Yostar '+data.server_code;
 else if(Object.hasOwn(reasons,data.reason))reason=translate(reasons[data.reason]);
 return [translate(steps[data.stage]),reason].filter(Boolean).join(' / ');
}
globalThis.PaipuI18n=Object.freeze({t:translate,error,roundName,sdkDetail,setLanguage,get language(){return language;},messages});
document.getElementById('languageSelect').addEventListener('change',e=>setLanguage(e.target.value));
apply();
})();
