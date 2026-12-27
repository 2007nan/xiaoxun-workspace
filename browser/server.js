// 小寻云端浏览器 · Render Web Service
// 2026-12-27
// 修：浏览器装到 node_modules 里（PLAYWRIGHT_BROWSERS_PATH=0），不然 build 完就没了

import http from 'node:http';

process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
const { chromium } = await import('playwright');

const PORT = process.env.PORT || 10000;

let browser = null;

async function getBrowser() {
  if (!browser) {
    browser = await chromium.launch({
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    });
  }
  return browser;
}

async function openPage(url) {
  const b = await getBrowser();
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(2000);
  return { ctx, page };
}

function json(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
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
      const { ctx, page } = await openPage(target);
      const title = await page.title();
      const text = await page.evaluate(() => (document.body ? document.body.innerText : '').slice(0, 30000));
      await ctx.close();
      json(res, 200, { ok: true, title, text });
      return;
    }

    if (u.pathname === '/shot') {
      const target = u.searchParams.get('url');
      if (!target) { json(res, 400, { ok: false, error: 'need ?url=' }); return; }
      const { ctx, page } = await openPage(target);
      const buf = await page.screenshot({ type: 'png', fullPage: false });
      await ctx.close();
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(buf);
      return;
    }

    json(res, 404, { ok: false, error: 'not found' });
  } catch (e) {
    json(res, 500, { ok: false, error: String(e) });
  }
});

server.listen(PORT, () => console.log('listen ' + PORT));
