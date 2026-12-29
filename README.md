# 組內互評平台

- `index.html`：填答網頁與教師後台，由 GitHub Pages 提供。
- `apps-script/Code.gs`：後端程式，貼到 Google 試算表的 Apps Script。
- `source/`：產生 `index.html` 的原始檔（`cd source/official && python3 build.py <qrcode-generator 1.4.4 的 qrcode.js>`，輸出到 `source/pages/`）。

名單、評分與密碼都只存在老師的 Google 試算表。請勿把名單或成績檔放進這個儲存庫。
