// 여행 브리핑(/trip)의 "내 일정" 탭: 담은 곳 + 여행 날짜 + 날씨 → 날짜별 경로·시간·비용 (계산은 itinerary.js)
import { tr, pick, lang, escapeHtml } from './strings.js';
import { tp } from './plan-strings.js';
import { chipGroup, copyText, flashLabel } from './shared.js';
import { toYmd } from './forecast.js';
import { readWish, writeWish, removeWish, goPlan } from './wishlist.js';
import { buildItinerary, indoorAlternatives, clock, DEFAULT_SETTINGS, HOTELS } from './itinerary.js';
import { photoOf, FLIGHT_DEPART, DEPART_BEFORE } from './course-view.js';
import { trHours } from '../eats.js';
import { HIKES } from '../../../data/hikes.js';
import { FESTIVAL_POS } from '../../../data/festival-geo.js';
import { krwToCny } from '../../../data/taxi.js';
import { setProfile, itineraryFromProfile, takePendingPlan } from './trip-profile.js';

const SETTINGS_KEY = 'jeju_plan_settings_v1';   // 예전 설정 (읽기만). 이제 설정은 trip-profile.js 한 곳에 쓴다
const MOVES_KEY = 'jeju_plan_moves_v1';
const LAST_KEY = 'jeju_plan_last_v1';
const WX_WAIT = 7000;                      // 날씨를 이만큼 기다렸다가 안 오면 날씨 없이 그린다
const LOCALES = { zh: 'zh-CN', ko: 'ko-KR', en: 'en-US' };
const RAINY_POP = 50;

const KIND_ICON = {
    eat: 'ph-fork-knife', cafe: 'ph-coffee', oreum: 'ph-mountains', stop: 'ph-map-pin', fest: 'ph-confetti', hike: 'ph-person-simple-hike',
};

const store = {
    get(key, fb) { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fb; } catch (e) { return fb; } },
    set(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 무시 */ } },
};

let eatsPromise = null;
const loadEats = () => (eatsPromise ||= import('../../../data/eats.js').then(m => m.EATS).catch(() => []));

// 화면 상태 (탭을 다시 그려도 유지)
const view = { ctx: null, shared: null, open: {}, day: 0, ready: false };

// ── 공유 링크 ───────────────────────────────────────────────────────
const b64 = {
    enc: (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    dec: (s) => { try { return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; } },
};

function readShared() {
    const raw = new URLSearchParams(location.search).get('plan');
    const o = raw && b64.dec(raw);
    if (!o || !Array.isArray(o.w)) return null;
    const wish = o.w.map(id => { const i = id.indexOf(':'); return i > 0 ? { id, k: id.slice(0, i), key: id.slice(i + 1), name: { ko: id.slice(i + 1) } } : null; }).filter(Boolean);
    return { wish, settings: { ...DEFAULT_SETTINGS, ...(o.s || {}) }, moves: o.m || {}, dayHotels: o.h || {}, order: o.o || {}, excluded: Array.isArray(o.x) ? o.x : [], swaps: o.r && typeof o.r === 'object' ? o.r : {} };
}

function shareUrl(trip, { wish, settings, moves, dayHotels, order, excluded, swaps }) {
    const payload = { w: wish.map(x => x.id), s: settings, m: moves };
    if (dayHotels && Object.keys(dayHotels).length) payload.h = dayHotels;
    if (order && Object.keys(order).length) payload.o = order;
    if (excluded?.length) payload.x = excluded;
    if (swaps && Object.keys(swaps).length) payload.r = swaps;
    const p = b64.enc(payload);
    return `${location.origin}/trip?from=${trip.fromIso}&to=${trip.toIso}&plan=${p}`;
}

// ── 날씨 → 엔진 입력 ────────────────────────────────────────────────
function weatherFor(dates, forecast, history) {
    return dates.map(d => {
        const ymd = toYmd(d);
        const fc = forecast?.[ymd];
        if (fc && fc.min != null) return { known: true, rainy: (fc.pop || 0) >= RAINY_POP, pop: fc.pop || 0, wind: fc.wind || 0, icon: fc.icon };
        const h = history?.[ymd.slice(4)];
        if (h) return { known: false, rainy: h.rainYears * 2 >= h.years, rainYears: h.rainYears, years: h.years };
        return { known: false };
    });
}

// ── 그리기 조각 ──────────────────────────────────────────────────────
const won = (n) => (Math.round(n / 100) * 100).toLocaleString('en-US');

function kindOf(v) { return v.cafe ? 'cafe' : v.k; }

const round5 = (m) => Math.round(m / 5) * 5;
const about = (m) => clock(round5(m));
/** 이동 시간은 어림값이라 폭으로 보여 준다 */
const legRange = (m) => { const a = Math.max(5, Math.floor(m * 0.85 / 5) * 5); return [a, Math.max(a + 5, Math.ceil(m * 1.2 / 5) * 5)]; };

/** 두 곳 사이 길찾기 링크 — 영어는 구글, 나머지는 카카오 (from·to: { name, pos }) */
function routeUrl(from, to, mode) {
    if (!from?.pos || !to?.pos) return '';
    if (lang() === 'en') return `https://www.google.com/maps/dir/?api=1&origin=${from.pos.join(',')}&destination=${to.pos.join(',')}&travelmode=${mode === 'walk' ? 'walking' : 'transit'}`;
    const by = mode === 'walk' ? 'walk' : mode === 'taxi' ? 'car' : 'traffic';
    const pt = (x) => `${encodeURIComponent(x.name.replace(/,/g, ' '))},${x.pos[0]},${x.pos[1]}`;
    return `https://map.kakao.com/link/by/${by}/${pt(from)}/${pt(to)}`;
}

function legHtml(lg, from, to) {
    if (!lg) return '';
    const fare = lg.mode === 'taxi' ? Math.round(lg.fare / 2) : lg.fare;
    const [a, b] = legRange(lg.min);
    const txt = lg.mode === 'walk' ? tp('plan.leg.walk', { m: Math.max(1, Math.round(lg.min)) }) : tp(`plan.leg.range.${lg.mode === 'taxi' ? 'taxi' : 'bus'}`, { a, b, f: won(fare) });
    const url = routeUrl(from, to, lg.mode);
    return `<li class="ip-leg"><span>${escapeHtml(txt)}${lg.ferry ? ` · ${escapeHtml(tp('plan.leg.ferry'))}` : ''}</span>${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(tp('plan.route'))}</a>` : ''}</li>`;
}

const naverUrl = (ko) => `https://map.naver.com/p/search/${encodeURIComponent(ko)}`;
const kakaoUrl = (v) => `https://map.kakao.com/link/map/${encodeURIComponent(v.ko)},${v.pos[0]},${v.pos[1]}`;
const gmapUrl = (v) => `https://www.google.com/maps/search/?api=1&query=${v.pos[0]},${v.pos[1]}`;

function photoFor(v) {
    if (v.k === 'eat') return v.data?.img ? `/img/eats/${v.data.img}` : '';
    return photoOf(v.ko) || '';
}

function moveSelect(v, dayIdx, days) {
    const opts = days.map(d => `<option value="${d.i}"${d.i === dayIdx ? ' disabled' : ''}>${escapeHtml(tp('plan.day', { n: d.i + 1 }))}</option>`).join('');
    return `<select class="ip-move" data-ip-move="${escapeHtml(v.id)}" aria-label="${escapeHtml(tp('plan.move_to'))}">
        <option value="" selected>${escapeHtml(tp('plan.move_to'))}</option>${opts}<option value="auto">${escapeHtml(tp('plan.move_auto'))}</option><option value="remove">✕ ${escapeHtml(tp('plan.remove'))}</option></select>`;
}

function hoursHtml(v) {
    if (v.k === 'fest') return escapeHtml(tp('plan.fest_time'));
    if (v.k === 'eat') return escapeHtml(v.data?.h ? tp('plan.hours', { h: trHours(v.data.h).replace(/~/g, '–') }) : tp('plan.hours_unknown'));
    if (v.k === 'stop') return escapeHtml((v.info && pick(v.info)) || tp('plan.hours_unknown'));
    return '';
}

/** 사실로 말할 수 있는 이유만 */
function reasonsOf(e, w) {
    const v = e.v;
    const out = [];
    if (!v.suggested) out.push(tp('plan.why.saved'));
    if (w.rainy && v.indoor) out.push(tp('plan.why.indoor'));
    if (e.leg && e.leg.min <= 20) out.push(tp('plan.why.near', { m: Math.max(1, round5(e.leg.min) || Math.round(e.leg.min)) }));
    if (v.k === 'eat' && v.data?.rv && pick(v.data.rv)) out.push(pick(v.data.rv));
    else if (v.k === 'eat' && v.suggested) out.push(tp('plan.why.local'));
    if (v.tip && pick(v.tip)) out.push(pick(v.tip));
    return out;
}

const canSwap = (e, day) => day.w.rainy && e.v.indoor === false && (e.v.k === 'stop' || e.v.k === 'oreum');

function nodeHtml(e, day, days, locked, prev, isShared, swapped) {
    const v = e.v;
    const kind = kindOf(v);
    const name = pick(v.name) || v.ko;
    const tag = e.slot ? tp(`plan.${e.slot}`) : tp(`plan.kind.${kind}`);
    const photo = photoFor(v);
    const meta = [tag, v.stay >= 120 ? tp('plan.stay_h', { h: Math.round(v.stay / 30) / 2 }) : `${tp('plan.about')}${tp('plan.tt.min', { m: v.stay })}`];
    if (v.k === 'eat' && v.spend) meta.push(`₩${won(v.spend)}`);
    if (v.fee) meta.push(`₩${won(v.fee)}`);
    const hours = hoursHtml(v);
    const ko = lang() === 'ko';
    const map = ko ? (v.pos ? kakaoUrl(v) : '') : naverUrl(v.ko);
    const others = v.pos ? [...(ko ? [['naver', naverUrl(v.ko)]] : [['kakao', kakaoUrl(v)]]), ['gmap', gmapUrl(v)]] : [];
    const reasons = reasonsOf(e, day.w);
    const undo = !isShared && swapped.get(v.id);
    const edit = isShared ? '' : undo ? `<button type="button" class="ip-act" data-ip-unswap="${escapeHtml(undo)}">${escapeHtml(tp('plan.swap_undo'))}</button>`
        : v.suggested ? `<button type="button" class="ip-act" data-ip-exclude="${escapeHtml(v.swapFrom ? `stop:${v.swapFrom}` : v.id)}">${escapeHtml(tp('plan.remove'))}</button>`
        : moveSelect(v, day.i, days);
    const key = `n:${day.i}:${v.id}`;
    return `${legHtml(e.leg, prev, { name: v.ko, pos: v.pos })}
    <li class="ip-node${photo ? ' has-photo' : ''}">
        <span class="ip-time"><small>${escapeHtml(tp('plan.about'))}</small>${about(e.at)}</span>
        <div class="ip-body">
            <div class="ip-name">${escapeHtml(name)}${locked.has(v.id) ? ' <i class="ph-fill ph-push-pin ip-pin"></i>' : ''}</div>
            ${v.ko && v.ko !== name ? `<div class="ip-ko" lang="ko" translate="no">${escapeHtml(v.ko)}</div>` : ''}
            <div class="ip-sub">${escapeHtml(meta.join(' · '))}</div>
            ${hours ? `<div class="ip-hours">${hours}</div>` : ''}
        </div>
        ${photo ? `<img class="ip-photo" src="${escapeHtml(photo)}" alt="${escapeHtml(name)}" loading="lazy" width="72" height="72">` : ''}
        <div class="ip-row-acts">
            ${!isShared && canSwap(e, day) ? `<button type="button" class="ip-swap" data-ip-swap="${escapeHtml(v.id)}" data-ip-swap-day="${day.i}">${escapeHtml(tp('plan.swap'))}</button>` : ''}
            ${map ? `<a class="ip-text-link" href="${escapeHtml(map)}" target="_blank" rel="noopener">${escapeHtml(tp('plan.map'))}</a>` : ''}
            <details class="ip-why" data-ip-fold="${escapeHtml(key)}"${view.open[key] ? ' open' : ''}>
                <summary class="ip-text-link">${escapeHtml(tp(v.suggested ? 'plan.why' : 'plan.why_mine'))}<i class="ph-bold ph-caret-down"></i></summary>
                ${reasons.length ? `<ul>${reasons.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : ''}
                ${v.k === 'eat' && photo && v.data.imgBy ? `<p class="ip-credit">${escapeHtml(tp('plan.why.photo'))}: ${escapeHtml(v.data.imgBy)}</p>` : ''}
                <div class="ip-acts">
                    <button type="button" class="ip-act" data-copy="${escapeHtml(v.ko)}">${escapeHtml(tp('plan.copy'))}</button>
                    ${others.map(([k, u]) => `<a class="ip-act" href="${escapeHtml(u)}" target="_blank" rel="noopener">${escapeHtml(tp(`plan.${k}`))}</a>`).join('')}
                    ${edit}
                </div>
            </details>
        </div>
    </li>`;
}

function edgeNode(time, label, note = '') {
    return `<li class="ip-node ip-edge"><span class="ip-time">${about(time)}</span>
        <div class="ip-body"><div class="ip-name">${escapeHtml(label)}</div>${note ? `<div class="ip-hours">${escapeHtml(note)}</div>` : ''}</div></li>`;
}

/** 그날 날씨로 본 한 줄 판단 */
function judgeHtml(day) {
    if (!day.entries.length) return `<p class="ip-judge">${escapeHtml(tp(day.win.last ? 'plan.judge.none' : 'plan.judge.none_day'))}</p>`;
    const n = day.entries.filter(e => canSwap(e, day)).length;
    if (day.w.rainy) return `<p class="ip-judge wet">${escapeHtml(tp(`plan.judge.${day.w.known ? 'rain' : 'hrain'}_${n ? 'out' : 'in'}`, { p: day.w.pop, n }))}</p>`;
    if (day.w.known) return `<p class="ip-judge">${escapeHtml(tp('plan.judge.dry', { p: day.w.pop }))}</p>`;
    return '';
}

function wxBadge(w) {
    if (w.known) return `<span class="ip-wx${w.rainy ? ' wet' : ''}">${w.icon || ''} ${w.pop != null ? `<i class="ph-duotone ph-drop"></i>${w.pop}%` : ''}</span>`;
    if (w.years) return `<span class="ip-wx${w.rainy ? ' wet' : ''}"><i class="ph-duotone ph-clock-counter-clockwise"></i> ${escapeHtml(tr('trip.hist_rain_short', { r: w.rainYears, y: w.years }))}</span>`;
    return '';
}

function warnHtml(w) {
    const name = w.v ? (pick(w.v.name) || w.v.ko) : '';
    return `<li><i class="ph-duotone ${w.key === 'rain' ? 'ph-umbrella' : 'ph-warning'}"></i> ${escapeHtml(tp(`plan.warn.${w.key}`, { name }))}</li>`;
}

const pos = (name, p) => ({ name, pos: p });

function dayHtml(day, days, locked, fmt, dayHotels, isShared, swapped, settings) {
    const wd = new Intl.DateTimeFormat(LOCALES[lang()], { weekday: 'short' }).format(day.date);
    const startLabel = day.win.first ? tp('plan.airport_in') : tp('plan.hotel_out');
    const endLabel = day.win.last ? tp('plan.airport_out') : tp('plan.hotel_in');
    const empty = !day.entries.length;
    const showEnd = !empty || day.win.last;
    const curHotel = dayHotels[day.i] || '';
    const hotelSel = !isShared && days.length > 1 && !day.win.last ? `
        <select class="ip-day-hotel" data-ip-hotel="${day.i}" aria-label="${escapeHtml(tp('plan.day_hotel'))}">
            <option value=""${!curHotel ? ' selected' : ''}>${escapeHtml(tp('plan.day_hotel_default'))}</option>
            ${Object.keys(HOTELS).map(k => `<option value="${k}"${curHotel === k ? ' selected' : ''}>${escapeHtml(tp(`plan.hotel.${k}`))}</option>`).join('')}
        </select>` : '';
    const cny = lang() === 'ko' ? '' : ` (≈¥${krwToCny(day.cost.total)})`;
    const startP = pos(day.win.first ? '제주국제공항' : '숙소', day.win.from);
    const endP = pos(day.win.last ? '제주국제공항' : '숙소', day.win.to);
    let prev = startP;
    const rows = day.entries.map(e => {
        const h = nodeHtml(e, day, days, locked, prev, isShared, swapped);
        if (e.v.pos) prev = pos(e.v.ko, e.v.pos);
        return h;
    }).join('');
    const dep = FLIGHT_DEPART[settings.depart] ?? FLIGHT_DEPART.pm;
    const latest = day.win.last ? tp('plan.airport_latest', { t: clock(dep - DEPART_BEFORE), f: clock(dep) }) : '';
    const warns = day.warns.filter(w => w.key !== 'rain' && w.key !== 'rain_out');   // 비는 위 한 줄에서 말한다
    return `<section class="ip-day${day.i === view.day ? '' : ' is-off'}" data-ip-day="${day.i}" role="tabpanel">
        <header class="ip-day-head">
            <div><b>${escapeHtml(tp('plan.day', { n: day.i + 1 }))}</b> <span class="ip-date">${escapeHtml(fmt.format(day.date))} ${escapeHtml(wd)}</span></div>
            ${wxBadge(day.w)}
        </header>
        ${judgeHtml(day)}
        <div class="ip-day-meta">
            ${day.hikeDay ? `<span class="ip-chip">${escapeHtml(tp('plan.hike_day'))}</span>` : ''}
            ${hotelSel}
            <span class="ip-cost">${escapeHtml(tp('plan.cost.day', { n: won(day.cost.total) }))}${escapeHtml(cny)}</span>
        </div>
        ${warns.length ? `<ul class="ip-warns">${warns.map(warnHtml).join('')}</ul>` : ''}
        <ol class="ip-tl">
            ${edgeNode(day.startAt, startLabel)}
            ${rows}
            ${showEnd ? legHtml(day.back, prev, endP) : ''}
            ${showEnd ? edgeNode(day.end, endLabel, latest) : ''}
        </ol>
    </section>`;
}

function dayTabsHtml(days, fmt) {
    if (days.length < 2) return '';
    return `<div class="ip-day-tabs" role="tablist" aria-label="${escapeHtml(tp('plan.day_tab'))}">${days.map(d =>
        `<button type="button" role="tab" class="ip-day-tab${d.i === view.day ? ' active' : ''}" data-ip-daytab="${d.i}" aria-selected="${d.i === view.day}"><b>${escapeHtml(tp('plan.day', { n: d.i + 1 }))}</b><small>${escapeHtml(fmt.format(d.date))}</small></button>`).join('')}</div>`;
}

function wishHtml(wish) {
    const chips = wish.map(w => `<span class="ip-wchip"><i class="ph-duotone ${KIND_ICON[w.k] || 'ph-map-pin'}"></i> ${escapeHtml(typeof w.name === 'string' ? w.name : (pick(w.name) || w.key))}
        <button type="button" data-ip-unwish="${escapeHtml(w.id)}" aria-label="${escapeHtml(tp('plan.remove'))}"><i class="ph-bold ph-x"></i></button></span>`).join('');
    const has = new Set(wish.map(w => w.id));
    const hikes = HIKES.map(h => `<button type="button" class="pl-chip${has.has(`hike:${h.id}`) ? ' active' : ''}" data-ip-hike="${h.id}">${escapeHtml(pick(h.name))}</button>`).join('');
    const go = ['eats', 'oreum', 'course', 'festival'].map(s => `<button type="button" class="ip-go" data-ip-go="${s}">${escapeHtml(tp(`plan.go.${s}`))} <i class="ph-bold ph-caret-right"></i></button>`).join('');
    // 담은 곳이 있으면 접어 두고 일정을 먼저 보여 준다 (펼친 상태는 다시 그려도 유지)
    const open = view.open.wish ?? false;
    return `<details class="pl-card ip-wish ip-fold" data-ip-fold="wish"${open ? ' open' : ''}>
        <summary class="ip-sum"><b>${escapeHtml(tp('plan.wish_title', { n: wish.length }))}</b><i class="ph-bold ph-caret-down"></i></summary>
        ${wish.length ? `<div class="ip-wchips">${chips}</div>` : `<p class="pl-muted">${escapeHtml(tp('plan.empty'))}</p>`}
        <div class="ip-gos">${go}</div>
        <div class="ip-label"><i class="ph-duotone ph-mountains"></i> ${escapeHtml(tp('plan.add_hike'))}</div>
        <div class="pl-chips ip-hikes">${hikes}</div>
    </details>`;
}

function settingsHtml(s) {
    const g = (name, values, labelKey) => `<div class="ip-set"><span class="ip-label">${escapeHtml(tp(`plan.set.${name}`))}</span>
        ${chipGroup(`ip-${name}`, values.map(v => ({ value: String(v), label: tp(`${labelKey}.${v}`) })), { selected: [String(s[name])] })}</div>`;
    const brief = [tp(`plan.hotel.${s.hotel}`), `${tp('plan.set.arrive')} ${tp(`plan.time.${s.arrive}`)}`,
        `${tp('plan.set.depart')} ${tp(`plan.time.${s.depart}`)}`, tp(`plan.pace.${s.pace}`), tp(`plan.move.${s.move}`)].join(' · ');
    return `<details class="pl-card ip-settings ip-fold" data-ip-fold="set"${view.open.set ? ' open' : ''}>
        <summary class="ip-sum"><span><i class="ph-duotone ph-sliders-horizontal"></i> ${escapeHtml(brief)}</span><i class="ph-bold ph-caret-down"></i></summary>
        ${g('hotel', ['jeju', 'hamdeok', 'aewol', 'jungmun', 'seogwipo', 'east'], 'plan.hotel')}
        ${g('arrive', ['am', 'pm', 'eve'], 'plan.time')}
        ${g('depart', ['am', 'pm', 'eve'], 'plan.time')}
        ${g('pace', [1, 3, 5], 'plan.pace')}
        ${g('move', ['bus', 'taxi'], 'plan.move')}
    </details>`;
}

function totalHtml(t) {
    const row = (label, n) => `<div class="ip-trow"><span>${escapeHtml(label)}</span><b>₩${won(n)}</b></div>`;
    const k = (n) => (Math.round(n / 1000) * 1000).toLocaleString('en-US');
    const cny = lang() === 'ko' ? '' : ` (≈¥${krwToCny(t.total * 0.85)}–${krwToCny(t.total * 1.2)})`;
    return `<div class="ip-total">
        <b class="ip-total-n">${escapeHtml(tp('plan.cost.range', { a: k(t.total * 0.85), b: k(t.total * 1.2) }))}<small>${escapeHtml(cny)}</small></b>
        <p>${escapeHtml(tp('plan.cost.in'))}<br>${escapeHtml(tp('plan.cost.out'))}</p>
        <details class="ip-fold" data-ip-fold="cost"${view.open.cost ? ' open' : ''}>
            <summary class="ip-text-link">${escapeHtml(tp('plan.cost.detail'))}<i class="ph-bold ph-caret-down"></i></summary>
            ${row(tp('plan.cost.fee'), t.fee)}${row(tp('plan.cost.cafe'), t.cafe)}${row(tp('plan.cost.meal'), t.meal)}${row(tp('plan.cost.move'), t.move + t.ferry)}
            <p>${escapeHtml(tp('plan.cost.note'))}</p>
        </details>
    </div>`;
}

// ── 메인 ────────────────────────────────────────────────────────────
/**
 * box: 그릴 요소, trip: { from, to, fromIso, toIso }, wxData: { forecast, history } (없으면 과거·예보 없이)
 */
export async function renderPlanPanel(box, trip, wxData = {}) {
    if (!box) return;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (trip.to < today) {   // 지난 여행에는 추천하지 않는다
        view.ready = false;
        box.innerHTML = `<p class="ip-banner">${escapeHtml(tp('plan.past'))}</p>`;
        return;
    }
    // 다른 여행 날짜로 바뀌면 '방안대로 배치했어요' 알림은 지운다
    if (view.trip && `${view.trip.fromIso}~${view.trip.toIso}` !== `${trip.fromIso}~${trip.toIso}`) view.applied = null;
    box.dataset.ipTrip = `${trip.fromIso}~${trip.toIso}`;
    if (!box.dataset.ipBound) bindPanel(box);
    view.box = box;
    view.trip = trip;
    const newTrip = view.tripKey !== tripKey();
    if (newTrip) { view.tripKey = tripKey(); view.wx = null; view.day = 0; view.ready = false; view.late = false; view.open = {}; }
    view.wxReady = !!(wxData.forecast || wxData.history);
    if (view.wxReady) {
        view.wx = wxData;
        view.wxAt = Object.keys(wxData.forecast || {}).length ? new Date() : null;
    }
    view.shared = readShared();
    if (!view.ready) box.innerHTML = `<p class="pl-muted"><i class="ph-duotone ph-circle-notch spin"></i> ${escapeHtml(tp('plan.loading'))}</p>`;
    if (!view.ctx) view.ctx = { eats: await loadEats(), festivals: Object.values(window.FESTIVAL_DATA?.months || {}).flat(), festPos: FESTIVAL_POS };
    clearTimeout(view.timer);
    if (view.wx) {
        view.ready = true;
        draw(box);
        return;
    }
    // 날씨 없이 먼저 그렸다가 바꾸면 믿을 수 없으니 기다린다. 너무 늦으면 날씨 없이 그리고, 나중에 오면 바뀌었다고 알린다
    view.timer = setTimeout(() => {
        if (view.ready || !box.isConnected) return;
        view.ready = true; view.late = true;
        draw(box);
    }, WX_WAIT);
}

function tripKey() { return `${view.trip.fromIso}~${view.trip.toIso}`; }

function readMoves() {
    const m = store.get(MOVES_KEY, {});
    return m.trip === tripKey() ? (m.moves || {}) : {};
}
function readExcluded() {
    const m = store.get(MOVES_KEY, {});
    return m.trip === tripKey() ? (m.ex || []) : [];
}
function readDayHotels() {
    const m = store.get(MOVES_KEY, {});
    return m.trip === tripKey() ? (m.dh || {}) : {};
}
// 코스 방안 순서 { id: [dayIdx, rank] } — 다른 날로 옮기면 그 날에선 쓰이지 않는다
function readOrder() {
    const m = store.get(MOVES_KEY, {});
    return m.trip === tripKey() ? (m.ord || {}) : {};
}
// 실내로 바꾼 곳 { 원래 id: [바꾼 장소 ko, dayIdx] }
function readSwaps() {
    const m = store.get(MOVES_KEY, {});
    return m.trip === tripKey() ? (m.sw || {}) : {};
}
function writeMoves(moves, ex, dh = readDayHotels(), ord = readOrder(), sw = readSwaps()) { store.set(MOVES_KEY, { trip: tripKey(), moves, ex, dh, ord, sw }); }

function draw(box) {
    const { from, to } = view.trip;
    const dates = [];
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) dates.push(new Date(d));
    const shared = view.shared;
    if (!shared) applyPendingPlan(dates.length);
    const wish = shared ? shared.wish : readWish();
    // 설정: 기본값 ← 예전 저장값 ← 추천 코스 질문과 같이 쓰는 설정(trip-profile)
    const settings = shared ? shared.settings : { ...DEFAULT_SETTINGS, ...store.get(SETTINGS_KEY, {}), ...itineraryFromProfile() };
    const moves = shared ? shared.moves : readMoves();
    const excluded = shared ? (shared.excluded || []) : readExcluded();
    const swaps = shared ? (shared.swaps || {}) : readSwaps();
    const dayHotels = shared ? (shared.dayHotels || {}) : readDayHotels();
    const order = shared ? (shared.order || {}) : readOrder();
    const wx = weatherFor(dates, view.wx?.forecast, view.wx?.history);

    // 담은 곳을 실내로 바꿨으면 목록은 그대로 두고 일정 계산에만 바꿔 넣는다
    const wishIds = new Set(wish.map(w => w.id));
    const useMoves = { ...moves };
    const useWish = wish.map(w => {
        const sw = swaps[w.id];
        if (!sw) return w;
        useMoves[`stop:${sw[0]}`] = sw[1];
        return { id: `stop:${sw[0]}`, k: 'stop', key: sw[0], name: { ko: sw[0] } };
    });
    const engineSwaps = {};
    Object.entries(swaps).forEach(([id, sw]) => { if (!wishIds.has(id) && id.startsWith('stop:')) engineSwaps[id.slice(5)] = sw[0]; });
    const swapped = new Map(Object.entries(swaps).map(([id, sw]) => [`stop:${sw[0]}`, id]));

    const plan = buildItinerary({ dates, wx, wish: useWish, ctx: view.ctx, settings, moves: useMoves, excluded, dayHotels, order, swaps: engineSwaps });
    view.day = Math.min(view.day, plan.days.length - 1);
    // 이름 없는 공유 항목은 계산된 이름으로
    const nameOf = new Map();
    plan.days.forEach(d => d.entries.forEach(e => nameOf.set(e.v.id, e.v.name)));
    plan.unplaced.forEach(u => nameOf.set(u.v.id, u.v.name));
    const wishShown = wish.map(w => (nameOf.has(w.id) ? { ...w, name: nameOf.get(w.id) } : w));

    // 날씨 때문에 바뀐 배치 알림 (같은 여행·같은 목록인데 배치가 달라졌을 때)
    let replanned = '';
    if (!shared && view.wxReady) {
        const last = store.get(LAST_KEY, null);
        const wxSig = wx.map(w => (w.known ? (w.rainy ? 'R' : 'S') : '?')).join('');
        const listSig = wish.map(w => w.id).sort().join('|') + JSON.stringify(settings) + JSON.stringify(moves) + JSON.stringify(swaps);
        if (last && last.trip === tripKey() && last.list === listSig && last.wx !== wxSig) {
            const moved = Object.entries(plan.assign).filter(([id, i]) => last.assign?.[id] != null && last.assign[id] !== i)
                .map(([id, i]) => `${pick(nameOf.get(id) || { ko: id })} → ${tp('plan.day', { n: i + 1 })}`);
            if (moved.length) replanned = tp('plan.replanned', { list: moved.join(', ') });
        }
        store.set(LAST_KEY, { trip: tripKey(), list: listSig, wx: wxSig, assign: plan.assign });
    }

    const fmt = new Intl.DateTimeFormat(LOCALES[lang()], { month: 'numeric', day: 'numeric' });
    const locked = new Set(Object.keys(moves));
    const wxLate = view.late && view.wx;
    const histNote = wx.some(w => !w.known) ? `<p class="pl-muted ip-note"><i class="ph-duotone ph-info"></i> ${escapeHtml(tp('plan.warn.hist'))}</p>` : '';
    const unplaced = plan.unplaced.length ? `<div class="pl-card ip-unplaced"><b>${escapeHtml(tp('plan.unplaced'))}</b><ul>${plan.unplaced.map(u =>
        `<li><span>${escapeHtml(pick(u.v.name) || u.v.ko)}</span><small>${escapeHtml(tp(`plan.reason.${u.reason}`))}</small>
            ${shared ? '' : `<button type="button" class="ip-act" data-ip-unwish="${escapeHtml(u.v.id)}" aria-label="${escapeHtml(tp('plan.remove'))}"><i class="ph-bold ph-x"></i></button>`}</li>`).join('')}</ul></div>` : '';

    const wxTime = view.wxAt ? tp('plan.wx_at', { t: clock(view.wxAt.getHours() * 60 + view.wxAt.getMinutes()) }) : tp('plan.est_note');
    box.innerHTML = `
        ${shared ? `<div class="ip-banner"><span>${escapeHtml(tp('plan.shared'))}</span><button type="button" class="pl-btn-ghost" data-ip-save-shared>${escapeHtml(tp('plan.save_shared'))}</button></div>` : ''}
        ${!shared && view.applied ? `<div class="ip-banner">${escapeHtml(tp(view.applied.plan === view.applied.trip ? 'plan.applied' : 'plan.applied_diff', { a: view.applied.plan, b: view.applied.trip }))}</div>` : ''}
        ${replanned || wxLate ? `<div class="ip-banner ip-banner-wx">${escapeHtml(replanned || tp('plan.wx_late'))}</div>` : ''}
        ${shared ? '' : settingsHtml(settings)}
        ${shared ? '' : wishHtml(wishShown)}
        ${histNote}
        ${dayTabsHtml(plan.days, fmt)}
        <div id="ip-export-area" class="ip-export-area">
            ${plan.days.map(d => dayHtml(d, plan.days, locked, fmt, dayHotels, !!shared, swapped, settings)).join('')}
            ${totalHtml(plan.total)}
            <p class="ip-note ip-foot">${escapeHtml(wxTime)}<br>${escapeHtml(tp('plan.photo_note'))}</p>
            <div class="ip-export-wm">jeju-live.com · ${escapeHtml(view.trip.fromIso)} ~ ${escapeHtml(view.trip.toIso)}</div>
        </div>
        ${unplaced}
        ${!shared && (locked.size || excluded.length || swapped.size || Object.keys(dayHotels).length) ? `<button type="button" class="pl-btn-ghost ip-reset" data-ip-reset>${escapeHtml(tp('plan.reset_moves'))}</button>` : ''}
        <div class="ip-actions">
            <button type="button" class="ip-cta" data-ip-save-img>${escapeHtml(tp('plan.save_img'))}</button>
            <button type="button" class="pl-btn-ghost" data-ip-share>${escapeHtml(tp('plan.share'))}</button>
        </div>`;
    view.plan = plan;
    view.last = { wish, settings, moves, dayHotels, order, excluded, swaps, names: nameOf };
}

/** 비 오는 날 실외 장소 → 실내 후보 고르기 (아래에서 올라오는 창) */
function openSwapSheet(dayIdx, id, redraw) {
    const day = view.plan?.days[dayIdx];
    const idx = day ? day.entries.findIndex(e => e.v.id === id) : -1;
    if (idx < 0) return;
    const cur = day.entries[idx].v;
    const used = new Set([...view.plan.days.flatMap(d => d.entries.map(e => e.v.ko)), ...readWish().map(w => w.key), ...readExcluded().map(x => x.replace(/^stop:/, ''))]);
    const alts = indoorAlternatives(day, idx, used, view.last.settings.move === 'taxi' ? 'taxi' : 'bus', 3);
    const diff = (n) => { const m = Math.abs(round5(n)); return m < 5 ? tp('plan.swap_same') : tp(n > 0 ? 'plan.swap_more' : 'plan.swap_less', { m }); };
    const el = document.createElement('div');
    el.className = 'ip-sheet';
    el.innerHTML = `<div class="ip-sheet-panel" role="dialog" aria-modal="true" aria-label="${escapeHtml(tp('plan.swap_title'))}">
        <h3>${escapeHtml(tp('plan.swap_title'))}</h3>
        <p>${escapeHtml(tp('plan.swap_for', { name: pick(cur.name) || cur.ko }))} · ${escapeHtml(tp('plan.swap_note'))}</p>
        ${alts.length ? alts.map(({ v, extra }) => { const ph = photoFor(v); return `<button type="button" class="ip-alt" data-alt="${escapeHtml(v.ko)}">
            ${ph ? `<img src="${escapeHtml(ph)}" alt="" width="56" height="56">` : '<span class="ip-alt-nophoto"></span>'}
            <span><b>${escapeHtml(pick(v.name) || v.ko)}</b><small>${escapeHtml(tp(`plan.kind.${kindOf(v)}`))} · ${escapeHtml(diff(extra))}</small></span></button>`; }).join('') : `<p>${escapeHtml(tp('plan.swap_none'))}</p>`}
        <button type="button" class="pl-btn-ghost" data-close>${escapeHtml(tp('plan.close'))}</button></div>`;
    const close = () => { el.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('popstate', close); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    el.addEventListener('click', (e) => {
        const alt = e.target.closest('[data-alt]');
        if (alt) {
            const sw = readSwaps();
            sw[id] = [alt.dataset.alt, dayIdx];
            writeMoves(readMoves(), readExcluded(), readDayHotels(), readOrder(), sw);
            close(); redraw();
        } else if (e.target === el || e.target.closest('[data-close]')) close();
    });
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', close);
    document.body.appendChild(el);
    el.querySelector('button')?.focus();
}

/**
 * 코스 페이지·추천 코스 탭의 '이 방안으로 일정 만들기'로 넘어온 날짜별 장소를 이 여행 날짜에 고정한다.
 * 방안이 여행보다 길면 남는 날 장소는 마지막 날로 (내 일정 화면에서 다시 옮길 수 있다)
 */
function applyPendingPlan(n) {
    const p = takePendingPlan();
    if (!p || !n) return;
    const moves = readMoves();
    const ord = {};
    const ids = new Set();
    p.days.forEach((list, i) => (list || []).forEach((id, j) => {
        const d = Math.min(i, n - 1);
        moves[id] = d; ord[id] = [d, i * 100 + j]; ids.add(id);
    }));
    writeMoves(moves, readExcluded().filter(id => !ids.has(id)), readDayHotels(), ord);
    view.applied = { plan: p.days.length, trip: n };
}

function bindPanel(box) {
    box.dataset.ipBound = '1';
    const redraw = () => draw(box);
    box.addEventListener('click', async (e) => {
        const t = e.target;
        const chip = t.closest('[data-chip-group^="ip-"] .pl-chip');
        if (chip) {
            const name = chip.closest('[data-chip-group]').dataset.chipGroup.slice(3);
            // 고른 항목만 공용 설정에 (추천 코스 질문에도 같은 답으로 보인다)
            setProfile({ [name]: name === 'pace' ? Number(chip.dataset.value) : chip.dataset.value });
            setTimeout(redraw, 0); // 바깥 칩 핸들러가 active 표시를 바꾼 뒤 다시 그린다
            return;
        }
        const dt = t.closest('[data-ip-daytab]');
        if (dt) {
            view.day = Number(dt.dataset.ipDaytab);
            box.querySelectorAll('[data-ip-daytab]').forEach(b => { const on = b === dt; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
            box.querySelectorAll('[data-ip-day]').forEach(d => d.classList.toggle('is-off', Number(d.dataset.ipDay) !== view.day));
            return;
        }
        const sw = t.closest('[data-ip-swap]');
        if (sw) { openSwapSheet(Number(sw.dataset.ipSwapDay), sw.dataset.ipSwap, redraw); return; }
        const us = t.closest('[data-ip-unswap]');
        if (us) {
            const all = readSwaps();
            delete all[us.dataset.ipUnswap];
            writeMoves(readMoves(), readExcluded(), readDayHotels(), readOrder(), all);
            redraw();
            return;
        }
        const hike = t.closest('[data-ip-hike]');
        if (hike) {
            const id = `hike:${hike.dataset.ipHike}`;
            const h = HIKES.find(x => x.id === hike.dataset.ipHike);
            const list = readWish();
            writeWish(list.some(x => x.id === id) ? list.filter(x => x.id !== id) : [...list, { id, k: 'hike', key: h.id, name: h.name }]);
            redraw();
            return;
        }
        const un = t.closest('[data-ip-unwish]');
        if (un) {
            const id = un.dataset.ipUnwish;
            removeWish(id);
            const moves = readMoves(); delete moves[id]; writeMoves(moves, readExcluded());
            redraw();
            return;
        }
        const ex = t.closest('[data-ip-exclude]');
        if (ex) {
            writeMoves(readMoves(), [...new Set([...readExcluded(), ex.dataset.ipExclude])]);
            redraw();
            return;
        }
        const go = t.closest('[data-ip-go]');
        if (go) {
            // 오름은 한라산 페이지 안의 탭
            const section = go.dataset.ipGo === 'oreum' ? 'hallasan' : go.dataset.ipGo;
            history.pushState({ section, inApp: true }, '', `/${section}`);
            window.showSection?.(section, false);
            if (go.dataset.ipGo === 'oreum') window.oreumApp?.switchTab('oreum');
            return;
        }
        if (t.closest('[data-ip-reset]')) { writeMoves({}, [], {}, {}, {}); view.applied = null; redraw(); return; }
        if (t.closest('[data-ip-save-shared]')) {
            const sh = view.shared;
            if (sh) {
                writeWish(sh.wish.map(w => ({ ...w, name: view.last?.names?.get(w.id) || w.name })));
                const { hotel, arrive, depart, pace, move } = sh.settings || {};
                setProfile({ hotel, arrive, depart, pace, move });
                writeMoves(sh.moves, sh.excluded || [], sh.dayHotels || {}, sh.order || {}, sh.swaps || {});
                const url = new URL(location.href); url.searchParams.delete('plan');
                history.replaceState(history.state, '', url.pathname + url.search);
                view.shared = null;
                redraw();
            }
            return;
        }
        const imgBtn = t.closest('[data-ip-save-img]');
        if (imgBtn) {
            const target = box.querySelector('#ip-export-area');
            if (!target) return;
            const prev = imgBtn.innerHTML;
            imgBtn.disabled = true;
            imgBtn.innerHTML = `<i class="ph-duotone ph-circle-notch spin"></i> ${escapeHtml(tp('plan.saving_img'))}`;
            target.classList.add('is-exporting');
            try {
                const { toPng } = await import('html-to-image');
                // 접힌 날의 사진은 아직 안 받았을 수 있다
                await Promise.race([Promise.all([...target.querySelectorAll('img')].map(im => { im.loading = 'eager'; return im.decode?.().catch(() => {}); })), new Promise(ok => setTimeout(ok, 6000))]);
                const dataUrl = await toPng(target, { backgroundColor: '#FAF8F5', pixelRatio: 2, cacheBust: true });
                const a = document.createElement('a');
                a.download = `jeju-plan-${view.trip.fromIso}.png`;
                a.href = dataUrl;
                a.click();
            } catch (err) {
                console.error('export plan image failed:', err);
            } finally {
                target.classList.remove('is-exporting');
                imgBtn.disabled = false;
                imgBtn.innerHTML = prev;
            }
            return;
        }
        const share = t.closest('[data-ip-share]');
        if (share && view.last) {
            const url = shareUrl(view.trip, view.last);
            if (await copyText(url)) flashLabel(share, tp('plan.copied'));
        }
    });
    box.addEventListener('toggle', (e) => {
        const f = e.target.closest?.('[data-ip-fold]');
        if (f) view.open[f.dataset.ipFold] = f.open;
    }, true);
    box.addEventListener('change', (e) => {
        const hSel = e.target.closest('[data-ip-hotel]');
        if (hSel && !view.shared) {
            const dh = readDayHotels();
            if (hSel.value) dh[hSel.dataset.ipHotel] = hSel.value;
            else delete dh[hSel.dataset.ipHotel];
            writeMoves(readMoves(), readExcluded(), dh);
            redraw();
            return;
        }
        const sel = e.target.closest('[data-ip-move]');
        if (!sel || view.shared) return;
        const moves = readMoves();
        if (sel.value === 'remove') {
            delete moves[sel.dataset.ipMove];
            writeMoves(moves, readExcluded());
            removeWish(sel.dataset.ipMove);
            redraw();
            return;
        }
        if (sel.value === 'auto') delete moves[sel.dataset.ipMove];
        else if (sel.value !== '') moves[sel.dataset.ipMove] = Number(sel.value);
        writeMoves(moves, readExcluded());
        redraw();
    });
    view.box = box;
}

// 다른 화면에서 담기/빼기를 하면 열려 있는 일정 탭을 다시 그린다
window.addEventListener('jeju:wishchange', () => {
    const box = view.box;
    if (box && box.isConnected && !box.closest('[hidden]') && view.trip && view.ctx && view.ready) draw(box);
});

export { goPlan };
