# 小雲的窗台

問完「明天台大天氣」，再問「那晚上七點呢？」小雲會接著查剛才的地點。這個 LINE Bot 也會整理校曆、發送早報，還能陪你玩一局接球。

[使用指令](#使用指令) · [在本機試玩](docs/quickstart.md) · [系統架構](docs/architecture.md) · [維護入口](#維護入口) · [部署和驗證](#部署和驗證) · [隱私與用量](#隱私與用量)

![小雲的早報示意。合成預報顯示信義區 09 至 15 時容易下雨，日曆列出接下來的校務活動與假日。](docs/assets/morning-brief.png)

<sub>以合成天氣資料與公開校曆製作的版面示意。[重現早報內容](docs/quickstart.md#重現首頁的早報)</sub>

## 小雲系列

這裡是主程式。想看其他功能時，可以從下表直接找到對應的程式庫。

| 想做的事 | 專案 | 執行範圍 |
| --- | --- | --- |
| 跟小雲聊天、玩球、查天氣 | **小雲的窗台**（本庫） | LINE 回覆、個人偏好與早報排程 |
| 看明天的降雨時段 | [天氣預覽](https://github.com/turtlelalala/XiaoYun-Line-bot-Daily-Broadcast) | 只印出台北信義區的預報摘要 |
| 看放假和考試日期 | [校曆與假日預覽](https://github.com/turtlelalala/XiaoYun-Line-bot-Holiday-Broadcast) | 只列今天及未來 31 天的公開日程 |
| 查名單、排程與漏送 | [早報備援](https://github.com/turtlelalala/XiaoYun-Line-bot-Pusher) | 核對設定，符合條件才補送 |

## 使用指令

小雲是綠眼睛的黑白賓士貓。直接叫「小雲」，牠會應聲。傳「找小雲」開窗邊的互動卡，傳「功能」看選單。

| 想做的事 | 可以傳 |
| --- | --- |
| 看哪段時間會下雨 | 幾點會下雨、明天台大天氣、那晚上七點呢 |
| 變更預報點 | 更換城市、天氣設為大安區、清除地點 |
| 查校曆與假日 | 期末考週、台大什麼時候放寒假、12/25 放假嗎 |
| 跟小雲玩 | 玩球、小雲狀態、紙箱、餵小雲、陪我一下、呼嚕 |
| 查公開資料 | 查一下 賓士貓、查一下 最新天文新聞 |
| 控制聊天與推播 | 功能、忘掉剛才、暫停早報、恢復早報 |

直接傳「我的天氣」就看自己的預報點。指名別區只查一次，十五分鐘內可接著問同一個地方。「天氣設為大安區」同時改自己的早報和查詢地點。「清除地點」回到自己的預設區，另一人的設定不受影響。傳 LINE 位置會先顯示附近預報點，再由你確認。只存選定的地名，不存座標、地址或追蹤行蹤。語音也能查。涉及改設定、清記憶、搜尋的語音要求，需點按確認才生效。

## 跟小雲說話

牠慢熟，熟了會自己跑來鬧你。撲空了還想試，被誇會有點不好意思。你說累，牠也可以安靜待著。

「我回來了」「摸摸」和「陪我一下」會接著前面聊。只有點按或輸入完整的遊戲指令才會開卡片。「紙箱都破了，你還要睡？」是聊天。剛才玩的內容和結果可在十五分鐘內接著問，戰績保留到本次對話清除為止。舊的「白球」按鈕仍可用。

## 早報怎麼讀

第一張顯示預報地點、容易遇雨的時間、降雨機率變化及氣溫。主收件人向左滑能看日曆，第二人只收到自己的天氣。沒有全體廣播。日期和時間使用台北時區。

- 支援台北 12 區。「台北天氣」優先使用自己選的台北行政區，其次用個人預設區，兩者都沒設定才用信義區。「台大天氣」取大安區。[中央氣象署鄉鎮預報](https://www.cwa.gov.tw/V8/C/W/Town/Town.html)每三小時一段，問晚上七點時會顯示涵蓋七點的時段，卡片可點回預報或[雷達回波](https://www.cwa.gov.tw/V8/C/W/OBS_Radar.html)。早報只算當下起尚未結束的時段。
- 氣象署公開表格過期、缺漏或改版時，以及其他城市，使用 [Open-Meteo](https://open-meteo.com/en/docs) 的逐時預報。每個整點的降水機率對應前一小時。圖表取每三小時的最高值，標題按逐時計算。兩個來源各自計算，不混用。Open-Meteo 免費服務限非商業用途。
- 以 60% 以上的連續時段為主，未達時才標示 30% 以上的可能時段。這是卡片的篩選規則。機率無法推知整段都在下雨、雨量或確切停雨時間。分時資料不足時只列全日數字。主動查詢遇到斷線時會附預報連結。
- 早報會重試到 08:37。如果仍拿不到預報，主收件人會收到日曆、預報連結和「再查天氣」按鈕。只訂天氣的人略過該次推播。
- 日曆收錄[台大 115 學年度](https://m.ntu.edu.tw/service/calendar/v30/calendar.html)的教學重點及[政府辦公日曆](https://www.dgpa.gov.tw/information?pid=12983&uid=41)的 2026、2027 年假日，請在學年與年度交替前更新。各科考試以老師公告為準。選填馬來西亞假期前，單人模式請用 YOUR_LINE_USER_ID 限制使用者，雙人模式請開啟 CHAT_ROSTER 並核對名單。未限制使用者時，請勿填入私人行程。

## 維護入口

| 想改的部分 | 檔案 |
| --- | --- |
| 預報來源、城市、判讀時段 | [forecast](src/forecast.mjs)、[places](src/places.mjs)、[rain](src/rain.mjs) |
| 查天氣、校曆、早報內容、版面 | [weather](src/weather.mjs)、[calendar](src/calendar.mjs)、[digest](src/digest.mjs)、[brief](src/brief.mjs) |
| 性格、對話、遊戲 | [character](src/character.mjs)、[respond](src/respond.mjs)、[cat](src/cat.mjs) |
| 模型與搜尋、語音與圖片 | [voice](src/voice.mjs)、[speech](src/speech.mjs)、[media](src/media.mjs) |
| 收件、去重、用量、發送 | [worker](src/worker.mjs)、[line](src/line.mjs)、[line-api](src/line-api.mjs)、[delivery](src/delivery.mjs) |
| 名單、偏好與密鑰處理 | [schedule](src/schedule.mjs)、[preferences](src/preferences.mjs)、[vault](src/vault.mjs) |

## 早報版面

[LINE Flex Message](https://developers.line.biz/en/docs/messaging-api/flex-message-layout/) 的天氣卡用霧藍到淡紫的漸層，日曆用杏桃到粉紫。天氣卡先列位置、天氣和氣溫，再放大容易遇雨的時段。機率標在各欄上方，欄位較窄時百分號移到圖表標題。日曆只加粗最近一筆行程。

- 兩張卡的標題、單一降雨或降雪時段的起訖時間和日曆日期數字採用[源雲明體](https://github.com/ButTaiwan/genwan-font/releases/tag/v2.100)。[透明字圖](static/brief/dawn)隨 Worker 提供，無須每天製圖。多段時間與一般內文由 LINE 排字。通知摘要保留日期、時段和機率變化。小雲的毛色設定不變，圖示只使用雲朵與貓掌日曆。
- 配色、欄位、標籤和連結在 [brief.mjs](src/brief.mjs)。部署時請保留 static 目錄，設定 AUDIO_BASE_URL 或 PUBLIC_ORIGIN 為提供這些圖檔的 HTTPS 根網址。沒有設定時會用純文字排版。手動查詢和每日推播共用天氣卡。
- 只在更換字型或圖示時才需執行[排字工具](tools/lettering.cjs)。把 GenWanMin2TW-SB.otf 放在專案以外，於專案根目錄執行 `npm install --no-save --package-lock=false @napi-rs/canvas@0.1.100` 和 `node tools/lettering.cjs /path/to/GenWanMin2TW-SB.otf`。部署不需要字型檔或繪圖套件。舊版 calendar.png 保留給已送出的卡片。

## 部署和驗證

在 Worker 的 Secrets 分別設定 `OWNER_DISTRICT` 和 `GUEST_DISTRICT`，填入支援的台北行政區全名（含「區」）。日常查詢、定時早報和備援查詢共用這份設定。預設區不會新增收件人，邀請配對成功後才啟用第二人的天氣。重新指定收件人時，請一併更新該位置的預設區。

1. Node 24 執行 `npm test`。Render 相容層使用 Python 3.12，安裝 requirements.txt 後執行 `python -m unittest discover -s test`。本機測試使用模擬服務。
2. 在 Workers Free 設定 LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN。使用備援庫登記早報排程時，無論一人或兩人都另需 MORNING_KEY 和 DELIVERY_SEAL，後者用獨立的 32 個隨機位元組經 Base64 編碼。CAT_BIRTHDAY、KNOWN_DATE、MY_HOLIDAYS 為選填。所有個人設定放 Secrets。CAT_BIRTHDAY 用 YYYY-MM-DD，未填時不估生日。模型只會看到算好的年齡。
3. 用 Wrangler 部署 [wrangler.toml](wrangler.toml)，保留既有變數。AUDIO_BASE_URL 為自己的 HTTPS 根網址，CHAT_ROSTER 設為 on 可限制在完成核對的名單。單人模式可另限 YOUR_LINE_USER_ID。將 LINE webhook 指到 /callback，驗證空事件。
4. 在[早報備援庫](https://github.com/turtlelalala/XiaoYun-Line-bot-Pusher)設定名單並執行手動驗證。Worker 每天 08:17 投遞，08:29 與 08:37 重試未成功者。GitHub 預定 08:27 備援已登記直接 ID 者，可能延遲，中午起跳過。各次共用日期與角色的重試識別碼。更新共用程式後，同步調整三個相關庫 workflow 的固定版本。
5. 每次部署後在備援庫選 `weather`。正式 Worker 用預設區產生當日早報，若有設定第二人的區域，會一併驗證純天氣卡。LINE 只驗證格式。這項檢查不讀名單或聊天室偏好、不送訊息，公開紀錄只顯示預報來源。任一預報缺失就會失敗。
6. 如需切回 Render，使用 `gunicorn app:app`，先重驗 webhook。免費主機閒置會休眠，暫存 SQLite 重啟即失去狀態。切換入口前另行處理名單和推播，兩個平台不共用儲存空間。

## 隱私與用量

- /callback 核對 LINE 簽章。/schedule 和 /morning 只接受限時簽章，手動驗證不能發報。名單以加密代號保存。邀請須由收到邀請且符合指定顯示名稱的帳號在 30 天內回覆。暫停或封鎖會撤下加密收件代號。
- 每個聊天室各留最近八輪短文字，含短期遊戲內容。閒置 24 小時後清理，收回訊息、封鎖或傳「忘掉剛才」可清除對話與遊戲。地點和訂閱偏好分開存放。照片、音檔不寫入資料庫。搜尋僅傳查詢詞，請勿輸入個資。免費搜尋使用 Google News RSS 或維基百科。
- FREE_AI 設為 on 時，聊天由 Workers AI 的 [Qwen 3.8 27B](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/) 使用 low 推理，照片用 Gemma 4，語音用 Whisper。相關內容會交給模型服務。遇到逾時或[免費額度](https://developers.cloudflare.com/workers-ai/platform/pricing/)用完時，聊天改用本地短回覆，遊戲、校曆與天氣各自運作。一般回覆只用 reply token，失敗不轉成推播。
- OpenAI Responses API 預設關閉。只有確認有補助且不會自動扣款的獨立單人環境才考慮使用。需 YOUR_LINE_USER_ID、OPENAI_API_KEY、OPENAI_MODE 設為 grants 及含時區的 OPENAI_GRANT_UNTIL。預扣估值無法替代帳戶實際計費控制。
