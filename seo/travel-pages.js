// ============================================================
// 여행 SEO 정적 페이지 (build-seo.js가 호출)
// - 코스: src/data/courses.js → /{lang}/course/ 허브 + 여러 날 코스(COMBOS) + 하루 코스(BLOCKS)
// - 축제: public/assets/curated_festivals.js → /{lang}/festival/ 허브 (진행 중·예정 행사, Event 구조화 데이터)
// SPA 화면과 같은 데이터를 쓰므로 코스를 고치면 다음 빌드에 정적 페이지도 같이 바뀐다.
// 새 블록·코스를 추가하면 아래 SLUGS에 영문 슬러그를 넣을 것 (없으면 jeju-{key}로 만들고 경고).
// 슬러그는 한 번 공개하면 바꾸지 말 것 (바꾸면 검색 순위가 초기화됨).
// ============================================================
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const COMBO_SLUGS = {
    '2d': 'jeju-2-day-itinerary-east-west',
    '2d-udo': 'jeju-2-day-itinerary-udo-gujwa',
    '2d-sw': 'jeju-2-day-itinerary-seogwipo-sunset',
    '2d-forest': 'jeju-2-day-itinerary-forest-aewol',
    '3d': 'jeju-3-day-itinerary-classic',
    '3d-mood': 'jeju-3-day-itinerary-slow-scenic',
    '3d-south': 'jeju-3-day-itinerary-south-coast',
    '4d': 'jeju-4-day-itinerary-around-the-island',
    '4d-udo': 'jeju-4-day-itinerary-udo-south-coast',
    '5d': 'jeju-5-day-itinerary',
    '6d': 'jeju-6-day-itinerary'
};
const BLOCK_SLUGS = {
    east: 'jeju-east-day-trip',
    west: 'jeju-west-day-trip',
    south: 'jeju-south-day-trip',
    north: 'jeju-city-coast-day-trip',
    mid: 'jeju-inland-forest-day-trip',
    rainy: 'jeju-rainy-day-itinerary',
    udo: 'udo-island-day-trip',
    sunset: 'jeju-southwest-sunset-route',
    jongdal: 'gujwa-jongdal-ri-day-trip',
    seogwipo: 'seogwipo-walking-day-trip',
    jocheon: 'jeju-forest-sunset-day-trip',
    aewol: 'aewol-hallim-coast-day-trip',
    jungmun: 'jungmun-day-trip',
    namwon: 'namwon-pyoseon-day-trip',
    spring: 'jeju-spring-canola-cherry-blossom-route',
    summer: 'jeju-summer-hydrangea-route',
    autumn: 'jeju-autumn-silver-grass-route',
    winter: 'jeju-winter-camellia-tangerine-route',
    slowcafe: 'jeju-slow-cafe-day',
    slowforest: 'jeju-slow-forest-day',
    eastrush: 'jeju-east-highlights-one-day',
    westphoto: 'jeju-west-photo-spots-one-day',
    freecity: 'jeju-city-free-seaside-walk',
    royalwest: 'jeju-premium-west-day-trip',
    royaleast: 'jeju-premium-seongsan-day-trip',
    shopping: 'jeju-city-shopping-duty-free-night-market',
    arrival: 'jeju-arrival-departure-half-day'
};

const T = {
    en: {
        courseHub: 'Jeju Itineraries & Day Trips',
        courseHubTitle: 'Jeju Itineraries: 2 to 6 Days and Day Trips by Area | Jeju Live',
        courseHubDesc: 'Ready-made Jeju routes from 2 to 6 days and one-day routes for each area, with stops in order, opening hours, Korean names for taxi drivers, and taxi times and fares between stops.',
        courseHubIntro: 'Every route lists its stops in order with opening hours, entry fees and a tip for each place. Travel times and taxi fares between stops are estimated from the official Jeju taxi tariff.',
        multiDay: 'Multi-day itineraries', dayTrips: 'Day trips by area', seasonal: 'Seasonal routes', themes: 'Themed days',
        region: { east: 'East', west: 'West', south: 'South (Seogwipo · Jungmun)', north: 'Jeju City (North)', mid: 'Inland forests', rainy: 'Rainy day' },
        type: { spot: 'Sight', cafe: 'Cafe', photo: 'Photo spot' },
        pace: p => p <= 2 ? 'Relaxed' : p === 3 ? 'Moderate' : 'Packed',
        who: { couple: 'couples', friends: 'friends', solo: 'solo travelers', parents: 'parents' },
        month: m => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1],
        hours: (a, b) => a === b ? `about ${a} hours` : `about ${a}–${b} hours`,
        krw: n => `₩${n.toLocaleString('en-US')}`,
        fare: n => `about ₩${n.toLocaleString('en-US')}`,
        stay: m => `Stay ${m} min`,
        walk: m => `Walk about ${m} min`,
        taxi: (a, b, f) => `Taxi ${a}–${b} min · about ₩${f.toLocaleString('en-US')}`,
        ferry: 'Ferry to Udo, about 15 min (boats about every 30 min)',
        island: (a, b) => `Island bus or e-bike, ${a}–${b} min`,
        colon: ': ',
        fromHotel: 'From Jeju City (Grand Hyatt Jeju)',
        backHotel: 'Back to Jeju City',
        driver: 'Show the driver',
        map: 'Map',
        routeMap: 'Open this route in Google Maps',
        sumStops: n => `${n} stops in order`,
        sumTime: s => `Whole day ${s}, including travel`,
        sumTaxi: s => `Taxi for the day: ${s} (from and back to Jeju City)`,
        sumTaxiTrip: s => `Taxi for the whole trip: ${s} (each day from and back to Jeju City)`,
        sumFees: s => `Entry fees: ${s} per adult`,
        sumFree: 'All stops free to enter',
        sumPace: (p, who) => `Pace: ${p}${who ? ` · good for ${who}` : ''}`,
        sumBest: ms => `Best in ${ms}`,
        sumDays: n => `${n} days, one area per day so you don't zigzag across the island`,
        dayLabel: n => `Day ${n}`,
        dayLine: (h, f) => `${h} · taxi ${f}`,
        dayMore: 'Opening hours, fees and tips for this day →',
        stopsTitle: 'Stops in order',
        estimates: 'Travel times are weekday daytime estimates from map coordinates; allow extra time in weekend traffic. Fares use the Jeju mid-size taxi tariff (from 1 July 2024) without the late-night surcharge. Opening hours were checked against Visit Jeju; check again before you go, especially in bad weather.',
        updated: 'Last updated',
        inThis: 'Day routes used in this itinerary',
        sameLength: 'Other itineraries',
        nearby: 'More day routes',
        partOf: 'Itineraries that include this day',
        ctaTitle: 'Plan it on Jeju Live',
        ctas: [['/course', 'Open the route planner (weather, meals, taxi)'], ['/trip', 'Check the weather for your dates'], ['/charter', 'Taxi fares & ride share']],
        h1Combo: (n, name) => `Jeju ${n}-Day Itinerary: ${name}`,
        titleCombo: (n, name) => `Jeju ${n}-Day Itinerary: ${name} — Day by Day with Taxi Times | Jeju Live`,
        descCombo: (n, days) => `A ${n}-day Jeju route: ${days}. Stops in order with opening hours, Korean names for taxi drivers, and taxi times and fares.`,
        h1Block: t => `${t} — Jeju One-Day Route`,
        titleBlock: t => `${t} | Jeju Day Trip with Hours & Taxi Fares | Jeju Live`,
        descBlock: (s, n) => `${s}. ${n} stops in order with opening hours, entry fees, Korean names for taxi drivers and taxi times between each stop.`,
        // 축제
        festHub: 'Jeju Festivals & Events',
        festHubTitle: m => `Jeju Festivals & Events: What's On in ${m} and Coming Up | Jeju Live`,
        festHubDesc: 'What is on in Jeju during your trip: festivals, night events, exhibitions and seasonal highlights, with dates. Updated from Visit Jeju, plus routes for canola, hydrangea, silver grass and camellia season.',
        festHubIntro: d => `Festivals, night events and exhibitions in Jeju with their dates, from Visit Jeju's official event list (updated ${d}). Tap an event for the official page with location and details.`,
        onNow: 'On now', upcoming: m => `Starting in ${m}`,
        monthYear: ym => new Date(ym + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
        period: (s, e) => s === e ? s : `${s} – ${e}`,
        seasonsTitle: 'Seasonal highlights and routes',
        seasonsLead: 'The flowers and scenery Jeju is known for each season, with a ready-made route for each.',
        festCtas: [['/festival', 'Search events by date'], ['/trip', 'See weather and events for your dates'], ['/course', 'Open the route planner']],
        noEvents: 'No events listed right now — check the live list below.',
        festSource: 'Visit Jeju — Festivals & Events (official)'
    },
    zh: {
        courseHub: '济州自由行路线',
        courseHubTitle: '济州岛自由行路线：2天1晚到6天5晚＋分区一日游｜Jeju Live',
        courseHubDesc: '济州岛2天到6天的推荐行程和各区域一日游路线，按顺序列出景点、营业时间、给司机看的韩文名，以及景点之间的打车时间和费用。',
        courseHubIntro: '每条路线都按顺序列出景点、营业时间、门票和小贴士。景点之间的时间和打车费按济州出租车官方计价估算。',
        multiDay: '多日行程', dayTrips: '分区一日游', seasonal: '季节限定路线', themes: '主题一日游',
        region: { east: '东线', west: '西线', south: '南线（西归浦 · 中文）', north: '济州市区（北线）', mid: '中部森林', rainy: '雨天' },
        type: { spot: '景点', cafe: '咖啡馆', photo: '拍照点' },
        pace: p => p <= 2 ? '轻松' : p === 3 ? '适中' : '紧凑',
        who: { couple: '情侣', friends: '朋友', solo: '一个人', parents: '带父母' },
        month: m => `${m}月`,
        hours: (a, b) => a === b ? `约${a}小时` : `约${a}~${b}小时`,
        krw: n => `${n.toLocaleString('en-US')}韩元`,
        fare: (n, cny) => `约${n.toLocaleString('en-US')}韩元（≈¥${cny}）`,
        stay: m => `建议停留${m}分钟`,
        walk: m => `步行约${m}分钟`,
        taxi: (a, b, f, cny) => `打车${a}~${b}分钟 · 约${f.toLocaleString('en-US')}韩元（≈¥${cny}）`,
        ferry: '坐船约15分钟到牛岛（约30分钟一班）',
        island: (a, b) => `环岛巴士或电动自行车 ${a}~${b}分钟`,
        colon: '：',
        fromHotel: '从济州市区（济州君悦酒店）出发',
        backHotel: '返回济州市区',
        driver: '给司机看',
        map: '地图',
        routeMap: '在 Google 地图中打开这条路线',
        sumStops: n => `按顺序 ${n} 个地点`,
        sumTime: s => `全天${s}（含交通）`,
        sumTaxi: s => `当天打车费：${s}（济州市区往返）`,
        sumTaxiTrip: s => `全程打车费：${s}（每天从济州市区往返）`,
        sumFees: s => `门票：成人每人${s}`,
        sumFree: '所有地点免费',
        sumPace: (p, who) => `节奏：${p}${who ? ` · 适合${who}` : ''}`,
        sumBest: ms => `最佳季节：${ms}`,
        sumDays: n => `${n}天，每天只玩一个区域，不用来回绕岛`,
        dayLabel: n => `第${n}天`,
        dayLine: (h, f) => `${h} · 打车${f}`,
        dayMore: '查看这天的营业时间、门票和小贴士 →',
        stopsTitle: '按顺序游玩',
        estimates: '交通时间按工作日白天、根据地图坐标估算，周末容易堵车请多留时间。打车费按济州中型出租车计价（2024年7月1日起）估算，不含深夜加价。营业时间已对照济州旅游官网（Visit Jeju）核实，出发前请再确认，恶劣天气时尤其注意。',
        updated: '最后更新',
        inThis: '这个行程包含的一日路线',
        sameLength: '其他行程',
        nearby: '更多一日游路线',
        partOf: '包含这一天的多日行程',
        ctaTitle: '用 Jeju Live 安排行程',
        ctas: [['/course', '打开路线规划（天气、用餐、打车）'], ['/trip', '查看旅行日期的天气'], ['/charter', '打车价格与拼车']],
        h1Combo: (days, name) => `济州岛${days}自由行：${name}`,
        titleCombo: (days, name) => `济州岛${days}自由行路线：${name}｜每天行程＋打车时间费用｜Jeju Live`,
        descCombo: (days, list) => `济州岛${days}行程：${list}。按顺序列出景点、营业时间、给司机看的韩文名和打车时间费用。`,
        h1Block: t => t.includes('一日游') ? `济州${t}` : `济州一日游｜${t}`,
        titleBlock: t => `${t.includes('一日游') ? `济州${t}` : `济州一日游｜${t}`}（营业时间、打车费）｜Jeju Live`,
        descBlock: (s, n) => `${s}。按顺序 ${n} 个地点，附营业时间、门票、给司机看的韩文名和每段打车时间。`,
        festHub: '济州节庆活动',
        festHubTitle: m => `济州岛节庆活动与展览：${m}正在举办和即将举办｜Jeju Live`,
        festHubDesc: '旅行期间济州有什么活动：节庆、夜间活动、展览和季节限定花期，附日期。数据来自济州旅游官网，另有油菜花、绣球花、芒草、山茶花季节路线。',
        festHubIntro: d => `济州正在举办和即将举办的节庆、夜间活动和展览，数据来自济州旅游官网活动列表（${d}更新）。点击活动可查看官方页面的地点和详情。`,
        onNow: '正在举办', upcoming: m => `${m}开始`,
        monthYear: ym => `${ym.slice(0, 4)}年${Number(ym.slice(5, 7))}月`,
        period: (s, e) => s === e ? s : `${s} ~ ${e}`,
        seasonsTitle: '济州四季看点与路线',
        seasonsLead: '济州每个季节最有代表性的花和风景，每个都配好了一日游路线。',
        festCtas: [['/festival', '按日期查询活动'], ['/trip', '查看旅行日期的天气和活动'], ['/course', '打开路线规划']],
        noEvents: '目前没有列出的活动，请查看下方实时列表。',
        festSource: '济州旅游官网 — 节庆活动（官方）'
    },
    // 번체(대만·홍콩): 간체를 글자만 바꾸지 않고 대만 표현으로 씀 — 計程車·景點·3天2夜·一日遊
    // 금액은 원화만 (위안 환산은 대만 여행자에게 의미 없음)
    'zh-tw': {
        courseHub: '濟州自由行行程',
        courseHubTitle: '濟州島自由行行程：2天1夜到6天5夜＋分區一日遊｜Jeju Live',
        courseHubDesc: '濟州島2天到6天的推薦行程和各區域一日遊路線，依順序列出景點、營業時間、給司機看的韓文名稱，以及景點之間的計程車時間和車資。',
        courseHubIntro: '每條路線都依順序列出景點、營業時間、門票和小提醒。景點之間的時間和車資依濟州計程車官方費率估算。',
        multiDay: '多日行程', dayTrips: '分區一日遊', seasonal: '季節限定路線', themes: '主題一日遊',
        region: { east: '東部', west: '西部', south: '南部（西歸浦 · 中文）', north: '濟州市區（北部）', mid: '中山間森林', rainy: '雨天' },
        type: { spot: '景點', cafe: '咖啡廳', photo: '拍照點' },
        pace: p => p <= 2 ? '輕鬆' : p === 3 ? '適中' : '緊湊',
        who: { couple: '情侶', friends: '朋友', solo: '一個人', parents: '帶爸媽' },
        month: m => `${m}月`,
        hours: (a, b) => a === b ? `約${a}小時` : `約${a}~${b}小時`,
        krw: n => `${n.toLocaleString('en-US')}韓元`,
        fare: n => `約${n.toLocaleString('en-US')}韓元`,
        stay: m => `建議停留${m}分鐘`,
        walk: m => `步行約${m}分鐘`,
        taxi: (a, b, f) => `計程車${a}~${b}分鐘 · 約${f.toLocaleString('en-US')}韓元`,
        ferry: '搭船約15分鐘到牛島（約30分鐘一班）',
        island: (a, b) => `環島巴士或電動腳踏車 ${a}~${b}分鐘`,
        colon: '：',
        fromHotel: '從濟州市區（濟州君悅酒店）出發',
        backHotel: '回到濟州市區',
        driver: '給司機看',
        map: '地圖',
        routeMap: '在 Google 地圖開啟這條路線',
        sumStops: n => `依順序 ${n} 個地點`,
        sumTime: s => `全天${s}（含交通）`,
        sumTaxi: s => `當天計程車資：${s}（濟州市區來回）`,
        sumTaxiTrip: s => `全程計程車資：${s}（每天從濟州市區來回）`,
        sumFees: s => `門票：成人每人${s}`,
        sumFree: '所有地點免門票',
        sumPace: (p, who) => `步調：${p}${who ? ` · 適合${who}` : ''}`,
        sumBest: ms => `最佳季節：${ms}`,
        sumDays: n => `${n}天，每天只玩一個區域，不用來回繞島`,
        dayLabel: n => `第${n}天`,
        dayLine: (h, f) => `${h} · 計程車${f}`,
        dayMore: '查看這天的營業時間、門票和小提醒 →',
        stopsTitle: '依順序遊玩',
        estimates: '交通時間依平日白天、以地圖座標估算，週末容易塞車請多留時間。車資依濟州中型計程車費率（2024年7月1日起）估算，不含深夜加成。營業時間已對照濟州觀光公社官網（Visit Jeju）確認，出發前請再查一次，天氣不好時尤其注意。',
        updated: '最後更新',
        inThis: '這個行程包含的一日路線',
        sameLength: '其他行程',
        nearby: '更多一日遊路線',
        partOf: '包含這一天的多日行程',
        ctaTitle: '用 Jeju Live 安排行程',
        ctas: [['/course', '開啟行程規劃（天氣、用餐、計程車）'], ['/trip', '查看旅行日期的天氣'], ['/charter', '計程車資與共乘']],
        h1Combo: (days, name) => `濟州島${days}自由行：${name}`,
        titleCombo: (days, name) => `濟州島${days}自由行行程：${name}｜每日行程＋計程車時間車資｜Jeju Live`,
        descCombo: (days, list) => `濟州島${days}行程：${list}。依順序列出景點、營業時間、給司機看的韓文名稱和計程車時間車資。`,
        h1Block: t => t.includes('一日遊') ? `濟州${t}` : `濟州一日遊｜${t}`,
        titleBlock: t => `${t.includes('一日遊') ? `濟州${t}` : `濟州一日遊｜${t}`}（營業時間、車資）｜Jeju Live`,
        descBlock: (s, n) => `${s}。依順序 ${n} 個地點，附營業時間、門票、給司機看的韓文名稱和每段計程車時間。`,
        festHub: '濟州節慶活動',
        festHubTitle: m => `濟州島節慶活動與展覽：${m}正在舉辦和即將登場｜Jeju Live`,
        festHubDesc: '旅行期間濟州有什麼活動：節慶、夜間活動、展覽和季節限定花季，附日期。資料來自濟州觀光官網，另有油菜花、繡球花、芒草、山茶花季節路線。',
        festHubIntro: d => `濟州正在舉辦和即將登場的節慶、夜間活動和展覽，資料來自濟州觀光官網活動列表（${d}更新）。點選活動可查看官方頁面（簡體中文）的地點和詳情。`,
        onNow: '正在舉辦', upcoming: m => `${m}登場`,
        monthYear: ym => `${ym.slice(0, 4)}年${Number(ym.slice(5, 7))}月`,
        period: (s, e) => s === e ? s : `${s} ~ ${e}`,
        seasonsTitle: '濟州四季看點與路線',
        seasonsLead: '濟州每個季節最具代表性的花和風景，每個都配好了一日遊路線。',
        festCtas: [['/festival', '依日期查詢活動'], ['/trip', '查看旅行日期的天氣和活動'], ['/course', '開啟行程規劃']],
        noEvents: '目前沒有列出的活動，請查看下方即時列表。',
        festSource: '濟州觀光官網 — 節慶活動（官方，簡體中文）'
    }
};

const EXTRA_CSS = `
.stops{list-style:none;padding:0!important;margin:0}
.stop{padding:14px 0;border-top:1px solid var(--sep);margin:0!important}
.stop:first-child{border-top:0;padding-top:0}
.stop h3{font-size:17px;line-height:1.4;margin:0 0 4px}
.stop p{margin:4px 0 0}
.tag{display:inline-block;font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--fill);color:var(--text-2);margin:0 6px 0 0;vertical-align:2px}
.sub{font-size:13px;color:var(--text-3)}
.sub a{color:var(--text-3)}
.info{font-size:14px;color:var(--text-2)}
.leg{font-size:13px;font-weight:600;color:var(--accent);margin:12px 0 0!important}
.leg-end{font-size:13px;color:var(--text-3);margin:0 0 12px!important}
.day h2 small{display:block;font-size:14px;font-weight:400;color:var(--text-3)}
.more{display:inline-block;margin-top:12px;font-weight:700;text-decoration:none}
.ev{padding:10px 0;border-top:1px solid var(--sep)}
.ev:first-of-type{border-top:0;padding-top:0}
.ev a{font-weight:700;text-decoration:none;color:var(--text)}
.ev span{display:block;font-size:13px;color:var(--text-3)}
h3.grp{font-size:15px;color:var(--text-2);margin:18px 0 6px}
h3.grp:first-of-type{margin-top:0}
`;

// 다른 가이드의 "More Jeju guides"에도 노출되는 허브 정보
const TRAVEL_HUBS = [
    { key: 'course', en: { hub: T.en.courseHub, hubDesc: T.en.courseHubDesc }, zh: { hub: T.zh.courseHub, hubDesc: T.zh.courseHubDesc }, 'zh-tw': { hub: T['zh-tw'].courseHub, hubDesc: T['zh-tw'].courseHubDesc } },
    { key: 'festival', en: { hub: T.en.festHub, hubDesc: T.en.festHubDesc }, zh: { hub: T.zh.festHub, hubDesc: T.zh.festHubDesc }, 'zh-tw': { hub: T['zh-tw'].festHub, hubDesc: T['zh-tw'].festHubDesc } }
];

// 간체 → 번체(대만 어휘). opencc-js(devDependency)가 없으면 null → 번체 페이지를 건너뜀
function loadTw() {
    let OpenCC;
    try { OpenCC = require('opencc-js'); } catch {
        console.warn('[travel-pages] opencc-js 없음 — 번체(zh-tw) 페이지 생략 (npm install 필요)');
        return null;
    }
    const conv = OpenCC.Converter({ from: 'cn', to: 'twp' });
    return s => TW_FIX.reduce((t, [a, b]) => t.replace(a, b), conv(s));
}
// OpenCC가 못 잡는 대만 표현 (변환 뒤에 적용)
const TW_FIX = [
    [/(\d+)天(\d+)晚/g, '$1天$2夜'],
    [/環島一週/g, '環島一周'],
    // 지명: 咸(성씨·지명)을 鹹(짠맛)으로, 里(마을)를 裡(안쪽)로 잘못 바꾸는 것 되돌림
    [/鹹德/g, '咸德'],
    [/(月汀|終達|加時|休愛)裡/g, '$1里'],
    [/巖/g, '岩'],
    [/手衝/g, '手沖'],
    [/溼地/g, '濕地'],
    [/喂胡蘿蔔/g, '餵胡蘿蔔'],
    // 대만 표현
    [/打車/g, '搭計程車'],
    [/公交/g, '公車'],
    [/坐(船|環島巴士|傳統木筏)/g, '搭$1'],
    [/酒店/g, '飯店'],
    [/掃貨/g, '購物'],
    [/特種兵/g, '一日衝刺'],
    [/拍照很出片/g, '拍起來很好看'],
    [/出片/g, '好拍'],
    [/咖啡館/g, '咖啡廳'],
    [/（約¥\d+）/g, ''] // 위안 환산은 대만 페이지에서 뺌
];

const slugOf = (map, key) => {
    if (map[key]) return map[key];
    console.warn(`[travel-pages] ${key}: 슬러그 없음 — jeju-${key} 사용 (travel-pages.js SLUGS에 추가할 것)`);
    return `jeju-${key}`;
};

async function buildTravelPages(ctx) {
    const { esc, layout, UI, SITE, DIST, ROOT, otherHubsHtml, gitDate } = ctx;
    const tw = loadTw();
    const LANGS = tw ? ['en', 'zh', 'zh-tw'] : ['en', 'zh'];
    const isZh = lang => lang !== 'en';
    const C = await import(pathToFileURL(path.join(ROOT, 'src/data/courses.js')).href);
    const X = await import(pathToFileURL(path.join(ROOT, 'src/data/taxi.js')).href);
    const { BLOCKS, COMBOS, COMPANION_FIT, FEES, STOP_POS } = C;

    const courseUrl = (lang, slug = '') => `${SITE}/${lang}/course/${slug}`;
    const courseDate = gitDate(['src/data/courses.js', 'src/data/taxi.js']);
    // 데이터(courses.js 등)에는 번체가 없으므로 간체를 변환해서 씀
    const pickL = (o, lang) => lang === 'zh-tw' ? tw(o.zh ?? o.en) : (o[lang] ?? o.en);
    const write = (rel, html) => {
        const file = path.join(DIST, rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, html);
    };
    const page = opts => layout({ ...opts, extraCss: EXTRA_CSS });
    const ctaHtml = (lang, title, ctas) => `<section class="card cta"><h2>${esc(title)}</h2>
${ctas.map(([href, label], i) => `<a class="btn btn-${Math.min(i + 1, 3)}" href="${href}" data-lang-link>${esc(label)}</a>`).join('\n')}</section>`;
    const crumbHub = (lang, label, href) => `<p class="crumb"><a href="/" data-lang-link>${esc(UI[lang].home)}</a> › <a href="${href}">${esc(label)}</a></p>`;
    const breadcrumbLd = (lang, hubName, hubHref, name, url) => ({
        '@type': 'BreadcrumbList',
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: UI[lang].home, item: SITE + '/' },
            { '@type': 'ListItem', position: 2, name: hubName, item: hubHref },
            ...(name ? [{ '@type': 'ListItem', position: 3, name, item: url }] : [])
        ]
    });

    // ── 이동 계산 (SPA course-view.js의 legInfo·hotelLegs와 같은 규칙) ──
    const posOf = s => STOP_POS[s.name.ko];
    const taxiLeg = (a, b) => {
        const km = X.roadKm(a, b);
        if (km < X.WALK_KM) { const m = Math.max(5, Math.round(km / X.WALK_KMH * 60 / 5) * 5); return { kind: 'walk', min: m, max: m, fare: 0 }; }
        return { kind: 'taxi', ...X.driveMin(km), fare: X.taxiFare(km) };
    };
    const legInfo = (block, i) => {
        const from = block.stops[i], to = block.stops[i + 1];
        const a = posOf(from), b = posOf(to);
        if (from.leg === 'ferry') return { kind: 'ferry', min: 30, max: 30, fare: 0 };
        if (!a || !b) return null;
        const leg = taxiLeg(a, b);
        if (block.transport === 'udo' && leg.kind === 'taxi') return { kind: 'island', min: leg.min, max: leg.max, fare: 0 };
        return leg;
    };
    const hotelLegs = block => {
        const first = posOf(block.stops[0]);
        const backFrom = block.transport === 'udo' ? first : posOf(block.stops[block.stops.length - 1]);
        if (!first || !backFrom) return null;
        return { out: taxiLeg(X.HOTEL_BASE, first), back: taxiLeg(backFrom, X.HOTEL_BASE) };
    };
    const legText = (leg, lang) => {
        const t = T[lang];
        if (!leg) return '';
        if (leg.kind === 'walk') return t.walk(leg.min);
        if (leg.kind === 'ferry') return t.ferry;
        if (leg.kind === 'island') return t.island(leg.min, leg.max);
        return t.taxi(leg.min, leg.max, leg.fare, X.krwToCny(leg.fare));
    };
    const fareText = (krw, lang) => T[lang].fare(krw, X.krwToCny(krw));
    const halfHours = m => Math.max(1, Math.round(m / 30) / 2);

    // 하루 블록 통계: 체류+이동 시간, 택시비, 입장료
    function dayStats(block) {
        let lo = 0, hi = 0, fare = 0;
        block.stops.forEach((s, i) => {
            lo += s.stayMin; hi += s.stayMin;
            const leg = i < block.stops.length - 1 ? legInfo(block, i) : null;
            if (leg) { lo += leg.min; hi += leg.max; fare += leg.fare; }
        });
        const h = hotelLegs(block);
        if (h) [h.out, h.back].forEach(l => { lo += l.min; hi += l.max; fare += l.fare; });
        if (block.transport === 'udo') { lo += 30; hi += 30; } // 돌아오는 배
        const fees = block.stops.reduce((n, s) => n + (FEES[s.name.ko] || 0), 0);
        return { lo, hi, fare, fees, hotel: h };
    }
    const hoursText = (st, lang) => T[lang].hours(halfHours(st.lo), halfHours(st.hi));

    const blockKeys = Object.keys(BLOCKS);
    const blockSlug = k => slugOf(BLOCK_SLUGS, k);
    const comboSlug = c => slugOf(COMBO_SLUGS, c.id);
    const blockLink = (k, lang, withSummary = true) => `<a href="/${lang}/course/${blockSlug(k)}"><b>${esc(pickL(BLOCKS[k].title, lang))}</b>${withSummary ? `<span>${esc(pickL(BLOCKS[k].summary, lang))}</span>` : ''}</a>`;
    const comboName = (c, lang) => isZh(lang)
        ? { days: pickL(c.title, lang).split('：')[0], name: pickL(c.title, lang).split('：').slice(1).join('：') }
        : { days: c.days.length, name: c.title.en.split(': ').slice(1).join(': ') };
    const comboH1 = (c, lang) => { const n = comboName(c, lang); return T[lang].h1Combo(n.days, n.name); };
    const comboLink = (c, lang) => `<a href="/${lang}/course/${comboSlug(c)}"><b>${esc(comboH1(c, lang))}</b><span>${esc(c.days.map(k => pickL(BLOCKS[k].title, lang).split(/[:：]/)[0]).join(' → '))}</span></a>`;
    const mapsDir = block => {
        const pts = block.stops.map(posOf).filter(Boolean).slice(0, 10).map(p => p.join(','));
        return pts.length > 1 ? `https://www.google.com/maps/dir/${pts.join('/')}` : null;
    };
    const bestMonths = (block, lang) => block.months ? block.months.map(T[lang].month).join(isZh(lang) ? '、' : ', ') : null;

    function summaryList(block, st, lang) {
        const t = T[lang];
        const who = (COMPANION_FIT[blockKeys.find(k => BLOCKS[k] === block)] || []).map(w => t.who[w]).join(isZh(lang) ? '、' : ', ');
        return [
            t.sumStops(block.stops.length),
            t.sumTime(hoursText(st, lang)),
            st.fare ? t.sumTaxi(fareText(st.fare, lang)) : null,
            st.fees ? t.sumFees(t.krw(st.fees)) : t.sumFree,
            block.pace ? t.sumPace(t.pace(block.pace), who) : null,
            block.months ? t.sumBest(bestMonths(block, lang)) : null
        ].filter(Boolean);
    }

    // 하루 코스 장소 목록. compact = 여러 날 코스 페이지용 (운영시간·팁 생략, 하루 페이지로 연결)
    function stopsHtml(block, lang, compact) {
        const t = T[lang];
        const h = hotelLegs(block);
        const items = block.stops.map((s, i) => {
            const pos = posOf(s);
            const leg = i < block.stops.length - 1 ? legInfo(block, i) : null;
            const name = pickL(s.name, lang);
            const sub = [`${esc(t.driver)}${t.colon}<span lang="ko">${esc(s.name.ko)}</span>`, pos ? `<a href="https://www.google.com/maps/search/?api=1&amp;query=${pos.join(',')}" rel="noopener" target="_blank">${esc(t.map)}</a>` : null].filter(Boolean).join(' · ');
            return `<li class="stop"><h3><span class="tag">${esc(t.type[s.type])}</span>${i + 1}. ${esc(name)}</h3>
<p class="sub">${esc(t.stay(s.stayMin))} · ${sub}</p>${compact ? '' : `${s.info ? `<p class="info">${esc(pickL(s.info, lang))}</p>` : ''}${s.tip ? `<p>${esc(pickL(s.tip, lang))}</p>` : ''}`}${leg ? `<p class="leg">↓ ${esc(legText(leg, lang))}</p>` : ''}</li>`;
        }).join('');
        const out = h ? `<p class="leg-end">${esc(t.fromHotel)}${t.colon}${esc(legText(h.out, lang))}</p>` : '';
        const back = h ? `<p class="leg-end" style="margin:12px 0 0!important">${esc(t.backHotel)}${t.colon}${esc(legText(h.back, lang))}</p>` : '';
        return `${out}<ol class="stops">${items}</ol>${back}`;
    }

    const tripLd = (name, desc, lang, url, blocks) => ({
        '@type': 'TouristTrip',
        name, description: desc, inLanguage: ctx.HREFLANG[lang], url,
        touristType: 'Leisure travelers',
        itinerary: {
            '@type': 'ItemList',
            itemListElement: blocks.flatMap(b => b.stops).map((s, i) => {
                const pos = posOf(s);
                return {
                    '@type': 'ListItem', position: i + 1,
                    item: { '@type': 'TouristAttraction', name: pickL(s.name, lang), alternateName: s.name.ko, ...(pos ? { geo: { '@type': 'GeoCoordinates', latitude: pos[0], longitude: pos[1] } } : {}) }
                };
            })
        },
        provider: { '@type': 'Organization', name: 'Jeju Live', url: SITE + '/' }
    });

    const notes = lang => `<section class="src">${esc(T[lang].estimates)}<ul><li><a href="https://www.visitjeju.net/" rel="nofollow noopener" target="_blank">Visit Jeju (visitjeju.net)</a></li><li><a href="https://www.jeju.go.kr/traffic/bus/taxifee.htm" rel="nofollow noopener" target="_blank">Jeju taxi fares (jeju.go.kr)</a></li></ul></section>`;
    const metaLine = lang => courseDate ? `<p class="meta">${esc(T[lang].updated)}: ${courseDate}</p>` : '';
    const alternatesOf = make => Object.fromEntries(LANGS.map(l => [l, make(l)]));

    // ── 하루 코스 페이지 ──
    function renderBlock(k, lang) {
        const t = T[lang], b = BLOCKS[k], slug = blockSlug(k);
        const canonical = courseUrl(lang, slug);
        const title = pickL(b.title, lang);
        const st = dayStats(b);
        const desc = t.descBlock(pickL(b.summary, lang).replace(/[。.]$/, ''), b.stops.length);
        const dir = mapsDir(b);
        const combos = COMBOS.filter(c => c.days.includes(k));
        const sameRegion = blockKeys.filter(x => x !== k && BLOCKS[x].region === b.region && !!BLOCKS[x].season === !!b.season).slice(0, 6);
        const body = `${crumbHub(lang, t.courseHub, `/${lang}/course/`)}
<h1>${esc(t.h1Block(title))}</h1>
${metaLine(lang)}
<section class="card summary"><p>${esc(pickL(b.summary, lang))}</p><ul>${summaryList(b, st, lang).map(s => `<li>${esc(s)}</li>`).join('')}</ul></section>
<section class="card"><h2>${esc(t.stopsTitle)}</h2>${stopsHtml(b, lang, false)}${dir ? `<a class="more" href="${dir}" rel="noopener" target="_blank">${esc(t.routeMap)}</a>` : ''}</section>
${ctaHtml(lang, t.ctaTitle, t.ctas)}
${combos.length ? `<section class="card list"><h2>${esc(t.partOf)}</h2>${combos.map(c => comboLink(c, lang)).join('')}</section>` : ''}
${sameRegion.length ? `<section class="card list"><h2>${esc(t.nearby)}</h2>${sameRegion.map(x => blockLink(x, lang)).join('')}</section>` : ''}
${otherHubsHtml({ key: 'course' }, lang)}
${notes(lang)}`;
        return page({
            lang, title: t.titleBlock(title), desc, canonical,
            alternates: alternatesOf(l => courseUrl(l, slug)),
            jsonLd: { '@context': 'https://schema.org', '@graph': [tripLd(t.h1Block(title), desc, lang, canonical, [b]), breadcrumbLd(lang, t.courseHub, courseUrl(lang), t.h1Block(title), canonical)] },
            body
        });
    }

    // ── 여러 날 코스 페이지 ──
    function renderCombo(c, lang) {
        const t = T[lang], slug = comboSlug(c);
        const canonical = courseUrl(lang, slug);
        const n = comboName(c, lang);
        const h1 = t.h1Combo(n.days, n.name);
        const dayTitles = c.days.map(k => pickL(BLOCKS[k].title, lang).split(/[:：]/)[0]);
        const desc = t.descCombo(n.days, dayTitles.join(isZh(lang) ? ' → ' : ', '));
        const stats = c.days.map(k => dayStats(BLOCKS[k]));
        const totalFare = stats.reduce((s, x) => s + x.fare, 0);
        const totalFees = stats.reduce((s, x) => s + x.fees, 0);
        const days = c.days.map((k, i) => {
            const b = BLOCKS[k];
            return `<section class="card day"><h2>${esc(t.dayLabel(i + 1))} · ${esc(pickL(b.title, lang))}<small>${esc(t.dayLine(hoursText(stats[i], lang), fareText(stats[i].fare, lang)))}</small></h2>
<p>${esc(pickL(b.summary, lang))}</p>${stopsHtml(b, lang, true)}<a class="more" href="/${lang}/course/${blockSlug(k)}">${esc(t.dayMore)}</a></section>`;
        });
        days.splice(Math.min(2, days.length), 0, ctaHtml(lang, t.ctaTitle, t.ctas));
        const others = COMBOS.filter(x => x !== c);
        const body = `${crumbHub(lang, t.courseHub, `/${lang}/course/`)}
<h1>${esc(h1)}</h1>
${metaLine(lang)}
<section class="card summary"><ul>
<li>${esc(t.sumDays(c.days.length))}</li>
${c.days.map((k, i) => `<li><b>${esc(t.dayLabel(i + 1))}</b> · ${esc(pickL(BLOCKS[k].title, lang))}</li>`).join('')}
<li>${esc(t.sumTaxiTrip(fareText(totalFare, lang)))}</li>
<li>${esc(totalFees ? t.sumFees(t.krw(totalFees)) : t.sumFree)}</li>
</ul></section>
${days.join('\n')}
<section class="card list"><h2>${esc(t.sameLength)}</h2>${others.map(x => comboLink(x, lang)).join('')}</section>
${otherHubsHtml({ key: 'course' }, lang)}
${notes(lang)}`;
        return page({
            lang, title: t.titleCombo(n.days, n.name), desc, canonical,
            alternates: alternatesOf(l => courseUrl(l, slug)),
            jsonLd: { '@context': 'https://schema.org', '@graph': [tripLd(h1, desc, lang, canonical, c.days.map(k => BLOCKS[k])), breadcrumbLd(lang, t.courseHub, courseUrl(lang), h1, canonical)] },
            body
        });
    }

    // ── 코스 허브 ──
    const isSeason = k => !!BLOCKS[k].season;
    const AREA_ORDER = ['east', 'west', 'south', 'north', 'mid'];
    const AREA_MAIN = ['east', 'west', 'south', 'north', 'mid', 'udo', 'sunset', 'jongdal', 'seogwipo', 'jocheon', 'aewol', 'jungmun', 'namwon', 'arrival'];
    function renderCourseHub(lang) {
        const t = T[lang];
        const canonical = courseUrl(lang);
        const areaGroups = AREA_ORDER.map(r => {
            const ks = AREA_MAIN.filter(k => BLOCKS[k] && BLOCKS[k].region === r);
            return ks.length ? `<h3 class="grp">${esc(t.region[r])}</h3>${ks.map(k => blockLink(k, lang)).join('')}` : '';
        }).join('');
        const themeKeys = blockKeys.filter(k => !isSeason(k) && !AREA_MAIN.includes(k));
        const seasonKeys = blockKeys.filter(isSeason);
        const body = `<p class="crumb"><a href="/" data-lang-link>${esc(UI[lang].home)}</a></p>
<h1>${esc(t.courseHub)}</h1>
<p class="meta">${esc(t.courseHubIntro)}</p>
<section class="card list"><h2>${esc(t.multiDay)}</h2>${COMBOS.map(c => comboLink(c, lang)).join('')}</section>
<section class="card list"><h2>${esc(t.dayTrips)}</h2>${areaGroups}</section>
${ctaHtml(lang, t.ctaTitle, t.ctas)}
<section class="card list"><h2>${esc(t.seasonal)}</h2>${seasonKeys.map(k => `<a href="/${lang}/course/${blockSlug(k)}"><b>${esc(pickL(BLOCKS[k].title, lang))}</b><span>${esc(t.sumBest(bestMonths(BLOCKS[k], lang)))} · ${esc(pickL(BLOCKS[k].summary, lang))}</span></a>`).join('')}</section>
<section class="card list"><h2>${esc(t.themes)}</h2>${themeKeys.map(k => blockLink(k, lang)).join('')}</section>
${otherHubsHtml({ key: 'course' }, lang)}`;
        const urls = [...COMBOS.map(c => courseUrl(lang, comboSlug(c))), ...blockKeys.map(k => courseUrl(lang, blockSlug(k)))];
        return page({
            lang, title: t.courseHubTitle, desc: t.courseHubDesc, canonical,
            alternates: alternatesOf(l => courseUrl(l)),
            jsonLd: {
                '@context': 'https://schema.org',
                '@graph': [
                    { '@type': 'CollectionPage', name: t.courseHubTitle, description: t.courseHubDesc, inLanguage: ctx.HREFLANG[lang], url: canonical },
                    { '@type': 'ItemList', itemListElement: urls.map((u, i) => ({ '@type': 'ListItem', position: i + 1, url: u })) },
                    breadcrumbLd(lang, t.courseHub, canonical)
                ]
            },
            body
        });
    }

    // ── 축제 허브 ──
    const festSrc = fs.readFileSync(path.join(ROOT, 'src/js/features/festival.js'), 'utf-8');
    const grab = (name, re) => {
        const m = festSrc.match(re);
        if (!m) throw new Error(`[travel-pages] festival.js에서 ${name}을 찾지 못함`);
        return new Function(`return ${m[1]}`)();
    };
    const TR_ZH = grab('FESTIVAL_TRANSLATIONS', /const FESTIVAL_TRANSLATIONS = (\{[\s\S]*?\n\});/);
    const TR_EN = grab('FESTIVAL_TRANSLATIONS_EN', /const FESTIVAL_TRANSLATIONS_EN = (\{[\s\S]*?\n\});/);
    const EXCLUDE = grab('FESTIVAL_EXCLUDE', /const FESTIVAL_EXCLUDE = (\/.+\/[a-z]*);/);
    const KOREAN_REQ = grab('FESTIVAL_KOREAN_REQ', /const FESTIVAL_KOREAN_REQ = (\/.+\/[a-z]*);/);
    const BOOST_IP = grab('FESTIVAL_BOOST_IP', /const FESTIVAL_BOOST_IP = (\/.+\/[a-z]*);/);

    const festFile = path.join(ROOT, 'public/assets/curated_festivals.js');
    const win = {};
    new Function('window', fs.readFileSync(festFile, 'utf-8'))(win);
    const FEST = win.FESTIVAL_DATA || { months: {} };
    const festUpdated = (FEST.updated_at || '').slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const horizon = new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10);
    const toIso = s => (s || '').trim().replace(/\./g, '-');
    const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;

    const seen = new Set();
    const events = Object.values(FEST.months).flat().map(it => {
        const [s, e] = (it.period || '').split('~').map(toIso);
        return { ...it, start: s, end: e || s };
    }).filter(it => {
        if (!it.title || seen.has(it.title)) return false;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(it.start) || !/^\d{4}-\d{2}-\d{2}$/.test(it.end)) return false;
        if (it.end < today || it.start > horizon) return false;
        if (EXCLUDE.test(it.title) || KOREAN_REQ.test(it.title)) return false;
        if (days(it.start, it.end) > 180 && !BOOST_IP.test(it.title)) return false; // 상설 전시는 제외
        seen.add(it.title);
        return true;
    }).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));

    const evTitle = (it, lang) => {
        if (lang === 'en') return TR_EN[it.title] || null;
        const zh = TR_ZH[it.title] || it.title_zh || null;
        return zh && lang === 'zh-tw' ? tw(zh) : zh;
    };
    // 원본 link에는 menuId=undefined 같은 찌꺼기가 붙어 있어 contentsid로 다시 만든다
    const evLink = (it, lang) => it.contentsid
        ? `https://www.visitjeju.net/${isZh(lang) ? 'cn' : 'en'}/festival/view?contentsid=${encodeURIComponent(it.contentsid)}`
        : (isZh(lang) ? it.link_zh : it.link) || it.link;

    function renderFestHub(lang) {
        const t = T[lang];
        const canonical = `${SITE}/${lang}/festival/`;
        const list = events.map(it => ({ it, name: evTitle(it, lang) })).filter(x => x.name);
        const fmt = d => d.replace(/-/g, '.');
        const evHtml = ({ it, name }) => `<div class="ev"><a href="${esc(evLink(it, lang))}" rel="noopener" target="_blank">${esc(name)}</a><span>${esc(t.period(fmt(it.start), fmt(it.end)))}</span></div>`;
        const now = list.filter(x => x.it.start <= today);
        const byMonth = {};
        list.filter(x => x.it.start > today).forEach(x => { (byMonth[x.it.start.slice(0, 7)] ||= []).push(x); });
        const groups = [
            now.length ? `<h3 class="grp">${esc(t.onNow)}</h3>${now.map(evHtml).join('')}` : '',
            ...Object.keys(byMonth).sort().map(ym => `<h3 class="grp">${esc(t.upcoming(t.monthYear(ym)))}</h3>${byMonth[ym].map(evHtml).join('')}`)
        ].join('');
        const range = t.monthYear(today.slice(0, 7)); // 빌드 시점의 달
        const seasons = ['spring', 'summer', 'autumn', 'winter'].filter(k => BLOCKS[k]).map(k => `<a href="/${lang}/course/${blockSlug(k)}"><b>${esc(t.sumBest(bestMonths(BLOCKS[k], lang)))} · ${esc(pickL(BLOCKS[k].title, lang))}</b><span>${esc(pickL(BLOCKS[k].summary, lang))}</span></a>`).join('');
        const body = `<p class="crumb"><a href="/" data-lang-link>${esc(UI[lang].home)}</a></p>
<h1>${esc(t.festHub)}</h1>
<p class="meta">${esc(t.festHubIntro(festUpdated))}</p>
<section class="card">${groups || `<p>${esc(t.noEvents)}</p>`}</section>
${ctaHtml(lang, t.ctaTitle, t.festCtas)}
<section class="card list"><h2>${esc(t.seasonsTitle)}</h2><p class="lead">${esc(t.seasonsLead)}</p>${seasons}</section>
${otherHubsHtml({ key: 'festival' }, lang)}
<section class="src"><ul><li><a href="https://www.visitjeju.net/${isZh(lang) ? 'cn' : 'en'}/festival/list" rel="nofollow noopener" target="_blank">${esc(t.festSource)}</a></li></ul></section>`;
        const eventLd = list.map(({ it, name }) => ({
            '@type': 'Event',
            name, startDate: it.start, endDate: it.end,
            eventStatus: 'https://schema.org/EventScheduled',
            eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
            url: evLink(it, lang),
            ...(it.thumbnail ? { image: it.thumbnail } : {}),
            location: { '@type': 'Place', name: it.address && it.address.trim() ? it.address.trim() : 'Jeju Island', address: { '@type': 'PostalAddress', addressRegion: 'Jeju-do', addressCountry: 'KR' } }
        }));
        return {
            html: page({
                lang, title: t.festHubTitle(range), desc: t.festHubDesc, canonical,
                alternates: alternatesOf(l => `${SITE}/${l}/festival/`),
                jsonLd: { '@context': 'https://schema.org', '@graph': [{ '@type': 'CollectionPage', name: t.festHubTitle(range), description: t.festHubDesc, inLanguage: ctx.HREFLANG[lang], url: canonical }, ...eventLd, breadcrumbLd(lang, t.festHub, canonical)] },
                body
            }),
            count: list.length
        };
    }

    // ── 쓰기 + 사이트맵 항목 ──
    const sitemap = [];
    const festDate = gitDate(['public/assets/curated_festivals.js']);
    LANGS.forEach(lang => {
        write(`${lang}/course/index.html`, renderCourseHub(lang));
        COMBOS.forEach(c => write(`${lang}/course/${comboSlug(c)}.html`, renderCombo(c, lang)));
        blockKeys.forEach(k => write(`${lang}/course/${blockSlug(k)}.html`, renderBlock(k, lang)));
        const fest = renderFestHub(lang);
        write(`${lang}/festival/index.html`, fest.html);
        console.log(`Generated /${lang}/course/ (${COMBOS.length} itineraries + ${blockKeys.length} day routes), /${lang}/festival/ (${fest.count} events)`);
    });
    sitemap.push({ langs: LANGS, make: l => courseUrl(l), lastmod: courseDate, freq: 'weekly', priority: '0.85' });
    COMBOS.forEach(c => sitemap.push({ langs: LANGS, make: l => courseUrl(l, comboSlug(c)), lastmod: courseDate, freq: 'monthly', priority: '0.8' }));
    blockKeys.forEach(k => sitemap.push({ langs: LANGS, make: l => courseUrl(l, blockSlug(k)), lastmod: courseDate, freq: 'monthly', priority: '0.75' }));
    sitemap.push({ langs: LANGS, make: l => `${SITE}/${l}/festival/`, lastmod: festDate, freq: 'weekly', priority: '0.85' });
    return sitemap;
}

module.exports = { TRAVEL_HUBS, buildTravelPages };
