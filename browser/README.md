# 小寻云端浏览器

Render 上的一个小网页服务：给个网址，它用 Chromium 打开，回标题、正文，或者截图。

## 在 Render 上跑
1. Render → New → **Web Service** → 选 `2007nan/xiaoxun-workspace` 这个仓库。
2. Root Directory 填 `browser`。
   - Runtime: **Node**
   - Build Command: `npm install && npx playwright install chromium`
   - Start Command: `node server.js`
3. 部署完会得到一个 https://xxx.onrender.com。

## 测一下
- `https://xxx.onrender.com/` → `xiaoxun browser is up`
- `https://xxx.onrender.com/open?url=https://example.com` → { ok, title, text }
- `https://xxx.onrender.com/shot?url=https://example.com` → png

## 注意
- 免费档 512MB 内存，Chromium 可能撑不住。真崩了就算了，或者升一档。
