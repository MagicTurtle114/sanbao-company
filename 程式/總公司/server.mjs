// 總公司中控台伺服器（第一版）。跑在這台電腦，讀 總公司/ 裡的資料。
// 啟動：node server.mjs　瀏覽器開 http://127.0.0.1:4778
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';

const 根 = path.dirname(fileURLToPath(import.meta.url));
const 連接埠 = 4778;
const 階段順序 = ['排策略與分工', '做成品', '等你判斷', '對驗收', '交給老闆', '卡住了'];

const 讀JSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const 子公司設定 = () => 讀JSON(path.join(根, '子公司.json')).子公司;
const 帳號們 = () => 讀JSON(path.join(根, '帳號.json')).帳號;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const 工作階段 = new Map(); // sessionId -> 顯示名稱
const 會話Cookie = (req) => (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('session='))?.split('=')[1];
const 目前使用者 = (req) => 工作階段.get(會話Cookie(req));

const 型別 = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ico': 'image/x-icon' };

function 送JSON(res, 狀態碼, 物件, 額外標頭) {
  res.writeHead(狀態碼, { 'Content-Type': 'application/json; charset=utf-8', ...額外標頭 });
  res.end(JSON.stringify(物件));
}
const 需要登入 = (req, res) => {
  if (目前使用者(req)) return true;
  送JSON(res, 401, { 錯誤: '請先登入' });
  return false;
};

function 子公司概況(編號) {
  const 資料夾 = path.join(根, '子公司資料', 編號);
  const 概況 = { 編號, 接入狀態: '未接入', 最後同步: null, 階段: null, 成品數: 0, 可玩: false, 公司名稱: null, 目標: null };
  const 狀態檔 = path.join(資料夾, '狀態.json');
  if (fs.existsSync(狀態檔)) {
    try { 概況.最後同步 = 讀JSON(狀態檔).最後同步; } catch {}
    概況.接入狀態 = '已同步';
  }
  const 資料檔 = path.join(資料夾, '公司', '公司資料.json');
  // 舊版同步格式（公司資料.json 直接放在子公司資料/<編號>/）也相容
  const 資料檔2 = path.join(資料夾, '公司資料.json');
  const 實際資料檔 = fs.existsSync(資料檔) ? 資料檔 : (fs.existsSync(資料檔2) ? 資料檔2 : null);
  if (實際資料檔) {
    try {
      const d = 讀JSON(實際資料檔);
      概況.公司名稱 = d.公司名稱 || null;
      概況.目標 = d.老闆的目標 || null;
      概況.階段 = d.目前階段?.階段 || null;
      概況.成品數 = Array.isArray(d.成品) ? d.成品.length : 0;
      概況.接入狀態 = '已同步';
    } catch {}
  }
  const 上線根 = path.join(資料夾, '上線');
  if (fs.existsSync(path.join(上線根, 'index.html'))) { 概況.可玩 = true; }
  else if (fs.existsSync(上線根)) {
    // 朋友的子公司可能把上線版本放在 上線/<版本資料夾>/index.html
    try {
      const 子資料夾 = fs.readdirSync(上線根, { withFileTypes: true }).find(e => e.isDirectory() && fs.existsSync(path.join(上線根, e.name, 'index.html')));
      if (子資料夾) { 概況.可玩 = true; 概況.可玩路徑 = 子資料夾.name + '/index.html'; }
    } catch {}
  }
  return 概況;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const 路徑 = decodeURIComponent(url.pathname);

  // ---- 公開端點 ----
  if (路徑 === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(path.join(根, '總控台.html')));
    return;
  }
  if (路徑 === '/api/登入' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const { 帳號, 密碼 } = JSON.parse(body || '{}');
      const 使用者 = 帳號們().find(a => a.帳號 === 帳號 && a.密碼雜湊 === sha256(String(密碼 ?? '')));
      if (!使用者) return 送JSON(res, 403, { 錯誤: '帳號或密碼不對' });
      const id = crypto.randomBytes(24).toString('hex');
      工作階段.set(id, 使用者.顯示名稱);
      return 送JSON(res, 200, { 好了: true, 顯示名稱: 使用者.顯示名稱 }, { 'Set-Cookie': `session=${id}; HttpOnly; SameSite=Lax; Path=/` });
    } catch { return 送JSON(res, 400, { 錯誤: '請求格式不對' }); }
  }
  if (路徑 === '/api/登出' && req.method === 'POST') {
    工作階段.delete(會話Cookie(req));
    return 送JSON(res, 200, { 好了: true }, { 'Set-Cookie': 'session=; HttpOnly; Path=/; Max-Age=0' });
  }
  if (路徑 === '/api/登入狀態' && req.method === 'GET') {
    const u = 目前使用者(req);
    return 送JSON(res, 200, { 已登入: !!u, 顯示名稱: u || null });
  }

  // ---- 以下全部需要登入 ----
  if (路徑.startsWith('/api/') || 路徑.startsWith('/子公司/')) {
    if (!需要登入(req, res)) return;
  }

  if (路徑 === '/api/公司資料' && req.method === 'GET') {
    return 送JSON(res, 200, 讀JSON(path.join(根, '公司資料.json')));
  }
  if (路徑 === '/api/子公司' && req.method === 'GET') {
    const 設定 = 子公司設定();
    const 結果 = 設定.map(s => ({ ...s, ...子公司概況(s.編號) }));
    return 送JSON(res, 200, { 子公司: 結果 });
  }
  const 決定匹配 = 路徑.match(/^\/api\/決定$/);
  if (決定匹配 && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const { 題目, 選項 } = JSON.parse(body || '{}');
      const 檔 = path.join(根, '公司資料.json');
      const 資料 = 讀JSON(檔);
      const 題 = (資料.要老闆決定 || []).find(t => t.題目 === 題目);
      if (!題) return 送JSON(res, 404, { 錯誤: '找不到這一題' });
      題.老闆的決定 = 選項;
      fs.writeFileSync(檔, JSON.stringify(資料, null, 2), 'utf8');
      return 送JSON(res, 200, { 好了: true, 老闆的決定: 題.老闆的決定 });
    } catch { return 送JSON(res, 400, { 錯誤: '請求格式不對' }); }
  }
  const 資料匹配 = 路徑.match(/^\/api\/子公司\/([^/]+)\/資料$/);
  if (資料匹配 && req.method === 'GET') {
    const 編號 = 資料匹配[1];
    const 資料夾 = path.join(根, '子公司資料', 編號);
    const 候選 = [path.join(資料夾, '公司', '公司資料.json'), path.join(資料夾, '公司資料.json')];
    const 檔 = 候選.find(fs.existsSync);
    if (!檔) return 送JSON(res, 404, { 錯誤: 編號 + ' 還沒有同步資料' });
    return 送JSON(res, 200, 讀JSON(檔));
  }
  const 加的匹配 = 路徑.match(/^\/api\/子公司\/([^/]+)\/加的$/);
  if (加的匹配 && req.method === 'GET') {
    const 編號 = 加的匹配[1];
    const 資料夾 = path.join(根, '子公司資料', 編號);
    const 候選 = [path.join(資料夾, '公司', '中控台加的.json'), path.join(資料夾, '中控台加的.json')];
    const 檔 = 候選.find(fs.existsSync);
    if (!檔) return 送JSON(res, 404, { 錯誤: '這間子公司還沒同步第八區設定' });
    return 送JSON(res, 200, 讀JSON(檔));
  }
  const 檔案匹配 = 路徑.match(/^\/api\/子公司\/([^/]+)\/檔案$/);
  if (檔案匹配 && req.method === 'GET') {
    const 編號 = 檔案匹配[1];
    const p = url.searchParams.get('p') || '';
    if (!p || p.includes('..')) return 送JSON(res, 400, { 錯誤: '路徑不對' });
    const 基礎 = path.join(根, '子公司資料', 編號);
    const 目標 = path.normalize(path.join(基礎, p));
    if (!目標.startsWith(基礎)) return 送JSON(res, 403, { 錯誤: '禁止' });
    if (!fs.existsSync(目標) || fs.statSync(目標).isDirectory()) return 送JSON(res, 404, { 錯誤: '找不到這個檔（可能還沒同步）' });
    const 副檔名 = path.extname(目標).toLowerCase();
    res.writeHead(200, { 'Content-Type': (副檔名 === '.md' || 副檔名 === '.json' || 副檔名 === '.csv') ? 'text/plain; charset=utf-8' : (型別[副檔名] || 'application/octet-stream') });
    fs.createReadStream(目標).pipe(res);
    return;
  }
  const 指令匹配 = 路徑.match(/^\/api\/子公司\/([^/]+)\/(同步|更新上線版本)$/);
  if (指令匹配 && req.method === 'POST') {
    const [, 編號, 動作] = 指令匹配;
    if (!子公司設定().some(s => s.編號 === 編號)) return 送JSON(res, 404, { 錯誤: '沒有這個子公司' });
    const 參數 = ['程式/同步子公司.js', 編號];
    if (動作 === '更新上線版本') 參數.push('--full');
    execFile(process.execPath, 參數, { cwd: 根, timeout: 60000 }, (err, stdout, stderr) => {
      const 輸出 = ((stdout || '') + (stderr || '')).trim();
      if (err && err.code === 2) return 送JSON(res, 200, { 好了: false, 輸出 }); // 子公司尚未接入，正常回應
      if (err) return 送JSON(res, 500, { 好了: false, 輸出: 輸出 || String(err) });
      送JSON(res, 200, { 好了: true, 輸出 });
    });
    return;
  }
  // 子公司上線版本（集團內部展示版）：登入後才能打開
  const 上線匹配 = 路徑.match(/^\/子公司\/([^/]+)\/上線\/?(.*)$/);
  if (上線匹配 && req.method === 'GET') {
    const [, 編號, 子路徑] = 上線匹配;
    const 基礎 = path.join(根, '子公司資料', 編號, '上線');
    let 目標 = path.normalize(path.join(基礎, 子路徑 || 'index.html'));
    // 根目錄沒有 index.html，但有 第一關-第五版/index.html 之類的子資料夾：導過去
    if (!子路徑 && !fs.existsSync(path.join(基礎, 'index.html'))) {
      try {
        const 子資料夾 = fs.readdirSync(基礎, { withFileTypes: true }).find(e => e.isDirectory() && fs.existsSync(path.join(基礎, e.name, 'index.html')));
        if (子資料夾) { const 位址 = `/${encodeURIComponent('子公司')}/${encodeURIComponent(編號)}/${encodeURIComponent('上線')}/${encodeURIComponent(子資料夾.name)}/`; res.writeHead(302, { Location: 位址 }); return res.end(); }
      } catch (e) { console.error('上線根轉址失敗', e); }
    }
    if (!目標.startsWith(基礎)) { res.writeHead(403); return res.end('禁止'); }
    if (fs.existsSync(目標) && fs.statSync(目標).isDirectory()) 目標 = path.join(目標, 'index.html');
    if (!fs.existsSync(目標)) { res.writeHead(404); return res.end('找不到檔案（子公司還沒同步上線版本）'); }
    res.writeHead(200, { 'Content-Type': 型別[path.extname(目標).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(目標).pipe(res);
    return;
  }

  res.writeHead(404); res.end('找不到');
});

server.listen(連接埠, () => console.log('總公司中控台：http://127.0.0.1:' + 連接埠));
