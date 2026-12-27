// 小寻云端浏览器 · Render Web Service
// 2026-12-27
// /qr?more=1 改用 DOM 点；json 多回一个 pages（列出所有页面 url）

import http from 'node:http';

process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
const { chromium } = await import('playwright');

const PORT = process.env.PORT || 10000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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
    viewport: { width: 1280, height: 900 },
    locale: 'zh-CN',
    extraHTTPHeaders: { 'Accept-Language': 'zh-CN,zh;q=0.9' },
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

    // /qr?fmt=json 回文字；?more=1 用 DOM 点「使用手机号或扫码登录」
    if (u.pathname === '/qr') {
      const ctx = await getContext();
      const page = await ctx.newPage();
      await page.goto('https://www.xiaohongshu.com/explore', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(2500);

      const labels = ['登录', 'Log in', 'Sign in'];
      for (let i = 0; i < labels.length; i++) {
        try {
          const loc = page.getByText(labels[i], { exact: true }).first();
          const c = await loc.count();
          if (c > 0) { await loc.click({ timeout: 2000 }); break; }
        } catch (e) {}
      }
      await page.waitForTimeout(2500);

      if (u.searchParams.get('more') === '1') {
        try {
          const clicked = await page.evaluate(() => {
            const all = Array.from(document.querySelectorAll('*'));
            let el = all.find(e => (e.innerText || '').trim() === '使用手机号或扫码登录');
            if (!el) el = all.find(e => (e.innerText || '').includes('手机号或扫码'));
            if (el) { el.click(); return true; }
            return false;
          });
          // 点的如果是内层，再往上点一下
          if (clicked) {
            try { await page.mouse.click(640, 490); } catch (e) {}
          }
        } catch (e) {}
        await page.waitForTimeout(3000);
      }

      if (u.searchParams.get('fmt') === 'json') {
        const title = await page.title();
        const text = await page.evaluate(() => (document.body ? document.body.innerText : '').slice(0, 20000));
        const links = await page.evaluate(() => Array.from(document.querySelectorAll('a')).map(a => (a.innerText || '').trim() + ' -> ' + a.href).filter(x => x.length > 4).slice(0, 40));
        const pages = ctx.pages().map(p => p.url());
        json(res, 200, { ok: true, title, text, links, url: page.url(), pages });
        return;
      }

      const buf = await page.screenshot({ type: 'png' });
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
      res.end(buf);
      return;
    }

    if (u.pathname === '/state') {
      const ctx = await getContext();
      const st = await ctx.storageState();
      const n = (st.cookies || []).length;
      json(res, 200, { ok: true, cookieCount: n, state: st });
      return;
    }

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
