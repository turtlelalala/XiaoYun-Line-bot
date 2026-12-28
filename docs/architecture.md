# 一則對話與一份早報

[回到小雲的窗台](../README.md) · [在本機試玩](quickstart.md) · [隱私與用量](../README.md#隱私與用量)

小雲有兩種發送時機。有人傳訊息，程式用當次的 reply token 回覆。早報則按訂閱偏好和時段主動發送。兩條路徑共用預報與卡片程式，投遞條件不同。

## 對話如何接續

```mermaid
flowchart TD
    L["LINE 傳入事件"] --> W["Worker · POST /callback"]
    W --> V{"大小、簽章與 events 陣列"}
    V -->|不符| X["拒絕請求"]
    V -->|通過| I["Inbox · 依使用者排隊"]
    I --> H["line.mjs · 去重與讀取偏好"]
    H <--> S[("Durable Object 的 SQLite")]
    H --> R["respond.mjs · 分辨指令"]
    R --> Q["天氣與日曆"]
    R --> C["遊戲與對話"]
    Q --> M["訊息與互動卡"]
    C --> M
    M --> A["LINE Reply API"]
```

[Worker](../src/worker.mjs) 接收請求後，在背景把符合條件的事件送到 Inbox。同一聊天室依序處理，其他聊天室可以並行。入口回傳 200 代表已收件，後續回覆仍可能失敗。

問「明天台大天氣」時，[地點判讀](../src/places.mjs)會將台大對應到大安區。十五分鐘內接著問「那晚上七點呢？」，[天氣查詢](../src/weather.mjs)會沿用上一筆地點和日期，選取涵蓋 19 時的預報區間。可對照[追問測試](../test/forecast.test.mjs#L133-L142)。直接傳「天氣設為大安區」會保存設定，分享 LINE 位置則要先[確認預報點](../test/places.test.mjs)。

[Flask 入口](../app.py)透過 [render.mjs](../src/render.mjs) 呼叫同一套 [LINE 事件處理](../src/line.mjs)。它使用自己的 SQLite，與 Worker 的資料分開。

## 早報如何選擇內容

```mermaid
flowchart TD
    A["Worker 排程"] --> B["讀取今日尚未完成的訂閱"]
    B --> C{"時段、模式與額度允許？"}
    C -->|否| S["本次略過"]
    C -->|是| D["依城市取得預報"]
    D --> E{"取得可用預報？"}
    E -->|是| F["天氣卡 · 主收件人另有日曆"]
    E -->|否| G{"已到 08:37 且為主收件人？"}
    G -->|否| S
    G -->|是| K["僅提供日曆和重查入口"]
    F --> H{"重查偏好仍可發送？"}
    K --> H
    H -->|否| S
    H -->|是| P["LINE Push API"]
    P --> R["受理或確認重複時記錄日期"]
```

台北時間 **08:17** 由 Worker 開始投遞。**08:27** 是 [GitHub 備援][pusher]的預定時間，只涵蓋直接登記的收件人。**08:29、08:37** 由 Worker 再檢查未成功者。這些時間是排程，實際執行可能延遲。

- [schedule.mjs](../src/schedule.mjs) 讀取訂閱狀態並記錄 Worker 的投遞結果。
- [delivery.mjs](../src/delivery.mjs) 在同一批次共用城市預報與額度檢查，投遞前再次確認偏好。Worker 與備援依日期和收件角色使用相同的重試識別碼。
- [digest.mjs](../src/digest.mjs) 決定要放入哪些內容，[brief.mjs](../src/brief.mjs) 組合 LINE Flex Message。預報不完整時不會憑空補出雨段。

## 三個共用核心的專案

| 專案 | 檢查內容 | 是否可能送出 LINE 訊息 |
| --- | --- | --- |
| [天氣預覽][weather] | 在 Node.js 預覽台北信義區明天的通知摘要 | 否 |
| [校曆預覽][calendar] | 列出今天與接下來 31 天的公開日程 | 否 |
| [早報備援][pusher] | 核對名單、同步設定、在排程中檢查漏送 | 只有符合條件的排程事件 |

三個專案都從本庫的特定提交載入 `src/`。若預覽與主程式結果不同，先看各 workflow 中第二次 checkout 的 `ref`，再確認日期、城市與執行環境。修改共用模組時，先在本庫測試，再逐一核對下列版本指標與各庫 README 的版本連結。

[天氣 workflow](https://github.com/turtlelalala/XiaoYun-Line-bot-Daily-Broadcast/blob/main/.github/workflows/daily_xiaoyun_broadcast.yml) · [校曆 workflow](https://github.com/turtlelalala/XiaoYun-Line-bot-Holiday-Broadcast/blob/main/.github/workflows/holiday_broadcast.yml) · [備援 workflow](https://github.com/turtlelalala/XiaoYun-Line-bot-Pusher/blob/main/.github/workflows/daily_push.yml)

[weather]: https://github.com/turtlelalala/XiaoYun-Line-bot-Daily-Broadcast
[calendar]: https://github.com/turtlelalala/XiaoYun-Line-bot-Holiday-Broadcast
[pusher]: https://github.com/turtlelalala/XiaoYun-Line-bot-Pusher
