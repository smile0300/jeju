// 번체(대만) 표시용 사전 만들기 — src/js/core/hant-dict.js 를 생성
//   node tools/build-hant.mjs
// OpenCC(opencc-js, 개발 의존성)의 cn→twp 사전 중
//   · 글자표(STCharacters): 상용 한자(U+4E00–9FFF)만, 첫 후보만
//   · 단어표(STPhrases·TWPhrases·TWVariantsPhrases): 이 사이트 소스에 실제로 나오는 단어만
// 을 뽑아 작게 만든다 (opencc 전체는 gzip 450KB라 화면에 싣지 않음 — 중국 본토 접속 고려).
// 시트·API에서 오는 동적 글은 글자표로 바뀐다. 사이트 문구를 크게 바꾸면 다시 돌릴 것 (npm run build 가 자동 실행).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/js/core/hant-dict.js');
// 패키지 exports 가 dict 경로를 막아 두어 파일로 직접 읽는다
if (!fs.existsSync(path.join(ROOT, 'node_modules/opencc-js'))) {
  console.log('build-hant: opencc-js 없음 — 저장소의 hant-dict.js 를 그대로 씀'); process.exit(0);
}
const dict = async (n) => (await import(pathToFileURL(path.join(ROOT, 'node_modules/opencc-js/dist/esm-lib/dict', n + '.js')).href)).default;
const [ST_CHARS, ST_PHRASES, TW_PHRASES, TW_VARIANTS, TW_VARIANTS_PHRASES] = await Promise.all(
  ['STCharacters', 'STPhrases', 'TWPhrases', 'TWVariants', 'TWVariantsPhrases'].map(dict));

// 대만 사용자에게 맞게 손으로 고치는 단어 (OpenCC 결과 뒤에 적용, 번체 기준)
const MANUAL = {
  '公交車': '公車', '公交': '公車', '出租車': '計程車', '的士': '計程車', '地鐵': '捷運',
  '手機號碼': '手機號碼', '手機號': '手機號碼', '微信號': '微信號', '二維碼': 'QR碼', '視頻': '影片', '短信': '簡訊',
  '充電寶': '行動電源', '行李箱': '行李箱', '信息': '資訊', '網絡': '網路', '軟件': '軟體',
  '打印': '列印', '激活': '啟用', '默認': '預設', '鏈接': '連結', '質量': '品質',
  '酒店': '飯店', '登機牌': '登機證', '身份證': '身分證', '人民幣': '人民幣',
};

const parse = (s) => s.split('|').map(p => { const i = p.indexOf(' '); return [p.slice(0, i), p.slice(i + 1).split(' ')[0]]; });

// 소스 글뭉치 (중국어가 들어가는 곳)
function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { if (!['gas', 'vendor'].includes(f.name)) walk(p, out); }
    else if (/\.(js|html|json)$/.test(f.name) && !p.endsWith('hant-dict.js')) out.push(fs.readFileSync(p, 'utf8'));
  }
  return out;
}
const corpus = walk(path.join(ROOT, 'src')).concat([fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')]).join('\n');
const runs = new Set(corpus.match(/[㐀-鿿]{2,}/g) || []);
const hasIn = (word, set) => { for (const r of set) if (r.includes(word)) return true; return false; };

// 1단계: 간체 → 번체 (글자표 + 쓰이는 단어만)
// 값이 BMP 한 글자인 것만 (𠗣 같은 확장 한자는 2칸이라 글자쌍 배열이 어긋남)
const one = (c) => c.length === 1 && /[㐀-鿿]/.test(c);
const chars = parse(ST_CHARS).filter(([k, v]) => one(k) && one(v) && k !== v && /[一-鿿]/.test(k));
const charMap = new Map(chars);
const phrases = parse(ST_PHRASES).filter(([k]) => k.length >= 2 && hasIn(k, runs));

// 단어 최장일치 변환 (생성 단계에서 대만 단어표 필터링에 씀)
function convert(text, dict, maxLen) {
  let out = '';
  for (let i = 0; i < text.length;) {
    let hit = false;
    for (let L = Math.min(maxLen, text.length - i); L >= 2; L--) {
      const v = dict.get(text.substr(i, L));
      if (v !== undefined) { out += v; i += L; hit = true; break; }
    }
    if (!hit) { out += charMap.get(text[i]) || text[i]; i++; }
  }
  return out;
}
const phraseMap = new Map(phrases);
const maxP = Math.max(2, ...phrases.map(([k]) => k.length));
const hantRuns = new Set([...runs].map(r => convert(r, phraseMap, maxP)));

// 2·3단계: 번체 → 대만 단어·이체자 (쓰이는 것만) + 손 사전
// 우리 문구를 망가뜨리는 대만어 규칙은 뺀다 (信號→訊號 가 微信號 를 微訊號 로 바꿈)
// 文件(서류 분류)·項目(서비스 항목)·代碼(접수 코드)처럼 이 사이트 뜻과 다른 IT 용어 치환도 뺀다
const TW_BLOCK = new Set(['信號', '文件', '類型', '項目', '局部', '發佈', '代碼', '社區', '數字', '地址', '訪問', '保存', '腳本']);
const tw = parse(TW_PHRASES).concat(parse(TW_VARIANTS_PHRASES)).filter(([k]) => !TW_BLOCK.has(k) && hasIn(k, hantRuns));
// 손 사전 (같은 값은 '보호용' — 더 긴 단어가 먼저 맞아 짧은 규칙에 잘못 걸리지 않게. 예: 手機號碼 → 手機號碼碼 방지)
for (const [k, v] of Object.entries(MANUAL)) if (!tw.some(([x]) => x === k)) tw.push([k, v]);
const twVariants = parse(TW_VARIANTS).filter(([k, v]) => one(k) && one(v));

const pack = (pairs) => pairs.map(([k, v]) => k + ' ' + v).join('|');
const src = `// 자동 생성 — node tools/build-hant.mjs (OpenCC 사전 일부, Apache-2.0). 손으로 고치지 말 것
export const CHARS = ${JSON.stringify(chars.map(([k, v]) => k + v).join(''))};
export const PHRASES = ${JSON.stringify(pack(phrases))};
export const TW = ${JSON.stringify(pack(tw))};
export const TW_CHARS = ${JSON.stringify(twVariants.map(([k, v]) => k + v).join(''))};
`;
fs.writeFileSync(OUT, src);
console.log(`hant-dict.js: 글자 ${chars.length} · 단어 ${phrases.length} · 대만어 ${tw.length} · ${(src.length / 1024).toFixed(1)}KB`);
