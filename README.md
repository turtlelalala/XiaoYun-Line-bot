# 小雲的窗台

一隻白手套、綠眼睛的賓士貓。在 LINE 一對一聊天室打「小雲」開門，或直接說話。

| 想做的事 | 可以傳 |
| --- | --- |
| 玩一局、看戰績 | 白球、小雲狀態 |
| 翻出藏起來的東西 | 紙箱、小雲的秘密、餵小雲 |
| 找個伴 | 陪我一下、我回來了、呼嚕、貓照片 |
| 出門前看一下 | 台北天氣、明天要帶傘嗎、12/25 放假嗎、台大行事曆 |
| 查公開資料 | 查一下 乒乓球、查一下 最新國際新聞 |
| 看操作或清除記錄 | 功能、忘掉剛才 |

預設台北。「更換城市」可以選城市或傳一次 LINE 位置，由自己確認最近的預報點。「台南天氣」只查一次。「天氣設為台南」才會改成每次查詢及早報都用台南。只保存城市，不保存經緯度或地址。可用「清除地點」清除。可說「暫停早報」或「恢復早報」，恢復只適用於收件名單上的人。位置和早報偏好與短期聊天記憶分開存放，封鎖時清除城市並停止推送。

天氣來自 [Open-Meteo](https://open-meteo.com/)，適用於個人非商業用途。日期按台北時區計算。收錄[台大 115 學年](https://m.ntu.edu.tw/service/calendar/v30/calendar.html)的主要教學日程及[台灣 2026、2027 年辦公日曆](https://www.dgpa.gov.tw/information?pid=12983&uid=41)。彈性週和寒暑假可能重疊，各科依授課教師公告。每年更新 src/calendar.mjs 及測試。未收錄的年度會提示。額外的馬來西亞日期可在 MY_HOLIDAYS 傳入以 ISO 日期為鍵、節名為值的 JSON 物件，不會當成台灣放假。

## 執行與隱私

兩種後端擇一。使用 LINE Messaging API 的 /callback，先驗證簽章。只回覆一對一事件，不在群組運作，不用推播補發失敗的回覆。只有 GET /healthz、首頁和貓叫音檔公開提供讀取。/morning 僅接受限時簽章，與獨立推播庫在雙方的 Secrets 設定同一組隨機 MORNING_KEY。只回傳指定匿名識別碼的城市與暫停狀態。請勿把設定值、私聊內容或金鑰寫進版本庫、日誌或 Actions 輸入欄。

- Render Python 3.12 可使用 pip install -r requirements.txt 和 gunicorn app:app。程式會叫用套件內的 Node 24，無須常駐喚醒。免費主機閒置會休眠，冷啟動可能錯過回覆時限。暫存 SQLite 屬單程序，重啟即失去狀態。
- Cloudflare Workers 可用 Wrangler 部署 wrangler.toml，使用 SQLite Durable Object 和靜態音檔。先檢查帳戶為 Workers Free。用私密設定提供 AUDIO_BASE_URL 為自己的 HTTPS 根網址。正式切換前先用 LINE 測試端點驗證回傳 200。
- 必要 Secrets 為 LINE_CHANNEL_ACCESS_TOKEN 及 LINE_CHANNEL_SECRET。設定 YOUR_LINE_USER_ID 會限本人使用。選填 PEXELS_API_KEY、CAT_BIRTHDAY。預設只使用固定互動、公開查詢與本地回應。主動訊息由獨立 Pusher 管理，預設關閉。
- 每個對話以加密雜湊識別，最多保留八輪簡短文字。閒置 24 小時後下次處理時清理，Worker 另有定時清理。收回訊息、封鎖或傳「忘掉剛才」將清除該對話狀態。去重與用量計數分開管理。照片與聲音不寫入資料庫。
- 查詢會交給搜尋服務。只用公開關鍵字，請勿輸入個資。未啟用模型時，新聞使用 Google News RSS，百科使用維基百科並附連結。查不到內容便回覆查詢連結。貓照片可選用 Pexels 或 Wikimedia Commons，訊息中標示作者與出處。
- Workers Free 確認後設 FREE_AI 為 on，文字用 Workers AI 的 GPT-OSS 120B，圖片用 Gemma 4，語音用 Whisper。使用量由平台限制，超額時退回本地模式。啟用模型表示會將需要處理的內容交給該模型服務。
- 選配 OpenAI Responses API 使用 GPT-6.2 Sol medium。需有有效的補助額度、無法自動扣款的組織、本人 ID、OPENAI_API_KEY、OPENAI_MODE 設為 grants，並填入含時區的 OPENAI_GRANT_UNTIL。過期後預設停用。每次先預扣估值，成功且用量可用時依 token 與一次搜尋費並加兩成估算。OPENAI_LIMIT_CENTS 預設 3000，上限 4500。這是程式內保護，無法得知帳戶餘額或其他應用的使用量。需要持久計數時使用 Worker。餘額不明時不要開啟。

## 測試

Node 24 執行 npm test。Python 3.12 安裝 requirements.txt 後執行 python -m unittest discover -s test。所有自動測試均使用模擬事件，不使用正式憑證，也不會發送訊息。

## 早報排程

Cloudflare Cron 於台北 08:17 處理已配對的對話。Pusher 的簽章設定只含主要及選填第二位的代號，啟用時需要額外設定私密的 DELIVERY_SEAL，使用 32 隨機位元組的 Base64。確認推播名單後，收件人下次主動私訊、且 LINE 簽章正確時，才會在私密儲存區加密保存傳送所需的 ID。不會因為有人加入好友就替對方訂閱。更換名單會移除舊配對，封鎖或暫停早報也會移除加密 ID。啟用後請同步維護兩端的選填 KNOWN_DATE。

備援排程使用相同的日期和 LINE retry key。當天已送出的收件人會跳過。/schedule 限經簽署的名單同步，/morning 只會回傳該代號的城市、暫停和當天送達請求狀態。兩個端點皆不可用於手動推播。變更名單或關閉時，在 Pusher 手動執行 validate 以同步設定。
