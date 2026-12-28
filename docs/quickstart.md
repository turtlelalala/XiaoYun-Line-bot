# 在本機認識小雲

[回到小雲的窗台](../README.md) · [讀系統架構](architecture.md) · [查看測試目錄](../test)

要改對話、選單或天氣卡，可以先在本機看到結果。以下使用 Node.js 24 和專案裡的模擬資料，不需要 LINE 帳號、API 金鑰或正式排程。指令以 Bash 為例。

## 準備工作目錄

```sh
git clone https://github.com/turtlelalala/XiaoYun-Line-bot.git
cd XiaoYun-Line-bot
node --version
npm test
```

已有工作副本就從第三行開始。主程式的 [package.json](../package.json) 沒有需要另外安裝的 npm 套件。只有重新製作字圖時才用到[排字工具](../tools/lettering.cjs)。

## 跟小雲玩兩局

試試連續兩次假裝丟球。下面直接把文字事件交給 [respond](../src/respond.mjs)，讓兩局共用同一份對話狀態。時間固定，對外請求則會被攔下。

```sh
node --input-type=module <<'JS'
import { respond } from "./src/respond.mjs";

const state = {};
const io = {
  now: new Date("2026-12-20T08:17:00+08:00"),
  fetch() { throw new Error("Offline example"); },
};
for (const text of ["玩球", "假裝把球丟出去", "再一局", "假裝把球丟出去", "小雲狀態"]) {
  const event = { type: "message", message: { type: "text", text } };
  const [answer] = await respond(event, state, {}, io);
  console.log(text, "→", answer.text ?? answer.altText);
}
JS
```

第一局牠跑了兩步才回頭。第二局牠會說「還在你手裡啊。」最後的戰績是兩局一勝。想看為什麼同一招會失效，可以讀 [cat.mjs](../src/cat.mjs) 的 `chase`，再對照[對話測試](../test/conversation.test.mjs)。

## 重現首頁的早報

首頁插圖用固定日期、合成的分時降雨機率與公開校曆，依 Flex Message 內容排版。各裝置的 LINE 字距與換行可能不同。下列指令會產生同一組內容的通知摘要與字圖清單。

```sh
node --input-type=module <<'JS'
import { digest } from "./src/digest.mjs";
const weather = {
  place: "台北・信義區", source: "中央氣象署", url: "https://www.cwa.gov.tw/",
  min: 14, max: 19, degrees: "14–19°C", condition: "短暫雨", rain: 85,
  periods: [25, 65, 85, 40, 20, 10].map((rain, i) => ({
    start: 6 + 3 * i, end: 9 + 3 * i, rain,
  })),
};
const [message] = await digest("2026-12-20", { PUBLIC_ORIGIN: "https://example.com" }, {
  forecasts: new Map([["台北", weather]]),
  fetch() { throw new Error("Offline example"); },
});
console.log(message.altText);
function images(node) {
  if (node.type === "image") return [node.url.split("/").at(-1)];
  if (node.body) return images(node.body);
  return (node.contents ?? []).flatMap(images);
}
console.log(images(message.contents).join(", "));
JS
```

09 時和 12 時兩欄都達 60%，因此會合併成 **09:00–15:00**。把 12 時的 85 改成 15，再把 18 時的 20 改成 80，便會看到兩段分開的時間。資料來源名稱只是測試欄位，這段程式不查即時預報。

## 按修改範圍跑測試

| 修改內容 | 在根目錄執行 |
| --- | --- |
| 遊戲、短期對話 | `node --test test/conversation.test.mjs` |
| 預報解析、查詢地點 | `node --test test/forecast.test.mjs test/places.test.mjs` |
| 校曆、卡片及分時摘要 | `node --test test/calendar.test.mjs test/brief.test.mjs test/digest.test.mjs` |
| 事件與訂閱 | `node --test test/webhook.test.mjs test/line.test.mjs test/schedule.test.mjs test/invite.test.mjs` |
| 全部 JavaScript 測試 | `npm test` |

### Flask 相容入口

若修改 [app.py](../app.py) 或 [Node 橋接](../src/render.mjs)，另用 Python 3.12 執行以下檢查。首次安裝需連網下載依賴。請使用新的虛擬環境，已有環境可直接使用對應的 Python。

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m pip check
.venv/bin/python -m unittest discover -s test -v
```

Windows 的虛擬環境使用 `.venv\Scripts\python.exe`。若找不到 Node 執行檔，先核對 Python 環境是否已安裝 [requirements.txt](../requirements.txt) 中的套件。若 JavaScript 測試找不到 `node:sqlite`，先檢查終端機使用的 Node 版本。

## 從測試到正式環境

本機測試無法判斷正式服務是否能連到氣象來源。需要驗證部署時，先讀[部署和驗證](../README.md#部署和驗證)。備援庫的 `weather` 會連到正式服務驗證格式，`validate` 和 `webhook` 會同步排程。純文字或排版修改可先停在本機測試。
