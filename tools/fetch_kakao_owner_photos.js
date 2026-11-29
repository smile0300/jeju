// 카카오맵 장소 페이지에서 '매장주 제공'(MYSTORE) 사진 후보만 모은다.
// 손님(리뷰) 사진은 쓰지 않는다. 페이지가 스스로 불러오는 panel3 응답을 읽기만 한다.
// 사용: node tools/fetch_kakao_owner_photos.js <입력 json [{id,n,kid}]> <출력 json>
//   출력: { [kid]: { n, photos: [{url, title}], menus: [{url, name}] } }  (이어 받기 지원)
const fs = require('fs');
const puppeteer = require('puppeteer');

const [inFile, outFile] = process.argv.slice(2);
const list = JSON.parse(fs.readFileSync(inFile, 'utf8')).filter(e => e.kid);
const out = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    const browser = await puppeteer.launch({ headless: true });
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 900 });
    let done = 0;
    for (const e of list) {
        if (out[e.kid]) continue;
        try {
            const resP = page.waitForResponse(r => r.url().includes(`/places/panel3/${e.kid}`), { timeout: 15000 });
            await page.goto(`https://place.map.kakao.com/${e.kid}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
            const j = await (await resP).json();
            const photos = ((j.photos && j.photos.photos) || [])
                .filter(p => p.type === 'MYSTORE' && p.media_type === 'PHOTO')
                .map(p => ({ url: p.url, title: p.title }));
            const menus = (((j.menu || {}).menus || {}).items || [])
                .filter(m => /\/mystore\//.test(m.photo_url || ''))
                .map(m => ({ url: m.photo_url, name: m.name, rec: !!m.is_recommend }));
            out[e.kid] = { id: e.id, n: e.n, kname: (j.summary || {}).name || '', kaddr: (((j.summary || {}).address) || {}).disp || '', photos: photos.slice(0, 8), menus: menus.slice(0, 6) };
        } catch (err) {
            out[e.kid] = { id: e.id, n: e.n, error: String(err.message || err).slice(0, 120) };
        }
        if (++done % 10 === 0) { fs.writeFileSync(outFile, JSON.stringify(out)); console.log(done, '/', list.length); }
        await sleep(1500 + Math.random() * 1000);
    }
    fs.writeFileSync(outFile, JSON.stringify(out));
    const vals = Object.values(out);
    console.log('done', vals.length, 'withOwner', vals.filter(v => (v.photos || []).length || (v.menus || []).length).length, 'errors', vals.filter(v => v.error).length);
    await browser.close();
})();
