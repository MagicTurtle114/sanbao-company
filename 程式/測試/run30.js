"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright-core");

const GAME = path.join(process.env.SANBAO_ROOT || ".", "子公司3來源", "成品", "獵人打獵-第一關.html");
const LOG = path.join(process.env.SANBAO_ROOT || ".", "子公司3來源", "資料", "測試紀錄.md");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const RUNS = Number(process.env.RUNS || 30);
const DRY = !!process.env.DRY;
const CAP_MS = 90000;
const KEYS = ["w", "a", "s", "d"];

function rnd(n) { return Math.floor(Math.random() * n); }
function ts() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const results = [];
  for (let i = 1; i <= RUNS; i++) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
    const errors = [];
    let crashed = false;
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
    page.on("crash", () => { crashed = true; });
    await page.goto("file:///" + GAME.replace(/\\/g, "/"));
    await page.click("#startBtn");
    const t0 = Date.now();
    let reason = "時間上限";
    let kills = 0, money = 0;
    while (Date.now() - t0 < CAP_MS) {
      if (crashed) { reason = "頁面當掉"; break; }
      const info = await page.evaluate(() => ({ s: state, k: player.kills, m: player.money }));
      kills = info.k; money = info.m;
      if (info.s === "over") { reason = "被打輸（正常結束）"; break; }
      // 模擬玩家：隨機走動、瞄準、按住射擊
      const k = KEYS[rnd(KEYS.length)];
      await page.keyboard.down(k);
      await page.mouse.move(100 + rnd(760), 100 + rnd(520));
      await page.mouse.down();
      await page.waitForTimeout(300);
      await page.keyboard.up(k);
      await page.mouse.up();
    }
    const done = reason.startsWith("被打輸");
    const crashCount = errors.length + (crashed ? 1 : 0);
    results.push({ i, reason, done, kills, money, secs: Math.round((Date.now() - t0) / 1000), errors: crashCount, errText: errors.slice(0, 3) });
    console.log(`第 ${i} 局：${reason}，獵物 ${kills}，錯誤 ${crashCount}，${Math.round((Date.now() - t0) / 1000)} 秒`);
    await page.close();
  }
  await browser.close();

  const full = results.filter((r) => r.done).length;
  const crashes = results.filter((r) => r.errors > 0).length;
  const secs = results.map((r) => r.secs);
  const lines = [];
  lines.push(`## ${ts()} 自動化循環測試（第 1 版，${RUNS} 局）`);
  lines.push("");
  lines.push(`- 測法：每局從開始按鍵到被打輸為一個完整循環；每局用隨機走動、瞄準、按住射擊模擬玩家，上限 ${CAP_MS / 1000} 秒。`);
  lines.push(`- 完整循環（被打輸正常結束）：${full} / ${RUNS} 局。`);
  lines.push(`- 頁面當掉或 JavaScript 錯誤：${crashes} / ${RUNS} 局。`);
  lines.push(`- 每局耗時：最短 ${Math.min(...secs)} 秒，最長 ${Math.max(...secs)} 秒。`);
  lines.push(`- 未涵蓋：這是隨機操作，只能證明程式沒有報錯、沒有當掉；玩起來好不好玩、畫面與手感仍要人玩過才算。`);
  lines.push("");
  lines.push("| 局 | 結果 | 獵物 | 錯誤 |");
  lines.push("|---|---|---|---|");
  for (const r of results) lines.push(`| ${r.i} | ${r.reason} | ${r.kills} | ${r.errors} |`);
  lines.push("");
  const block = lines.join("\n") + "\n";

  if (DRY) { console.log(block); return; }
  const old = fs.readFileSync(LOG, "utf8");
  const anchor = "紀錄新的在上，舊的都留著。\n\n";
  const idx = old.indexOf(anchor);
  const next = idx >= 0 ? old.slice(0, idx + anchor.length) + block + old.slice(idx + anchor.length) : old + "\n" + block;
  fs.writeFileSync(LOG, next, "utf8");
  console.log("完整循環", full, "/", RUNS, "；錯誤局數", crashes, "；已寫入測試紀錄");
})().catch((e) => { console.error("失敗：", e); process.exit(1); });
