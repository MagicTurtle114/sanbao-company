// 子公司 agent：把子公司資料同步到總公司。
// 用法：node 程式/同步子公司.js <子公司編號> [--full]
//   不加 --full：只同步公司資料與試玩紀錄（立即同步資料）
//   加   --full：連同 上線/ 可玩版本一起同步（更新上線版本，集團內部展示版）
// 子公司2、子公司3 之後在各自電腦上用同一支程式，把 同步來源 指向各自子公司根目錄，
// 之後改傳到雲端伺服器即可，介面不用變。
const fs = require('fs');
const path = require('path');

const 總公司根 = path.resolve(__dirname, '..');
const 子公司設定路徑 = path.join(總公司根, '子公司.json');
const 編號 = process.argv[2];
const 完整 = process.argv.includes('--full');

if (!編號) { console.error('用法：node 程式/同步子公司.js <子公司編號> [--full]'); process.exit(1); }

const 子公司們 = JSON.parse(fs.readFileSync(子公司設定路徑, 'utf8')).子公司;
const 子公司 = 子公司們.find(s => s.編號 === 編號);
if (!子公司) { console.error('找不到子公司：' + 編號); process.exit(1); }
if (子公司.同步方式 !== 'local') { console.error(編號 + ' 尚未接入（同步方式：' + 子公司.同步方式 + '）'); process.exit(2); }

const 來源根 = path.resolve(總公司根, 子公司.同步來源);
const 目的根 = path.join(總公司根, '子公司資料', 編號);
fs.mkdirSync(目的根, { recursive: true });

function 複製檔(相對路徑, 目的相對路徑) {
  const 來源 = path.join(來源根, 相對路徑);
  const 目的 = path.join(目的根, 目的相對路徑 || 相對路徑);
  if (!fs.existsSync(來源)) return false;
  fs.mkdirSync(path.dirname(目的), { recursive: true });
  fs.copyFileSync(來源, 目的);
  return true;
}
function 複製資料夾(相對路徑) {
  const 來源 = path.join(來源根, 相對路徑);
  const 目的 = path.join(目的根, 相對路徑);
  if (!fs.existsSync(來源)) return false;
  fs.rmSync(目的, { recursive: true, force: true });
  fs.cpSync(來源, 目的, { recursive: true });
  return true;
}

const 複製結果 = [];
for (const f of ['公司/公司資料.json', '公司/中控台加的.json', '成品/試玩紀錄.md']) {
  複製結果.push(f + ' -> ' + (複製檔(f) ? 'OK' : '沒有這個檔（略過）'));
}
// 第八區「區」引用的檔案（例如 資料/遊戲牆.html）也跟著同步，總控台才顯示得出來
const 加的檔 = path.join(來源根, '公司', '中控台加的.json');
if (fs.existsSync(加的檔)) {
  try {
    const 加的 = JSON.parse(fs.readFileSync(加的檔, 'utf8'));
    for (const z of (加的.區 || [])) {
      if (z.檔案) 複製結果.push(z.檔案 + ' -> ' + (複製檔(z.檔案) ? 'OK' : '沒有這個檔（略過）'));
    }
  } catch (e) { 複製結果.push('中控台加的.json 解析失敗：' + e.message); }
}
if (完整) {
  複製結果.push('上線/ -> ' + (複製資料夾('上線') ? 'OK' : '沒有上線資料夾（略過）'));
}

fs.writeFileSync(path.join(目的根, '狀態.json'), JSON.stringify({
  最後同步: new Date().toISOString(),
  來源: 'local:' + 來源根,
  完整同步: 完整
}, null, 2), 'utf8');

console.log('做好了：' + 編號 + (完整 ? '（含上線版本）' : '') + ' 已同步到總公司');
for (const r of 複製結果) console.log('  ' + r);
