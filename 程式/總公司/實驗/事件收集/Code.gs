// 事件收集與提示代理（部署為網路應用程式，存取權：任何人）
// 試算表需有一個名為「事件」的工作表，第一列標題：時間, 玩家, 遊戲, 事件, 內容
// 金鑰放在「專案設定 → 指令碼屬性」，名稱 CLAUDE_API_KEY（不寫進程式碼）

const 工作表名 = '事件';
const 模型 = 'claude-haiku-5-5';

function 取工作表() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(工作表名);
  if (!sh) {
    sh = ss.insertSheet(工作表名);
    sh.appendRow(['時間', '玩家', '遊戲', '事件', '內容']);
  }
  return sh;
}

function doPost(e) {
  const 資料 = JSON.parse(e.postData.contents);
  取工作表().appendRow([
    new Date(資料.時間), 資料.玩家, 資料.遊戲, 資料.事件, JSON.stringify(資料.內容 || null)
  ]);
  return 文字輸出({ ok: true });
}

function doGet(e) {
  if (e.parameter.action === 'summary') return 文字輸出(彙總());
  if (e.parameter.action === 'hint') return 文字輸出(取提示({ 種類: e.parameter.kind }));
  return 文字輸出({ ok: true, 說明: '使用 ?action=summary 取得彙總' });
}

function 彙總() {
  const 列 = 取工作表().getDataRange().getValues().slice(1);
  const 分組 = {};
  列.forEach(r => {
    const g = r[2] || '未知';
    (分組[g] = 分組[g] || []).push(r);
  });
  const 分遊戲 = {};
  Object.keys(分組).forEach(g => { 分遊戲[g] = 算(分組[g]); });
  return {
    總計: 算(列),
    遊戲: 分遊戲,
    說明: '完成率 = 死亡次數 ÷ 開始次數（一局玩到被打輸）；留存率 = 在兩天以上玩過的人 ÷ 玩家數'
  };
}

function 算(列) {
  const 開始 = 列.filter(r => r[3] === '開始').length;
  const 死亡 = 列.filter(r => r[3] === '死亡').length;
  const 離開 = 列.filter(r => r[3] === '離開').length;
  const 每人天數 = {};
  列.forEach(r => {
    const 人 = r[1];
    const 天 = Utilities.formatDate(new Date(r[0]), 'Asia/Taipei', 'yyyy-MM-dd');
    if (!每人天數[人]) 每人天數[人] = {};
    每人天數[人][天] = true;
  });
  const 人數 = Object.keys(每人天數).length;
  const 回來 = Object.keys(每人天數).filter(人 => Object.keys(每人天數[人]).length >= 2).length;
  return {
    開始次數: 開始,
    死亡次數: 死亡,
    離開次數: 離開,
    玩家數: 人數,
    完成率: 開始 ? Math.round(死亡 / 開始 * 1000) / 10 : null,
    留存率: 人數 ? Math.round(回來 / 人數 * 1000) / 10 : null
  };
}

function 取提示(資料) {
  const 金鑰 = PropertiesService.getScriptProperties().getProperty('CLAUDE_API_KEY');
  if (!金鑰) return { 錯誤: '尚未設定金鑰' };
  const 提問 = '你在幫玩家看跑酷遊戲的失敗原因。玩家剛撞到的是「' +
    (資料.種類 === 'bottom' ? '地上的石塊（要跳過）' : '頭上的吊柱（要滑行）') +
    '」。請用一句繁體中文給一個具體操作提示，不超過 40 字。';
  const 回應 = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': 金鑰, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: 模型, max_tokens: 120, messages: [{ role: 'user', content: 提問 }] }),
    muteHttpExceptions: true
  });
  const 結果 = JSON.parse(回應.getContentText());
  const 文字 = (結果.content && 結果.content[0] && 結果.content[0].text) || '';
  return { 提示: 文字.trim() };
}

function 文字輸出(物件) {
  return ContentService.createTextOutput(JSON.stringify(物件)).setMimeType(ContentService.MimeType.JSON);
}

// 只在編輯器手動執行（不對外開放）：清空事件工作表的全部資料（保留標題列）
function 清除測試資料() {
  const sh = 取工作表();
  const n = sh.getLastRow();
  if (n > 1) sh.deleteRows(2, n - 1);
}
