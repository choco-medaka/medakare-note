/* メダカレ飼育ノート — データはすべて端末内（IndexedDB）に保存。外部送信なし。
   データの形：ライン（サムネ・品種・状態・体色/色素胞・特定遺伝子）→ 世代 F1, F2 … → 各世代に種親♂♀と子ども
   ほかに、日ごとの飼育日誌（天気・気温・容器の水温・メモ） */
'use strict';
{
const VERSION = '2.3.1';
const APP_ID = 'medaka-ruidai-note';
const APP_NAME = 'メダカレ飼育ノート';

/* ---------- 小道具 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const parseD = s => { if (!isDate(s)) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseD(s); if (!d) return ''; d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => { const x = parseD(a), y = parseD(b); return x && y ? Math.round((y - x) / 864e5) : null; };
const WD = '日月火水木金土';
const fD = s => { const d = parseD(s); return d ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : ''; };
const fS = s => { const d = parseD(s); if (!d) return ''; return d.getFullYear() === new Date().getFullYear() ? `${d.getMonth() + 1}/${d.getDate()}` : fD(s); };
const fW = s => { const d = parseD(s); return d ? `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）` : ''; };
const fDT = t => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${pad(d.getMinutes())}`; };
const num = v => { const n = parseFloat(String(v ?? '').normalize('NFKC').replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : null; };
const uniq = a => [...new Set(a.filter(Boolean))];
const norm = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const errMsg = e => (e && e.message) || String(e);
const mb = b => b >= 1e9 ? (b / 1e9).toFixed(1) + 'GB' : b >= 1e5 || !b ? (b / 1e6).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1e3)) + 'KB';
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても動作は続ける */ } };
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const enc = id => encodeURIComponent(id);
const clone = o => JSON.parse(JSON.stringify(o));
const intStr = v => { const n = num(v); return n == null ? '' : String(Math.max(0, Math.round(n))); };
const decStr = v => { const n = num(v); return n == null ? '' : String(Math.round(n * 10) / 10); };

/* ---------- 定数 ---------- */
const TYPES = ['累代', '掛け合わせ']; // 登録時に選ぶ状態
const FILTERS = ['累代', '掛け合わせ', '飼育終了']; // 一覧の絞り込み（飼育終了はあとから切り替える）
const ST_CLS = { '累代': 'st-rui', '掛け合わせ': 'st-kake', '飼育終了': 'st-end' };
/* 品種改良に使われる主な特定遺伝子 */
const GENES = [
  { n: '体外光', d: '背中に光る線が入る（虹色素胞の光）。高水温（約28℃以上）で強く出やすい。黒・黄・白の色素が濃いと隠れて見えにくくなる。' },
  { n: '体内光', d: '体の内側から光って見える。' },
  { n: 'ラメ', d: '鱗がキラキラ光る（虹色素胞の光）。量の多さはバックアップ遺伝子しだい。' },
  { n: 'パンダ', d: '目が黒く見える。' },
  { n: 'ブチ', d: '黒いブチ模様が入る。' },
  { n: '背ビレなし', d: '背ビレがない。' },
  { n: 'ヒレ長', d: 'ヒレが長く伸びる。' },
  { n: 'オーロラ', d: '黒色素が少なく、透け感のある体色になる。緋柄が入っていない個体は、頭部が薄いピンク色に見える。黒色素が少ないぶん、緋柄（赤）やヒレの色が明るく鮮やかに見える。' },
  { n: '透明鱗', d: '鱗が透明になり、エラぶたが透けて赤く見える。緋柄（赤い模様）をつくる遺伝子のひとつ。' },
  { n: '非透明鱗', d: '黄色素（緋柄）が出てくる遺伝子。透明鱗とは別に、緋柄をつくる。' },
  { n: '令和', d: '黄色素が部分的に色抜けし、ヒレに色が残りやすい。透明鱗と違ってラメも乗る。透明鱗・非透明鱗に続く、緋柄をつくる3つめの遺伝子。' },
  { n: 'リアルロングフィン', d: '背・尻・尾・腹・胸の5つすべてのヒレが、元の形を保ったまま1.5倍以上（2倍近く）に伸びる。メスも伸びる。顕性遺伝で、普通のヒレとの交配でもF1から出る（計算上、普通のヒレとで約50%、同士で約75%）。2020年に登場。ロングフィン（フサヒレ）とは別の遺伝子。' },
  { n: 'ヒレ亜種', d: 'ヒレの軟条（すじ）に沿って、白い光が線のように出る（形質名はヒレライン）。尾ビレにいちばんよく出て、背ビレ・尻ビレにも出る。モルフォから派生した表現で、「モルフォ亜種」の名で知られる。' },
  { n: 'カガミ鱗（大川系）', d: '鱗が大きく育つカガミ鱗の系統のひとつで、池谷系とは別の系統。グアニン（虹色素胞の光）の独特な輝きが特徴とされる。' },
  { n: 'カガミ鱗（池谷系）', d: '鱗が通常の数倍に大きくなる（コイのカガミゴイ・ラインゴイのような鱗）。大きな鱗が体の側面に横一列にきれいに並ぶ個体が良いとされる。2017年に見つかった突然変異を累代し、2024年に販売が始まった。ほかの品種と掛けるとF2で鱗が小さくなりやすく、大きな鱗に戻す選別が必要。ラメとの相性が良い。' },
  { n: 'ヒカリ体型', d: '背ビレが尻ビレと同じ形になり、尾ビレがひし形になる体型。不完全優性の遺伝子（Da）で、普通体型との子（ヘテロ）は背ビレの付け根が大きくなった中間の形になる。背中の光（体外光）とは別の、体のかたちの形質。' },
  { n: 'ロングフィン（フサヒレ）', d: 'オスの背ビレと尻ビレが伸びる。伸びた軟条が太くなって途中で二又に分かれるため、ヒレ先が白くフサフサに見える。メスはほとんど伸びず、伸び方の個体差も大きい。リアルロングフィンとは別の遺伝子。' },
  { n: 'ブラックリム', d: '鱗の縁が黒っぽく縁取られ、網目のように見える。オスの腹ビレが黒くなり、尾ビレの付け根の中央が黒っぽくなるのも特徴。オーロラ（クリアブラウン）系統と関係が深い。体全体の黒さ（黒色素胞の量）とは別の表現。' },
  { n: 'フレーミングラメ', d: 'ラメ（虹色素胞の光）が鱗の縁を縁取るように光るタイプのラメ。鱗1枚ずつの輪郭が光の線で浮かび上がって見える。' },
  { n: 'スワロー', d: '背ビレ・尻ビレ・尾ビレなどの軟条が、ヒレの縁から1本ずつ飛び出すように不規則に伸びる（ヒレ全体が大きくなるヒレ長とは違う）。伸びる場所や長さは個体差が大きく、成長とともに目立ってくる。名前はスワローグッピーに由来。遺伝のしかたは、まだはっきりしていない。' }
];
/* 体色をつくる4つの色素胞 */
const LEVELS = ['なし', '少ない', 'ふつう', '多い'];
const PIGS = [
  { k: 'b', n: '黒', c: '#31373b', d: 'メラニンで黒く見せる。多いと体色が黒っぽく、少ないと透け感が出る（オーロラ体色など）。容器の色に合わせて広がったり縮んだりする（保護色）。' },
  { k: 'y', n: '黄', c: '#f6cd52', d: '黄〜オレンジの色をつくる。黄色素が濃いほど赤く見え、緋柄の赤もこの色素。黒が多い体色では黄色素が薄く見える。' },
  { k: 'w', n: '白', c: '#f7f4ee', d: '光を散らして白く見せる。メダカはもともと白色素がとても少なく、増やすのが難しい色素。白色素胞をほとんど持たない白メダカもいる。' },
  { k: 'i', n: '虹', c: 'linear-gradient(135deg,#8fdcff,#d7b6ff 55%,#fff0a0)', d: '光を反射してキラキラ光る。体外光やラメはこの色素胞の光。黒・黄・白の色素が濃いと、その下に隠れて見えにくくなることがある。' }
];
const pigName = p => p.n + '色素胞';
const pigText = l => PIGS.filter(p => l.pig && l.pig[p.k]).map(p => `${pigName(p)}：${l.pig[p.k]}`).join('・');
const COLORS = [['白', '#f7f4ee'], ['黄', '#f6cd52'], ['オレンジ', '#f7a04a'], ['朱赤', '#ea5a2b'], ['黒', '#31373b'], ['青', '#9fc2d8'], ['三色', '#f7f4ee'], ['紅白', '#f7f4ee'], ['白ブチ', '#f7f4ee']];
/* 柄の体色（チップの見た目とメダカの絵の色） */
const PATTERNS = {
  '三色': { body: '#f7f4ee', p1: '#e9572b', p2: '#26292b', bg: 'conic-gradient(#f7f4ee 0 34%,#e9572b 0 67%,#26292b 0)' },
  '紅白': { body: '#f7f4ee', p1: '#e9572b', p2: '', bg: 'linear-gradient(135deg,#f7f4ee 50%,#e9572b 50%)' },
  '白ブチ': { body: '#f7f4ee', p1: '', p2: '#26292b', bg: 'radial-gradient(circle at 34% 36%,#26292b 0 22%,transparent 25%),radial-gradient(circle at 70% 68%,#26292b 0 17%,transparent 20%),#f7f4ee' }
};
/* カレンダーのスタンプ */
const STAMPS = [
  { id: 'shop', n: '買い物', c: '#ff7a4f', i: '<path d="M6 8.5h12l-1.2 11H7.2z"/><path d="M9.2 8.5V7.4a2.8 2.8 0 0 1 5.6 0v1.1"/>' },
  { id: 'event', n: 'イベント', c: '#8a6cf0', i: '<path d="M6.5 20.5V4"/><path d="M6.5 5h11l-2.4 4 2.4 4h-11"/>' },
  { id: 'ship', n: '発送', c: '#5f7d95', i: '<path d="M4.5 8.2 12 4.5l7.5 3.7v7.6L12 19.5l-7.5-3.7z"/><path d="m4.5 8.2 7.5 3.7 7.5-3.7M12 11.9v7.6"/>' },
  { id: 'buy', n: 'お迎え', c: '#ef5f8f', i: '<path d="M12 19.5s-7-4.3-7-9.6a3.9 3.9 0 0 1 7-2.4 3.9 3.9 0 0 1 7 2.4c0 5.3-7 9.6-7 9.6z"/>' },
  { id: 'water', n: '水換え', c: '#3f88e6', i: '<path d="M12 4s5.8 6.2 5.8 10.2a5.8 5.8 0 0 1-11.6 0C6.2 10.2 12 4 12 4z"/>' },
  { id: 'clean', n: '掃除', c: '#22b0a8', i: '<path d="M12 3.8l1.9 6.3 6.3 1.9-6.3 1.9-1.9 6.3-1.9-6.3L3.8 12l6.3-1.9z"/>' },
  { id: 'food', n: 'エサ', c: '#a0794a', i: '<circle cx="8" cy="8.5" r="1.9"/><circle cx="15.5" cy="7.5" r="1.9"/><circle cx="10.5" cy="15.5" r="1.9"/><circle cx="17" cy="14.5" r="1.9"/>' },
  { id: 'egg', n: '採卵', c: '#f08c2e', i: '<path d="M12 4c3.4 0 6 5 6 9a6 6 0 0 1-12 0c0-4 2.6-9 6-9z"/>' },
  { id: 'med', n: '薬浴', c: '#3aa55c', i: '<path d="M12 6.5v11M6.5 12h11"/>' },
  { id: 'sel', n: '選別', c: '#c2549d', i: '<path d="m5.5 12.5 4.2 4.2 8.8-9"/>' },
  { id: 'warn', n: '注意', c: '#d9443a', i: '<path d="M12 6v7.5"/><path d="M12 17.6v.1"/>' },
  { id: 'star', n: '記念日', c: '#e8b100', i: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/>' }
];
const stampOf = id => STAMPS.find(s => s.id === id);
const stampIcon = (s, cls = '') => `<span class="stp${cls ? ' ' + cls : ''}" style="background:${s.c}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${s.i}</svg></span>`;
const WEATHER = [['晴れ', '☀︎'], ['くもり', '☁︎'], ['雨', '☂︎'], ['雪', '❄︎']];
const CONTAINERS = ['白', '黒', '青', '緑', '透明'];
const CRITERIA_HINTS = ['表現がはっきり出ている', '出にくい条件でも表現している', '体型が崩れていない', '背曲がりなし', 'ラメの量が多い', '光が頭まで伸びる', 'ヒレがよく伸びる', '色が濃い'];
const HATCH_SUM = 250; // 孵化までの積算温度の目安（℃・日）
const EV = { egg: '採卵', hatch: '孵化', pred: '孵化予定', sel: '選別', buy: '入手' };
const LIMIT = { m: 3, f: 3, k: 10 };
const SIDE = { m: 'male', f: 'female' };

const IC = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  egg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="12" cy="13" rx="6.5" ry="8"/><circle cx="10" cy="11" r="1.6" fill="currentColor" stroke="none"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6L19 12z" fill="currentColor"/></svg>'
};

/* ---------- 色 ---------- */
function colorHex(c) {
  const f = COLORS.find(x => x[0] === c);
  if (f) return f[1];
  const k = [[/赤|紅|朱|緋/, '#ea5a2b'], [/橙|オレンジ|琥珀/, '#f7a04a'], [/黄|金/, '#f6cd52'], [/黒/, '#31373b'], [/青|藍|ブルー/, '#9fc2d8'], [/白|銀/, '#f7f4ee'], [/紫/, '#a98bd6'], [/緑/, '#8fbf86'], [/灰/, '#a9b1b5'], [/茶/, '#b39a74']].find(([re]) => re.test(c));
  return k ? k[1] : '#d3dcde';
}
const colorBg = c => (PATTERNS[c] ? PATTERNS[c].bg : colorHex(c));
const colorChip = (c, label) => `<span class="gchip body"><i style="background:${colorBg(c)}"></i>${esc(label || c)}</span>`;
const pdot = p => `<i class="pdot" style="background:${p.c}"></i>`;
function pigViewHTML(l) {
  const set = PIGS.filter(p => l.pig && l.pig[p.k]);
  if (!set.length) return '';
  return `<div class="pigview" role="list" aria-label="色素胞">${set.map(p => {
    const lv = LEVELS.indexOf(l.pig[p.k]);
    return `<span class="pv" role="listitem">${pdot(p)}<span class="pvn">${pigName(p)}</span><span class="meter" aria-hidden="true">${[1, 2, 3].map(n => `<i${n <= lv ? ' class="on"' : ''}></i>`).join('')}</span><b>${esc(l.pig[p.k])}</b></span>`;
  }).join('')}</div>`;
}

/* ---------- メダカの絵（写真がないときの顔） ---------- */
/* 左向きのメダカ：細長い体・平らな背中・頭の上寄りの大きな目・上向きの口・後ろ寄りの小さな背ビレ・長い尻ビレ・角ばった尾ビレ */
const FISH = {
  body: 'M20 77C22 67 34 59 58 56C110 50 190 52 246 58C272 61 291 67 305 73L305 98C289 104 255 110 207 115C161 120 121 121 95 116C65 110 41 100 29 90C23 86 19 81 20 77Z',
  tail: 'M301 74C319 65 341 57 363 55C373 75 373 99 363 119C341 117 319 108 301 97Z',
  tailL: 'M299 74C325 57 353 43 383 39C395 71 395 105 383 137C353 133 325 116 299 97Z',
  tailRay: 'M306 79L362 63M306 85L368 80M306 91L368 96M306 96L362 112',
  tailRayL: 'M304 79L380 50M304 85L390 76M304 91L390 102M304 96L380 128',
  dorsal: 'M236 57L251 40C261 36 272 38 279 45L281 64C268 60 252 58 236 57Z',
  dorsalL: 'M228 57L245 29C262 22 284 26 297 37L294 68C277 62 252 58 228 57Z',
  anal: 'M150 117C200 113 256 107 294 99L300 117C262 127 210 135 160 137Z',
  analL: 'M146 117C200 113 256 107 297 99L312 134C268 149 207 157 150 156Z',
  analRay: 'M172 116L176 134M202 113L207 131M232 110L238 127M262 106L268 122',
  analRayL: 'M172 116L178 154M202 113L210 152M232 110L242 148M262 106L274 142',
  pec: 'M92 89C106 83 120 85 130 93C118 99 104 99 92 93Z',
  pelv: 'M118 117C127 122 133 129 135 136C127 134 121 127 116 119Z',
  gill: 'M84 63C95 78 95 96 85 109'
};
function fishLook(l) {
  const genes = l.genes || [], cs = uniq(l.colors || []);
  const cols = cs.filter(c => !PATTERNS[c]).map(colorHex), pats = cs.filter(c => PATTERNS[c]).map(c => PATTERNS[c]);
  const t = [l.name, l.variety, ...genes].join(' ');
  let body = cols[0] || (pats[0] ? pats[0].body : ''), p1 = '', p2 = '';
  pats.forEach(p => { if (!p1 && p.p1) p1 = p.p1; if (!p2 && p.p2) p2 = p.p2; });
  if (!p1) p1 = cols[1] || '';
  if (!p2) p2 = cols[2] || '';
  if (!body) {
    if (/黒|夜桜|オロチ/.test(t)) body = colorHex('黒');
    else if (/白/.test(t)) body = colorHex('白');
    else if (/青|幹之|ネプチューン|サファイア/.test(t)) body = colorHex('青');
    else if (/黄|金/.test(t)) body = colorHex('黄');
    else if (/朱赤|楊貴妃|紅/.test(t)) body = colorHex('朱赤');
    else body = '#f4a65c';
  }
  if (!p1 && /三色/.test(t)) { p1 = '#e9572b'; p2 = '#26292b'; }
  else if (!p1 && (/紅白/.test(t) || genes.includes('非透明鱗'))) p1 = '#e9572b';
  if (!p2 && genes.includes('ブチ')) p2 = '#26292b';
  return {
    body, p1, p2,
    glow: genes.includes('体外光') || /幹之/.test(t), inner: genes.includes('体内光'), lame: genes.includes('ラメ') || /ラメ/.test(t),
    long: genes.includes('ヒレ長') || /ヒレ長|ロングフィン|ワイドフィン|スワロー/.test(t), noDorsal: genes.includes('背ビレなし'),
    panda: genes.includes('パンダ'), cheek: genes.includes('透明鱗')
  };
}
function fishSVG(l) {
  const c = fishLook(l || {});
  const L = c.long;
  const fin = d => `<path d="${d}" fill="${c.body}" fill-opacity=".62" stroke="#000" stroke-opacity=".1" stroke-width="1.5" stroke-linejoin="round"/>`;
  const ray = d => `<path d="${d}" stroke="#000" stroke-opacity=".09" stroke-width="1.4" stroke-linecap="round" fill="none"/>`;
  const star = (x, y) => `<path d="M${x} ${y - 6}L${x + 1.7} ${y - 1.7}L${x + 6} ${y}L${x + 1.7} ${y + 1.7}L${x} ${y + 6}L${x - 1.7} ${y + 1.7}L${x - 6} ${y}L${x - 1.7} ${y - 1.7}Z" fill="#fff"/>`;
  const sp = c.lame ? [[128, 78], [168, 68], [206, 88], [242, 70], [150, 100], [268, 84], [190, 104], [110, 70]].map(([x, y]) => star(x, y)).join('') : '';
  return `<svg class="fish" viewBox="8 16 392 148" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
${fin(L ? FISH.tailL : FISH.tail)}${ray(L ? FISH.tailRayL : FISH.tailRay)}${c.noDorsal ? '' : fin(L ? FISH.dorsalL : FISH.dorsal)}${fin(L ? FISH.analL : FISH.anal)}${ray(L ? FISH.analRayL : FISH.analRay)}${fin(FISH.pelv)}
<path d="${FISH.body}" fill="${c.body}" stroke="#000" stroke-opacity=".16" stroke-width="2"/>
<g clip-path="url(#fclip)"><path d="M34 64C110 50 200 50 306 76" stroke="#000" stroke-opacity=".06" stroke-width="12" fill="none"/><ellipse cx="175" cy="114" rx="122" ry="13" fill="#fff" opacity=".28"/>
${c.p1 ? `<ellipse cx="150" cy="72" rx="34" ry="15" fill="${c.p1}"/><ellipse cx="232" cy="90" rx="30" ry="12" fill="${c.p1}"/>` : ''}
${c.p2 ? `<circle cx="196" cy="68" r="8" fill="${c.p2}"/><circle cx="254" cy="78" r="7" fill="${c.p2}"/><circle cx="124" cy="97" r="6" fill="${c.p2}"/><circle cx="278" cy="90" r="5" fill="${c.p2}"/>` : ''}
${c.inner ? '<path d="M104 97C162 103 232 99 298 90" stroke="#fff3c4" stroke-width="6" stroke-linecap="round" fill="none" opacity=".85"/>' : ''}
${c.glow ? '<path d="M62 59C122 51 212 53 302 75" stroke="#d8f8ff" stroke-width="7" stroke-linecap="round" fill="none"/>' : ''}</g>
${sp}<path d="${FISH.gill}" stroke="#000" stroke-opacity=".13" stroke-width="2" fill="none" stroke-linecap="round"/>${fin(FISH.pec)}
<ellipse cx="80" cy="${c.cheek ? 91 : 93}" rx="${c.cheek ? 11 : 8}" ry="${c.cheek ? 8 : 5}" fill="${c.cheek ? '#ff4d62' : '#ff8a9b'}" opacity="${c.cheek ? '.55' : '.4'}"/>
${c.panda ? '<circle cx="55" cy="70" r="13.5" fill="#1b1f22"/><circle cx="50" cy="65.5" r="3.6" fill="#fff"/>' : '<circle cx="55" cy="70" r="13.5" fill="#eef3f5" stroke="#000" stroke-opacity=".14" stroke-width="2"/><circle cx="53" cy="70" r="9.5" fill="#1b1f22"/><circle cx="49.5" cy="66" r="3.4" fill="#fff"/>'}
<path d="M20.5 76.5L31 73.5" stroke="#000" stroke-opacity=".38" stroke-width="2.4" stroke-linecap="round"/></svg>`;
}

/* ---------- データベース（IndexedDB） ---------- */
let idb = null;
function openDB() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in window)) { rej(new Error('IndexedDB が使えません')); return; }
    const r = indexedDB.open('medaka-ruidai', 4);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('lines')) d.createObjectStore('lines', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('videos')) d.createObjectStore('videos', { keyPath: 'id' }); // 動画の本体（一覧では読み込まない）
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      if (!d.objectStoreNames.contains('days')) d.createObjectStore('days', { keyPath: 'date' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('別のタブでこのアプリが開いています。閉じてから読み込み直してください。'));
  });
}
const done = t => new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('中断されました')); });
const ask1 = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const getAll = n => ask1(idb.transaction(n).objectStore(n).getAll());
const getOne = (n, k) => ask1(idb.transaction(n).objectStore(n).get(k));
function putMany(n, arr) { const t = idb.transaction(n, 'readwrite'); const s = t.objectStore(n); arr.forEach(v => s.put(v)); return done(t); }
function delMany(n, keys) { const t = idb.transaction(n, 'readwrite'); const s = t.objectStore(n); keys.forEach(k => s.delete(k)); return done(t); }
function clearStore(n) { const t = idb.transaction(n, 'readwrite'); t.objectStore(n).clear(); return done(t); }

/* ---------- データの形 ---------- */
function blankLine() {
  const t = Date.now();
  return { id: 'l' + uid(), name: '', variety: '', status: '累代', ended: false, endDate: '', thumb: '', colors: [], pig: blankPig(), genes: [], backup: '', goal: '',
    parentA: '', parentB: '', origin: '', originDate: '', memo: '', sample: false, createdAt: t, updatedAt: t, gens: [] };
}
const blankParent = () => ({ photos: [], genes: [], note: '' });
function blankGen() {
  const t = Date.now();
  return { id: 'g' + uid(), n: 1, male: blankParent(), female: blankParent(), kids: [], eggDate: '', hatchDate: '', temp: '',
    eggCount: '', hatchCount: '', sels: [], rateBase: '', rates: [], fixGenes: [], fixN: '', container: '', criteria: '', memo: '', createdAt: t, updatedAt: t };
}
const blankDay = date => ({ date, weather: '', hi: '', lo: '', waters: [], stamps: [], memo: '', sample: false, updatedAt: Date.now() });
const blankPig = () => ({ b: '', y: '', w: '', i: '' });
const sanPig = p => { const o = blankPig(); if (p && typeof p === 'object') for (const k in o) if (LEVELS.includes(p[k])) o[k] = p[k]; return o; };
const L_STR = ['name', 'variety', 'status', 'thumb', 'backup', 'goal', 'parentA', 'parentB', 'origin', 'originDate', 'endDate', 'memo'];
const G_STR = ['eggDate', 'hatchDate', 'temp', 'eggCount', 'hatchCount', 'rateBase', 'fixN', 'container', 'criteria', 'memo'];
const strs = a => Array.isArray(a) ? uniq(a.map(x => String(x ?? '').trim())) : [];
/* 写真・動画の1件。動画は v:1 と再生時間（秒）・大きさ（バイト）を持つ。静止画（サムネイル）は photos、動画の本体は videos に同じ id で入る */
const sanPh = a => Array.isArray(a) ? a.filter(p => p && typeof p.id === 'string' && p.id).map(p => {
  const o = { id: p.id, date: isDate(p.date) ? p.date : '', note: String(p.note || '') };
  if (p.v) { o.v = 1; o.dur = Math.max(0, Number(p.dur) || 0); o.size = Math.max(0, Number(p.size) || 0); }
  return o;
}) : [];
const sanParent = p => ({ photos: sanPh(p && p.photos), genes: strs(p && p.genes), note: String((p && p.note) || '') });
function sanitizeGen(x) {
  const o = blankGen();
  o.id = String(x.id);
  o.n = Math.max(1, Math.round(Number(x.n) || 1));
  for (const k of G_STR) if (x[k] != null) o[k] = String(x[k]);
  for (const k of ['eggDate', 'hatchDate']) if (!isDate(o[k])) o[k] = '';
  if (!CONTAINERS.includes(o.container)) o.container = '';
  o.male = sanParent(x.male); o.female = sanParent(x.female); o.kids = sanPh(x.kids);
  o.sels = Array.isArray(x.sels) ? x.sels.filter(s => s && typeof s === 'object')
    .map(s => ({ date: isDate(s.date) ? s.date : '', n: s.n == null ? '' : String(s.n), note: String(s.note || '') }))
    .filter(s => s.date || s.n !== '' || s.note) : [];
  if (!o.sels.length && x.count != null && String(x.count) !== '') o.sels = [{ date: '', n: String(x.count), note: '' }]; // v2.0 の「残した数」
  o.rates = Array.isArray(x.rates) ? x.rates.filter(r => r && r.name).map(r => ({ name: String(r.name), n: r.n == null ? '' : String(r.n) })) : [];
  o.fixGenes = strs(x.fixGenes);
  o.createdAt = Number(x.createdAt) || Date.now();
  o.updatedAt = Number(x.updatedAt) || o.createdAt;
  return o;
}
function sanitizeLine(x) {
  const o = blankLine();
  o.id = String(x.id);
  for (const k of L_STR) if (x[k] != null) o[k] = String(x[k]);
  o.ended = !!x.ended || o.status === '飼育終了'; // v2.0 で「飼育終了」を選んでいたもの
  if (!TYPES.includes(o.status)) o.status = x.parentA || x.parentB ? '掛け合わせ' : '累代';
  if (!o.ended || !isDate(o.endDate)) o.endDate = '';
  if (!isDate(o.originDate)) o.originDate = '';
  o.colors = strs([x.base || x.body || '', ...(Array.isArray(x.colors) ? x.colors : [])]); // v2.0 の「地色・体色」と v2.1 の「地色」も体色にまとめる
  o.pig = sanPig(x.pig);
  o.genes = strs(x.genes);
  o.sample = !!x.sample;
  o.createdAt = Number(x.createdAt) || Date.now();
  o.updatedAt = Number(x.updatedAt) || o.createdAt;
  o.gens = Array.isArray(x.gens) ? x.gens.filter(g => g && g.id).map(sanitizeGen).sort((a, b) => a.n - b.n || a.createdAt - b.createdAt) : [];
  o.gens.forEach((g, i) => { g.n = i + 1; }); // 世代番号は F1 から順につける
  return o;
}
function sanitizeDay(x) {
  const o = blankDay(String(x.date));
  o.weather = WEATHER.some(w => w[0] === x.weather) ? x.weather : '';
  for (const k of ['hi', 'lo', 'memo']) if (x[k] != null) o[k] = String(x[k]);
  const s = v => (v == null ? '' : String(v));
  o.waters = Array.isArray(x.waters) ? x.waters.filter(w => w && typeof w === 'object')
    .map(w => ({ name: s(w.name), hi: s(w.hi) || s(w.t), lo: s(w.lo) || s(w.t) })) // v2.1 の1つだけの水温は最高・最低の両方へ
    .filter(w => w.hi !== '' || w.lo !== '') : [];
  o.stamps = strs(x.stamps).filter(stampOf);
  o.sample = !!x.sample;
  o.updatedAt = Number(x.updatedAt) || Date.now();
  return o;
}
const dayEmpty = d => !d.weather && d.hi === '' && d.lo === '' && !d.waters.length && !d.stamps.length && !d.memo;
/* その日の水温（全容器の中の最高と最低） */
function waterRange(d) {
  const his = d.waters.map(w => num(w.hi) ?? num(w.lo)).filter(n => n != null), los = d.waters.map(w => num(w.lo) ?? num(w.hi)).filter(n => n != null);
  return { hi: his.length ? Math.max(...his) : null, lo: los.length ? Math.min(...los) : null };
}
const genPhotos = g => [...g.male.photos, ...g.female.photos, ...g.kids];
const genPids = g => genPhotos(g).map(p => p.id);
const linePids = l => uniq([l.thumb, ...l.gens.flatMap(genPids)]);
const lineVids = l => l.gens.flatMap(g => genPhotos(g).filter(p => p.v).map(p => p.id));

/* v1（ロット単位の記録）からの引っ越し */
function fromV1(recs) {
  const groups = new Map();
  for (const r of recs) {
    if (!r || r.sample || typeof r.id !== 'string') continue;
    const key = String(r.line || r.variety || '名称未設定');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const ph = (r, role) => sanPh((Array.isArray(r.photos) ? r.photos : []).filter(p => p && p.role === role));
  const out = [];
  for (const [name, rs] of groups) {
    rs.sort((a, b) => (num(a.gen) ?? 99) - (num(b.gen) ?? 99) || String(a.eggDate || a.date || '').localeCompare(String(b.eggDate || b.date || '')));
    const f = rs[0];
    out.push(sanitizeLine({
      id: 'm' + f.id, name, variety: f.variety || '', status: '累代', ended: !rs.some(r => !['販売済', '終了'].includes(r.status)),
      genes: strs(rs.flatMap(r => r.traits || [])), origin: f.source || '', originDate: f.buyDate || '',
      memo: [f.traitNote, f.memo].filter(Boolean).join('\n'), createdAt: f.createdAt, updatedAt: Math.max(...rs.map(r => Number(r.updatedAt) || 0)) || Date.now(),
      gens: rs.map((r, i) => ({ id: 'g' + r.id, n: i + 1, male: { photos: ph(r, 'father'), note: r.fatherNote }, female: { photos: ph(r, 'mother'), note: r.motherNote },
        kids: ph(r, 'child'), eggDate: r.eggDate, hatchDate: r.hatchDate, temp: r.temp, eggCount: r.eggCount, hatchCount: r.hatchCount, count: r.count,
        criteria: r.criteria, memo: r.memo, createdAt: r.createdAt, updatedAt: r.updatedAt }))
    }));
  }
  return out;
}

/* ---------- 状態 ---------- */
const S = { lines: [], days: {}, meta: {} };
const ui = Object.assign({ variety: '', status: '', sort: 'upd' }, lsGet('ruidai.ui2', {}), { q: '', calMonth: '', calDay: '' });
const saveUI = () => lsSet('ruidai.ui2', { variety: ui.variety, status: ui.status, sort: ui.sort });
const E = { kind: '', mode: '', draft: null, orig: null, lineId: '', dirty: false, newPhotos: new Set(), key: '' };
let route = { name: 'list' }, navCount = 0, skipHash = null, lastKey = null, deferredPrompt = null;

async function setMeta(key, value) { S.meta[key] = value; try { await putMany('meta', [{ key, value }]); } catch (e) { /* 失敗しても表示は続ける */ } }
const touch = () => setMeta('lastChange', Date.now());

const byId = id => (id ? S.lines.find(l => l.id === id) : null);
function findGen(gid) { for (const l of S.lines) { const g = l.gens.find(x => x.id === gid); if (g) return { line: l, gen: g }; } return null; }
function replaceLine(l) { const i = S.lines.findIndex(x => x.id === l.id); if (i >= 0) S.lines[i] = l; else S.lines.push(l); }
const lineName = l => l.name || l.variety || '名称未設定';
const lastGen = l => l.gens[l.gens.length - 1] || null;
const dispStatus = l => (l.ended ? '飼育終了' : l.status);
const inFilter = (l, f) => (f === '飼育終了' ? l.ended : !l.ended && l.status === f);
const stHTML = s => `<span class="sbadge ${ST_CLS[s] || ''}">${esc(s)}</span>`;
function predHatch(g) {
  if (!g.eggDate || g.hatchDate) return null;
  const t = num(g.temp) ?? 25;
  if (t < 15 || t > 35) return null;
  const days = Math.round(HATCH_SUM / t);
  return { date: addDays(g.eggDate, days), days, t };
}
function age(g) { if (!g.hatchDate) return null; const d = diffDays(g.hatchDate, today()); return d >= 0 ? d : null; }
const baseOf = g => num(g.rateBase) || num(g.hatchCount) || null;
function pct(g, name) {
  const r = g.rates.find(x => x.name === name), n = r ? num(r.n) : null, b = baseOf(g);
  return n != null && b ? Math.min(100, Math.round(n / b * 100)) : null;
}
function fixPct(g) { const n = num(g.fixN), b = baseOf(g); return g.fixGenes.length && n != null && b ? Math.min(100, Math.round(n / b * 100)) : null; }
function finalCount(g) { for (let i = g.sels.length - 1; i >= 0; i--) if (g.sels[i].n !== '') return g.sels[i].n; return ''; }
function thumbOf(l) {
  if (l.thumb) return l.thumb;
  for (let i = l.gens.length - 1; i >= 0; i--) { const g = l.gens[i], p = g.kids[0] || g.male.photos[0] || g.female.photos[0]; if (p) return p.id; }
  return '';
}
const picHTML = (l, kind) => { const p = thumbOf(l); return p ? `<img data-pid="${esc(p)}"${kind ? ` data-kind="${kind}"` : ''} alt="">` : fishSVG(l); };
const notationHTML = l => (l.genes.length ? `特定遺伝子【<b>${esc(l.genes.join('、'))}</b>】` : '');
function gchipsHTML(l, max = 99) {
  const items = [...l.colors.map(c => colorChip(c)), ...l.genes.map(g => `<span class="gchip">${esc(g)}</span>`)];
  if (!items.length) return '';
  return `<div class="gchips">${items.slice(0, max).join('')}${items.length > max ? `<span class="gchip body">+${items.length - max}</span>` : ''}</div>`;
}
const hay = l => norm([l.name, l.variety, dispStatus(l), l.colors.join(' '), pigText(l), l.genes.join(' '), l.backup, l.goal, l.origin, l.memo,
  ...l.gens.flatMap(g => ['F' + g.n, g.criteria, g.memo, g.male.note, g.female.note, g.male.genes.join(' '), g.female.genes.join(' '), ...g.sels.map(s => s.note)])].join(' '));

/* ---------- 写真 ---------- */
const thumbCache = new Map(), fullCache = new Map();
async function urlFor(pid, kind) {
  const cache = kind === 'full' ? fullCache : thumbCache;
  if (cache.has(pid)) return cache.get(pid);
  const p = await getOne('photos', pid);
  if (!p) return null;
  const u = URL.createObjectURL(kind === 'full' ? p.full : (p.thumb || p.full));
  cache.set(pid, u);
  return u;
}
function dropURL(pid) { for (const c of [thumbCache, fullCache]) { if (c.has(pid)) { URL.revokeObjectURL(c.get(pid)); c.delete(pid); } } }
function revokeFull() { fullCache.forEach(u => URL.revokeObjectURL(u)); fullCache.clear(); }
function hydrate(root) {
  $$('img[data-pid]:not([src])', root).forEach(async im => {
    const u = await urlFor(im.dataset.pid, im.dataset.kind || 'thumb').catch(() => null);
    if (u) im.src = u; else { im.alt = '写真が見つかりません'; im.removeAttribute('data-pid'); }
  });
}
function loadImg(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(u); res(im); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('画像を読み込めません')); };
    im.src = u;
  });
}
function toJpeg(img, max, q) {
  const w0 = img.videoWidth || img.naturalWidth || img.width, h0 = img.videoHeight || img.naturalHeight || img.height;
  const s = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * s)); c.height = Math.max(1, Math.round(h0 * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('画像を変換できません')), 'image/jpeg', q));
}
async function shrink(file) {
  const img = await loadImg(file);
  return { full: await toJpeg(img, 1600, 0.82), thumb: await toJpeg(img, 360, 0.74) };
}
/* ---------- 動画 ----------
   動画の本体はそのまま videos に保存し、一覧・詳細では静止画（photos）だけを使う。
   本体は写真ビューアで再生ボタンを押したときだけ読み込み、閉じたら解放する。 */
const VIDEO_MAX = 150 * 1024 * 1024;
const isVideo = f => /^video\//.test(f.type || '') || /\.(mov|mp4|m4v|webm|3gp|3g2|mkv|avi)$/i.test(f.name || '');
const videoType = f => f.type || ({ mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', '3gp': 'video/3gpp', '3g2': 'video/3gpp2', mkv: 'video/x-matroska', avi: 'video/x-msvideo' }[(/\.(\w+)$/.exec(f.name || '') || [])[1]?.toLowerCase()] || 'video/mp4');
const fDur = s => { const t = Math.round(s || 0); return t ? `${Math.floor(t / 60)}:${pad(t % 60)}` : ''; };
function waitFor(el, ev, ms) {
  return new Promise((res, rej) => {
    const done = ok => { clearTimeout(t); el.removeEventListener(ev, onOk); el.removeEventListener('error', onNg); ok ? res() : rej(new Error('video')); };
    const onOk = () => done(true), onNg = () => done(false);
    const t = setTimeout(() => done(false), ms);
    el.addEventListener(ev, onOk); el.addEventListener('error', onNg);
  });
}
/* 動画から静止画（サムネイル）を作る。読めない形式のときは再生マークの絵にする */
async function videoPoster(file) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
  let dur = 0;
  try {
    const meta = waitFor(v, 'loadedmetadata', 12000);
    v.src = url;
    await meta;
    dur = Number.isFinite(v.duration) ? v.duration : 0;
    if (v.readyState < 2) { const ld = waitFor(v, 'loadeddata', 8000); v.play().then(() => v.pause()).catch(() => {}); await ld.catch(() => {}); }
    const at = dur ? Math.min(1, dur * 0.25) : 0;
    if (at > 0) { const sk = waitFor(v, 'seeked', 6000); v.currentTime = at; await sk.catch(() => {}); }
    v.pause();
    if (!v.videoWidth) throw new Error('no frame');
    return { full: await toJpeg(v, 1280, 0.8), thumb: await toJpeg(v, 360, 0.72), dur };
  } catch (e) {
    return Object.assign(await placeholderPoster(), { dur });
  } finally {
    v.removeAttribute('src'); try { v.load(); } catch (e) { /* 何もしない */ }
    URL.revokeObjectURL(url);
  }
}
async function placeholderPoster() {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 640, 480);
  g.addColorStop(0, '#2f6fae'); g.addColorStop(1, '#22b0a8');
  x.fillStyle = g; x.fillRect(0, 0, 640, 480);
  x.fillStyle = 'rgba(255,255,255,.92)'; x.beginPath(); x.arc(320, 240, 70, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#2f6fae'; x.beginPath(); x.moveTo(298, 200); x.lineTo(298, 280); x.lineTo(364, 240); x.closePath(); x.fill();
  return { full: await toJpeg(c, 640, 0.8), thumb: await toJpeg(c, 360, 0.72) };
}
function putMedia(photo, video) {
  const t = idb.transaction(video ? ['photos', 'videos'] : ['photos'], 'readwrite');
  t.objectStore('photos').put(photo);
  if (video) t.objectStore('videos').put(video);
  return done(t);
}
/* 写真の撮影日（JPEG の Exif にある撮影日時）を読む。なければ空 */
async function exifDate(file) {
  try {
    const buf = await file.slice(0, 262144).arrayBuffer();
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return '';
    let p = 2;
    while (p + 10 < v.byteLength) {
      const m = v.getUint16(p), len = v.getUint16(p + 2);
      if (m === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
        const t = p + 10, le = v.getUint16(t) === 0x4949;
        const u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
        const str = (o, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(t + o + i)); return s; };
        const find = (ifd, tag) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return -1; };
        const ifd0 = u32(4);
        let dt = '';
        const ex = find(ifd0, 0x8769);
        if (ex >= 0) { const exIfd = u32(ex + 8); for (const tag of [0x9003, 0x9004]) { const e = find(exIfd, tag); if (e >= 0) { dt = str(u32(e + 8), 19); break; } } }
        if (!dt) { const e = find(ifd0, 0x0132); if (e >= 0) dt = str(u32(e + 8), 19); }
        const mm = /^(\d{4}):(\d{2}):(\d{2})/.exec(dt);
        return mm && mm[1] !== '0000' && isDate(`${mm[1]}-${mm[2]}-${mm[3]}`) ? `${mm[1]}-${mm[2]}-${mm[3]}` : '';
      }
      if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) break;
      p += 2 + len;
    }
  } catch (e) { /* 読めない形式は撮影日なし */ }
  return '';
}
const blobToDataURL = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(b); });
function dataURLtoBlob(u) {
  const m = /^data:(image\/[\w.+-]+);base64,([\s\S]*)$/.exec(u || '');
  if (!m) throw new Error('写真データの形式が正しくありません');
  const bin = atob(m[2]), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: m[1] });
}
/* どのラインからも使われていない写真だけを消す（サムネイルと世代の写真を共有していることがあるため） */
async function dropPhotos(ids) {
  const usedP = new Set(S.lines.flatMap(linePids)), usedV = new Set(S.lines.flatMap(lineVids));
  const all = uniq(ids), delP = all.filter(id => !usedP.has(id)), delV = all.filter(id => !usedV.has(id));
  if (delP.length) { await delMany('photos', delP).catch(() => {}); delP.forEach(dropURL); }
  if (delV.length) await delMany('videos', delV).catch(() => {}); // サムネイルに使っていても、動画の本体は世代から外れたら消す
}

/* ---------- トースト・ダイアログ ---------- */
let toastT = 0;
function toast(msg, { action, onAction, ms = 2800 } = {}) {
  const t = $('#toast');
  clearTimeout(toastT);
  t.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = action;
    b.onclick = () => { hideToast(); onAction && onAction(); };
    t.appendChild(b);
  }
  t.hidden = false;
  toastT = setTimeout(hideToast, ms);
}
function hideToast() { clearTimeout(toastT); $('#toast').hidden = true; }

function ask({ title, body = '', html = '', ok = 'OK', cancel = 'キャンセル', danger = false, extra = '' }) {
  const d = $('#dlg');
  if (typeof d.showModal !== 'function') return Promise.resolve(window.confirm(title + (body ? '\n' + body : '')) ? 'ok' : 'cancel');
  return new Promise(res => {
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body ? `<p class="muted">${esc(body)}</p>` : ''}${html}
<div class="dlg-btns"><button value="ok" class="btn ${danger ? 'dangerfill' : 'primary'}">${esc(ok)}</button>${extra ? `<button value="extra" class="btn danger">${esc(extra)}</button>` : ''}${cancel ? `<button value="cancel" class="btn"${danger ? ' autofocus' : ''}>${esc(cancel)}</button>` : ''}</div></form>`;
    d.returnValue = '';
    d.addEventListener('close', () => res(d.returnValue || 'cancel'), { once: true });
    d.showModal();
    hydrate(d);
  });
}

/* ---------- 画面の枠 ---------- */
const view = $('#view');
function chrome({ title, back = false, actions = '', tab = '', fab = false, editing = false }) {
  $('#title').textContent = title;
  document.title = tab === 'list' && !back ? APP_NAME : `${title}｜メダカレ`;
  $('#back').hidden = !back;
  $('#logo').hidden = back;
  $('#barAct').innerHTML = actions;
  $('#fab').hidden = !fab;
  document.body.classList.toggle('editing', editing);
  $$('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
}

function parseHash() {
  let h = location.hash.slice(1), m;
  try { h = decodeURIComponent(h); } catch (e) { /* そのまま使う */ }
  if (h === 'cal' || h === 'genes' || h === 'settings') return { name: h };
  if (h === 'line-new') return { name: 'edit', kind: 'line', mode: 'new' };
  if ((m = /^line-edit-(.+)$/.exec(h))) return { name: 'edit', kind: 'line', mode: 'edit', id: m[1] };
  if ((m = /^gen-new-(.+)$/.exec(h))) return { name: 'edit', kind: 'gen', mode: 'new', id: m[1] };
  if ((m = /^gen-edit-(.+)$/.exec(h))) return { name: 'edit', kind: 'gen', mode: 'edit', id: m[1] };
  if ((m = /^day-(\d{4}-\d{2}-\d{2})$/.exec(h)) && isDate(m[1])) return { name: 'edit', kind: 'day', mode: 'edit', id: m[1] };
  if ((m = /^l-(.+)$/.exec(h))) return { name: 'line', id: m[1] };
  return { name: 'list' };
}

function render() {
  const fresh = location.hash !== lastKey;
  lastKey = location.hash;
  revokeFull();
  if (route.name === 'line') { const l = byId(route.id); if (!l) { location.replace('#list'); return; } renderLine(l); }
  else if (route.name === 'edit') {
    if (!startEdit(route)) return;
    if (E.kind === 'line') renderLineEdit(); else if (E.kind === 'gen') renderGenEdit(); else renderDayEdit();
  }
  else if (route.name === 'cal') renderCal();
  else if (route.name === 'genes') renderGenes();
  else if (route.name === 'settings') renderSettings();
  else renderList();
  hydrate(view);
  if (fresh) window.scrollTo(0, 0);
}

async function onHash() {
  if (skipHash !== null && location.hash === skipHash) { skipHash = null; return; }
  navCount++;
  if (route.name === 'edit' && E.draft && location.hash !== E.key) {
    if (E.dirty) {
      const v = await ask({ title: '編集中の内容を破棄しますか？', body: '保存していない変更は失われます。', ok: '破棄して移動', cancel: '編集を続ける', danger: true });
      if (v !== 'ok') { skipHash = E.key; location.hash = E.key; return; }
    }
    await discardEdit();
  }
  route = parseHash();
  render();
}
function goBack(fallback) { if (navCount > 0) history.back(); else location.replace(fallback || '#list'); }

/* ---------- ホーム（ライン一覧） ---------- */
function varietyCounts() {
  const m = new Map();
  S.lines.forEach(l => { if (l.variety) m.set(l.variety, (m.get(l.variety) || 0) + 1); });
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
}
function noticesHTML() {
  let h = '';
  if (!isStandalone() && !lsGet('ruidai.hideInstall', false)) {
    h += `<div class="note"><div><b>ホーム画面に追加して使うのがおすすめです。</b><br>アプリのように開けて、記録も消えにくくなります。<a href="#settings">追加のしかた</a></div><button class="ib" data-act="hide-install" aria-label="閉じる">${IC.x}</button></div>`;
  }
  const own = S.lines.filter(l => !l.sample);
  if (own.length) {
    const lb = S.meta.lastBackup || 0, lc = S.meta.lastChange || 0, now = Date.now();
    const first = Math.min(...own.map(l => l.createdAt));
    let msg = '';
    if (!lb && now - first > 3 * 864e5) msg = 'まだバックアップがありません。';
    else if (lb && lc > lb && now - lb > 14 * 864e5) msg = `前回のバックアップから${Math.floor((now - lb) / 864e5)}日たちました。`;
    if (msg) h += `<div class="note"><div><b>${msg}</b><br>スマホの故障や機種変更に備えて、データを保存しておきましょう。</div><button class="btn sm" data-act="export-json">保存</button></div>`;
  }
  return h;
}
function soonHTML() {
  const t = today();
  const items = S.lines.filter(l => !l.ended).flatMap(l => l.gens.map(g => ({ l, g, p: predHatch(g) })))
    .filter(x => x.p && diffDays(t, x.p.date) <= 14 && diffDays(t, x.p.date) >= -10)
    .sort((a, b) => a.p.date.localeCompare(b.p.date)).slice(0, 4);
  if (!items.length) return '';
  return `<section class="soon" aria-label="孵化の目安"><h3>${IC.egg.replace('<svg', '<svg width="18" height="18"')}孵化の目安</h3>${items.map(({ l, g, p }) => {
    const d = diffDays(t, p.date);
    const rel = d > 0 ? `あと${d}日` : d === 0 ? '今日ごろ' : `予定から${-d}日`;
    return `<a href="#l-${esc(enc(l.id))}"><span class="d">${fS(p.date)}</span><span class="n">${esc(lineName(l))} F${g.n}</span><span class="rel">${rel}</span></a>`;
  }).join('')}</section>`;
}
function emptyHTML() {
  return `${noticesHTML()}<section class="empty">
<div class="hero"><span class="bub" style="left:16%;bottom:12%;width:14px;height:14px"></span><span class="bub" style="left:70%;bottom:8%;width:10px;height:10px"></span><span class="bub" style="left:84%;bottom:16%;width:18px;height:18px"></span>${fishSVG({ colors: ['朱赤'], genes: ['体外光', 'ラメ'] })}</div>
<h2>累代の記録をはじめましょう</h2>
<p class="muted">ラインごとに、F1・F2…と世代を重ねて記録する飼育ノートです。カレンダーには毎日の天気や水温も残せます。</p>
<ol class="steps3"><li>ラインをつくる（品種名・サムネイル・色・特定遺伝子）</li><li>世代を追加して、種親♂♀と子どもの写真を残す</li><li>選んだ子を次の種親にして、次の世代へ</li></ol>
<div class="row"><a class="btn primary" href="#line-new">${IC.plus}最初のラインをつくる</a><button class="btn" data-act="sample-add">サンプルで試す</button></div>
<p class="sm muted">記録はこの端末の中だけに保存され、外部には送信されません。</p></section>`;
}
function renderList() {
  chrome({ title: APP_NAME, tab: 'list', fab: S.lines.length > 0 });
  if (!S.lines.length) { view.innerHTML = emptyHTML(); return; }
  const vars = varietyCounts();
  if (ui.variety && !vars.some(v => v[0] === ui.variety)) ui.variety = '';
  if (ui.status && !FILTERS.includes(ui.status)) ui.status = '';
  const cnt = f => S.lines.filter(l => inFilter(l, f)).length;
  view.innerHTML = `${noticesHTML()}${soonHTML()}
<div class="search">${IC.search}<input id="q" type="search" value="${esc(ui.q)}" placeholder="ライン名・品種・色・遺伝子・メモで検索" autocomplete="off" enterkeyhint="search" aria-label="検索"><button class="ib" data-act="q-clear" aria-label="検索をクリア"${ui.q ? '' : ' hidden'}>${IC.x}</button></div>
<div class="chips" role="group" aria-label="状態で絞り込み"><button class="chip" data-act="status" data-v="" aria-pressed="${!ui.status}">すべて <span class="cnt">${S.lines.length}</span></button>${FILTERS.map(s => `<button class="chip ${ST_CLS[s]}" data-act="status" data-v="${esc(s)}" aria-pressed="${ui.status === s}">${esc(s)} <span class="cnt">${cnt(s)}</span></button>`).join('')}</div>
${vars.length > 1 ? `<div class="chips" role="group" aria-label="品種で絞り込み"><button class="chip" data-act="variety" data-v="" aria-pressed="${!ui.variety}">全品種</button>${vars.map(([v, n]) => `<button class="chip" data-act="variety" data-v="${esc(v)}" aria-pressed="${ui.variety === v}">${esc(v)} <span class="cnt">${n}</span></button>`).join('')}</div>` : ''}
<div id="results"></div>`;
  renderResults();
}
function filtered() {
  const words = norm(ui.q).split(/\s+/).filter(Boolean);
  const ls = S.lines.filter(l => (!ui.status || inFilter(l, ui.status)) && (!ui.variety || l.variety === ui.variety) && (!words.length || words.every(w => hay(l).includes(w))));
  const cmp = {
    upd: (a, b) => b.updatedAt - a.updatedAt,
    new: (a, b) => b.createdAt - a.createdAt,
    gen: (a, b) => b.gens.length - a.gens.length || b.updatedAt - a.updatedAt,
    name: (a, b) => lineName(a).localeCompare(lineName(b), 'ja')
  }[ui.sort] || ((a, b) => b.updatedAt - a.updatedAt);
  return ls.sort((a, b) => (ui.status ? 0 : (a.ended ? 1 : 0) - (b.ended ? 1 : 0)) || cmp(a, b));
}
function metaLine(l) {
  const g = lastGen(l);
  if (!g) return l.ended ? '飼育終了' : '世代の記録はまだ';
  if (l.ended) return `F${g.n}まで記録${l.endDate ? `・${fS(l.endDate)}終了` : ''}`;
  const p = predHatch(g), a = age(g), fc = finalCount(g);
  const parts = [];
  if (a != null) parts.push(`孵化から <b>${a}</b>日`);
  else if (p) parts.push(`孵化予定 <b>${fS(p.date)}</b>`);
  else if (g.eggDate) parts.push(`採卵 <b>${fS(g.eggDate)}</b>`);
  if (fc !== '') parts.push(`<b>${esc(fc)}</b>匹`);
  return parts.join('・') || `F${g.n}を記録中`;
}
function cardHTML(l) {
  const g = lastGen(l);
  return `<a class="lcard" href="#l-${esc(enc(l.id))}"><span class="lthumb">${picHTML(l)}${stHTML(dispStatus(l))}${g ? `<span class="gbadge">F${g.n}</span>` : ''}</span>
<span class="lbody"><span class="lname">${esc(lineName(l))}</span>${l.variety && l.variety !== l.name ? `<span class="lvar">${esc(l.variety)}</span>` : ''}${gchipsHTML(l, 3)}<span class="lmeta">${metaLine(l)}</span></span></a>`;
}
function renderResults() {
  const el = $('#results');
  if (!el) return;
  const ls = filtered();
  const sorts = { upd: '更新順', new: '登録順', gen: '世代が多い順', name: '名前順' };
  el.innerHTML = `<div class="listbar"><span class="sm muted"><b class="num">${ls.length}</b> ライン${ls.length !== S.lines.length ? `（全${S.lines.length}）` : ''}</span><select id="fSort" aria-label="並び順">${Object.entries(sorts).map(([k, v]) => `<option value="${k}"${ui.sort === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
${ls.length ? `<div class="lgrid">${ls.map(cardHTML).join('')}</div>` : '<div class="card muted">条件に合うラインがありません。検索語や絞り込みを変えてみてください。</div>'}`;
  hydrate(el);
  const c = $('[data-act=q-clear]');
  if (c) c.hidden = !ui.q;
}

/* ---------- ライン詳細 ---------- */
function miniHTML(id) {
  const p = byId(id);
  if (p) return `<a class="mini" href="#l-${esc(enc(p.id))}"><span class="mt">${picHTML(p)}</span><span><b>${esc(lineName(p))}</b><small>${p.gens.length ? 'F' + p.gens.length + '・' : ''}${esc(p.variety || dispStatus(p))}</small></span></a>`;
  return `<div class="mini"><span class="mt">${fishSVG({})}</span><span><b>${id ? '削除されたライン' : '未設定'}</b></span></div>`;
}
function trendHTML(l) {
  const gs = l.gens.filter(g => baseOf(g) && (g.rates.some(r => r.n !== '') || fixPct(g) != null));
  if (!gs.length) return '';
  const names = uniq(gs.flatMap(g => g.rates.map(r => r.name))).filter(n => gs.some(g => pct(g, n) != null));
  const rows = [...(gs.some(g => fixPct(g) != null) ? [{ label: '固定率', cls: 'fix', get: fixPct }] : []), ...names.map(n => ({ label: n, cls: '', get: g => pct(g, n) }))];
  if (!rows.length) return '';
  return `<section class="card sec"><h3>出現率・固定率の推移</h3><div class="scroll"><table class="trend"><thead><tr><th scope="col"><span class="vh">項目</span></th>${gs.map(g => `<th scope="col">F${g.n}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr class="${r.cls}"><th scope="row">${esc(r.label)}</th>${gs.map(g => { const v = r.get(g); return `<td>${v == null ? '<span class="na">—</span>' : `<span class="rc"><b>${v}%</b><span class="rbar"><i style="width:${v}%"></i></span></span>`}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
<p class="hint" style="margin-top:8px">固定率は、狙った特定遺伝子がすべてそろった個体の割合です。世代を重ねるごとに上がっていれば、固定に近づいています。</p></section>`;
}
const vBadge = p => (p.v ? `<span class="vb">${IC.play}${fDur(p.dur)}</span>` : '');
const mediaCount = arr => { const nv = arr.filter(p => p.v).length, np = arr.length - nv; return [np ? `写真${np}` : '', nv ? `動画${nv}` : ''].filter(Boolean).join('・'); };
function photoBtn(g, p, who) {
  return `<button type="button" data-act="view-gen" data-g="${esc(g.id)}" data-p="${esc(p.id)}" aria-label="${esc(who)}の${p.v ? '動画' : '写真'}を大きく見る"><img data-pid="${esc(p.id)}" alt="">${vBadge(p)}</button>`;
}
function pcolHTML(g, side) {
  const pr = g[SIDE[side]], ps = pr.photos, who = side === 'm' ? '♂ 種親' : '♀ 種親';
  const main = ps[0] ? photoBtn(g, ps[0], who) : `<span class="nophoto">${IC.cam}写真なし</span>`;
  const subs = ps.slice(1, 3).map(p => `<span>${photoBtn(g, p, who)}</span>`).join('');
  return `<div class="pcol ${side}"><span class="who">${who}</span><div class="pmain">${main}</div>${subs ? `<div class="psub">${subs}</div>` : ''}${pr.genes.length ? `<div class="pg gchips">${pr.genes.map(x => `<span class="gchip">${esc(x)}</span>`).join('')}</div>` : ''}${pr.note ? `<p class="pn pre">${esc(pr.note)}</p>` : ''}</div>`;
}
function genCardHTML(l, g, latest) {
  const p = predHatch(g), a = age(g), dates = [];
  if (g.eggDate) dates.push(`<span>採卵 <b>${fS(g.eggDate)}</b></span>`);
  if (g.hatchDate) dates.push(`<span>孵化 <b>${fS(g.hatchDate)}</b></span>`);
  else if (p) dates.push(`<span>孵化予定 <b>${fS(p.date)}</b>ごろ</span>`);
  if (latest && a != null && !l.ended) dates.push(`<span class="pill">孵化から${a}日</span>`);
  if (!dates.length) dates.push(`<span>記録 <b>${fS(ymd(new Date(g.createdAt)))}</b></span>`);
  const hr = num(g.eggCount) && num(g.hatchCount) != null ? Math.round(num(g.hatchCount) / num(g.eggCount) * 100) : null;
  const fc = finalCount(g), sels = g.sels.filter(s => s.n !== '' || s.date);
  const nums = g.eggCount || g.hatchCount || fc !== '' ? `<div class="nums"><div><small>採卵数</small><b>${esc(g.eggCount || '—')}</b></div><div><small>孵化数${hr != null ? `（${hr}%）` : ''}</small><b>${esc(g.hatchCount || '—')}</b></div><div><small>最終の匹数${sels.length > 1 ? `<em>（選別${sels.length}回）</em>` : ''}</small><b>${esc(fc || '—')}</b></div></div>` : '';
  const fp = fixPct(g);
  const rates = g.rates.map(r => ({ n: r.name, v: pct(g, r.name) })).filter(x => x.v != null);
  const env = [g.temp ? `水温 ${esc(g.temp)}℃` : '', g.container ? `${esc(g.container)}い容器`.replace('透明い', '透明な').replace('緑い', '緑の') : ''].filter(Boolean).join('・');
  return `<article class="gcard" id="g-${esc(g.id)}"><div class="gc-h"><span class="gnum">F${g.n}</span><div class="gc-dates">${dates.join('')}</div><a class="ib" href="#gen-edit-${esc(enc(g.id))}" aria-label="F${g.n}を編集">${IC.edit}</a></div>
<div class="pair">${pcolHTML(g, 'm')}${pcolHTML(g, 'f')}</div>
${g.kids.length ? `<div class="kids"><div class="kh">子ども<span>${mediaCount(g.kids)}</span></div><div class="kgrid">${g.kids.map(k => `<span>${photoBtn(g, k, '子ども')}${k.date ? `<i class="kdt">${fS(k.date)}</i>` : ''}</span>`).join('')}</div></div>` : ''}
${nums}${fp != null || rates.length ? `<div class="rates">${fp != null ? `<span class="rate fix">固定率（${esc(g.fixGenes.join('・'))}）<b>${fp}%</b></span>` : ''}${rates.map(r => `<span class="rate">${esc(r.n)}<b>${r.v}%</b></span>`).join('')}</div>` : ''}
${sels.length ? `<div class="gblock"><span class="k">選別の記録</span><p>${sels.map((s, i) => `${s.date ? fS(s.date) : `${i + 1}回目`} <b class="num">${esc(s.n || '—')}</b>匹${s.note ? `（${esc(s.note)}）` : ''}`).join(' → ')}</p></div>` : ''}
${env ? `<div class="gblock"><span class="k">飼育環境</span><p>${env}</p></div>` : ''}
${g.criteria ? `<div class="gblock"><span class="k">選別基準</span><p class="pre">${esc(g.criteria)}</p></div>` : ''}
${g.memo ? `<div class="gblock"><span class="k">メモ</span><p class="pre">${esc(g.memo)}</p></div>` : ''}</article>`;
}
function renderLine(l) {
  const id = esc(enc(l.id)), g = lastGen(l), next = l.gens.length + 1, tp = thumbOf(l);
  chrome({ title: lineName(l), back: true, tab: 'list', actions: `<a class="hbtn" href="#line-edit-${id}">編集</a>` });
  const kids = S.lines.filter(x => x.parentA === l.id || x.parentB === l.id);
  const sub = [];
  if (l.variety) sub.push(`<span>品種：<button class="linkish" data-act="go-variety" data-v="${esc(l.variety)}">${esc(l.variety)}</button></span>`);
  sub.push(`<span>${esc(l.status)}${l.ended ? ` → 飼育終了${l.endDate ? `（${fD(l.endDate)}）` : ''}` : ''}</span>`);
  if (l.gens.length) sub.push(`<span>F1 → F${l.gens.length}</span>`);
  if (l.sample) sub.push('<span>サンプル</span>');
  const nt = notationHTML(l);
  const pv = pigViewHTML(l);
  const colorRows = `${l.colors.length ? `<div class="crow">${l.colors.map(c => colorChip(c)).join('')}</div>` : ''}${pv}`;
  const info = l.origin || l.originDate || l.memo ? `<section class="card sec"><h3>入手・メモ</h3><dl class="kv">${l.origin ? `<dt>購入元</dt><dd>${esc(l.origin)}</dd>` : ''}${l.originDate ? `<dt>入手日</dt><dd>${fD(l.originDate)}</dd>` : ''}${l.memo ? `<dt>メモ</dt><dd class="pre">${esc(l.memo)}</dd>` : ''}</dl></section>` : '';
  view.innerHTML = `<div class="hero">${tp ? `<button type="button" data-act="view-line" data-l="${esc(l.id)}" aria-label="写真を大きく見る"><img data-pid="${esc(tp)}" data-kind="full" alt="${esc(lineName(l))}の写真"></button>` : `<div class="fishbox">${fishSVG(l)}</div>`}${stHTML(dispStatus(l))}${g ? `<span class="gbadge">F${g.n}</span>` : ''}</div>
<div class="d-head"><h2 class="d-title">${esc(lineName(l))}</h2><div class="d-sub">${sub.join('')}</div></div>
${l.gens.length ? `<a class="btn ${l.ended ? '' : 'primary '}big addgen" href="#gen-new-${id}">${IC.plus}F${next} の記録を追加</a>` : ''}
<section class="card sec genebox">${colorRows ? `<div><span class="k">体色</span>${colorRows}</div>` : ''}<div><span class="k">特定遺伝子</span>${nt ? `<p class="notation">${nt}</p>` : '<p class="hint">まだ設定していません。「編集」から特定遺伝子を選べます。</p>'}</div>
${l.backup ? `<div><span class="k">バックアップ遺伝子（表現を支える要素）</span><p class="pre">${esc(l.backup)}</p></div>` : ''}${l.goal ? `<div><span class="k">目標</span><p class="pre">${esc(l.goal)}</p></div>` : ''}</section>
${l.parentA || l.parentB ? `<section class="card sec"><h3>親ライン（掛け合わせ）</h3><div class="xline">${miniHTML(l.parentA)}<span class="x">×</span>${miniHTML(l.parentB)}</div></section>` : ''}
${trendHTML(l)}
<div class="sh"><h3>世代の記録</h3><span>${l.gens.length ? `${l.gens.length}世代` : ''}</span></div>
${l.gens.length ? `<div class="gens">${[...l.gens].reverse().map((x, i) => genCardHTML(l, x, i === 0)).join('')}</div>` : `<div class="gempty">${fishSVG(l)}<p><b>まだ世代の記録がありません</b></p><p class="hint">最初の種親（♂♀）と、その子ども（F1）を記録しましょう。</p><a class="btn primary" href="#gen-new-${id}">${IC.plus}F1 を追加</a></div>`}
${kids.length ? `<section class="card sec"><h3>このラインを親にしたライン</h3><div class="stack">${kids.map(k => miniHTML(k.id)).join('')}</div></section>` : ''}
${info}
<p class="foot">作成 ${fDT(l.createdAt)} ・ 更新 ${fDT(l.updatedAt)}</p>`;
}

/* ---------- 入力（共通） ---------- */
function startEdit(rt) {
  if (E.draft && E.key === location.hash) return true;
  let d, orig = null, lineId = '';
  if (rt.kind === 'line') {
    if (rt.mode === 'edit') { const l = byId(rt.id); if (!l) { location.replace('#list'); return false; } orig = l; d = clone(l); }
    else d = blankLine();
  } else if (rt.kind === 'day') {
    const ex = S.days[rt.id];
    orig = ex || null;
    d = ex ? clone(ex) : blankDay(rt.id);
    if (!d.waters.length) { // 容器の名前だけ、前回の記録から並べておく（水温は空）
      const prev = Object.values(S.days).filter(x => x.date < rt.id && x.waters.length).sort((a, b) => b.date.localeCompare(a.date))[0];
      d.waters = prev ? prev.waters.map(w => ({ name: w.name, hi: '', lo: '' })) : [{ name: '', hi: '', lo: '' }];
    }
    ui.calDay = rt.id; ui.calMonth = rt.id.slice(0, 7);
  } else if (rt.mode === 'new') {
    const l = byId(rt.id);
    if (!l) { location.replace('#list'); return false; }
    lineId = l.id; d = blankGen(); d.n = l.gens.length + 1;
    const prev = lastGen(l);
    if (prev) Object.assign(d, { temp: prev.temp, container: prev.container, criteria: prev.criteria });
  } else {
    const f = findGen(rt.id);
    if (!f) { location.replace('#list'); return false; }
    lineId = f.line.id; orig = f.gen; d = clone(f.gen);
  }
  Object.assign(E, { kind: rt.kind, mode: rt.mode, draft: d, orig, lineId, dirty: false, newPhotos: new Set(), key: location.hash });
  return true;
}
async function discardEdit() {
  const ids = [...E.newPhotos];
  Object.assign(E, { draft: null, orig: null, dirty: false, newPhotos: new Set(), key: '' });
  if (ids.length) await dropPhotos(ids);
}
function resetEdit() { Object.assign(E, { draft: null, orig: null, dirty: false, newPhotos: new Set(), key: '' }); }
async function cancelEdit() {
  if (E.dirty) {
    const v = await ask({ title: '変更を破棄しますか？', body: '保存していない変更は失われます。', ok: '破棄する', cancel: '編集を続ける', danger: true });
    if (v !== 'ok') return;
  }
  const fb = E.kind === 'gen' ? '#l-' + enc(E.lineId) : E.kind === 'day' ? '#cal' : E.mode === 'edit' && E.draft ? '#l-' + enc(E.draft.id) : '#list';
  await discardEdit();
  goBack(fb);
}
async function askPersist() {
  try { if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch (e) { /* 対応していないブラウザ */ }
}
function photosOf(slot) { const d = E.draft; return !d ? null : slot === 'k' ? d.kids : SIDE[slot] ? d[SIDE[slot]].photos : null; }
function kidSlotsHTML() {
  const ps = E.draft.kids, max = LIMIT.k;
  return ps.map((p, i) => { const w = p.v ? '動画' : '写真'; return `<div class="kcell"><button type="button" class="tile" data-act="photo-edit" data-slot="k" data-id="${esc(p.id)}" aria-label="子どもの${w}${i + 1}の設定"><img data-pid="${esc(p.id)}" alt="">${vBadge(p)}</button><input type="date" name="pdate" data-slot="k" data-id="${esc(p.id)}" value="${esc(p.date)}" aria-label="子どもの${w}${i + 1}の撮影日"></div>`; }).join('')
    + (ps.length < max ? `<div class="kcell"><label class="add">${IC.cam}<span>${ps.length}/${max}</span><input class="vh" type="file" accept="image/*,video/*" multiple data-slot="k" aria-label="子どもの写真・動画を追加"></label></div>` : '');
}
function slotsHTML(slot) {
  if (slot === 'k') return kidSlotsHTML();
  const ps = photosOf(slot) || [], max = LIMIT[slot];
  return ps.map((p, i) => `<button type="button" class="tile" data-act="photo-edit" data-slot="${slot}" data-id="${esc(p.id)}" aria-label="${p.v ? '動画' : '写真'}${i + 1}の設定"><img data-pid="${esc(p.id)}" alt="">${vBadge(p)}${p.date ? `<span class="dt">${fS(p.date)}</span>` : ''}</button>`).join('')
    + (ps.length < max ? `<label class="add">${IC.cam}<span>${ps.length}/${max}</span><input class="vh" type="file" accept="image/*,video/*"${max - ps.length > 1 ? ' multiple' : ''} data-slot="${slot}" aria-label="写真・動画を追加"></label>` : '');
}
function thumbSlotHTML() {
  const t = E.draft.thumb;
  return t ? `<span class="tile"><img data-pid="${esc(t)}" alt="サムネイル"></span>` : `<label class="add">${IC.cam}<span>追加</span><input class="vh" type="file" accept="image/*" data-slot="t" aria-label="サムネイルを選ぶ"></label>`;
}
function thumbBtnsHTML() {
  return E.draft.thumb ? `<label class="btn sm">写真を変える<input class="vh" type="file" accept="image/*" data-slot="t"></label><button type="button" class="btn sm danger" data-act="thumb-rm">外す</button>` : '';
}
function refreshSlots(slot) {
  if (slot === 't') {
    const a = $('#slots-t'), b = $('#thumbBtns');
    if (a) { a.innerHTML = thumbSlotHTML(); hydrate(a); }
    if (b) b.innerHTML = thumbBtnsHTML();
    return;
  }
  const el = $('#slots-' + slot);
  if (el) { el.innerHTML = slotsHTML(slot); hydrate(el); }
}
async function addPhotos(input) {
  const slot = input.dataset.slot;
  let files = Array.from(input.files || []);
  input.value = '';
  const d = E.draft;
  if (!files.length || !d) return;
  const arr = slot === 't' ? null : photosOf(slot);
  const room = slot === 't' ? 1 : LIMIT[slot] - arr.length;
  const over = Math.max(0, files.length - room);
  files = files.slice(0, Math.max(0, room));
  let okP = 0, okV = 0, fail = 0, big = 0, noVid = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i], vid = isVideo(f);
    if (vid && slot === 't') { noVid++; continue; }
    if (vid && f.size > VIDEO_MAX) { big++; continue; }
    toast(`${vid ? '動画' : '写真'}を処理しています… ${i + 1}/${files.length}`, { ms: 120000 });
    try {
      const id = 'p' + uid(), now = Date.now(), lm = f.lastModified;
      let shot = '', item;
      if (vid) {
        const { full, thumb, dur } = await videoPoster(f);
        const type = videoType(f);
        await putMedia({ id, full, thumb, createdAt: now }, { id, blob: new Blob([f], { type }), type, size: f.size, createdAt: now });
        item = { id, date: lm ? ymd(new Date(lm)) : today(), note: '', v: 1, dur, size: f.size };
      } else {
        shot = await exifDate(f);
        const { full, thumb } = await shrink(f);
        await putMedia({ id, full, thumb, createdAt: now });
        item = { id, date: shot || (lm ? ymd(new Date(lm)) : today()), note: '' };
      }
      if (E.draft !== d) { await delMany('photos', [id]).catch(() => {}); if (vid) await delMany('videos', [id]).catch(() => {}); return; } // 処理中に画面を離れた
      E.newPhotos.add(id);
      if (slot === 't') {
        const old = d.thumb;
        d.thumb = id;
        if (old && E.newPhotos.has(old)) { E.newPhotos.delete(old); await dropPhotos([old]); }
      } else arr.push(item);
      if (vid) okV++; else okP++;
    } catch (err) { console.error(err); fail++; }
  }
  if (E.draft !== d) return;
  if (okP || okV) E.dirty = true;
  refreshSlots(slot);
  const msgs = [];
  if (slot === 't' && okP) msgs.push('サムネイルを設定しました');
  else if (okP || okV) msgs.push(`${[okP ? `写真を${okP}枚` : '', okV ? `動画を${okV}本` : ''].filter(Boolean).join('・')}追加しました`);
  if (over) msgs.push(`${LIMIT[slot]}つまでなので${over}つは追加していません`);
  if (big) msgs.push(`${big}本の動画は大きすぎるため追加していません（1本150MBまで。短く切ってから入れてください）`);
  if (noVid) msgs.push('サムネイルには写真を選んでください');
  if (fail) msgs.push(`${fail}つは読み込めませんでした（HEICはJPEGで保存し直してください）`);
  toast(msgs.join('。'), { ms: over || fail || big || noVid ? 6500 : 2400 });
}
async function editPhoto(slot, pid) {
  const d = E.draft, arr = photosOf(slot), p = arr && arr.find(x => x.id === pid);
  if (!p) return;
  const idx = arr.indexOf(p), w = p.v ? '動画' : '写真';
  const v = await ask({
    title: `${w}の設定`,
    html: `<div class="dlg-ph"><img data-pid="${esc(pid)}" data-kind="full" alt="">${vBadge(p)}</div>
${p.v ? `<p class="sm muted">${['動画', p.dur ? fDur(p.dur) : '', p.size ? mb(p.size) : ''].filter(Boolean).join('・')}（静止画はサムネイル用です。動画は詳細画面で開くと再生できます）</p>` : ''}
<div class="g2"><div class="f"><label for="pd-date">撮影日</label><input type="date" id="pd-date" value="${esc(p.date)}"></div>
<div class="f"><label for="pd-note">メモ</label><input type="text" id="pd-note" value="${esc(p.note)}" placeholder="例：選別後"></div></div>
${idx > 0 ? `<label class="check"><input type="checkbox" id="pd-first">この${w}を1番目（メイン）にする</label>` : ''}`,
    ok: '決定', extra: `この${w}を外す`
  });
  if (E.draft !== d) return;
  if (v === 'ok') {
    p.date = $('#pd-date').value; p.note = $('#pd-note').value.trim();
    const f = $('#pd-first');
    if (f && f.checked) { arr.splice(arr.indexOf(p), 1); arr.unshift(p); }
  } else if (v === 'extra') {
    arr.splice(arr.indexOf(p), 1);
    if (E.newPhotos.has(pid)) { E.newPhotos.delete(pid); await dropPhotos([pid]); }
  } else return;
  E.dirty = true;
  refreshSlots(slot);
}
function toggleIn(list, v) { const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); else list.push(v); return i < 0; }
function addHint(h) {
  const ta = $('#f-crit');
  ta.value = ta.value.trim() ? ta.value.replace(/\s*$/, '') + '\n・' + h : '・' + h;
  E.draft.criteria = ta.value;
  E.dirty = true;
}
function onFormInput(e) {
  const t = e.target;
  if (!E.draft || !t.closest('#ef')) return;
  const d = E.draft;
  if (t.type === 'file') { if (e.type === 'change') addPhotos(t); return; }
  if (!t.name) return;
  const i = +t.dataset.i;
  switch (t.name) {
    case 'm-note': d.male.note = t.value; break;
    case 'f-note': d.female.note = t.value; break;
    case 'rate': setRate(t.dataset.rn, t.value); break;
    case 'pdate': { const p = (photosOf(t.dataset.slot) || []).find(x => x.id === t.dataset.id); if (p) p.date = t.value; break; }
    case 'sel-date': if (d.sels[i]) d.sels[i].date = t.value; break;
    case 'sel-n': if (d.sels[i]) d.sels[i].n = t.value; break;
    case 'sel-note': if (d.sels[i]) d.sels[i].note = t.value; break;
    case 'w-name': if (d.waters[i]) d.waters[i].name = t.value; break;
    case 'w-hi': if (d.waters[i]) d.waters[i].hi = t.value; break;
    case 'w-lo': if (d.waters[i]) d.waters[i].lo = t.value; break;
    case 'ended': d.ended = t.checked; if (d.ended && !d.endDate) { d.endDate = today(); $('#f-end').value = d.endDate; } updateEnd(); break;
    default:
      if (t.type === 'radio') { if (!t.checked) return; d[t.name] = t.value; }
      else if (t.name in d) d[t.name] = t.value;
      else return;
  }
  E.dirty = true;
  if (E.kind === 'gen') {
    if (['eggDate', 'temp', 'hatchDate'].includes(t.name)) updatePred();
    if (['rate', 'rateBase', 'hatchCount', 'fixN'].includes(t.name)) updateRates();
    if (t.name === 'sel-n') updateFinal();
  } else if (E.kind === 'line') {
    if (['status', 'parentA', 'parentB'].includes(t.name)) updateCross();
    if (t.name === 'name' || t.name === 'variety') $('#err').hidden = true;
  }
}
const dl = (id, arr) => `<datalist id="${id}">${uniq(arr).sort((a, b) => a.localeCompare(b, 'ja')).map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;

/* ---------- ラインの入力 ---------- */
const allGeneNames = extra => uniq([...GENES.map(g => g.n), ...(S.meta.customGenes || []), ...S.lines.flatMap(l => l.genes), ...extra]);
const allColorNames = extra => uniq([...COLORS.map(c => c[0]), ...(S.meta.customColors || []), ...S.lines.flatMap(l => l.colors), ...extra]);
const geneChips = d => allGeneNames(d.genes).map(g => `<button type="button" class="chip" data-act="gene" data-v="${esc(g)}" aria-pressed="${d.genes.includes(g)}">${esc(g)}</button>`).join('');
const cChip = (act, c, on) => `<button type="button" class="chip" data-act="${act}" data-v="${esc(c)}" aria-pressed="${on}"><i class="cd" style="background:${colorBg(c)}"></i>${esc(c)}</button>`;
const colorChips = d => allColorNames(d.colors).map(c => cChip('color', c, d.colors.includes(c))).join('');
function refreshColors() { $('#colorpick').innerHTML = colorChips(E.draft); }
const pigRowsHTML = d => PIGS.map(p => `<div class="pigrow"><span class="pn">${pdot(p)}${pigName(p)}</span><div class="pseg" role="group" aria-label="${pigName(p)}の量">${LEVELS.map(lv => `<button type="button" data-act="pig" data-k="${p.k}" data-v="${lv}" aria-pressed="${d.pig[p.k] === lv}">${lv}</button>`).join('')}</div></div>`).join('');
function updateNotation() { const el = $('#notation'); if (!el) return; const h = notationHTML(E.draft); el.innerHTML = h; el.hidden = !h; }
function updateCross() { const d = E.draft, box = $('#crossBox'); if (box) box.hidden = !(d.status === '掛け合わせ' || d.parentA || d.parentB); }
function updateEnd() { const b = $('#endBox'); if (b) b.hidden = !E.draft.ended; }
function renderLineEdit() {
  const d = E.draft;
  chrome({ title: E.mode === 'new' ? '新しいライン' : 'ラインを編集', back: true, editing: true });
  const others = S.lines.filter(x => x.id !== d.id).sort((a, b) => lineName(a).localeCompare(lineName(b), 'ja'));
  const lopts = sel => `<option value="">選ばない</option>${sel && !byId(sel) ? `<option value="${esc(sel)}" selected>削除されたライン</option>` : ''}${others.map(o => `<option value="${esc(o.id)}"${o.id === sel ? ' selected' : ''}>${esc(lineName(o))}${o.gens.length ? ' F' + o.gens.length : ''}</option>`).join('')}`;
  const v = k => esc(d[k]);
  view.innerHTML = `<form id="ef" class="form" novalidate autocomplete="off">
<section class="fs"><h3>サムネイル <small>一覧に出るラインの顔</small></h3>
<div class="g2 thumbsec"><div id="slots-t">${thumbSlotHTML()}</div><div class="stack"><p class="hint">未設定のときは、最新の世代の写真か、特徴に合わせたメダカの絵を表示します。世代の写真を大きく表示して「サムネイルにする」でも選べます。</p><div class="row" id="thumbBtns">${thumbBtnsHTML()}</div></div></div></section>
<section class="fs"><h3>基本</h3>
<div class="f"><label for="f-name">ライン名</label><input type="text" id="f-name" name="name" value="${v('name')}" placeholder="例：龍鱗 ロングフィン系"></div>
<div class="f"><label for="f-variety">品種名</label><input type="text" id="f-variety" name="variety" list="dl-variety" value="${v('variety')}" placeholder="例：龍鱗、レッドクリフ、金閣"></div>
<p class="err" id="err" hidden>ライン名か品種名を入力してください。</p>
<div class="f"><span class="lab" id="lab-st">状態</span><div class="seg status" role="radiogroup" aria-labelledby="lab-st">${TYPES.map(s => `<label><input type="radio" name="status" value="${esc(s)}"${d.status === s ? ' checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div>
${E.mode === 'new' ? '<p class="hint">飼育を終えたら、あとでこの編集画面から「飼育終了」にできます。</p>' : ''}</div>
<div id="crossBox" class="stack"><p class="hint">掛け合わせに使った2つのラインを選ぶと、親子がつながります。</p>
<div class="g2"><div class="f"><label for="f-pa">親ライン1</label><select id="f-pa" name="parentA">${lopts(d.parentA)}</select></div><div class="f"><label for="f-pb">親ライン2</label><select id="f-pb" name="parentB">${lopts(d.parentB)}</select></div></div></div>
</section>
<section class="fs"><h3>体色 <small>特定遺伝子とは分けて記録</small></h3>
<div class="f"><span class="lab">見た目の色（いくつでも）</span><div class="tagpick bodyp" id="colorpick" role="group" aria-label="体色">${colorChips(d)}</div></div>
<div class="row addtag"><input type="text" id="f-newcolor" placeholder="ほかの色を追加（例：琥珀）" aria-label="色を追加"><button type="button" class="btn" data-act="color-add">追加</button></div>
<div class="f"><span class="lab">色素胞の量</span><div class="pigs">${pigRowsHTML(d)}</div>
<p class="hint">体色は黒・黄・白・虹の4つの色素胞の量で決まります。わかるものだけ選んでください（もう一度押すと外れます）。</p></div>
</section>
<section class="fs"><h3>特定遺伝子 <small>表現を決める遺伝子</small></h3>
<div class="tagpick" id="genepick" role="group" aria-label="特定遺伝子">${geneChips(d)}</div>
<div class="row addtag"><input type="text" id="f-newgene" placeholder="ほかの遺伝子・形質（例：カガミ鱗）" aria-label="遺伝子を追加"><button type="button" class="btn" data-act="gene-add">追加</button></div>
<p class="notation" id="notation"></p>
<div class="f"><label for="f-backup">バックアップ遺伝子（表現を支える要素）</label><textarea id="f-backup" name="backup" placeholder="例：ラメの量と粒の大きさ、体外光の伸び。累代と選別で少しずつ集める部分">${v('backup')}</textarea></div>
<div class="f"><label for="f-goal">目標（目指す表現）</label><textarea id="f-goal" name="goal" placeholder="例：全身にラメが乗り、ヒレがよく伸びる個体を固定する">${v('goal')}</textarea></div>
<p class="hint">考え方は「遺伝子」タブで説明しています。</p>
</section>
<section class="fs"><h3>入手</h3>
<div class="f"><label for="f-origin">購入元・入手元</label><input type="text" id="f-origin" name="origin" list="dl-origin" value="${v('origin')}" placeholder="例：〇〇メダカ、ヤフオク、イベント名"></div>
<div class="f"><label for="f-odate">入手日</label><input type="date" id="f-odate" name="originDate" value="${v('originDate')}"></div>
</section>
<section class="fs"><h3>メモ</h3><textarea id="f-memo" name="memo" aria-label="メモ" placeholder="置き場所・気づいたことなど">${v('memo')}</textarea></section>
${E.mode === 'edit' ? `<section class="fs endsec"><h3>飼育終了</h3>
<label class="check"><input type="checkbox" name="ended"${d.ended ? ' checked' : ''}>このラインの飼育を終了する</label>
<div class="f" id="endBox"><label for="f-end">終了日</label><input type="date" id="f-end" name="endDate" value="${v('endDate')}"></div>
<p class="hint">終了しても記録は残り、一覧の「飼育終了」に分けて表示されます。チェックを外すと「${esc(d.status)}」に戻ります。</p></section>
<button type="button" class="btn danger" data-act="del-line">${IC.trash}このラインを削除</button>` : ''}
<div class="savebar"><button type="button" class="btn" data-act="cancel">キャンセル</button><button type="submit" class="btn primary">保存する</button></div>
</form>${dl('dl-variety', S.lines.map(l => l.variety))}${dl('dl-origin', S.lines.map(l => l.origin))}`;
  updateNotation(); updateCross(); updateEnd();
}
function addGene() {
  const inp = $('#f-newgene'), t = inp.value.normalize('NFKC').trim();
  if (!t || !E.draft) return;
  if (!E.draft.genes.includes(t)) E.draft.genes.push(t);
  if (!allGeneNames([]).includes(t)) setMeta('customGenes', uniq([...(S.meta.customGenes || []), t]));
  inp.value = '';
  $('#genepick').innerHTML = geneChips(E.draft);
  updateNotation();
  E.dirty = true;
}
function addColor() {
  const inp = $('#f-newcolor'), t = inp.value.normalize('NFKC').trim();
  if (!t || !E.draft) return;
  if (!E.draft.colors.includes(t)) E.draft.colors.push(t);
  if (!allColorNames([]).includes(t)) setMeta('customColors', uniq([...(S.meta.customColors || []), t]));
  inp.value = '';
  refreshColors();
  E.dirty = true;
}
async function saveLine() {
  const d = E.draft;
  if (!d) return;
  for (const k of ['name', 'variety', 'backup', 'goal', 'origin', 'memo']) d[k] = String(d[k] || '').trim();
  if (!d.name && !d.variety) { const er = $('#err'); er.hidden = false; er.scrollIntoView({ block: 'center' }); $('#f-name').focus({ preventScroll: true }); return; }
  if (d.parentA === d.id) d.parentA = '';
  if (d.parentB === d.id) d.parentB = '';
  if (!d.ended) d.endDate = '';
  else if (!isDate(d.endDate)) d.endDate = today();
  const cur = byId(d.id);
  if (cur) d.gens = cur.gens; // 世代は世代の画面で保存したものを使う
  d.updatedAt = Date.now();
  if (E.mode !== 'edit') d.createdAt = d.updatedAt;
  const rec = sanitizeLine(d);
  try { await putMany('lines', [rec]); } catch (err) { toast('保存できませんでした：' + errMsg(err), { ms: 6000 }); return; }
  replaceLine(rec);
  if (E.orig && E.orig.thumb && E.orig.thumb !== rec.thumb) await dropPhotos([E.orig.thumb]);
  touch(); askPersist();
  const mode = E.mode, endedNow = rec.ended && !(E.orig && E.orig.ended);
  resetEdit();
  toast(endedNow ? '飼育終了にしました' : '保存しました');
  if (mode === 'edit' && navCount > 0) history.back(); else location.replace('#l-' + enc(rec.id));
}
async function delLine() {
  const l = byId(E.draft && E.draft.id);
  if (!l) return;
  const kids = S.lines.filter(x => x.parentA === l.id || x.parentB === l.id).length;
  const v = await ask({ title: `「${lineName(l)}」を削除しますか？`, body: `世代${l.gens.length}件・写真${linePids(l).length}枚も一緒に削除します。飼育を終えただけなら「飼育終了」にすると記録を残せます。${kids ? `このラインを親にしているラインが${kids}件あります（そちらでは「削除されたライン」と表示されます）。` : ''}`, ok: '削除する', danger: true });
  if (v !== 'ok') return;
  try { await delMany('lines', [l.id]); } catch (err) { toast('削除できませんでした：' + errMsg(err)); return; }
  S.lines = S.lines.filter(x => x.id !== l.id);
  await discardEdit();
  touch();
  let undone = false;
  const pids = linePids(l);
  const timer = setTimeout(() => { if (!undone) dropPhotos(pids); }, 9000);
  location.replace('#list');
  setTimeout(() => toast('削除しました', { action: '元に戻す', ms: 8500, onAction: async () => {
    undone = true; clearTimeout(timer);
    await putMany('lines', [l]);
    replaceLine(l);
    touch(); toast('元に戻しました'); render();
  } }), 60);
}

/* ---------- 世代の入力 ---------- */
function pgeneSummary(pr) { return pr.genes.length ? esc(pr.genes.join('・')) : '表現している遺伝子'; }
function peditHTML(side, l) {
  const pr = E.draft[SIDE[side]], label = side === 'm' ? '♂ オス' : '♀ メス';
  const opts = uniq([...l.genes, ...pr.genes, ...GENES.map(g => g.n)]);
  return `<div class="pedit ${side}"><span class="who">${label}</span>
<div class="slots three" id="slots-${side}">${slotsHTML(side)}</div>
<details class="gpick"><summary id="gsum-${side}">${pgeneSummary(pr)}</summary><div class="gp-in"><div class="tagpick" role="group" aria-label="${label}が表現している遺伝子">${opts.map(g => `<button type="button" class="chip" data-act="pgene" data-side="${side}" data-v="${esc(g)}" aria-pressed="${pr.genes.includes(g)}">${esc(g)}</button>`).join('')}</div></div></details>
<input type="text" name="${side}-note" value="${esc(pr.note)}" placeholder="メモ（例：${E.draft.n > 1 ? `F${E.draft.n - 1}から選別` : '購入した親'}）" aria-label="${label}のメモ"></div>`;
}
const prevGen = () => { const l = byId(E.lineId); return l && E.draft.n > 1 ? l.gens[E.draft.n - 2] || null : null; };
/* 選別の記録 */
function selRowsHTML() {
  const s = E.draft.sels;
  if (!s.length) return '<p class="hint">選別したら「選別を追加」で、日付と残した匹数を記録します。いちばん下の記録が「最終の匹数」になります。</p>';
  return s.map((x, i) => `<div class="selrow"><div class="selh"><b>${i + 1}回目${i === s.length - 1 ? '<span class="pill">最終</span>' : ''}</b><button type="button" class="ib" data-act="sel-rm" data-i="${i}" aria-label="${i + 1}回目の選別を削除">${IC.x}</button></div>
<div class="g2"><input type="date" name="sel-date" data-i="${i}" value="${esc(x.date)}" aria-label="${i + 1}回目の選別日"><input type="number" inputmode="numeric" min="0" name="sel-n" data-i="${i}" value="${esc(x.n)}" placeholder="残した匹数" aria-label="${i + 1}回目に残した匹数"></div>
<input type="text" name="sel-note" data-i="${i}" value="${esc(x.note)}" placeholder="メモ（例：体型で選別）" aria-label="${i + 1}回目のメモ"></div>`).join('');
}
function refreshSels(focusLast) {
  $('#selrows').innerHTML = selRowsHTML();
  updateFinal();
  if (focusLast) { const ins = $$('#selrows input[name=sel-n]'); if (ins.length) ins[ins.length - 1].focus(); }
}
function updateFinal() {
  const el = $('#finalBox');
  if (!el) return;
  const fc = finalCount(E.draft);
  el.hidden = fc === '';
  el.innerHTML = `<span>最終の匹数</span><b>${esc(fc)}匹</b>`;
}
/* 出現率（項目は自分で選ぶ・追加する） */
function rateCands() {
  const l = byId(E.lineId);
  return uniq([...(l ? l.genes : []), ...(l ? l.gens.flatMap(g => g.rates.map(r => r.name)) : []), ...GENES.map(g => g.n), ...(S.meta.customGenes || [])]);
}
function rateRowsHTML() {
  const rs = E.draft.rates;
  if (!rs.length) return '<p class="hint">「数える項目を選ぶ」から、出現率を記録したい特徴を選ぶか、追加してください。</p>';
  return rs.map(r => `<div class="rrow"><span class="rn">${esc(r.name)}</span><input type="number" inputmode="numeric" min="0" name="rate" data-rn="${esc(r.name)}" value="${esc(r.n)}" placeholder="匹" aria-label="${esc(r.name)}が出た匹数"><span class="rp">—</span><button type="button" class="ib" data-act="rate-rm" data-v="${esc(r.name)}" aria-label="${esc(r.name)}を外す">${IC.x}</button></div>`).join('');
}
const ratePickHTML = () => uniq([...rateCands(), ...E.draft.rates.map(r => r.name)]).map(n => `<button type="button" class="chip" data-act="rate-pick" data-v="${esc(n)}" aria-pressed="${E.draft.rates.some(r => r.name === n)}">${esc(n)}</button>`).join('');
function refreshRates() {
  $('#rrows').innerHTML = rateRowsHTML();
  $('#ratepick').innerHTML = ratePickHTML();
  $('#ratesum').textContent = E.draft.rates.length ? `数える項目（${E.draft.rates.length}）を選ぶ・追加する` : '数える項目を選ぶ・追加する';
  updateRates();
}
function setRate(name, val) { const d = E.draft, r = d.rates.find(x => x.name === name); if (r) r.n = val; else d.rates.push({ name, n: val }); }
function addRate() {
  const inp = $('#f-ratename'), t = inp.value.normalize('NFKC').trim();
  if (!t || !E.draft) return;
  if (!E.draft.rates.some(r => r.name === t)) E.draft.rates.push({ name: t, n: '' });
  inp.value = '';
  refreshRates();
  E.dirty = true;
}
/* 固定率（狙いの特定遺伝子がすべてそろった割合） */
function fixCands() { const l = byId(E.lineId); return uniq([...(l ? l.genes : []), ...E.draft.fixGenes, ...E.draft.rates.map(r => r.name), ...GENES.map(g => g.n), ...(S.meta.customGenes || [])]); }
const fixPickHTML = () => fixCands().map(n => `<button type="button" class="chip" data-act="fixgene" data-v="${esc(n)}" aria-pressed="${E.draft.fixGenes.includes(n)}">${esc(n)}</button>`).join('');
const fixSummary = () => (E.draft.fixGenes.length ? `狙い：${E.draft.fixGenes.join('・')}` : '狙いの特定遺伝子を選ぶ');
function updateRates() {
  const d = E.draft, b = num(d.rateBase) || num(d.hatchCount);
  $$('#rrows .rrow').forEach(row => {
    const n = num($('input', row).value);
    $('.rp', row).textContent = n != null && b ? Math.min(100, Math.round(n / b * 100)) + '%' : '—';
  });
  const h = $('#baseHint');
  if (h) h.textContent = num(d.rateBase) ? '' : num(d.hatchCount) ? `空欄なので孵化数（${num(d.hatchCount)}匹）で計算しています。` : '数えた匹数か孵化数を入れると、割合を計算します。';
  const fp = $('#fixPct');
  if (fp) { const n = num(d.fixN); fp.textContent = d.fixGenes.length && n != null && b ? Math.min(100, Math.round(n / b * 100)) + '%' : '—'; }
}
function copyPrevItems() {
  const p = prevGen(), d = E.draft;
  if (!p) return;
  const keep = new Map(d.rates.map(r => [r.name, r.n]));
  d.rates = uniq([...p.rates.map(r => r.name), ...d.rates.map(r => r.name)]).map(name => ({ name, n: keep.get(name) || '' }));
  d.fixGenes = uniq([...p.fixGenes, ...d.fixGenes]);
  $('#fixpick').innerHTML = fixPickHTML();
  $('#fixsum').textContent = fixSummary();
  refreshRates();
  E.dirty = true;
  toast(`F${p.n}と同じ項目にしました`);
}
function updatePred() {
  const d = E.draft, el = $('#pred');
  if (!el || !d) return;
  let t = '';
  if (d.eggDate && d.hatchDate) { const n = diffDays(d.eggDate, d.hatchDate); t = n >= 0 ? `採卵から${n}日で孵化しました。` : '孵化日が採卵日より前になっています。'; }
  else if (d.eggDate) { const p = predHatch(d); t = p ? `孵化予定：${fW(p.date)}ごろ（水温${p.t}℃で約${p.days}日。積算温度250℃・日の目安）` : '水温が15℃未満・35℃超のときは孵化予定を計算しません。'; }
  el.textContent = t; el.hidden = !t;
}
function renderGenEdit() {
  const d = E.draft, l = byId(E.lineId);
  if (!l) { location.replace('#list'); return; }
  const isLast = E.mode === 'edit' && lastGen(l) && lastGen(l).id === d.id;
  const pg = prevGen();
  chrome({ title: E.mode === 'new' ? `F${d.n} を追加` : `F${d.n} を編集`, back: true, editing: true });
  const v = k => esc(d[k]);
  view.innerHTML = `<form id="ef" class="form" novalidate autocomplete="off">
<div class="fhead"><span class="gnum big">F${d.n}</span><div><b>${esc(lineName(l))}</b><small>${d.n === 1 ? 'はじめの種親と、その子ども（F1）を記録します' : `F${d.n - 1}から選んだ種親と、その子ども（F${d.n}）を記録します`}</small></div></div>
<section class="fs"><h3>種親 <small>写真・動画は各3つまで</small></h3><div class="pairs">${peditHTML('m', l)}${peditHTML('f', l)}</div></section>
<section class="fs"><h3>採卵・孵化</h3>
<div class="g2"><div class="f"><label for="f-egg">採卵日</label><input type="date" id="f-egg" name="eggDate" value="${v('eggDate')}"></div>
<div class="f"><label for="f-temp">管理水温（℃）</label><input type="number" inputmode="decimal" step="0.5" min="10" max="35" id="f-temp" name="temp" value="${v('temp')}" placeholder="25"></div></div>
<div class="pred" id="pred" hidden></div>
<div class="f"><label for="f-hatch">孵化日</label><input type="date" id="f-hatch" name="hatchDate" value="${v('hatchDate')}"></div>
<div class="g2"><div class="f"><label for="f-eggc">採卵数</label><input type="number" inputmode="numeric" min="0" id="f-eggc" name="eggCount" value="${v('eggCount')}"></div>
<div class="f"><label for="f-hatchc">孵化数</label><input type="number" inputmode="numeric" min="0" id="f-hatchc" name="hatchCount" value="${v('hatchCount')}"></div></div>
</section>
<section class="fs"><h3>子ども <small>写真・動画10まで・1つずつ撮影日</small></h3>
<div class="kcells" id="slots-k">${kidSlotsHTML()}</div>
<p class="hint">撮影日は写真の情報から自動で入ります（入らないときはファイルの日付になります）。日付は下の欄で直せます。タップすると、メモの追加や削除ができます。</p>
<p class="hint">動画は静止画をサムネイルにして、開いたときだけ読み込みます。端末の容量を使うので、30秒くらいまでの短い動画がおすすめです（1本150MBまで）。</p>
</section>
<section class="fs"><h3>選別の記録 <small>残した匹数</small></h3>
<div class="selrows" id="selrows">${selRowsHTML()}</div>
<button type="button" class="btn" data-act="sel-add">${IC.plus}選別を追加</button>
<div class="final" id="finalBox" hidden></div>
</section>
<section class="fs"><h3>選別基準</h3>
<div class="tagpick">${CRITERIA_HINTS.map(h => `<button type="button" class="chip" data-act="hint" data-v="${esc(h)}">＋ ${esc(h)}</button>`).join('')}</div>
<textarea id="f-crit" name="criteria" aria-label="選別基準" placeholder="例：背中の光が頭まで伸びる・背曲がりなし">${v('criteria')}</textarea>
</section>
<section class="fs"><h3>出現率・固定率</h3>
<div class="f"><label for="f-base">数えた匹数（母数）</label><input type="number" inputmode="numeric" min="0" id="f-base" name="rateBase" value="${v('rateBase')}" placeholder="空欄なら孵化数で計算"><p class="hint" id="baseHint"></p></div>
${pg && (pg.rates.length || pg.fixGenes.length) ? `<button type="button" class="btn sm" data-act="rate-copy">F${pg.n}と同じ項目にする</button>` : ''}
<span class="lab">出現率（その特徴が出た匹数）</span>
<div class="rrows" id="rrows">${rateRowsHTML()}</div>
<details class="gpick"${d.rates.length ? '' : ' open'}><summary id="ratesum">${d.rates.length ? `数える項目（${d.rates.length}）を選ぶ・追加する` : '数える項目を選ぶ・追加する'}</summary><div class="gp-in"><div class="tagpick" id="ratepick" role="group" aria-label="出現率を数える項目">${ratePickHTML()}</div>
<div class="row addtag"><input type="text" id="f-ratename" placeholder="項目を追加（例：頭まで光る）" aria-label="出現率の項目を追加"><button type="button" class="btn sm" data-act="rate-add">追加</button></div></div></details>
<div class="fixbox"><div class="fixh"><b>固定率</b><span class="rp" id="fixPct">—</span></div>
<p class="hint">狙った特定遺伝子が<b>すべてそろっている</b>個体の割合です。狙いを選んで、そろった匹数を入れてください。</p>
<details class="gpick"${d.fixGenes.length ? '' : ' open'}><summary id="fixsum">${esc(fixSummary())}</summary><div class="gp-in"><div class="tagpick" id="fixpick" role="group" aria-label="狙いの特定遺伝子">${fixPickHTML()}</div></div></details>
<div class="f"><label for="f-fix">すべてそろった匹数</label><input type="number" inputmode="numeric" min="0" id="f-fix" name="fixN" value="${v('fixN')}" placeholder="匹"></div></div>
<div class="tip"><b>ヒント</b><span>世代ごとに出現率・固定率が上がっていけば、固定に近づいています。ラインの画面で推移を見られます。</span></div>
</section>
<section class="fs"><h3>飼育環境</h3>
<div class="f"><span class="lab">容器の色</span><div class="tagpick" id="contpick" role="group" aria-label="容器の色">${CONTAINERS.map(c => `<button type="button" class="chip" data-act="container" data-v="${esc(c)}" aria-pressed="${d.container === c}">${esc(c)}</button>`).join('')}</div></div>
<div class="tip"><b>ヒント</b><span>体外光は高水温（約28℃以上）で強く出やすくなります。表現が出にくい環境でも特徴が出ている個体は、その特徴の遺伝子が強いと考えられます。</span></div>
</section>
<section class="fs"><h3>メモ</h3><textarea id="f-memo" name="memo" aria-label="メモ" placeholder="水換え・エサ・気づいたことなど">${v('memo')}</textarea></section>
${isLast ? `<button type="button" class="btn danger" data-act="del-gen">${IC.trash}F${d.n} の記録を削除</button>` : ''}
<div class="savebar"><button type="button" class="btn" data-act="cancel">キャンセル</button><button type="submit" class="btn primary">保存する</button></div>
</form>`;
  updatePred(); updateRates(); updateFinal();
}
async function saveGen() {
  const d = E.draft, l = byId(E.lineId);
  if (!d || !l) return;
  for (const k of ['criteria', 'memo']) d[k] = String(d[k] || '').trim();
  d.male.note = d.male.note.trim(); d.female.note = d.female.note.trim();
  d.temp = decStr(d.temp);
  for (const k of ['eggCount', 'hatchCount', 'rateBase', 'fixN']) d[k] = intStr(d[k]);
  d.rates = d.rates.map(r => ({ name: r.name, n: intStr(r.n) })).filter(r => r.n !== '');
  d.sels = d.sels.map(s => ({ date: s.date, n: intStr(s.n), note: s.note.trim() })).filter(s => s.date || s.n !== '' || s.note);
  if (!d.fixGenes.length) d.fixN = '';
  d.updatedAt = Date.now();
  if (E.mode === 'new') d.createdAt = d.updatedAt;
  const g = sanitizeGen(d);
  const nl = clone(l);
  const i = nl.gens.findIndex(x => x.id === g.id);
  if (i >= 0) nl.gens[i] = g; else { g.n = nl.gens.length + 1; nl.gens.push(g); }
  nl.updatedAt = Date.now();
  const rec = sanitizeLine(nl);
  try { await putMany('lines', [rec]); } catch (err) { toast('保存できませんでした：' + errMsg(err), { ms: 6000 }); return; }
  replaceLine(rec);
  if (E.orig) { const keep = new Set(genPids(g)); await dropPhotos(genPids(E.orig).filter(x => !keep.has(x))); }
  touch(); askPersist();
  resetEdit();
  toast(`F${g.n} を保存しました`);
  if (navCount > 0) history.back(); else location.replace('#l-' + enc(rec.id));
}
async function delGen() {
  const l = byId(E.lineId), g = l && lastGen(l);
  if (!g || !E.draft || g.id !== E.draft.id) return;
  const v = await ask({ title: `F${g.n} の記録を削除しますか？`, body: `写真${genPids(g).length}枚も一緒に削除します。`, ok: '削除する', danger: true });
  if (v !== 'ok') return;
  const nl = sanitizeLine(Object.assign(clone(l), { gens: l.gens.filter(x => x.id !== g.id), updatedAt: Date.now() }));
  try { await putMany('lines', [nl]); } catch (err) { toast('削除できませんでした：' + errMsg(err)); return; }
  replaceLine(nl);
  await discardEdit();
  touch();
  let undone = false;
  const pids = genPids(g);
  const timer = setTimeout(() => { if (!undone) dropPhotos(pids); }, 9000);
  goBack('#l-' + enc(l.id));
  setTimeout(() => toast(`F${g.n} を削除しました`, { action: '元に戻す', ms: 8500, onAction: async () => {
    undone = true; clearTimeout(timer);
    const cur = byId(l.id);
    if (!cur) return;
    const back = sanitizeLine(Object.assign(clone(cur), { gens: [...cur.gens, g] }));
    await putMany('lines', [back]);
    replaceLine(back);
    touch(); toast('元に戻しました'); render();
  } }), 60);
}

/* ---------- 飼育日誌（カレンダーの1日分） ---------- */
const wxIndex = w => WEATHER.findIndex(x => x[0] === w);
function waterRowsHTML() {
  const ws = E.draft.waters;
  if (!ws.length) return '<p class="hint">容器ごとに、その日の最高水温と最低水温を記録できます。</p>';
  return `<div class="wrow wh" aria-hidden="true"><span>容器</span><span>最高℃</span><span>最低℃</span><span></span></div>` + ws.map((w, i) => `<div class="wrow"><input type="text" name="w-name" data-i="${i}" list="dl-tank" value="${esc(w.name)}" placeholder="容器名（例：NVボックス1）" aria-label="容器${i + 1}の名前"><input type="number" inputmode="decimal" step="0.1" name="w-hi" data-i="${i}" value="${esc(w.hi)}" placeholder="最高" aria-label="容器${i + 1}の最高水温"><input type="number" inputmode="decimal" step="0.1" name="w-lo" data-i="${i}" value="${esc(w.lo)}" placeholder="最低" aria-label="容器${i + 1}の最低水温"><button type="button" class="ib" data-act="water-rm" data-i="${i}" aria-label="容器${i + 1}を外す">${IC.x}</button></div>`).join('');
}
const stampBtns = (act, on) => STAMPS.map(s => `<button type="button" class="stbtn" data-act="${act}" data-v="${s.id}" aria-pressed="${on.includes(s.id)}">${stampIcon(s)}<small>${esc(s.n)}</small></button>`).join('');
function refreshWaters(focusLast) {
  $('#wrows').innerHTML = waterRowsHTML();
  if (focusLast) { const ins = $$('#wrows input[name=w-name]'); if (ins.length) ins[ins.length - 1].focus(); }
}
function renderDayEdit() {
  const d = E.draft, y = d.date.slice(0, 4);
  chrome({ title: `${fW(d.date)}の記録`, back: true, editing: true });
  const tanks = Object.values(S.days).flatMap(x => x.waters.map(w => w.name));
  view.innerHTML = `<form id="ef" class="form" novalidate autocomplete="off">
<div class="fhead"><span class="gnum big">${parseD(d.date).getDate()}</span><div><b>${fW(d.date)}${y !== String(new Date().getFullYear()) ? `（${y}年）` : ''}</b><small>スタンプ・天気・気温・水温・メモを残せます</small></div></div>
<section class="fs"><h3>スタンプ <small>いくつでも</small></h3><div class="stamppick" role="group" aria-label="スタンプ">${stampBtns('stamp', d.stamps)}</div></section>
<section class="fs"><h3>天気・気温</h3>
<div class="tagpick" id="wxpick" role="group" aria-label="天気">${WEATHER.map(([w, gl], i) => `<button type="button" class="chip" data-act="weather" data-v="${esc(w)}" aria-pressed="${d.weather === w}"><span class="wxg w${i}">${gl}</span>${esc(w)}</button>`).join('')}</div>
<div class="g2"><div class="f"><label for="f-hi">最高気温（℃）</label><input type="number" inputmode="decimal" step="0.1" id="f-hi" name="hi" value="${esc(d.hi)}"></div>
<div class="f"><label for="f-lo">最低気温（℃）</label><input type="number" inputmode="decimal" step="0.1" id="f-lo" name="lo" value="${esc(d.lo)}"></div></div>
</section>
<section class="fs"><h3>容器の水温 <small>最高・最低</small></h3>
<div class="wrows" id="wrows">${waterRowsHTML()}</div>
<button type="button" class="btn sm" data-act="water-add">${IC.plus}容器を追加</button>
</section>
<section class="fs"><h3>メモ</h3><textarea id="f-memo" name="memo" aria-label="メモ" placeholder="水換え・エサ・選別・気づいたことなど">${esc(d.memo)}</textarea></section>
${E.orig ? `<button type="button" class="btn danger" data-act="del-day">${IC.trash}この日の記録を削除</button>` : ''}
<div class="savebar"><button type="button" class="btn" data-act="cancel">キャンセル</button><button type="submit" class="btn primary">保存する</button></div>
</form>${dl('dl-tank', tanks)}`;
}
async function saveDay() {
  const d = E.draft;
  if (!d) return;
  d.memo = d.memo.trim(); d.hi = decStr(d.hi); d.lo = decStr(d.lo);
  d.waters = d.waters.map(w => ({ name: w.name.trim(), hi: decStr(w.hi), lo: decStr(w.lo) })).filter(w => w.hi !== '' || w.lo !== '');
  const rec = sanitizeDay(Object.assign(d, { sample: false, updatedAt: Date.now() }));
  try {
    if (dayEmpty(rec)) { await delMany('days', [rec.date]); delete S.days[rec.date]; }
    else { await putMany('days', [rec]); S.days[rec.date] = rec; }
  } catch (err) { toast('保存できませんでした：' + errMsg(err), { ms: 6000 }); return; }
  touch(); askPersist();
  resetEdit();
  toast('記録しました');
  if (navCount > 0) history.back(); else location.replace('#cal');
}
async function delDay() {
  const d = E.draft;
  if (!d || !S.days[d.date]) return;
  const v = await ask({ title: `${fW(d.date)}の記録を削除しますか？`, ok: '削除する', danger: true });
  if (v !== 'ok') return;
  try { await delMany('days', [d.date]); } catch (err) { toast('削除できませんでした：' + errMsg(err)); return; }
  delete S.days[d.date];
  resetEdit(); touch();
  toast('削除しました');
  goBack('#cal');
}
/* 最高・最低の組（片方だけでも表示） */
function hiloHTML(hi, lo, unit = '℃') {
  const h = hi === '' || hi == null ? '' : String(hi), l = lo === '' || lo == null ? '' : String(lo);
  if (!h && !l) return '';
  return `<b class="hi">${h ? esc(h) + unit : '—'}</b><i>/</i><b class="lo">${l ? esc(l) + unit : '—'}</b>`;
}
function quickStampHTML(date) {
  const on = (S.days[date] || {}).stamps || [];
  return `<div class="stampbar"><div class="sb-h"><b>スタンプ</b><small>押すとこの日に付きます（もう一度押すと外れます）</small></div><div class="stamppick" role="group" aria-label="${fW(date)}のスタンプ">${stampBtns('stamp-quick', on)}</div></div>`;
}
async function quickStamp(id) {
  const date = ui.calDay || today(), cur = S.days[date], s = stampOf(id);
  if (!s) return;
  const rec = sanitizeDay(cur ? clone(cur) : blankDay(date));
  const on = toggleIn(rec.stamps, id);
  Object.assign(rec, { sample: false, updatedAt: Date.now() });
  try {
    if (dayEmpty(rec)) { await delMany('days', [date]); delete S.days[date]; }
    else { await putMany('days', [rec]); S.days[date] = rec; }
  } catch (err) { toast('保存できませんでした：' + errMsg(err)); return; }
  touch();
  const y = window.scrollY; render(); window.scrollTo(0, y);
  toast(on ? `「${s.n}」を押しました` : `「${s.n}」を外しました`, { ms: 1600 });
}
function dayLogHTML(date) {
  const x = S.days[date];
  if (!x || (!x.weather && x.hi === '' && x.lo === '' && !x.waters.length && !x.memo)) return `<a class="btn aqua daybtn" href="#day-${date}">${IC.plus}この日の天気・水温を記録</a>`;
  const wi = wxIndex(x.weather), wr = waterRange(x);
  const air = hiloHTML(x.hi, x.lo), wat = hiloHTML(wr.hi, wr.lo);
  return `<a class="daylog" href="#day-${date}" aria-label="${fW(date)}の記録を編集"><div class="dl-top">${wi >= 0 ? `<span class="wxbig w${wi}">${WEATHER[wi][1]}</span><b>${esc(x.weather)}</b>` : '<b>飼育日誌</b>'}<span class="dl-edit">${IC.edit}</span></div>
${air || wat ? `<div class="dl-t">${air ? `<div class="air"><small>気温 最高/最低</small><span>${air}</span></div>` : ''}${wat ? `<div class="wat"><small>水温 最高/最低</small><span>${wat}</span></div>` : ''}</div>` : ''}
${x.waters.length > 1 || (x.waters[0] && x.waters[0].name) ? `<div class="dl-w">${x.waters.map(w => `<span>${esc(w.name || '容器')} <b>${hiloHTML(w.hi, w.lo, '')}</b></span>`).join('')}</div>` : ''}${x.memo ? `<p class="pre">${esc(x.memo)}</p>` : ''}</a>`;
}
const tInt = v => { const n = num(v); return n == null ? '–' : String(Math.round(n)); };

/* ---------- カレンダー ---------- */
function allEvents() {
  const ev = [];
  for (const l of S.lines) {
    if (isDate(l.originDate)) ev.push({ d: l.originDate, k: 'buy', l, g: null });
    for (const g of l.gens) {
      if (g.eggDate) ev.push({ d: g.eggDate, k: 'egg', l, g });
      if (g.hatchDate) ev.push({ d: g.hatchDate, k: 'hatch', l, g });
      else { const p = predHatch(g); if (p && !l.ended) ev.push({ d: p.date, k: 'pred', l, g }); }
      for (const s of g.sels) if (s.date) ev.push({ d: s.date, k: 'sel', l, g, n: s.n });
    }
  }
  return ev;
}
function evRow(e, withDate) {
  const extra = e.k === 'pred' ? `F${e.g.n}・水温${predHatch(e.g).t}℃の目安` : e.k === 'sel' ? `F${e.g.n}・${e.n !== '' ? esc(e.n) + '匹を残す' : '選別'}` : e.g ? `F${e.g.n}` : esc(e.l.origin || '');
  return `<a class="ev" href="#l-${esc(enc(e.l.id))}"><span class="k kb-${e.k}">${EV[e.k]}</span><span class="t">${esc(lineName(e.l))}<small>${extra}</small></span><span class="w">${withDate ? fS(e.d) : ''}</span></a>`;
}
function renderCal() {
  chrome({ title: 'カレンダー', tab: 'cal' });
  const t = today(), m = ui.calMonth || t.slice(0, 7), sel = ui.calDay || t;
  const [Y, M] = m.split('-').map(Number);
  const first = new Date(Y, M - 1, 1), lastDay = new Date(Y, M, 0).getDate();
  const weeks = Math.ceil((first.getDay() + lastDay) / 7);
  const byDay = {};
  const evs = allEvents();
  evs.forEach(e => (byDay[e.d] = byDay[e.d] || []).push(e));
  const KORD = { egg: 0, hatch: 1, pred: 2, sel: 3, buy: 4 };
  Object.values(byDay).forEach(l => l.sort((a, b) => KORD[a.k] - KORD[b.k]));
  let cells = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(Y, M - 1, 1 - first.getDay() + i), s = ymd(d), l = byDay[s] || [], log = S.days[s];
    const kinds = uniq(l.map(e => e.k));
    const wi = log ? wxIndex(log.weather) : -1;
    const sts = log ? log.stamps.map(stampOf).filter(Boolean) : [];
    const shown = sts.length > 3 ? sts.slice(0, 2) : sts;
    const wr = log ? waterRange(log) : { hi: null, lo: null };
    const air = log && (log.hi !== '' || log.lo !== ''), wat = wr.hi != null || wr.lo != null;
    const tps = air || wat ? `<span class="tps">${air ? `<span class="ta"><b class="h">${tInt(log.hi)}</b>/<b class="l">${tInt(log.lo)}</b></span>` : ''}${wat ? `<span class="tw"><b class="h">${tInt(wr.hi)}</b>/<b class="l">${tInt(wr.lo)}</b></span>` : ''}</span>` : '';
    const memoOnly = log && log.memo && wi < 0 && !air && !wat && !sts.length;
    const lab = [fW(s), sts.length ? 'スタンプ ' + sts.map(x => x.n).join('・') : '', air ? `気温 最高${log.hi || '—'}℃ 最低${log.lo || '—'}℃` : '', wat ? `水温 最高${wr.hi ?? '—'}℃ 最低${wr.lo ?? '—'}℃` : '', log && log.memo ? 'メモあり' : '', l.length ? l.length + '件の記録' : ''].filter(Boolean).join('、');
    const nl = log && log.memo ? 2 : 3;
    cells += `<button type="button" class="day${d.getMonth() !== M - 1 ? ' out' : ''}${s === t ? ' today' : ''}${s === sel ? ' sel' : ''}" data-act="cal-day" data-d="${s}" aria-label="${esc(lab)}" aria-pressed="${s === sel}">${wi >= 0 ? `<span class="wx w${wi}" aria-hidden="true">${WEATHER[wi][1]}</span>` : ''}<span class="n">${d.getDate()}</span>${sts.length ? `<span class="stps" aria-hidden="true">${shown.map(x => stampIcon(x)).join('')}${sts.length > shown.length ? `<i>+${sts.length - shown.length}</i>` : ''}</span>` : ''}${tps}<span class="dots">${kinds.map(k => `<i class="dot k-${k}"></i>`).join('')}${memoOnly ? '<i class="dot k-log"></i>' : ''}</span><span class="lbls">${log && log.memo ? '<span class="lbl kb-rec">日誌メモ</span>' : ''}${l.slice(0, nl).map(e => `<span class="lbl kb-${e.k}">${EV[e.k]} ${esc(lineName(e.l))}</span>`).join('')}${l.length > nl ? `<span class="lbl more">ほか${l.length - nl}件</span>` : ''}</span></button>`;
  }
  const monthEvs = evs.filter(e => e.d.startsWith(m)).sort((a, b) => a.d.localeCompare(b.d) || KORD[a.k] - KORD[b.k]);
  const selList = byDay[sel] || [];
  view.innerHTML = `<div class="cal-h"><button class="ib" data-act="cal-move" data-n="-1" aria-label="前の月">${IC.left}</button><label class="mt"><span>${Y}年${M}月</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg><input type="month" id="calPick" data-act="cal-pick" value="${m}" aria-label="年月を選ぶ"></label><button class="ib" data-act="cal-move" data-n="1" aria-label="次の月">${IC.right}</button><button class="btn sm" data-act="cal-today">今日</button></div>
<div class="legend">${Object.keys(EV).map(k => `<span><i class="dot k-${k}"></i>${EV[k]}</span>`).join('')}<span><span class="wxg w0">${WEATHER[0][1]}</span>天気</span><span><span class="tps lg"><span class="ta"><b class="h">高</b>/<b class="l">低</b></span></span>気温</span><span><span class="tps lg"><span class="tw"><b class="h">高</b>/<b class="l">低</b></span></span>水温</span></div>
<div class="calbox"><div class="cal">${[...WD].map((w, i) => `<div class="wd${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${w}</div>`).join('')}${cells}</div></div>
<h3 class="dhead">${fW(sel)}${sel.slice(0, 4) !== String(new Date().getFullYear()) ? `（${sel.slice(0, 4)}年）` : ''}</h3>
${dayLogHTML(sel)}
${quickStampHTML(sel)}
${selList.length ? `<div class="evs" style="margin-top:10px">${selList.map(e => evRow(e, false)).join('')}</div>` : ''}
<h3 class="dhead">${M}月のできごと（${monthEvs.length}件）</h3>
${monthEvs.length ? `<div class="evs">${monthEvs.map(e => evRow(e, true)).join('')}</div>` : '<p class="sm muted">この月の採卵・孵化・選別などの記録はありません。</p>'}`;
}
function calMove(n) {
  const base = parseD((ui.calMonth || today().slice(0, 7)) + '-01');
  base.setMonth(base.getMonth() + n);
  setCalMonth(ymd(base).slice(0, 7));
}
function setCalMonth(m) {
  ui.calMonth = m;
  ui.calDay = today().startsWith(m) ? today() : m + '-01';
  render();
}

/* ---------- 遺伝子タブ ---------- */
function renderGenes() {
  chrome({ title: '特定遺伝子', tab: 'genes' });
  const used = new Map();
  S.lines.forEach(l => l.genes.forEach(g => { if (!used.has(g)) used.set(g, []); used.get(g).push(l); }));
  const usedArr = [...used].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ja'));
  view.innerHTML = `<div class="stack">
<section class="card"><h3>特定遺伝子ってなに？</h3>
<p class="sm">メダカの見た目を「遺伝子の組み合わせ」で整理する考え方です。</p>
<div class="pyr" role="img" aria-label="特定遺伝子をバックアップ遺伝子が支え、それらを環境が支える3段の図"><div class="t1">特定遺伝子<small>表現を決める</small></div><div class="t2">バックアップ遺伝子<small>表現を支える</small></div><div class="t3">環境（飼い方）<small>すべての土台</small></div></div>
<ul class="ideas">
<li>品種は、特定遺伝子の組み合わせで考えるとわかりやすくなります。書き方の例：特定遺伝子【体外光、ラメ】</li>
<li>体色（見た目の色と色素胞の量）は、特定遺伝子とは分けて記録します。</li>
<li>たとえば、ラメがあるかどうかは特定遺伝子で決まり、ラメの量はバックアップ遺伝子しだい、という考え方です。</li>
<li>バックアップ遺伝子は、厳しい選別をしながら累代を重ねて少しずつ集めます。1世代で集まる量は多くありません。</li>
<li>表現が出にくい環境で育てても特徴が出ている個体は、その特徴の遺伝子が強いと考えられます。</li>
<li>「表現をきれいに仕上げる」ことと「遺伝子の特徴を強くする」ことは別です。体外光は高水温（約28℃以上）で強く出やすくなります。</li>
<li>世代ごとの出現率・固定率を記録しておくと、固定に近づいているかがわかります。</li>
</ul></section>
<section class="card"><h3>体色と色素胞</h3>
<p class="sm" style="margin-bottom:10px">メダカは黒・黄・白・虹の4種類の色素胞を持っていて、その量と組み合わせで体色が決まります。ラインの編集画面の「体色」で、色素胞ごとの量を記録できます。</p>
<dl class="gdict pigdict">${PIGS.map(p => `<div><dt><span class="gchip body">${pdot(p)}${pigName(p)}</span></dt><dd>${esc(p.d)}</dd></div>`).join('')}</dl>
<p class="sm muted" style="margin-top:10px">黒・黄・白の色素が濃いと、その下にある虹色素胞の光（体外光・ラメ）が隠れて見えにくくなることがあります。</p></section>
${usedArr.length ? usedArr.map(([g, ls]) => `<section class="card genecard"><h3><span class="gchip">${esc(g)}</span><small>${ls.length}ライン</small></h3><ul class="glist">${ls.map(l => `<li><a href="#l-${esc(enc(l.id))}"><span>${esc(lineName(l))}</span><small>${l.gens.length ? 'F' + l.gens.length : '世代なし'}</small></a></li>`).join('')}</ul></section>`).join('') : '<section class="card"><h3>使っている遺伝子</h3><p class="sm muted">ラインに特定遺伝子を設定すると、遺伝子ごとにラインをまとめて表示します。</p></section>'}
<section class="card"><h3>特定遺伝子の例</h3><p class="sm muted" style="margin-bottom:10px">品種改良に使われる主な特定遺伝子です。ほかの遺伝子・形質も、ラインの編集画面で自由に追加できます。</p>
<dl class="gdict">${GENES.map(g => `<div><dt><span class="gchip">${esc(g.n)}</span></dt><dd>${esc(g.d) || '<span class="muted">—</span>'}</dd></div>`).join('')}</dl></section>
</div>`;
}

/* ---------- 設定 ---------- */
function installHTML() {
  if (isStandalone()) return '<p>ホーム画面から開いています。このまま使えます。</p>';
  if (deferredPrompt) return '<p>ボタンを押すと、ホーム画面にアプリとして追加できます。</p><div class="row" style="margin-top:10px"><button class="btn primary" data-act="install">ホーム画面に追加</button></div>';
  if (isIOS) return '<ol class="steps"><li>Safariでこのページを開く</li><li>画面下の共有ボタン（四角から矢印が出ているマーク）をタップ</li><li>「ホーム画面に追加」を選ぶ</li></ol>';
  return '<ol class="steps"><li>Chromeでこのページを開く</li><li>右上のメニュー（︙）をタップ</li><li>「ホーム画面に追加」または「アプリをインストール」を選ぶ</li></ol>';
}
function renderSettings() {
  chrome({ title: '設定', tab: 'settings' });
  const lb = S.meta.lastBackup, n = S.lines.length, ng = S.lines.reduce((s, l) => s + l.gens.length, 0), nd = Object.keys(S.days).length;
  const nv = new Set(S.lines.flatMap(lineVids)).size, np = new Set(S.lines.flatMap(linePids)).size - nv, ns =S.lines.filter(l => l.sample).length + Object.values(S.days).filter(d => d.sample).length;
  const cg = S.meta.customGenes || [], cc = S.meta.customColors || [];
  const chipsRm = (arr, act) => `<div class="gchips">${arr.map(t => `<button class="gchip" data-act="${act}" data-v="${esc(t)}" aria-label="${esc(t)}を候補から外す">${esc(t)} ✕</button>`).join('')}</div>`;
  view.innerHTML = `<div class="stack set">
<section class="card"><h3>バックアップ</h3><p>ライン${n}件・世代${ng}件・写真${np}枚${nv ? `・動画${nv}本` : ''}・日誌${nd}日。最終バックアップ：<b>${lb ? fDT(lb) : 'まだありません'}</b></p>
<p class="sm muted">データはこの端末のブラウザの中だけにあります。機種変更・故障・ブラウザのデータ削除に備えて、ときどき保存してください。保存したファイルは Googleドライブ や iCloud Drive などに置いておくと安心です。${nv ? '動画があるときは、保存するときに動画も入れるかを選べます（入れるとファイルが大きくなります）。' : ''}</p>
<div class="row"><button class="btn primary" data-act="export-json">バックアップを保存</button><label class="btn">バックアップから復元<input class="vh" type="file" id="importFile" accept=".json,application/json"></label></div></section>
<section class="card"><h3>表計算ソフト用に書き出す</h3><p class="sm muted">写真以外の項目を CSV で保存します。Excel や Googleスプレッドシートで開けます。</p><div class="row" style="margin-top:10px"><button class="btn" data-act="export-csv">累代の記録（1世代1行）</button><button class="btn" data-act="export-days">飼育日誌（1日1行）</button></div></section>
<section class="card"><h3>ホーム画面に追加</h3>${installHTML()}</section>
<section class="card"><h3>保存容量</h3><p id="usage" class="sm">確認しています…</p><p id="persist" class="sm"></p></section>
<section class="card"><h3>追加した遺伝子・色</h3>${cg.length || cc.length ? `${cg.length ? `<p class="sm" style="margin-bottom:6px">遺伝子・形質</p>${chipsRm(cg, 'rm-cgene')}` : ''}${cc.length ? `<p class="sm" style="margin:10px 0 6px">色</p>${chipsRm(cc, 'rm-ccolor')}` : ''}<p class="sm muted" style="margin-top:8px">タップすると入力の候補から外します（ラインに付いたものは消えません）。</p>` : '<p class="sm muted">まだありません。ラインの編集画面の「追加」から増やせます。</p>'}</section>
<section class="card"><h3>サンプルデータ</h3><p class="sm muted">使い方を試すためのライン（写真なし）と日誌を入れたり消したりできます。</p><div class="row" style="margin-top:10px"><button class="btn" data-act="sample-add">${ns ? 'サンプルを入れ直す' : 'サンプルを入れる'}</button>${ns ? `<button class="btn" data-act="sample-del">サンプル${ns}件を削除</button>` : ''}</div></section>
<section class="card"><h3>すべてのデータを削除</h3><p class="sm muted">この端末のライン・日誌・写真をすべて消します。元に戻せません。</p><div class="row" style="margin-top:10px"><button class="btn danger" data-act="wipe">すべて削除</button></div></section>
<div class="sm muted about"><img class="sym" src="icons/symbol-256.png" alt="メダカレ" width="96" height="96">${APP_NAME} v${VERSION}<br>記録は端末内にのみ保存され、外部には送信されません。<br>by ちょこメダカ</div></div>`;
  fillUsage();
}
async function fillUsage() {
  const u = $('#usage'), p = $('#persist');
  if (!u) return;
  try { const e = await navigator.storage.estimate(); u.textContent = `使用量 ${mb(e.usage || 0)}（この端末で使える目安 ${mb(e.quota || 0)}）`; }
  catch (err) { u.textContent = 'この端末では使用量を確認できません。'; }
  try {
    const ok = await navigator.storage.persisted();
    p.innerHTML = ok ? 'データ保護：<b>有効</b>（ブラウザが自動で消しにくい状態です）' : 'データ保護：未設定 <button class="btn sm" data-act="persist" style="margin-left:6px">有効にする</button>';
  } catch (err) { p.textContent = ''; }
}

/* ---------- 書き出し・読み込み ---------- */
async function saveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; }
    catch (err) { if (err && err.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  return true;
}
/* 動画を含むバックアップは「見出し行 + JSON + 動画の本体をそのままつなげたもの」。
   動画を文字（base64）に変えないので、ファイルが大きくなりすぎず、メモリも食わない */
const BK_MAGIC = 'MEDAKARE-BACKUP';
async function exportJSON() {
  const days = Object.values(S.days);
  if (!S.lines.length && !days.length) { toast('保存する記録がありません'); return; }
  const vItemsAll = S.lines.flatMap(l => l.gens.flatMap(genPhotos)).filter(p => p.v);
  let withVid = false;
  if (vItemsAll.length) {
    const total = vItemsAll.reduce((s, p) => s + (Number(p.size) || 0), 0);
    const v = await ask({
      title: 'バックアップを保存',
      body: `動画が${vItemsAll.length}本（合計 約${mb(total)}）あります。`,
      html: `<label class="check"><input type="checkbox" id="bk-video" checked>動画もバックアップに入れる</label><p class="sm muted" style="margin-top:6px">入れるとファイルが大きくなります。入れないときは、復元しても動画は最初の画面（静止画）だけになります。</p>`,
      ok: '保存する'
    });
    if (v !== 'ok') return;
    withVid = !!($('#bk-video') || {}).checked;
  }
  toast('バックアップを作成しています…', { ms: 120000 });
  try {
    const ids = uniq(S.lines.flatMap(linePids));
    const meta = { customGenes: S.meta.customGenes || [], customColors: S.meta.customColors || [] };
    const vids = [], vblobs = [];
    if (withVid) {
      let off = 0;
      for (const id of uniq(S.lines.flatMap(lineVids))) {
        const r = await getOne('videos', id).catch(() => null);
        if (!r || !r.blob) continue;
        vids.push({ id, type: r.type || r.blob.type || 'video/mp4', size: r.blob.size, off });
        vblobs.push(r.blob); off += r.blob.size;
      }
    }
    const parts = [`{"app":"${APP_ID}","version":4,"exportedAt":${JSON.stringify(new Date().toISOString())},"meta":${JSON.stringify(meta)},"lines":${JSON.stringify(S.lines)},"days":${JSON.stringify(days)},"videos":${JSON.stringify(vids)},"photos":[`];
    let first = true;
    for (const id of ids) {
      const p = await getOne('photos', id);
      if (!p) continue;
      parts.push(new Blob([(first ? '' : ',') + JSON.stringify({ id, full: await blobToDataURL(p.full), thumb: p.thumb ? await blobToDataURL(p.thumb) : '' })])); // 1枚ずつ Blob にして文字列を手放す
      first = false;
    }
    parts.push(']}');
    let blob = new Blob(parts, { type: 'application/json' });
    if (vids.length) blob = new Blob([`${BK_MAGIC} 1 ${blob.size}\n`, blob, ...vblobs], { type: 'application/json' });
    const ok = await saveFile(blob, `medakare-backup-${today()}${vids.length ? '-video' : ''}.json`);
    if (!ok) { hideToast(); return; }
    await setMeta('lastBackup', Date.now());
    toast(`バックアップを保存しました（${mb(blob.size)}）`, { ms: 4000 });
    if (route.name === 'settings' || route.name === 'list') render();
  } catch (err) { toast('バックアップに失敗しました：' + errMsg(err), { ms: 6000 }); }
}
async function readBackup(file) {
  const head = await file.slice(0, 64).text();
  const m = new RegExp(`^${BK_MAGIC} (\\d+) (\\d+)\\n`).exec(head);
  if (!m) return { data: JSON.parse(await file.text()), bin: -1 };
  const start = m[0].length, len = +m[2]; // 見出し行は英数字だけなので、文字数＝バイト数
  return { data: JSON.parse(await file.slice(start, start + len).text()), bin: start + len };
}
async function importJSON(file) {
  let data, bin;
  try { ({ data, bin } = await readBackup(file)); } catch (err) { toast('ファイルを読み込めませんでした'); return; }
  if (!data || data.app !== APP_ID || !(Array.isArray(data.lines) || Array.isArray(data.records))) { toast('このアプリのバックアップファイルではありません', { ms: 5000 }); return; }
  const lines = Array.isArray(data.lines) ? data.lines.filter(l => l && typeof l.id === 'string' && l.id).map(sanitizeLine) : fromV1(data.records);
  const days = Array.isArray(data.days) ? data.days.filter(x => x && isDate(x.date)).map(sanitizeDay) : [];
  const photos = Array.isArray(data.photos) ? data.photos.filter(p => p && typeof p.id === 'string' && typeof p.full === 'string') : [];
  const videos = bin >= 0 && Array.isArray(data.videos) ? data.videos.filter(x => x && typeof x.id === 'string' && Number.isFinite(x.off) && Number.isFinite(x.size) && x.off >= 0 && x.size > 0 && bin + x.off + x.size <= file.size) : [];
  const vset = new Set(lines.flatMap(lineVids)), np = photos.filter(p => !vset.has(p.id)).length;
  const made = Date.parse(data.exportedAt);
  const v = await ask({
    title: 'バックアップから復元',
    body: `ライン${lines.length}件・日誌${days.length}日・写真${np}枚${vset.size ? `・動画${vset.size}本` : ''}が入っています${made ? `（${fDT(made)}に作成）` : ''}。${vset.size ? (videos.length ? '動画は本体ごと復元します。' : 'このファイルには動画の本体が入っていないため、動画は最初の画面（静止画）だけ復元します。') : ''}`,
    html: `<div class="radios"><label><input type="radio" name="imode" value="merge" checked><span>今の記録に追加する<br><span class="sm muted">同じライン・同じ日の日誌は、バックアップの内容で上書きします</span></span></label><label><input type="radio" name="imode" value="replace"><span>今の記録をすべて消して置き換える</span></label></div>`,
    ok: '復元する'
  });
  if (v !== 'ok') return;
  const mode = ($('#dlg input[name=imode]:checked') || {}).value || 'merge';
  toast('復元しています…', { ms: 300000 });
  try {
    if (mode === 'replace') {
      await clearStore('lines'); await clearStore('photos'); await clearStore('days'); await clearStore('videos');
      S.lines = []; S.days = {}; thumbCache.forEach(u => URL.revokeObjectURL(u)); thumbCache.clear(); revokeFull();
    }
    for (let i = 0; i < videos.length; i++) { // 動画はファイルの該当部分を切り出してそのまま保存（メモリに読み込まない）
      const x = videos[i], type = String(x.type || 'video/mp4');
      try { await putMany('videos', [{ id: x.id, blob: file.slice(bin + x.off, bin + x.off + x.size, type), type, size: x.size, createdAt: Date.now() }]); }
      catch (err) { console.error(err); }
      toast(`動画を復元しています… ${i + 1}/${videos.length}`, { ms: 300000 });
    }
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      try {
        const full = dataURLtoBlob(p.full);
        const thumb = p.thumb ? dataURLtoBlob(p.thumb) : full;
        await putMany('photos', [{ id: p.id, full, thumb, createdAt: Date.now() }]);
        dropURL(p.id);
      } catch (err) { console.error(err); }
      if (i % 5 === 4) toast(`写真を復元しています… ${i + 1}/${photos.length}`, { ms: 300000 });
    }
    if (lines.length) await putMany('lines', lines);
    lines.forEach(replaceLine);
    if (days.length) await putMany('days', days);
    days.forEach(x => { S.days[x.date] = x; });
    const m = data.meta || {};
    const cg = Array.isArray(m.customGenes) ? m.customGenes.map(String) : Array.isArray(m.customTraits) ? m.customTraits.map(String) : [];
    if (cg.length) await setMeta('customGenes', uniq([...(S.meta.customGenes || []), ...cg]));
    if (Array.isArray(m.customColors) && m.customColors.length) await setMeta('customColors', uniq([...(S.meta.customColors || []), ...m.customColors.map(String)]));
    touch();
    toast(`ライン${lines.length}件・日誌${days.length}日を復元しました`, { ms: 4000 });
    render();
  } catch (err) { toast('復元に失敗しました：' + errMsg(err), { ms: 6000 }); }
}
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csvBlob = rows => new Blob(['﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' });
function exportCSV() {
  if (!S.lines.length) { toast('書き出すラインがありません'); return; }
  const LH = ['ライン名', '品種名', '状態', '飼育終了日', '体色', '色素胞', '特定遺伝子', 'バックアップ遺伝子', '目標', '親ライン1', '親ライン2', '購入元・入手元', '入手日', 'ラインのメモ'];
  const GH = ['世代', '採卵日', '管理水温', '孵化予定日', '孵化日', '採卵数', '孵化数', '選別の記録', '最終の匹数', '♂の表現', '♂のメモ', '♀の表現', '♀のメモ', '数えた匹数', '出現率', '固定率の狙い', 'そろった匹数', '固定率', '容器の色', '選別基準', '世代のメモ', '♂写真', '♀写真', '子ども写真', '動画', '子どもの撮影日'];
  const ln = id => { const p = byId(id); return p ? lineName(p) : id ? '削除されたライン' : ''; };
  const nPh = arr => arr.filter(p => !p.v).length;
  const rows = [[...LH, ...GH]];
  [...S.lines].sort((a, b) => lineName(a).localeCompare(lineName(b), 'ja')).forEach(l => {
    const head = [lineName(l), l.variety, dispStatus(l), l.endDate, l.colors.join('・'), pigText(l), l.genes.join('・'), l.backup, l.goal, ln(l.parentA), ln(l.parentB), l.origin, l.originDate, l.memo];
    if (!l.gens.length) { rows.push([...head, ...GH.map(() => '')]); return; }
    l.gens.forEach(g => {
      const p = predHatch(g), fp = fixPct(g);
      const rs = g.rates.map(r => { const v = pct(g, r.name); return v == null ? '' : `${r.name} ${v}%`; }).filter(Boolean).join('・');
      const sels = g.sels.map((s, i) => `${s.date || i + 1 + '回目'} ${s.n}匹${s.note ? `（${s.note}）` : ''}`).join(' → ');
      rows.push([...head, 'F' + g.n, g.eggDate, g.temp, p ? p.date : '', g.hatchDate, g.eggCount, g.hatchCount, sels, finalCount(g),
        g.male.genes.join('・'), g.male.note, g.female.genes.join('・'), g.female.note, g.rateBase, rs, g.fixGenes.join('・'), g.fixN, fp == null ? '' : fp + '%',
        g.container, g.criteria, g.memo, nPh(g.male.photos), nPh(g.female.photos), nPh(g.kids), genPhotos(g).filter(p => p.v).length, g.kids.map(k => k.date).filter(Boolean).join('・')]);
    });
  });
  saveFile(csvBlob(rows), `medakare-ruidai-${today()}.csv`).then(ok => { if (ok) toast('CSVを保存しました'); });
}
function exportDaysCSV() {
  const days = Object.values(S.days).sort((a, b) => a.date.localeCompare(b.date));
  if (!days.length) { toast('書き出す日誌がありません'); return; }
  const rows = [['日付', 'スタンプ', '天気', '最高気温', '最低気温', '最高水温', '最低水温', '容器ごとの水温（最高/最低）', 'メモ'], ...days.map(d => {
    const wr = waterRange(d);
    return [d.date, d.stamps.map(id => stampOf(id).n).join('・'), d.weather, d.hi, d.lo, wr.hi ?? '', wr.lo ?? '', d.waters.map(w => `${w.name || '容器'} ${w.hi || '—'}/${w.lo || '—'}℃`).join('・'), d.memo];
  })];
  saveFile(csvBlob(rows), `medakare-nisshi-${today()}.csv`).then(ok => { if (ok) toast('CSVを保存しました'); });
}

/* ---------- サンプル・全削除 ---------- */
function sampleLines() {
  const t = today(), D = n => addDays(t, n), now = Date.now();
  const G = (id, n, o) => Object.assign(blankGen(), { id, n, createdAt: now, updatedAt: now }, o);
  const P = (genes, note) => ({ photos: [], genes, note });
  const R = o => Object.entries(o).map(([name, n]) => ({ name, n: String(n) }));
  const SL = (...a) => a.map(([date, n, note]) => ({ date, n: String(n), note: note || '' }));
  const L = o => sanitizeLine(Object.assign(blankLine(), { sample: true, createdAt: now }, o));
  return [
    L({ id: 'smp-kin', name: '金閣', variety: '金閣', status: '累代', colors: ['黄', '黒'], genes: ['ヒレ長'], goal: '金色の体に黒い模様がはっきり入り、ヒレがよく伸びる個体を残す', origin: 'メダカ即売会（サンプル）', originDate: D(-5), memo: '来春からペアリング予定（サンプル）', updatedAt: now - 500 }),
    L({ id: 'smp-ryu', name: '龍鱗 ロングフィン系', variety: '龍鱗', status: '累代', pig: { i: '多い' }, genes: ['ラメ', 'ヒレ長', 'カガミ鱗'], backup: 'ラメの量と粒の大きさ・カガミ鱗の入り方・ヒレの伸び', goal: '全身にカガミ鱗とラメが乗り、ヒレがよく伸びる個体の出現率を上げる', origin: 'メダカ専門店（サンプル）', originDate: D(-300), memo: 'サンプルデータです。設定画面からまとめて削除できます。', updatedAt: now - 1000, gens: [
      G('smp-ryu-1', 1, { male: P(['ラメ', 'ヒレ長'], '購入した親'), female: P(['ラメ'], '購入した親'), eggDate: D(-280), temp: '26', hatchDate: D(-270), eggCount: '64', hatchCount: '52', sels: SL([D(-230), 35, '体型で選別'], [D(-200), 20, '種親候補を残す']), rateBase: '50', rates: R({ 'ラメ': 31, 'ヒレ長': 14, 'カガミ鱗': 9 }), fixGenes: ['ラメ', 'ヒレ長', 'カガミ鱗'], fixN: '4', container: '白', criteria: '・ラメの量が多い\n・ヒレがよく伸びる' }),
      G('smp-ryu-2', 2, { male: P(['ラメ', 'ヒレ長', 'カガミ鱗'], 'F1から選別'), female: P(['ラメ', 'カガミ鱗'], 'F1から選別'), eggDate: D(-160), temp: '27', hatchDate: D(-151), eggCount: '80', hatchCount: '70', sels: SL([D(-110), 40], [D(-80), 24, 'カガミ鱗の入りで選別']), rateBase: '70', rates: R({ 'ラメ': 55, 'ヒレ長': 30, 'カガミ鱗': 26 }), fixGenes: ['ラメ', 'ヒレ長', 'カガミ鱗'], fixN: '18', container: '白', criteria: '・カガミ鱗が背中全体に入る\n・ヒレがよく伸びる' }),
      G('smp-ryu-3', 3, { male: P(['ラメ', 'ヒレ長', 'カガミ鱗'], 'F2から選別'), female: P(['ラメ', 'ヒレ長', 'カガミ鱗'], 'F2から選別'), eggDate: D(-8), temp: '25', eggCount: '46', container: '黒', criteria: '・表現が出にくい黒い容器でもラメが目立つ個体を残す' })] }),
    L({ id: 'smp-red', name: 'レッドクリフ', variety: 'レッドクリフ', status: '累代', colors: ['白', '朱赤'], pig: { y: '多い', i: '多い' }, genes: ['体外光', 'ワイドフィン'], backup: '体外光の伸び・ヒレの広がり・赤の濃さ', goal: '体外光が頭まで伸び、ワイドフィンが大きく広がる個体', origin: 'イベント（サンプル）', originDate: D(-240), updatedAt: now - 2000, gens: [
      G('smp-red-1', 1, { male: P(['体外光', 'ワイドフィン'], '購入した親'), female: P(['体外光'], '購入した親'), eggDate: D(-200), temp: '28', hatchDate: D(-191), eggCount: '58', hatchCount: '45', sels: SL([D(-150), 16]), rateBase: '45', rates: R({ '体外光': 30, 'ワイドフィン': 12 }), fixGenes: ['体外光', 'ワイドフィン'], fixN: '8', container: '白', criteria: '・体外光が頭まで伸びる\n・ヒレの広がり' }),
      G('smp-red-2', 2, { male: P(['体外光', 'ワイドフィン'], 'F1から選別'), female: P(['体外光', 'ワイドフィン'], 'F1から選別'), eggDate: D(-40), temp: '26', hatchDate: D(-30), eggCount: '60', hatchCount: '51', sels: SL([D(-3), 30, '体外光の伸びで選別']), rateBase: '51', rates: R({ '体外光': 40, 'ワイドフィン': 22 }), fixGenes: ['体外光', 'ワイドフィン'], fixN: '17', container: '白' })] }),
    L({ id: 'smp-x', name: '龍鱗×レッドクリフ', variety: '龍鱗×レッドクリフ', status: '掛け合わせ', genes: ['ラメ', '体外光', 'ヒレ長'], parentA: 'smp-ryu', parentB: 'smp-red', goal: '龍鱗のラメとカガミ鱗に、レッドクリフの体外光を乗せる', updatedAt: now - 3000, gens: [
      G('smp-x-1', 1, { male: P(['ラメ', 'ヒレ長', 'カガミ鱗'], '龍鱗 F2から'), female: P(['体外光', 'ワイドフィン'], 'レッドクリフ F1から'), eggDate: D(-60), temp: '27', hatchDate: D(-51), eggCount: '40', hatchCount: '33', sels: SL([D(-20), 33, 'F1は全部残す']), rateBase: '33', rates: R({ 'ラメ': 12, '体外光': 9 }), fixGenes: ['ラメ', '体外光'], fixN: '4', criteria: '・ラメと体外光を両方持つ個体を残す', memo: 'F1は表現がばらつくので、F2以降で狙いの組み合わせを探す' })] }),
    L({ id: 'smp-nep', name: 'ネプチューン', variety: 'ネプチューン', status: '累代', ended: true, endDate: D(-200), colors: ['青'], pig: { b: '少ない', i: '多い' }, genes: ['ラメ'], backup: '青みの強さ・ラメの量', origin: 'ヤフオク（サンプル）', originDate: D(-420), memo: 'ほかのラインに場所をゆずるため飼育終了（サンプル）', updatedAt: now - 4000, gens: [
      G('smp-nep-1', 1, { male: P(['ラメ'], '購入した親'), female: P(['ラメ'], '購入した親'), eggDate: D(-390), temp: '26', hatchDate: D(-380), eggCount: '50', hatchCount: '38', sels: SL([D(-340), 12]), rateBase: '38', rates: R({ 'ラメ': 24 }), fixGenes: ['ラメ'], fixN: '24' }),
      G('smp-nep-2', 2, { male: P(['ラメ'], 'F1から選別'), female: P(['ラメ'], 'F1から選別'), eggDate: D(-250), temp: '27', hatchDate: D(-241), eggCount: '44', hatchCount: '36', sels: SL([D(-215), 20], [D(-205), 0, 'すべて販売']), rateBase: '36', rates: R({ 'ラメ': 29 }), fixGenes: ['ラメ'], fixN: '29', memo: 'すべて販売済み（サンプル）' })] })
  ];
}
function sampleDays() {
  const t = today(), D = n => addDays(t, n);
  const W = (name, hi, lo) => ({ name, hi: String(hi), lo: String(lo) });
  return [
    { date: D(-2), weather: '晴れ', hi: '14.5', lo: '4.2', waters: [W('NVボックス1', 13.2, 7.5), W('NVボックス2', 13.8, 8.1)], stamps: ['water'], memo: '1/3 水換え（サンプル）' },
    { date: D(-1), weather: 'くもり', hi: '11.8', lo: '6.1', waters: [W('NVボックス1', 11.4, 8.2), W('NVボックス2', 11.9, 8.6)], stamps: [], memo: '' },
    { date: t, weather: '晴れ', hi: '13.2', lo: '3.5', waters: [W('NVボックス1', 12.6, 6.8), W('NVボックス2', 13.1, 7.2)], stamps: ['food'], memo: '朝は水面に薄氷の心配なし。エサは少なめ（サンプル）' },
    { date: D(7), weather: '', hi: '', lo: '', waters: [], stamps: ['event', 'shop'], memo: 'メダカ即売会（サンプル）' }
  ].map(x => sanitizeDay(Object.assign(x, { sample: true })));
}
async function addSamples() {
  const ls = sampleLines(), ds = sampleDays().filter(x => !S.days[x.date] || S.days[x.date].sample);
  try { await putMany('lines', ls); if (ds.length) await putMany('days', ds); } catch (err) { toast('サンプルを入れられませんでした：' + errMsg(err)); return; }
  ls.forEach(replaceLine);
  ds.forEach(x => { S.days[x.date] = x; });
  toast(`サンプルのライン${ls.length}件・日誌${ds.length}日を入れました`);
  if (route.name === 'list') render(); else location.hash = '#list';
}
async function delSamples() {
  const ls = S.lines.filter(l => l.sample), ds = Object.values(S.days).filter(d => d.sample);
  if (!ls.length && !ds.length) return;
  if (ls.length) await delMany('lines', ls.map(l => l.id)).catch(() => {});
  if (ds.length) await delMany('days', ds.map(d => d.date)).catch(() => {});
  S.lines = S.lines.filter(l => !l.sample);
  ds.forEach(d => { delete S.days[d.date]; });
  await dropPhotos(ls.flatMap(linePids));
  toast(`サンプル${ls.length + ds.length}件を削除しました`);
  render();
}
async function wipeAll() {
  const v = await ask({ title: 'すべてのデータを削除しますか？', body: `ライン${S.lines.length}件・日誌${Object.keys(S.days).length}日と写真・動画をこの端末から消します。元に戻せません。必要ならバックアップを保存してから削除してください。`, ok: 'すべて削除', danger: true });
  if (v !== 'ok') return;
  try { await clearStore('lines'); await clearStore('photos'); await clearStore('days'); await clearStore('videos'); } catch (err) { toast('削除できませんでした：' + errMsg(err)); return; }
  S.lines = []; S.days = {};
  thumbCache.forEach(u => URL.revokeObjectURL(u)); thumbCache.clear(); revokeFull();
  await setMeta('lastChange', 0);
  toast('すべてのデータを削除しました');
  render();
}
async function gcPhotos() {
  const limit = Date.now() - 36e5;
  const sweep = (store, used) => new Promise((res, rej) => {
    const orphans = [];
    const c = idb.transaction(store).objectStore(store).openCursor();
    c.onsuccess = () => { const cur = c.result; if (!cur) { res(orphans); return; } const v = cur.value; if (!used.has(v.id) && (v.createdAt || 0) < limit) orphans.push(v.id); cur.continue(); };
    c.onerror = () => rej(c.error);
  });
  const p = await sweep('photos', new Set(S.lines.flatMap(linePids)));
  if (p.length) await delMany('photos', p);
  const v = await sweep('videos', new Set(S.lines.flatMap(lineVids)));
  if (v.length) await delMany('videos', v);
}

/* ---------- 写真ビューア ---------- */
let vItems = [], vIdx = 0, vLine = '', vChanged = false, vCur = null;
function genItems(g) {
  const cap = (who, i, p) => `F${g.n} ${who} ${i + 1}${p.v ? '（動画' + (p.dur ? ' ' + fDur(p.dur) : '') + '）' : ''}${p.date ? '・' + fD(p.date) : ''}${p.note ? '・' + p.note : ''}`;
  const it = who => (p, i) => ({ id: p.id, v: !!p.v, cap: cap(who, i, p) });
  return [...g.male.photos.map(it('♂ 種親')), ...g.female.photos.map(it('♀ 種親')), ...g.kids.map(it('子ども'))];
}
/* 動画は再生ボタンを押したときだけ本体を読み込み、ほかの写真に移るか閉じたら解放する */
async function playVideo(i) {
  stopVideo();
  const it = vItems[i], box = $(`#vsc .vbox[data-i="${i}"]`);
  if (!it || !box) return;
  const rec = await getOne('videos', it.id).catch(() => null);
  if (!rec || !rec.blob) { toast('この動画の本体がこの端末に入っていません（動画を含まないバックアップから復元したときなど）', { ms: 6000 }); return; }
  if ($('#viewer').hidden || vItems[i] !== it) return;
  const url = URL.createObjectURL(rec.blob), el = document.createElement('video');
  el.controls = true; el.playsInline = true; el.setAttribute('playsinline', ''); el.preload = 'auto';
  const poster = $('img', box);
  if (poster && poster.src) el.poster = poster.src;
  el.addEventListener('error', () => { if (vCur && vCur.el === el) toast('この端末では再生できない形式の動画です', { ms: 5000 }); }, { once: true });
  el.src = url;
  box.appendChild(el);
  box.classList.add('playing');
  vCur = { i, url, el, box };
  el.play().catch(() => {});
}
function stopVideo() {
  if (!vCur) return;
  const { url, el, box } = vCur;
  vCur = null;
  try { el.pause(); } catch (e) { /* 何もしない */ }
  el.removeAttribute('src'); try { el.load(); } catch (e) { /* 何もしない */ }
  el.remove();
  box.classList.remove('playing');
  URL.revokeObjectURL(url);
}
function lineItems(l) {
  const all = [...l.gens].reverse().flatMap(genItems);
  return l.thumb && !all.some(x => x.id === l.thumb) ? [{ id: l.thumb, cap: 'サムネイル' }, ...all] : all;
}
function openViewer(items, i, lineId) {
  if (!items.length) return;
  stopVideo();
  const v = $('#viewer');
  vItems = items; vIdx = Math.max(0, i); vLine = lineId || ''; vChanged = false;
  v.innerHTML = `<div class="v-top"><button class="ib" data-act="viewer-close" aria-label="閉じる">${IC.x}</button><span id="vcap">${vIdx + 1} / ${items.length}</span>${vLine ? '<button type="button" class="hbtn" data-act="viewer-thumb">サムネイルにする</button>' : ''}<button class="ib" data-act="viewer-move" data-n="-1" aria-label="前の写真">${IC.left}</button><button class="ib" data-act="viewer-move" data-n="1" aria-label="次の写真">${IC.right}</button></div>
<div class="v-sc" id="vsc">${items.map((p, i) => `<figure>${p.v
    ? `<div class="vbox" data-i="${i}"><img data-pid="${esc(p.id)}" data-kind="full" alt="${esc(p.cap)}"><button type="button" class="vplay" data-act="vplay" data-i="${i}" aria-label="動画を再生">${IC.play}</button></div>`
    : `<img data-pid="${esc(p.id)}" data-kind="full" alt="${esc(p.cap)}">`}<figcaption>${esc(p.cap)}</figcaption></figure>`).join('')}</div>`;
  v.hidden = false;
  document.body.classList.add('noscroll');
  hydrate(v);
  vThumbState();
  const sc = $('#vsc');
  requestAnimationFrame(() => { sc.scrollLeft = sc.clientWidth * vIdx; });
  sc.addEventListener('scroll', () => { const k = Math.round(sc.scrollLeft / Math.max(1, sc.clientWidth)); if (k !== vIdx) { vIdx = k; $('#vcap').textContent = `${k + 1} / ${vItems.length}`; vThumbState(); if (vCur && vCur.i !== k) stopVideo(); } }, { passive: true });
  $('[data-act=viewer-close]', v).focus();
}
function vThumbState() {
  const b = $('[data-act=viewer-thumb]'), l = byId(vLine), cur = vItems[vIdx];
  if (!b) return;
  const is = !!(l && cur && l.thumb && l.thumb === cur.id);
  b.disabled = is;
  b.textContent = is ? 'サムネイルです' : 'サムネイルにする';
}
async function setThumbFromViewer() {
  const l = byId(vLine), cur = vItems[vIdx];
  if (!l || !cur) return;
  const old = l.thumb;
  const nl = sanitizeLine(Object.assign(clone(l), { thumb: cur.id, updatedAt: Date.now() }));
  try { await putMany('lines', [nl]); } catch (err) { toast('保存できませんでした：' + errMsg(err)); return; }
  replaceLine(nl); touch(); vChanged = true;
  if (old && old !== cur.id) await dropPhotos([old]);
  vThumbState();
  toast('サムネイルにしました');
}
function moveViewer(n) { const sc = $('#vsc'); if (!sc) return; const k = Math.max(0, Math.min(vItems.length - 1, vIdx + n)); sc.scrollTo({ left: sc.clientWidth * k, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
function closeViewer() {
  const v = $('#viewer');
  if (v.hidden) return;
  stopVideo();
  v.hidden = true; v.innerHTML = ''; document.body.classList.remove('noscroll');
  if (vChanged) { vChanged = false; const y = window.scrollY; render(); window.scrollTo(0, y); }
}

/* ---------- 操作の受け付け ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  const d = E.draft;
  switch (a) {
    case 'back': if (route.name === 'edit') cancelEdit(); else goBack('#list'); break;
    case 'status':
      ui.status = b.dataset.v; saveUI();
      $$('[data-act=status]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === ui.status)));
      renderResults(); break;
    case 'variety':
      ui.variety = b.dataset.v; saveUI();
      $$('[data-act=variety]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === ui.variety)));
      renderResults(); break;
    case 'q-clear': ui.q = ''; $('#q').value = ''; renderResults(); $('#q').focus(); break;
    case 'go-variety': ui.variety = b.dataset.v; ui.q = ''; ui.status = ''; saveUI(); location.hash = '#list'; break;
    case 'hide-install': lsSet('ruidai.hideInstall', true); b.closest('.note').remove(); break;
    case 'sample-add': addSamples(); break;
    case 'sample-del': delSamples(); break;
    case 'export-json': exportJSON(); break;
    case 'export-csv': exportCSV(); break;
    case 'export-days': exportDaysCSV(); break;
    case 'wipe': wipeAll(); break;
    case 'persist': navigator.storage.persist().then(ok => { toast(ok ? 'データ保護を有効にしました' : 'このブラウザでは有効にできませんでした。ホーム画面に追加すると有効になりやすくなります。', { ms: 5000 }); fillUsage(); }).catch(() => {}); break;
    case 'install': if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt.userChoice.finally(() => { deferredPrompt = null; render(); }); } break;
    case 'rm-cgene': setMeta('customGenes', (S.meta.customGenes || []).filter(t => t !== b.dataset.v)).then(render); break;
    case 'rm-ccolor': setMeta('customColors', (S.meta.customColors || []).filter(t => t !== b.dataset.v)).then(render); break;
    case 'view-line': { const l = byId(b.dataset.l); if (l) { const it = lineItems(l); openViewer(it, it.findIndex(x => x.id === thumbOf(l)), l.id); } break; }
    case 'view-gen': { const f = findGen(b.dataset.g); if (f) { const it = genItems(f.gen); openViewer(it, it.findIndex(x => x.id === b.dataset.p), f.line.id); } break; }
    case 'viewer-close': closeViewer(); break;
    case 'viewer-move': moveViewer(+b.dataset.n); break;
    case 'viewer-thumb': setThumbFromViewer(); break;
    case 'vplay': playVideo(+b.dataset.i); break;
    case 'stamp': if (d && d.stamps) { b.setAttribute('aria-pressed', String(toggleIn(d.stamps, b.dataset.v))); E.dirty = true; } break;
    case 'stamp-quick': quickStamp(b.dataset.v); break;
    case 'cal-move': calMove(+b.dataset.n); break;
    case 'cal-today': setCalMonth(today().slice(0, 7)); break;
    case 'cal-pick': try { b.showPicker(); } catch (err) { /* 端末の標準の選択画面に任せる */ } break;
    case 'cal-day': {
      ui.calDay = b.dataset.d;
      if (!b.dataset.d.startsWith(ui.calMonth || today().slice(0, 7))) ui.calMonth = b.dataset.d.slice(0, 7);
      const y = window.scrollY; render(); window.scrollTo(0, y); break;
    }
    case 'gene': if (d) { b.setAttribute('aria-pressed', String(toggleIn(d.genes, b.dataset.v))); updateNotation(); E.dirty = true; } break;
    case 'pig': if (d && d.pig) { const k = b.dataset.k; d.pig[k] = d.pig[k] === b.dataset.v ? '' : b.dataset.v; $$(`[data-act=pig][data-k=${k}]`).forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === d.pig[k]))); E.dirty = true; } break;
    case 'color': if (d) { b.setAttribute('aria-pressed', String(toggleIn(d.colors, b.dataset.v))); E.dirty = true; } break;
    case 'color-add': addColor(); break;
    case 'gene-add': addGene(); break;
    case 'pgene': if (d) { const pr = d[SIDE[b.dataset.side]]; b.setAttribute('aria-pressed', String(toggleIn(pr.genes, b.dataset.v))); $('#gsum-' + b.dataset.side).textContent = pr.genes.length ? pr.genes.join('・') : '表現している遺伝子'; E.dirty = true; } break;
    case 'container': if (d) { d.container = d.container === b.dataset.v ? '' : b.dataset.v; $$('[data-act=container]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === d.container))); E.dirty = true; } break;
    case 'hint': addHint(b.dataset.v); break;
    case 'rate-pick': if (d) { const i = d.rates.findIndex(r => r.name === b.dataset.v); if (i >= 0) d.rates.splice(i, 1); else d.rates.push({ name: b.dataset.v, n: '' }); refreshRates(); E.dirty = true; } break;
    case 'rate-rm': if (d) { d.rates = d.rates.filter(r => r.name !== b.dataset.v); refreshRates(); E.dirty = true; } break;
    case 'rate-add': addRate(); break;
    case 'rate-copy': copyPrevItems(); break;
    case 'fixgene': if (d) { b.setAttribute('aria-pressed', String(toggleIn(d.fixGenes, b.dataset.v))); $('#fixsum').textContent = fixSummary(); updateRates(); E.dirty = true; } break;
    case 'sel-add': if (d) { d.sels.push({ date: today(), n: '', note: '' }); refreshSels(true); E.dirty = true; } break;
    case 'sel-rm': if (d) { d.sels.splice(+b.dataset.i, 1); refreshSels(false); E.dirty = true; } break;
    case 'weather': if (d) { d.weather = d.weather === b.dataset.v ? '' : b.dataset.v; $$('[data-act=weather]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === d.weather))); E.dirty = true; } break;
    case 'water-add': if (d) { d.waters.push({ name: '', hi: '', lo: '' }); refreshWaters(true); E.dirty = true; } break;
    case 'water-rm': if (d) { d.waters.splice(+b.dataset.i, 1); refreshWaters(false); E.dirty = true; } break;
    case 'photo-edit': editPhoto(b.dataset.slot, b.dataset.id); break;
    case 'thumb-rm': if (d) { const old = d.thumb; d.thumb = ''; if (E.newPhotos.has(old)) { E.newPhotos.delete(old); dropPhotos([old]); } E.dirty = true; refreshSlots('t'); } break;
    case 'del-line': delLine(); break;
    case 'del-gen': delGen(); break;
    case 'del-day': delDay(); break;
    case 'cancel': cancelEdit(); break;
  }
});
view.addEventListener('input', e => {
  if (e.target.id === 'q') { ui.q = e.target.value; renderResults(); return; }
  onFormInput(e);
});
view.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'fSort') { ui.sort = t.value; saveUI(); renderResults(); }
  else if (t.id === 'calPick') { if (/^\d{4}-\d{2}$/.test(t.value)) setCalMonth(t.value); }
  else if (t.id === 'importFile') { const f = t.files[0]; t.value = ''; if (f) importJSON(f); }
  else onFormInput(e);
});
view.addEventListener('submit', e => {
  if (e.target.id !== 'ef') return;
  e.preventDefault();
  if (E.kind === 'line') saveLine(); else if (E.kind === 'gen') saveGen(); else saveDay();
});
view.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  const t = e.target;
  if (t.tagName === 'INPUT' && t.closest('#ef')) {
    e.preventDefault();
    if (t.id === 'f-newgene') addGene(); else if (t.id === 'f-newcolor') addColor(); else if (t.id === 'f-ratename') addRate(); else t.blur();
  }
});
document.addEventListener('keydown', e => {
  if ($('#viewer').hidden) return;
  if (e.key === 'Escape') closeViewer();
  else if (e.key === 'ArrowLeft') moveViewer(-1);
  else if (e.key === 'ArrowRight') moveViewer(1);
});
window.addEventListener('hashchange', () => { closeViewer(); onHash(); });
window.addEventListener('beforeunload', e => { if (E.dirty) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (route.name === 'settings') render(); });

/* ---------- 起動 ---------- */
async function start() {
  document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><clipPath id="fclip"><path d="${FISH.body}"/></clipPath></defs></svg>`);
  try {
    idb = await openDB();
    const [lines, days, meta] = await Promise.all([getAll('lines'), getAll('days'), getAll('meta')]);
    meta.forEach(m => { S.meta[m.key] = m.value; });
    S.lines = lines.map(sanitizeLine);
    days.filter(x => x && isDate(x.date)).forEach(x => { S.days[x.date] = sanitizeDay(x); });
    if (idb.objectStoreNames.contains('records')) { // v1 の記録をラインに引っ越す
      const old = await getAll('records');
      if (old.length) {
        const have = new Set(S.lines.map(l => l.id));
        const add = fromV1(old).filter(l => !have.has(l.id));
        if (add.length) { await putMany('lines', add); S.lines.push(...add); }
        if (Array.isArray(S.meta.customTraits) && S.meta.customTraits.length) await setMeta('customGenes', uniq([...(S.meta.customGenes || []), ...S.meta.customTraits]));
        await clearStore('records');
      }
    }
  } catch (err) {
    chrome({ title: APP_NAME, tab: 'list' });
    view.innerHTML = `<div class="card"><h2>データを開けませんでした</h2><p style="margin-top:8px">このブラウザでは保存機能が使えないようです（プライベートブラウズ中など）。通常のモードで開き直してください。</p><p class="sm muted" style="margin-top:8px">${esc(errMsg(err))}</p></div>`;
    return;
  }
  route = parseHash();
  lastKey = location.hash;
  render();
  gcPhotos().catch(() => {});
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
start();
}
