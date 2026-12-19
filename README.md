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

語音訊息會提示辨識服務優先使用台灣繁體中文。直接說「小雲，台北明天要帶傘嗎？」就能看預報。語音要求更改城市、暫停或恢復早報、清除對話及上網搜尋時，請先看轉寫結果。點確認按鈕才會執行，聽錯可以直接重說。語音辨識仍可能出錯。

天氣來自 [Open-Meteo](https://open-meteo.com/)，適用於個人非商業用途。日期按台北時區計算。收錄[台大 115 學年](https://m.ntu.edu.tw/service/calendar/v30/calendar.html)的主要教學日程及[台灣 2026、2027 年辦公日曆](https://www.dgpa.gov.tw/information?pid=12983&uid=41)。彈性週和寒暑假可能重疊，各科依授課教師公告。每年更新 src/calendar.mjs 及測試。未收錄的年度會提示。額外的馬來西亞日期可在 MY_HOLIDAYS 傳入以 ISO 日期為鍵、節名為值的 JSON 物件，不會當成台灣放假。

## 執行與隱私

兩種後端擇一。使用 LINE Messaging API 的 /callback，先驗證簽章。只回覆一對一事件，不在群組運作，不用推播補發失敗的回覆。只有 GET /healthz、首頁和貓叫音檔公開提供讀取。/morning 僅接受限時簽章，與獨立推播庫在雙方的 Secrets 設定同一組隨機 MORNING_KEY。只回傳對應代號的預報偏好與排程狀態。請勿把設定值、私聊內容或金鑰寫進版本庫、日誌或 Actions 輸入欄。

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

Cloudflare Cron 每天台北時間 08:17 送出，08:37 重試當天未成功的排程。已送達 LINE API 的請求會跳過。訂閱者可以追問「那明天呢？」或「要帶傘嗎？」。直接查詢一次其他城市後，短時間內接續問天氣會沿用剛查的城市，原來的早報地點不變。

- 在 Worker 設定 CHAT_ROSTER 為 on 時，僅回覆主收件人和完成配對的第二人。主收件人需先在 Pusher 執行驗證。啟用前請設定 DELIVERY_SEAL，值為 32 隨機位元組的 Base64。兩端都要設定 MORNING_KEY，選填 KNOWN_DATE。
- Pusher 在使用者明確設定的名單通過官方 API 核對後，可用簽章與加密傳送收件代號。Worker 以獨立密鑰加密保存。手動驗證可更新名單，不能觸發推播。
- 沒有第二位的可用 ID 時，可以用 30 天內有效的邀請。只有 LINE 簽章正確的私訊、對應的 LINE 檔案與收到的邀請碼都吻合，才會綁定唯一的次要收件人。配對後識別固定帳號，改名不影響收件。單純新增好友不會訂閱。暫停或封鎖會撤下加密收件代號。兩個聊天室各自保存城市及短期記憶，第二位只收天氣早報。
- 備援排程共用日期和角色對應的 LINE retry key。/schedule 限經簽署的名單同步，/morning 限簽署的狀態查詢，都無法手動觸發推送。變更名單或關閉時，在 Pusher 手動執行 validate 以同步設定。
