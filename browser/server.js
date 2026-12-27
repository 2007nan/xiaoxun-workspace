// 小寻云端浏览器 · Render Web Service
// 2026-12-27
// 加：持久 context（登录态）+ /qr 二维码截图 + /state 导出 + /restore 恢复

import http from 'node:http';

process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
const { chromium } = await import('playwright');

const PORT = process.env.PORT || 10000;
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

let browser = null;
let context = null;
let savedState = null;

async function getBrowser() {
  if (!browser) {
    browser = await chromium.launch({
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    });
  }
  return browser;
}

async function getContext() {
  if (context) return context;
  const b = await getBrowser();
  const opts = {
    viewport: { width: 390, height: 844 },
    userAgent: UA
  };
  if (savedState) opts.storageState = savedState;
  context = await b.newContext(opts);
  return context;
}

async function openPage(url) {
  const ctx = await getContext();
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(2000);
  return page;
}

function json(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  try {
    if (u.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('xiaoxun browser is up');
      return;
    }

    if (u.pathname === '/open') {
      const target = u.searchParams.get('url');
      if (!target) { json(res, 400, { ok: false, error: 'need ?url=' }); return; }
      const page = await openPage(target);
      const title = await page.title();
      const text = await page.evaluate(() => (document.body ? document.body.innerText : '').slice(0, 30000));
      await page.close();
      json(res, 200, { ok: true, title, text });
      return;
    }

    if (u.pathname === '/shot') {
      const target = u.searchParams.get('url');
      if (!target) { json(res, 400, { ok: false, error: 'need ?url=' }); return; }
      const page = await openPage(target);
      const buf = await page.screenshot({ type: 'png', fullPage: false });
      await page.close();
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(buf);
      return;
    }

    // 打开小红书，点登录，截二维码（png）
    if (u.pathname === '/qr') {
      const ctx = await getContext();
      const page = await ctx.newPage();
      await page.goto('https://www.xiaohongshu.com/explore', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(1500);
      try {
        await page.getByText('登录', { exact: true }).first().click({ timeout: 3000 });
      } catch (e) {}
      await page.waitForTimeout(2500);
      const buf = await page.screenshot({ type: 'png' });
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
      res.end(buf);
      return;
    }

    // 导出登录态
    if (u.pathname === '/state') {
      const ctx = await getContext();
      const st = await ctx.storageState();
      const n = (st.cookies || []).length;
      json(res, 200, { ok: true, cookieCount: n, state: st });
      return;
    }

    // 恢复登录态（POST body 为 storageState JSON）
    if (u.pathname === '/restore' && req.method === 'POST') {
      const body = await readBody(req);
      const st = JSON.parse(body);
      savedState = st;
      if (context) { try { await context.close(); } catch (e) {} context = null; }
      json(res, 200, { ok: true });
      return;
    }

    json(res, 404, { ok: false, error: 'not found' });
  } catch (e) {
    json(res, 500, { ok: false, error: String(e) });
  }
});

server.listen(PORT, () => console.log('listen ' + PORT));
