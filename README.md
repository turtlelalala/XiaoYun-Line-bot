# 小雲的窗台

小雲是綠眼睛的黑白賓士貓。直接叫「小雲」，牠會應聲。傳「找小雲」開窗邊的互動卡，傳「功能」看選單。

| 想做的事 | 可以傳 |
| --- | --- |
| 看哪段時間會下雨 | 幾點會下雨、明天台大天氣、那晚上七點呢 |
| 變更預報點 | 更換城市、天氣設為大安區、清除地點 |
| 查校曆與假日 | 期末考週、台大什麼時候放寒假、12/25 放假嗎 |
| 跟小雲玩 | 玩球、小雲狀態、紙箱、餵小雲、陪我一下、呼嚕 |
| 給小雲看照片 | 先問「你挑哪個？」再傳圖，或先傳圖再問「右邊寫什麼？」 |
| 查公開資料 | 查一下 賓士貓、查一下 最新天文新聞 |
| 控制聊天與推播 | 功能、忘掉剛才、暫停早報、恢復早報 |
| 主收件人的主動聊天 | 暫停主動找我、主動找我 |

直接傳「我的天氣」就看自己的預報點。指名別區只查一次，十五分鐘內可接著問同一個地方。「天氣設為大安區」同時改自己的早報和查詢地點。「清除地點」回到自己的預設區，另一人的設定不受影響。傳 LINE 位置會先顯示附近預報點，再由你確認。只存選定的地名，不存座標、地址或追蹤行蹤。語音也能查。涉及改設定、清記憶、搜尋的語音要求，需點按確認才生效。

## 跟小雲說話

牠會研究落地的小白球怎麼彈，也會忙著等窗邊的小蟲自己飛近。跟你熟了會吐槽幾句，偶爾順便誇自己。你累了，牠可以安靜待著。這些是聊天時的性格提示，實際用詞會變。

小雲有時想挨著人睡，肚子還是藏得好好的。牠翻肚通常只是躺得舒服，願不願意給摸看當下，沒有多問幾次就答應的規則。牠說話時會用自己的口吻，偶爾在括號裡寫動作。

可以先聊再傳圖，也可以先傳圖再補一句。Worker 收到照片會等 2.6 秒，收到像是看圖的短句會等 1.8 秒。相鄰的圖和相關文字會盡量合併，用一次 LINE 回覆。相隔較久就接續上一輪，明確提到照片但還沒傳時，會暫記問題等圖。選單和設定指令分開處理。

五分鐘內可以問「你想要哪一個？」或「上面寫什麼？」，也可以用 LINE 的「回覆」指向最新一張照片。問畫面細節時會重看原圖。只認同一個聊天室的最後一張，新圖讀不到也不會翻回上一張。

回覆通常只有一個文字泡泡。有第二個念頭時可以多說一句，情緒吻合時偶爾配一張 [LINE 動態貼圖](https://developers.line.biz/en/docs/messaging-api/sticker-list/)。例如抱抱、晚安或慶祝。連續互動時至少隔三輪，拒絕或難過時不加。來訊貼圖只能依 LINE 提供的關鍵字或已知圖案判斷，不能看見所有自訂貼圖。聊天內容不送到 GIF 搜尋服務。

如果小雲說「再問我一次」，直接追問即可。超過五分鐘或取不到圖時才需要重傳。原圖超過 2.4 MB 或格式不支援時，會嘗試讀取 [LINE 預覽圖](https://developers.line.biz/en/reference/messaging-api/#get-message-content-preview)。小字、插圖和顏色仍可能誤判。

「我回來了」「摸摸」和「陪我一下」會接著前面聊。只有點按或輸入完整的遊戲指令才會開卡片。「紙箱都破了，你還要睡？」是聊天。小雲等球時，插句話再丟也接得上。換活動、說不玩或過十五分鐘會結束等待。戰績保留到本次對話清除為止。

## 小雲自己來找你

選用功能，只限已同意的主收件人。啟用後第一次排程開始計時，之後每次收到你的訊息都重新抽一次時間。安靜約 24 到 48 小時後，全天都有機會收到一則，台北時間 23 點到隔天 7 點前採用 LINE 靜音推播。早報不算你回話。你沒接話，牠就不再追傳。

- 傳「暫停主動找我」只停主動聊天，傳「主動找我」重新計時。「暫停早報」會撤下推播用的收件代號，兩種都會停。「忘掉剛才」或收回訊息會取消這次等待。封鎖後需重新開啟。
- 主動聊天只用免費 Workers AI，從最近三次沒聊過的題材挑一件來開口。產生開場白時不讀舊對話。保留最近三個題材和下一次時間，開場白的去重代號保存 32 天，實際送出的話最多留 24 小時，好讓你接著聊。
- 有時會查最近 48 小時的公開體育新聞。只用設定的公開關鍵字查 Google News RSS，按來源、日期和主題過濾，保留原標題、日期和連結。開場模型不讀報導內容，查不到就換題材。
- 每月最多 8 次發送嘗試。先查 LINE 餘額，為兩人保留到月底的早報額度和原有緩衝。免費模型不可用、開場重複、你正在說話或額度不足時跳過。發送結果不明也不重傳。

## 早報怎麼讀

第一張顯示預報地點、容易遇雨的時間、降雨機率變化及氣溫。主收件人向左滑能看日曆，第二人只收到自己的天氣。沒有全體廣播。日期和時間使用台北時區。

- 支援台北 12 區。「台北天氣」優先使用自己選的台北行政區，其次用個人預設區，兩者都沒設定才用信義區。「台大天氣」取大安區。[中央氣象署鄉鎮預報](https://www.cwa.gov.tw/V8/C/W/Town/Town.html)每三小時一段，問晚上七點時會顯示涵蓋七點的時段，卡片可點回預報或[雷達回波](https://www.cwa.gov.tw/V8/C/W/OBS_Radar.html)。早報只算當下起尚未結束的時段。
- 氣象署公開表格過期、缺漏或改版時，以及其他城市，使用 [Open-Meteo](https://open-meteo.com/en/docs) 的逐時預報。每個整點的降水機率對應前一小時。圖表取每三小時的最高值，標題按逐時計算。兩個來源各自計算，不混用。Open-Meteo 免費服務限非商業用途。
- 以 60% 以上的連續時段為主，未達時才標示 30% 以上的可能時段。這是卡片的篩選規則。機率無法推知整段都在下雨、雨量或確切停雨時間。分時資料不足時只列全日數字。主動查詢遇到斷線時會附預報連結。
- 早報會重試到 08:37。如果仍拿不到預報，主收件人會收到日曆、預報連結和「再查天氣」按鈕。只訂天氣的人略過該次推播。
- 日曆收錄[台大 115 學年度](https://m.ntu.edu.tw/service/calendar/v30/calendar.html)的教學重點及[政府辦公日曆](https://www.dgpa.gov.tw/information?pid=12983&uid=41)的 2026、2027 年假日，請在學年與年度交替前更新。各科考試以老師公告為準。選用的馬來西亞假期只供主收件人查詢。

## 維護入口

| 想改的部分 | 檔案 |
| --- | --- |
| 預報來源、城市、判讀時段 | [forecast](src/forecast.mjs)、[places](src/places.mjs)、[rain](src/rain.mjs) |
| 查天氣、校曆、早報內容、版面 | [weather](src/weather.mjs)、[calendar](src/calendar.mjs)、[digest](src/digest.mjs)、[brief](src/brief.mjs) |
| 性格、對話、遊戲 | [character](src/character.mjs)、[respond](src/respond.mjs)、[reactions](src/reactions.mjs)、[cat](src/cat.mjs) |
| 主動聊天、時段與額度 | [visits](src/visits.mjs)、[排程](wrangler.toml) |
| 模型與搜尋、語音與圖片 | [voice](src/voice.mjs)、[speech](src/speech.mjs)、[media](src/media.mjs) |
| 用量、Sol、重複回覆 | [limits](src/limits.mjs)、[sol](src/sol.mjs)、[offline](src/offline.mjs) |
| 收件、去重、發送 | [worker](src/worker.mjs)、[line](src/line.mjs)、[line-api](src/line-api.mjs)、[delivery](src/delivery.mjs) |
| 名單、偏好與密鑰處理 | [schedule](src/schedule.mjs)、[preferences](src/preferences.mjs)、[vault](src/vault.mjs) |

## 早報版面

[LINE Flex Message](https://developers.line.biz/en/docs/messaging-api/flex-message-layout/) 的天氣卡用霧藍到淡紫的漸層，日曆用杏桃到粉紫。天氣卡先列位置、天氣和氣溫，再放大容易遇雨的時段。機率標在各欄上方，欄位較窄時百分號移到圖表標題。日曆只加粗最近一筆行程。

- 兩張卡的標題、單一降雨或降雪時段的起訖時間和日曆日期數字採用[源雲明體](https://github.com/ButTaiwan/genwan-font/releases/tag/v2.100)。[透明字圖](static/brief/dawn)隨 Worker 提供，無須每天製圖。多段時間與一般內文由 LINE 排字。通知摘要保留日期、時段和機率變化。小雲的毛色設定不變，圖示只使用雲朵與貓掌日曆。
- 配色、欄位、標籤和連結在 [brief.mjs](src/brief.mjs)。部署時請保留 static 目錄，設定 AUDIO_BASE_URL 或 PUBLIC_ORIGIN 為提供這些圖檔的 HTTPS 根網址。沒有設定時會用純文字排版。手動查詢和每日推播共用天氣卡。
- 只在更換字型或圖示時才需執行[排字工具](tools/lettering.cjs)。把 GenWanMin2TW-SB.otf 放在專案以外，於專案根目錄執行 `npm install --no-save --package-lock=false @napi-rs/canvas@0.1.100` 和 `node tools/lettering.cjs /path/to/GenWanMin2TW-SB.otf`。部署不需要字型檔或繪圖套件。舊版 calendar.png 保留給已送出的卡片。

## 部署和驗證

在 Worker 的 Secrets 分別設定 `OWNER_DISTRICT` 和 `GUEST_DISTRICT`，填入支援的台北行政區全名（含「區」）。日常查詢、定時早報和備援查詢共用這份設定。預設區不會新增收件人，邀請配對成功後才啟用第二人的天氣。重新指定收件人時，請一併更新該位置的預設區。

主動聊天預設關閉。主收件人同意後，在名單模式、每日早報及免費 AI 都已啟用的 Worker 設定 Secret `OWNER_VISITS=on`。排程每 20 分鐘檢查一次，與早報分開。可選的 `OWNER_PERSON` 僅限主收件人指定的公開體壇人物，供相關對話辨別稱呼和搜尋公開新聞。換主收件人時先移除兩項設定，重新確認同意並重設 visits 的綁定。請勿將姓名、私人對話或金鑰提交到版本庫。

1. Node 24 執行 `npm test`。Render 相容層使用 Python 3.12，安裝 requirements.txt 後執行 `python -m unittest discover -s test`。本機測試使用模擬服務。
2. 在 Workers Free 設定 LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN。雙人模式另需 MORNING_KEY 和 DELIVERY_SEAL，後者用獨立的 32 個隨機位元組經 Base64 編碼。CAT_BIRTHDAY、KNOWN_DATE、MY_HOLIDAYS 為選填。所有個人設定放 Secrets。CAT_BIRTHDAY 用 YYYY-MM-DD，未填時不估生日。模型只會看到算好的年齡。
3. 用 Wrangler 部署 [wrangler.toml](wrangler.toml)，保留既有變數。AUDIO_BASE_URL 為自己的 HTTPS 根網址，CHAT_ROSTER 設為 on 可限制在完成核對的名單。單人模式可另限 YOUR_LINE_USER_ID。將 LINE webhook 指到 /callback，驗證空事件。
4. 在[早報備援庫](https://github.com/turtlelalala/XiaoYun-Line-bot-Pusher)設定名單並執行手動驗證。Worker 每天 08:17 投遞，08:29 與 08:37 重試未成功者。GitHub 預定 08:27 備援已登記直接 ID 者，可能延遲，中午起跳過。各次共用日期與角色的重試識別碼。更新共用程式後，同步調整三個相關庫 workflow 的固定版本。
5. 每次部署後在備援庫選 `weather`。正式 Worker 用預設區產生當日早報，若有設定第二人的區域，會一併驗證純天氣卡。LINE 只驗證格式。這項檢查不讀名單或聊天室偏好、不送訊息，公開紀錄只顯示預報來源。任一預報缺失就會失敗。開啟 Sol 後另可手動選 `vision`，用公開的日曆小圖和虛構對話驗證圖文理解，再讓 LINE 驗證兩則文字和貼圖。一天最多一次，計入 Sol 額度，沒有自動測試排程。
6. 如需切回 Render，使用 `gunicorn app:app`，先重驗 webhook。免費主機閒置會休眠，暫存 SQLite 重啟即失去狀態。切換入口前另行處理名單和推播，兩個平台不共用儲存空間。

## 隱私與用量

- /callback 核對 LINE 簽章。/schedule 和 /morning 只接受限時簽章，手動驗證不能發報。名單以加密代號保存。邀請須由收到邀請且符合指定顯示名稱的帳號在 30 天內回覆。暫停或封鎖會撤下加密收件代號。
- 每個聊天室各留最近八輪短文字，含短期遊戲內容。閒置 24 小時後清理，收回訊息、封鎖或傳「忘掉剛才」可清除對話與遊戲。地點和訂閱偏好分開存放。照片、音檔不寫入資料庫。搜尋僅傳查詢詞，請勿輸入個資。免費搜尋使用 Google News RSS 或維基百科。
- Workers AI 看圖時只收照片和需要查證的問題，不附聊天紀錄。一般分享照片時，再用畫面重點、當次訊息與同一聊天室最近兩輪對話接話，不附圖片。這比一般聊天多用一次模型額度，回覆也可能較慢。明確要求讀字或數字時會直接回覆辨識結果，避免轉述時改字。
- 追問照片需設定 DELIVERY_SEAL。加密的 LINE 訊息代號和照片問答五分鐘後失效，換圖會清掉上一張的問答。照片、模型內部的畫面摘要都不寫入資料庫。
- `FREE_AI=on` 時，第二位收件人、未啟用 Sol 的聊天室及 Sol 備援使用 Workers AI 的 [Qwen 3.8 27B](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/) 聊天和看圖，語音用 Whisper。一般聊天最多帶最近八輪短對話，長訊息優先留最近幾輪。每人每天最多 180 則用到 Workers AI 的訊息，主動聊天共用，台灣時間午夜重算。選單、遊戲、校曆與天氣不計入。
- Workers AI 的[每日免費額度](https://developers.cloudflare.com/workers-ai/platform/pricing/)由帳戶共用。收到明確的額度拒絕時，小雲最多暫停該服務 10 分鐘，若先到台灣時間早上 8 點就提早結束等待。之後有需要時才再試，不在背景輪詢。恢復時間以服務實際回應為準。一般忙線不會觸發這段等待。
- 回覆前會比對最近四輪，略過重複的回答和空泛的接話。模型無法使用時，小雲可以接續簡單的招呼和互動。接不上就說明原因，同一則額度提醒兩分鐘內不連發。回覆失敗不轉成推播。

### 主收件人的 Sol 聊天與照片

預設關閉。啟用後，主收件人的聊天優先用 [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)，推理強度 `low`。透過 Responses API 傳角色設定、當句及至多八輪短對話，包括遊戲、主動開場、照片問答和貼圖含意。近期文字共用原有字數限制，請求過長會先移除較早的內容。看圖時同一次附上這張圖，單純讀字時省略前文。設定 `store: false`。第二人、語音、搜尋、推播及固定指令不使用這把金鑰。Sol 失敗、重複、額度不足或到期時改用免費備援。

1. 確認 [API 補助](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions)、到期日和帳戶扣款設定。只在 Worker Secrets 設 `OPENAI_API_KEY`、`OPENAI_MODE=sol-low` 和含時區的 `OPENAI_GRANT_UNTIL`。使用有期限和支出上限的 Responses 專用金鑰，名單比對 owner，單人模式比對 `YOUR_LINE_USER_ID`。舊 Render 不啟用。
2. 可在 Worker Secrets 設 `OPENAI_GRANT_USD`，以美元正數指定整期上限，最多兩位小數。設定後只按本期金額控管 Sol，取消每日金額和所有次數限制。文字、貼圖、照片和手動圖文驗證共用預算。調整金額時保留原到期字串，才能沿用本期帳本。跨日和清除對話都不會重置用量。
3. 金額為零或格式錯誤時停用 Sol。未設這個 Secret 的部署沿用原限制，每個台北曆日最多 24 次及 US$0.048，同一補助期間最多 480 次及 US$0.96。

每次呼叫前按文字大小、圖片和最多 384 個輸出 tokens 預留。預留不足時逐輪省略較早的對話，一般文字必要時縮到 256 個輸出 tokens，保留角色設定和 low 推理。照片預留量不變。能容納時才向 Sol 發一次請求。回傳用量後按[標準費率](https://developers.openai.com/api/docs/pricing/)保守估算，輸入採較高的短期快取寫入費率，輸出含推理。逾時或缺用量時保留全額。

授權或額度錯誤會暫停六小時。到期不自動展延。程式無法查詢共享帳戶的補助餘額或阻止帳戶使用其他付款方式。
