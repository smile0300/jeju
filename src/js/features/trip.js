import { tr, trKo, pick, lang, escapeHtml } from './planner/strings.js';
import { getForecastDays, getHistoricalDays, getRegionalWeatherForDate, getFestivalsBetween, toYmd } from './planner/forecast.js';
import { renderFestivalItems } from './festival.js';
import { chipGroup, bindChips, readChips, partyStepper, bindPartySteppers, wechatQrHtml, showStatus, submitRequest, copyText, flashLabel } from './planner/shared.js';
import { BLOCKS } from '../../data/courses.js';
import { mapHtml, moveHtml, timelineHtml, blockLabel, fitDay, transferDayHtml, FLIGHT_ARRIVE, FLIGHT_DEPART, DEPART_BEFORE } from './planner/course-view.js';
import { rankBlocks } from './planner/course-match.js';
import { prefsOf, hotelKeyOf, plansFor, framesForOf, dayName, frameNoteHtml, usePlan } from './planner/course-plan.js';
import { readProfile, courseAnswersFor } from './planner/trip-profile.js';
import { CHARTER_PRICES } from '../../data/charter.js';
import { renderPlanPanel } from './planner/itinerary-view.js';
import { readWish, goPlan } from './planner/wishlist.js';
import { tp } from './planner/plan-strings.js';

// 여행 일정 도우미 (올인원 여행 브리핑):
// 홈 화면(#home-trip-planner)이나 /trip 페이지에서 여행 날짜(시작~종료)를 입력하면
// 1) 상단 요약 대시보드 (D-Day · 4대 KPI · 5개 섹션 퀵 앵커)
// 2) 날짜별 날씨 예보 + 최근 3년(ASOS 실측) 동기간 연도별 과거 날씨 비교표 + 맞춤 옷차림
// 3) 여행 일수(dayCount)에 자동 매칭된 일자별 추천 코스 (제주 미니맵 SVG · 타임라인 · 택시 vs 차량 대절 비용 비교 · 우천 시 실내 코스 전환)
// 4) 여행 기간 중 열리는 제주 축제·전시
// 5) 여행 날짜가 자동 연동된 원클릭 간편 예약 & 차량 대절(包车)/동승(拼车) 시세·바로가기
// 6) 제주 현지인 1:1 맞춤 추천 신청
// 을 한 페이지에 정리해 보여준다.

const MAX_TRIP_DAYS = 14;
const RAINY_POP = 50; // 이 이상이면 우산 안내 및 우천 코스 팁 표시
const LOCALES = { zh: 'zh-CN', ko: 'ko-KR', en: 'en-US' };
const SAVED_TRIP_KEY = 'jeju_saved_trip_v1';

const RECO_GROUPS = {
    who:   ['couple', 'family', 'friends', 'solo', 'parents'],
    move:  ['charter', 'public', 'undecided'],
    taste: ['cafe', 'food', 'nature', 'photo', 'shopping', 'activity'],
    pace:  ['easy', 'full'],
};
const HOTEL_AREAS = ['jeju', 'jungmun', 'seogwipo', 'other'];

// 간편 예약 카테고리 (홈 예약 서브버튼과 동일한 8대 카테고리)
const QRES_TYPES = [
    { value: 'restaurant', icon: '🍽️', key: 'res.type.restaurant', fallback: { zh: '餐厅', ko: '식당', en: 'Restaurant' } },
    { value: 'beauty',     icon: '✂️', key: 'res.type.beauty',     fallback: { zh: '美发/美甲', ko: '미용실/네일', en: 'Hair/Nail' } },
    { value: 'snap',       icon: '📸', key: 'res.type.snap',       fallback: { zh: '旅拍', ko: '스냅사진', en: 'Photo Shoot' } },
    { value: 'cake',       icon: '🎂', key: 'res.type.cake',       fallback: { zh: '蛋糕定制', ko: '케이크', en: 'Cake' } },
    { value: 'activity',   icon: '🏄', key: 'res.type.activity',   fallback: { zh: '休闲活动', ko: '액티비티', en: 'Activity' } },
    { value: 'anniversary', icon: '💝', key: 'res.type.anniversary', fallback: { zh: '纪念日布置', ko: '기념일 이벤트', en: 'Anniversary Event' } },
    { value: 'camera',     icon: '📷', key: 'res.type.camera',     fallback: { zh: '相机租赁', ko: '카메라 대여', en: 'Camera Rental' } },
    { value: 'other',      icon: '📋', key: 'res.type.other',      fallback: { zh: '其他', ko: '기타', en: 'Other' } },
];

let renderToken = 0; // 늦게 도착한 이전 요청이 화면을 덮어쓰지 않도록
const courseState = { tab: 'weather', dayIdx: 0, planIdx: 0, forceRainy: false, lastCards: [] };

const parseIso = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return isNaN(d.getTime()) ? null : d;
};
const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayCount = (from, to) => Math.round((to - from) / 86400000) + 1;

function readSavedTrip() {
    try {
        const raw = JSON.parse(localStorage.getItem(SAVED_TRIP_KEY));
        if (!raw || !raw.from || !raw.to) return null;
        const from = parseIso(raw.from), to = parseIso(raw.to);
        if (!from || !to || to < from || dayCount(from, to) > MAX_TRIP_DAYS) return null;
        return { from, to, fromIso: raw.from, toIso: raw.to };
    } catch (e) { return null; }
}

function writeSavedTrip(from, to) {
    try {
        localStorage.setItem(SAVED_TRIP_KEY, JSON.stringify({ from: toIso(from), to: toIso(to), at: Date.now() }));
    } catch (e) { /* 저장 불가 환경 무시 */ }
}

function readRangeFromUrl() {
    const p = new URLSearchParams(window.location.search);
    const from = parseIso(p.get('from'));
    const to = parseIso(p.get('to'));
    if (!from || !to || to < from || dayCount(from, to) > MAX_TRIP_DAYS) return null;
    return { from, to };
}

/** 주소에 날짜가 있는데 쓸 수 없는 값인가 (잘못된 날짜·앞뒤 바뀜·14일 초과) */
function badRangeInUrl() {
    const p = new URLSearchParams(window.location.search);
    return !!(p.get('from') || p.get('to')) && !readRangeFromUrl();
}

function durationLabel(from, to) {
    const d = dayCount(from, to);
    return d === 1 ? tr('common.daytrip') : tr('common.nights', { d, n: d - 1 });
}

function ddayLabel(from, to) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const f = new Date(from); f.setHours(0, 0, 0, 0);
    const e = new Date(to);   e.setHours(0, 0, 0, 0);
    const diff = Math.round((f - today) / 86400000);
    if (diff === 0) return { text: tr('trip.dday.today'), cls: 'today' };
    if (diff > 0) return { text: tr('trip.dday.left', { n: diff }), cls: 'upcoming' };
    if (today <= e) return { text: tr('trip.dday.ongoing'), cls: 'ongoing' };
    return { text: tr('trip.dday.past'), cls: 'past' };
}

/** 빠른 일정 프리셋 계산: '2d'(오늘~내일), 'weekend'(이번 주말 토~일), '4d'(돌아오는 금~월 3박4일) */
function getQuickRange(preset) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (preset === '2d') {
        const to = new Date(today);
        to.setDate(today.getDate() + 1);
        return [today, to];
    }
    if (preset === 'weekend') {
        const dow = today.getDay(); // 0=일 .. 6=토
        const sat = new Date(today);
        const daysUntilSat = dow === 6 ? 0 : (dow === 0 ? 6 : 6 - dow);
        sat.setDate(today.getDate() + daysUntilSat);
        const sun = new Date(sat);
        sun.setDate(sat.getDate() + 1);
        return [sat, sun];
    }
    // '4d' (3박 4일): 내일~+3일
    const start = new Date(today);
    start.setDate(today.getDate() + 1);
    const end = new Date(start);
    end.setDate(start.getDate() + 3);
    return [start, end];
}

/** 날짜 범위를 지정해 /trip 브리핑 화면으로 바로 진입 */
export function openTripBriefing(from, to) {
    if (!from) return;
    const end = to && to >= from ? to : from;
    writeSavedTrip(from, end);
    const url = `/trip?from=${toIso(from)}&to=${toIso(end)}`;
    history.pushState({ section: 'trip', inApp: true }, '', url);
    if (typeof window.showSection === 'function') {
        window.showSection('trip', false);
    } else {
        render();
    }
    renderHomeTripWidget();
}

// ── 여행 날짜 선택 바 (홈 위젯과 /trip 상단에서 공용) ────────────────────
export function renderHomeTripWidget() {
    mountTripDateBar(document.getElementById('home-trip-planner'), 'home-trip', readSavedTrip());
}

/** box 안에 날짜 선택 바를 그린다. idPrefix로 홈·브리핑 화면의 id 충돌을 피한다 */
function mountTripDateBar(box, idPrefix, saved) {
    if (!box) return;

    box.innerHTML = `
        <div class="home-trip-card">
            <div class="home-trip-bar">
                <div class="home-trip-input-wrap">
                    <i class="ph-duotone ph-calendar-dots"></i>
                    <input type="text" id="${idPrefix}-range" class="home-trip-input" placeholder="${escapeHtml(tr('home.trip.placeholder'))}" readonly>
                </div>
                <button type="button" id="${idPrefix}-go" class="home-trip-btn">
                    <span>${escapeHtml(tr('home.trip.btn'))}</span>
                    <i class="ph-bold ph-arrow-right"></i>
                </button>
            </div>
        </div>`;

    const input = box.querySelector(`#${idPrefix}-range`);
    if (input && typeof flatpickr !== 'undefined') {
        const l = lang();
        flatpickr(input, {
            mode: 'range',
            minDate: 'today',
            dateFormat: 'Y-m-d',
            locale: l === 'en' ? 'default' : l,
            defaultDate: saved ? [saved.from, saved.to] : undefined,
            onClose(dates) {
                if (dates.length >= 1) {
                    const from = dates[0], to = dates[1] || dates[0];
                    if (dayCount(from, to) <= MAX_TRIP_DAYS) {
                        openTripBriefing(from, to);
                    }
                }
            },
        });
    }

    box.querySelector(`#${idPrefix}-go`)?.addEventListener('click', () => {
        const dates = input?._flatpickr ? input._flatpickr.selectedDates : [];
        if (dates.length >= 1) {
            const from = dates[0], to = dates[1] || dates[0];
            if (dayCount(from, to) <= MAX_TRIP_DAYS) {
                openTripBriefing(from, to);
                return;
            }
        }
        if (saved) {
            openTripBriefing(saved.from, saved.to);
            return;
        }
        // 날짜를 아직 고르지 않고 버튼을 누른 경우 달력을 열어 선택을 유도한다
        if (input?._flatpickr) input._flatpickr.open();
        else window.showSection?.('trip');
    });
}

// ── 날씨 & 과거 3년 비교 ──────────────────────────────────────────────
function outfitKey(min, max) {
    const avg = (min + max) / 2;
    if (avg < 5) return 'freezing';
    if (avg < 10) return 'cold';
    if (avg < 16) return 'cool';
    if (avg < 21) return 'mild';
    if (avg < 26) return 'warm';
    return 'hot';
}

/** 날짜 하나 → { date, ymd, mmdd, min, max, rainy, isForecast, html } */
function dayCard(date, fc, hist, index = 0) {
    const md = `${date.getMonth() + 1}/${date.getDate()}`;
    const wd = new Intl.DateTimeFormat(LOCALES[lang()], { weekday: 'short' }).format(date);
    const head = `<div class="w-date-box"><span class="w-date">${md} ${escapeHtml(wd)}</span></div>`;
    const temps = (min, max) => `<div class="w-temps"><span class="w-max">${max}°</span><span class="w-slash">/</span><span class="w-min">${min}°</span></div>`;
    const ymd = toYmd(date);
    const mmdd = ymd.slice(4);
    const caret = `<span class="pl-wcard-caret" aria-hidden="true"><i class="ph-bold ph-caret-down"></i></span>`;

    if (fc && fc.min !== null && fc.max !== null) {
        return {
            date, ymd, mmdd, min: fc.min, max: fc.max, rainy: fc.pop >= RAINY_POP, isForecast: true,
            html: `<div class="weekly-card pl-wcard pl-wcard-clickable" data-date-idx="${index}" data-ymd="${ymd}" data-is-fc="1" role="button" tabindex="0" aria-expanded="false" title="${escapeHtml(tr('trip.click_region_hint'))}">
                ${head}<div class="w-icon">${fc.icon}</div>${temps(fc.min, fc.max)}
                <div class="w-meta-info">
                    <span class="pl-wcard-tag forecast">${tr('trip.badge.forecast')}</span>
                    <span class="w-pop"><i class="ph-duotone ph-drop color-rain"></i>${fc.pop}%</span>
                    ${caret}
                </div>
            </div>`,
        };
    }
    if (hist) {
        return {
            date, ymd, mmdd, min: hist.min, max: hist.max, rainy: hist.rainYears * 2 >= hist.years, isForecast: false,
            html: `<div class="weekly-card pl-wcard pl-wcard-hist pl-wcard-clickable" data-date-idx="${index}" data-ymd="${ymd}" data-is-fc="0" role="button" tabindex="0" aria-expanded="false" title="${escapeHtml(tr('trip.click_region_hint'))}">
                ${head}<div class="w-icon"><i class="ph-duotone ph-clock-counter-clockwise color-cloud"></i></div>${temps(hist.min, hist.max)}
                <div class="w-meta-info">
                    <span class="pl-wcard-tag">${tr('trip.hist_short')}</span>
                    <span class="w-pop">${tr('trip.hist_rain_short', { r: hist.rainYears, y: hist.years })}</span>
                    ${caret}
                </div>
            </div>`,
        };
    }
    return {
        date, ymd, mmdd, min: null, max: null, rainy: false, isForecast: false,
        html: `<div class="weekly-card pl-wcard pl-wcard-hist">${head}<div class="w-icon">–</div>
            <div class="w-meta-info"><span class="pl-wcard-tag">${tr('trip.badge.none')}</span></div></div>`,
    };
}

/** 날짜 카드 클릭 시 해당 날짜의 5대 권역 날씨 아코디언 패널 열기/닫기 */
function bindTripWeatherRegionEvents(box, days, from, to) {
    if (!box) return;

    let activeCard = null;
    let activePanel = null;

    const closeActive = () => {
        if (activeCard) {
            activeCard.classList.remove('is-active');
            activeCard.setAttribute('aria-expanded', 'false');
            const caret = activeCard.querySelector('.pl-wcard-caret i');
            if (caret) caret.className = 'ph-bold ph-caret-down';
            activeCard = null;
        }
        if (activePanel) {
            activePanel.remove();
            activePanel = null;
        }
    };

    const cards = box.querySelectorAll('.pl-wcard-clickable');
    cards.forEach(card => {
        const toggle = async () => {
            const idx = parseInt(card.getAttribute('data-date-idx'), 10);
            const targetDate = days[idx];
            if (!targetDate) return;

            // 이미 열려있는 카드를 누르면 닫기
            if (card === activeCard) {
                closeActive();
                return;
            }

            // 이전 패널 닫기
            closeActive();

            // 현재 카드 활성화
            activeCard = card;
            card.classList.add('is-active');
            card.setAttribute('aria-expanded', 'true');
            const caret = card.querySelector('.pl-wcard-caret i');
            if (caret) caret.className = 'ph-bold ph-caret-up';

            const md = `${targetDate.getMonth() + 1}/${targetDate.getDate()}`;
            const isFc = card.getAttribute('data-is-fc') === '1';

            // 패널 엘리먼트 생성 및 삽입
            const panel = document.createElement('div');
            panel.className = 'pl-region-panel';
            panel.innerHTML = `
                <div class="pl-region-panel-head">
                    <span class="pl-region-panel-title">
                        <i class="ph-duotone ph-map-pin"></i> ${escapeHtml(tr('trip.region_weather_title', { date: md }))}
                    </span>
                    <button type="button" class="pl-region-panel-close" aria-label="${escapeHtml(tr('trip.region.close'))}">
                        <i class="ph-bold ph-x"></i>
                    </button>
                </div>
                <div class="pl-region-panel-loading">
                    <div class="pl-spinner"></div>
                    <span>${escapeHtml(tr('trip.region.loading'))}</span>
                </div>`;

            card.insertAdjacentElement('afterend', panel);
            activePanel = panel;

            // 닫기 버튼 이벤트
            panel.querySelector('.pl-region-panel-close')?.addEventListener('click', (e) => {
                e.stopPropagation();
                closeActive();
            });

            try {
                const regionalList = await getRegionalWeatherForDate(targetDate, isFc, from, to);
                if (activePanel !== panel) return;

                const gridCards = regionalList.map(item => {
                    const name = tr(item.nameKey);
                    if (item.min === null || item.max === null) {
                        return `<div class="pl-region-card pl-region-empty">
                            <span class="pl-region-name">${escapeHtml(name)}</span>
                            <div class="pl-region-icon">–</div>
                            <div class="pl-region-sub">${escapeHtml(tr('trip.badge.none'))}</div>
                        </div>`;
                    }

                    const popHtml = item.isForecast
                        ? `<span class="pl-region-pop"><i class="ph-duotone ph-drop color-rain"></i>${item.pop}%</span>`
                        : `<span class="pl-region-pop">${tr('trip.hist_rain_short', { r: item.rainYears, y: item.years })}</span>`;

                    return `<div class="pl-region-card">
                        <span class="pl-region-name">${escapeHtml(name)}</span>
                        <div class="pl-region-icon">${item.icon}</div>
                        <div class="pl-region-temps"><span class="w-max">${item.max}°</span><span class="w-slash">/</span><span class="w-min">${item.min}°</span></div>
                        <div class="pl-region-sub">${popHtml}</div>
                    </div>`;
                }).join('');

                const loadingEl = panel.querySelector('.pl-region-panel-loading');
                if (loadingEl) {
                    loadingEl.outerHTML = `<div class="pl-region-grid">${gridCards}</div>`;
                }
            } catch (err) {
                if (activePanel !== panel) return;
                const loadingEl = panel.querySelector('.pl-region-panel-loading');
                if (loadingEl) {
                    loadingEl.innerHTML = `<span class="pl-muted">${escapeHtml(tr('trip.region.empty'))}</span>`;
                }
            }
        };

        card.addEventListener('click', toggle);
        card.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggle();
            }
        });
    });
}

/** 최근 3년(예: 2025·2024·2023) 동기간 실제 관측 날씨 연도별 비교표 */
function historicalComparisonHtml(days, historyData) {
    const yearsMeta = historyData?._years || [];
    if (!yearsMeta.length) return '';

    const years = yearsMeta.map(y => y.year);
    const y1 = Math.min(...years), y3 = Math.max(...years);

    const yearChips = yearsMeta.map(ys => {
        const rainText = ys.rainDays > 0
            ? tr('trip.hist.rain_days', { d: ys.rainDays, mm: ys.rainMm })
            : tr('trip.hist.no_rain');
        return `<div class="pl-hist-ychip">
            <span class="pl-hist-yr">${ys.year}</span>
            <span class="pl-hist-yval">${ys.min}°~${ys.max}°</span>
            <span class="pl-hist-yrain${ys.rainDays > 0 ? ' is-rain' : ''}">${escapeHtml(rainText)}</span>
        </div>`;
    }).join('');

    const rows = days.map(d => {
        const md = `${d.getMonth() + 1}/${d.getDate()}`;
        const wd = new Intl.DateTimeFormat(LOCALES[lang()], { weekday: 'short' }).format(d);
        const mmdd = toYmd(d).slice(4);
        const dayHist = historyData[mmdd];
        const cells = years.map(yr => {
            const rec = dayHist?.byYear?.[String(yr)];
            if (!rec) return `<td class="pl-hist-td"><span class="pl-muted">–</span></td>`;
            const isRain = rec.rainMm >= 1;
            const badge = isRain
                ? `<span class="pl-hist-wx rain">${escapeHtml(tr('trip.hist.rain_mm', { mm: rec.rainMm }))}</span>`
                : `<span class="pl-hist-wx sun">${escapeHtml(tr('trip.hist.sunny'))}</span>`;
            return `<td class="pl-hist-td">
                <div class="pl-hist-temp"><span class="hi">${rec.max}°</span><span class="sl">/</span><span class="lo">${rec.min}°</span></div>
                ${badge}
            </td>`;
        }).join('');
        return `<tr>
            <th scope="row" class="pl-hist-date">${md} <small>${escapeHtml(wd)}</small></th>
            ${cells}
        </tr>`;
    }).join('');

    return `
        <div class="pl-card pl-hist-box">
            <div class="pl-hist-head">
                <h4 class="pl-hist-title">${escapeHtml(tr('trip.hist.title', { y1, y3 }))}</h4>
                <p class="pl-muted pl-hint">${escapeHtml(tr('trip.hist.sub'))}</p>
            </div>
            <div class="pl-hist-ychips">${yearChips}</div>
            <div class="pl-hist-table-wrap">
                <table class="pl-hist-table">
                    <thead>
                        <tr>
                            <th scope="col">${escapeHtml(tr('trip.hist.col.date'))}</th>
                            ${years.map(yr => `<th scope="col">${yr}</th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        </div>`;
}

/** 여행 기간 전체를 한 번에 요약한 옷차림 안내 */
function outfitHtml(cards) {
    const known = cards.filter(c => c.min !== null);
    if (!known.length) return '';
    const min = Math.min(...known.map(c => c.min));
    const max = Math.max(...known.map(c => c.max));
    const avgMin = known.reduce((t, c) => t + c.min, 0) / known.length;
    const avgMax = known.reduce((t, c) => t + c.max, 0) / known.length;
    const lines = [tr(`trip.outfit.${outfitKey(avgMin, avgMax)}`)];
    if (known.some(c => c.rainy)) lines.push(tr('trip.outfit.rain'));
    lines.push(tr('trip.outfit.wind'));
    return `<div class="res-notice-card pl-outfit">
        <i class="ph-duotone ph-t-shirt" style="font-size:1.4rem; color:var(--color-reservation);"></i>
        <div><strong>${tr('trip.outfit_title')} · ${tr('trip.temp_range', { min, max })}</strong>
            <ul>${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul></div>
    </div>`;
}

// ── 추천 코스: 코스 페이지와 같은 방식(course-plan.js)으로, 같은 설정(trip-profile.js)을 써서 ─────────────
// 여행 일수 + 숙소·비행기·이동·속도 설정 + 코스 질문의 누구와·취향 → 방안 3개. 코스 페이지에서 고른 방안이 있으면 맨 앞에.

const MAX_PLAN_DAYS = MAX_TRIP_DAYS;   // 여행 날짜 그대로 (코스 질문은 6일까지지만 브리핑은 14일까지)

/** 이 여행의 추천 방안 목록 [{ keys, mine }] (당일치기면 하루 코스 하나씩) */
function tripCoursePlans(a, dCount) {
    if (dCount === 1) return rankBlocks(prefsOf(a)).slice(0, 6).map(k => ({ keys: [k] }));
    const plans = plansFor(a, 3).map(keys => ({ keys }));
    const mine = readProfile().plan?.keys;
    if (Array.isArray(mine) && mine.length === dCount && mine.every(k => BLOCKS[k] || k === '-')) {
        const sig = mine.join(',');
        return [{ keys: mine, mine: true }, ...plans.filter(p => p.keys.join(',') !== sig)].slice(0, 3);
    }
    return plans;
}

/** 지금 설정 한 줄 요약 (어떤 기준으로 추천했는지) */
function settingsBrief(a) {
    const parts = [];
    if (a.hotel && a.hotel !== 'none') parts.push(tp(`plan.hotel.${a.hotel}`));
    if (FLIGHT_ARRIVE[a.arrive]) parts.push(tr(`wiz.arrive.${a.arrive}`));
    if (FLIGHT_DEPART[a.depart]) parts.push(tr(`wiz.depart.${a.depart}`));
    if (a.move) parts.push(tr(`wiz.move.${a.move}`));
    return parts.join(' · ');
}

function renderTripCourseBox(root, from, to) {
    const box = root.querySelector('#trip-course-box');
    if (!box) return;

    const dCount = Math.min(dayCount(from, to), MAX_PLAN_DAYS);
    const isSingle = dCount === 1;
    const a = courseAnswersFor(dCount);
    const hk = hotelKeyOf(a);
    const plans = tripCoursePlans(a, dCount);
    if (!plans.length) {
        box.innerHTML = `<p class="pl-frame-note"><i class="ph-duotone ph-airplane-tilt"></i> ${tr('course.no_time')}</p>
            <button type="button" class="pl-link" onclick="showSection('course')">${escapeHtml(tr('trip.course.all_btn'))}</button>`;
        return;
    }

    // 당일치기: 칩 = 하루 코스 후보 / 여러 날: 위 칩 = 방안, 아래 칩 = 날짜
    const pIdx = isSingle ? Math.min(courseState.dayIdx, plans.length - 1) : Math.min(courseState.planIdx, plans.length - 1);
    const keys = plans[pIdx].keys;
    const frames = isSingle ? [null] : framesForOf(a, keys);
    const idx = isSingle ? 0 : Math.min(courseState.dayIdx, keys.length - 1);
    const key = keys[idx];
    const frame = frames[idx];
    const card = courseState.lastCards[isSingle ? 0 : idx];
    const isDayRainy = !!(card && card.rainy);

    const planChips = isSingle
        ? plans.map((p, i) => `<button type="button" class="pl-chip${i === pIdx ? ' active' : ''}" data-trip-cday="${i}">${escapeHtml(blockLabel(BLOCKS[p.keys[0]]))}</button>`).join('')
        : plans.map((p, i) => `<button type="button" class="pl-chip${i === pIdx ? ' active' : ''}" data-trip-cplan="${i}">${escapeHtml(p.mine ? tr('course.my_plan') : tr('course.plan_alt', { n: i + 1 - (plans[0].mine ? 1 : 0) }))}</button>`).join('');
    const dayChips = isSingle ? '' : keys.map((k, i) => {
        const dayDate = new Date(from);
        dayDate.setDate(from.getDate() + i);
        const md = `${dayDate.getMonth() + 1}/${dayDate.getDate()}`;
        const c = courseState.lastCards[i];
        const rainDot = c && c.rainy ? ' ☔' : '';
        return `<button type="button" class="pl-chip${i === idx ? ' active' : ''}" data-trip-cday="${i}">
            ${escapeHtml(tr('course.day', { n: i + 1 }))} (${md}) · ${escapeHtml(dayName(k, i))}${rainDot}
        </button>`;
    }).join('');

    const isMoveDay = !BLOCKS[key];
    const rainBanner = (!isSingle && !isMoveDay && (isDayRainy || courseState.forceRainy))
        ? `<div class="pl-trip-rain-bar">
            <span>${escapeHtml(tr('trip.course.rain_tip'))}</span>
            <button type="button" class="pl-btn-ghost" data-toggle-rainy="1">
                ${escapeHtml(tr(courseState.forceRainy ? 'trip.course.switch_normal' : 'trip.course.switch_rain'))}
            </button>
           </div>`
        : '';

    let body;
    if (isMoveDay) {
        // 저녁 도착 / 오전 출발: 코스 없이 공항 ↔ 숙소
        const kind = frame?.kind || (idx === 0 ? 'arrive' : 'depart');
        const t = kind === 'arrive' ? (frame?.landAt ?? FLIGHT_ARRIVE.eve) : (frame?.deadline ?? FLIGHT_DEPART.am - DEPART_BEFORE);
        body = `<div class="pl-card pl-trip-course-card">${transferDayHtml(kind, hk, t)}</div>`;
    } else {
        // 비 오는 날 실내 코스로 바꾸면 하루 틀 없이 그 코스 그대로
        const full = BLOCKS[!isSingle && courseState.forceRainy ? 'rainy' : key] || BLOCKS.east;
        const day = !isSingle && courseState.forceRainy ? null : frame;
        const block = fitDay(full, hk, day);
        body = `<div class="pl-card pl-trip-course-card">
            <div class="pl-trip-course-head">
                <span class="pl-tag">${escapeHtml(blockLabel(full))}</span>
                <h4 class="pl-detail-title">${escapeHtml(pick(full.title))}</h4>
                <p class="pl-detail-sub">${escapeHtml(pick(full.summary))}</p>
            </div>
            ${frameNoteHtml(day, block.stops.length, full.stops.length)}
            ${mapHtml(block.stops)}
            ${moveHtml(block, { compact: true, hotelKey: hk, day })}
            ${timelineHtml(block, { extraClass: 'pl-trip-timeline', hotelKey: hk, day })}
        </div>`;
    }

    const brief = settingsBrief(a);
    box.innerHTML = `
        <p class="pl-muted">${escapeHtml(isSingle ? tr('trip.course.desc_single') : tr('trip.course.desc_multi', { d: durationLabel(from, to) }))}</p>
        ${brief ? `<p class="pl-muted pl-hint"><i class="ph-duotone ph-sliders-horizontal"></i> ${escapeHtml(tr('trip.course.based', { s: brief }))}
            <button type="button" class="pl-link pl-inline" onclick="showSection('course')">${escapeHtml(tr('trip.course.change'))}</button></p>` : ''}
        <div class="pl-filter"><div class="pl-chips">${planChips}</div></div>
        ${dayChips ? `<div class="pl-filter"><div class="pl-chips">${dayChips}</div></div>` : ''}
        ${rainBanner}
        ${body}
        <section class="pl-use-plan">
            <button type="button" class="res-submit-btn" data-trip-use-plan="${escapeHtml(keys.join(','))}"><i class="ph-duotone ph-calendar-check"></i> <span>${tr('course.use_plan')}</span></button>
            <p class="pl-muted pl-hint">${tr('course.use_plan_sub_trip')}</p>
        </section>
        <button type="button" class="pl-link" onclick="showSection('course')">${escapeHtml(tr('trip.course.all_btn'))}</button>`;
}

// ── 간편 예약 & 차량 대절/동승 섹션 ─────────────────────────────────────
function qresCategoryLabel(item) {
    if (window.t) {
        const translated = window.t(item.key);
        if (translated && translated !== item.key) return `${item.icon} ${translated}`;
    }
    return `${item.icon} ${pick(item.fallback)}`;
}

function quickBookingHtml(from, to) {
    const days = [];
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) days.push(new Date(d));
    const fmt = new Intl.DateTimeFormat(LOCALES[lang()], { month: 'numeric', day: 'numeric', weekday: 'short' });

    const catOptions = QRES_TYPES.map(it => ({ value: it.value, label: qresCategoryLabel(it) }));
    const dateOptions = days.map(d => ({ value: toIso(d), label: fmt.format(d) }));

    const dCount = Math.min(days.length, 14);
    const charterRows = CHARTER_PRICES.slice(0, 4).map(p => {
        // "600~900" 형태의 범위를 숫자만 남기고 붙이면 600900이 되므로 최저·최고를 따로 계산
        const [minPrice = 600, maxPrice = minPrice] = String(p.price).split('~').map(s => parseInt(s.replace(/[^0-9]/g, ''), 10)).filter(n => n > 0);
        const estTotal = maxPrice > minPrice
            ? `${(minPrice * dCount).toLocaleString('en-US')}~${(maxPrice * dCount).toLocaleString('en-US')}`
            : (minPrice * dCount).toLocaleString('en-US');
        return `<li>
            <span class="pl-price-name">${escapeHtml(pick(p.vehicle))}<small>${escapeHtml(pick(p.detail))}</small></span>
            <span class="pl-price-val">${escapeHtml(p.price)} <small>${escapeHtml(tr('trip.qcharter.day_unit'))} · ${escapeHtml(tr('trip.qcharter.total_est', { d: dCount, total: estTotal }))}</small></span>
        </li>`;
    }).join('');

    return `
        <div class="pl-card pl-qres">
            <div class="pl-qres-head">
                <div>
                    <h4 class="pl-qres-title">${escapeHtml(tr('trip.qres.title'))}</h4>
                    <p class="pl-muted pl-qres-sub">${escapeHtml(tr('trip.qres.sub'))}</p>
                </div>
                <button type="button" id="trip-qres-toggle" class="pl-btn-add" aria-expanded="false">
                    <i class="ph-duotone ph-calendar-check"></i>
                    <span>${escapeHtml(tr('trip.qres.open_btn'))}</span>
                </button>
            </div>
            <div id="trip-qres-body" hidden>
                <p class="pl-muted pl-mt">${escapeHtml(tr('trip.qres.desc'))}</p>
                <form id="trip-qres-form" class="reservation-form" novalidate>
                    <div class="form-group">
                        <label class="form-label required">${escapeHtml(tr('trip.qres.type'))}</label>
                        ${chipGroup('qresType', catOptions, { selected: ['restaurant'] })}
                    </div>
                    <div class="form-group">
                        <label class="form-label required">${escapeHtml(tr('trip.qres.date'))}</label>
                        ${chipGroup('qresDate', dateOptions, { selected: [dateOptions[0]?.value || ''] })}
                    </div>
                    <div class="pl-qres-grid">
                        <div class="form-group">
                            <label class="form-label" for="trip-qres-time">${escapeHtml(tr('trip.qres.time'))}</label>
                            <input type="text" id="trip-qres-time" class="form-input" placeholder="${escapeHtml(tr('trip.qres.time_ph'))}" readonly>
                        </div>
                        <div class="form-group">
                            <label class="form-label">${escapeHtml(tr('common.party'))}</label>
                            ${partyStepper('trip-qres-party', 2)}
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="trip-qres-store">${escapeHtml(tr('trip.qres.store'))}</label>
                        <input type="text" id="trip-qres-store" class="form-input" placeholder="${escapeHtml(tr('trip.qres.store_ph'))}" autocomplete="off">
                    </div>
                    <div class="pl-qres-grid">
                        <div class="form-group">
                            <label class="form-label required" for="trip-qres-name">${escapeHtml(tr('trip.qres.name'))}</label>
                            <input type="text" id="trip-qres-name" class="form-input" placeholder="${escapeHtml(tr('trip.qres.name_ph'))}" autocomplete="off">
                        </div>
                        <div class="form-group">
                            <label class="form-label required" for="trip-qres-wechat">${escapeHtml(tr('common.wechat'))}</label>
                            <input type="text" id="trip-qres-wechat" class="form-input" placeholder="${escapeHtml(tr('common.wechat_ph'))}" autocomplete="off">
                        </div>
                    </div>
                    <div id="trip-qres-status" class="form-status" style="display:none;"></div>
                    <div id="trip-qres-result"></div>
                    <button type="submit" id="trip-qres-submit" class="res-submit-btn"><i class="ph-duotone ph-calendar-check"></i> <span>${escapeHtml(tr('trip.qres.submit'))}</span></button>
                </form>
            </div>
        </div>

        <div class="pl-card pl-qcharter">
            <h4 class="pl-qres-title">${escapeHtml(tr('trip.qcharter.title'))}</h4>
            <p class="pl-muted">${escapeHtml(tr('trip.qcharter.desc', { d: dCount }))}</p>
            <ul class="pl-price">${charterRows}</ul>
            <div class="pl-qcharter-btns">
                <button type="button" class="pl-btn-ghost" data-go-charter="guide">${escapeHtml(tr('trip.qcharter.btn_baoche'))}</button>
                <button type="button" class="res-submit-btn" data-go-charter="carpool" data-date="${escapeHtml(toIso(from))}">${escapeHtml(tr('trip.qcharter.btn_pinche'))}</button>
            </div>
        </div>

        <div class="pl-card pl-qreco">
            <h4 class="pl-qres-title">${tr('trip.sec.reco')}</h4>
            <p class="pl-muted">${tr('trip.reco.desc')}</p>
            <button type="button" id="trip-reco-open" class="res-submit-btn"><i class="ph-duotone ph-chats-circle"></i> <span>${tr('trip.reco.open')}</span></button>
            <div id="trip-reco-box" class="pl-mt" hidden>${recoFormHtml()}</div>
        </div>`;
}

async function submitQuickRes(root, from, to) {
    const form = root.querySelector('#trip-qres-form');
    const statusEl = root.querySelector('#trip-qres-status');
    const resultEl = root.querySelector('#trip-qres-result');
    const btn = root.querySelector('#trip-qres-submit');

    const resType = readChips(form, 'qresType')[0] || 'restaurant';
    const visitDate = readChips(form, 'qresDate')[0] || toIso(from);
    const visitTime = root.querySelector('#trip-qres-time')?.value.trim() || '';
    const partySize = root.querySelector('#trip-qres-party')?.value || '2';
    const store = root.querySelector('#trip-qres-store')?.value.trim() || '';
    const bookerName = root.querySelector('#trip-qres-name')?.value.trim() || '';
    const wechatId = root.querySelector('#trip-qres-wechat')?.value.trim() || '';

    if (!wechatId || !bookerName || !visitDate) {
        showStatus(statusEl, tr('common.fill_required'), 'error');
        return;
    }

    const visitDateTime = visitTime ? `${visitDate} ${visitTime}` : visitDate;
    const note = `[여행브리핑 간편예약 | 일정: ${toIso(from)}~${toIso(to)}]`;

    try {
        btn.disabled = true;
        resultEl.innerHTML = '';
        showStatus(statusEl, tr('common.submitting'), '');
        await submitRequest({
            reservationType: resType,
            wechatId,
            preferredStore: store,
            visitDate: visitDateTime,
            partySize,
            bookerName,
            note,
        });
        showStatus(statusEl, tr('trip.qres.done'), 'success');
        const trFee = (k, fb) => (window.t ? window.t(k) : fb);
        resultEl.innerHTML = wechatQrHtml(`
            <p class="res-fee-label">${escapeHtml(trFee('res.fee.label', '代预约服务费'))}</p>
            <p class="res-fee-amount">${escapeHtml(trFee('res.fee.amount', '10元'))}</p>
            <p class="res-fee-refund">${escapeHtml(trFee('res.fee.refund', '🛡️ 如无法预约成功，全额退款'))}</p>
        `);
        resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (e) {
        showStatus(statusEl, tr('common.submit_fail'), 'error');
    } finally {
        btn.disabled = false;
    }
}

// ── 현지인 1:1 추천 신청 ──────────────────────────────────────────────
function recoFormHtml() {
    const opts = (group) => RECO_GROUPS[group].map(v => ({ value: v, label: tr(`trip.reco.${group}.${v}`) }));
    return `
        <form id="trip-reco-form" class="reservation-form" novalidate>
            <div class="form-group"><label class="form-label">${tr('trip.reco.who')}</label>${chipGroup('who', opts('who'))}</div>
            <div class="form-group"><label class="form-label">${tr('common.party')}</label>${partyStepper('trip-party')}</div>
            <div class="form-group"><label class="form-label">${tr('common.hotel')}</label>${chipGroup('hotel', HOTEL_AREAS.map(v => ({ value: v, label: tr(`common.hotel.${v}`) })))}</div>
            <div class="form-group"><label class="form-label">${tr('trip.reco.move')}</label>${chipGroup('move', opts('move'))}</div>
            <div class="form-group"><label class="form-label">${tr('trip.reco.taste')}</label>${chipGroup('taste', opts('taste'), { multi: true })}</div>
            <div class="form-group"><label class="form-label">${tr('trip.reco.pace')}</label>${chipGroup('pace', opts('pace'))}</div>
            <div class="form-group"><label class="form-label" for="trip-memo">${tr('common.memo')}</label>
                <textarea id="trip-memo" class="form-input form-textarea" rows="3" placeholder="${escapeHtml(tr('trip.reco.memo_ph'))}"></textarea></div>
            <div class="form-group"><label class="form-label" for="trip-wechat">${tr('common.wechat')}</label>
                <input type="text" id="trip-wechat" class="form-input" placeholder="${escapeHtml(tr('common.wechat_ph'))}" autocomplete="off"></div>
            <div id="trip-reco-status" class="form-status" style="display:none;"></div>
            <div id="trip-reco-result"></div>
            <button type="submit" id="trip-reco-submit" class="res-submit-btn"><i class="ph-duotone ph-paper-plane-tilt"></i> <span>${tr('trip.reco.submit')}</span></button>
        </form>`;
}

function renderPicker(root) {
    const saved = readSavedTrip();
    const fmt = new Intl.DateTimeFormat(LOCALES[lang()], { month: 'short', day: 'numeric' });
    const savedBtn = saved
        ? `<button type="button" id="trip-saved-btn" class="pl-btn-ghost pl-mt" style="width:100%;">
            ${escapeHtml(tr('home.trip.saved', {
                range: `${fmt.format(saved.from)} ~ ${fmt.format(saved.to)}`,
                dur: durationLabel(saved.from, saved.to),
            }))}
           </button>`
        : '';

    root.innerHTML = `
        <p class="pl-intro">${tr('trip.intro')}</p>
        <div class="pl-card">
            <input type="text" id="trip-range" class="form-input" placeholder="${escapeHtml(tr('trip.date_ph'))}" readonly>
            <div class="home-trip-quicks pl-mt">
                <button type="button" class="home-trip-chip" data-picker-quick="2d">${escapeHtml(tr('home.trip.quick.2d'))}</button>
                <button type="button" class="home-trip-chip" data-picker-quick="weekend">${escapeHtml(tr('home.trip.quick.weekend'))}</button>
                <button type="button" class="home-trip-chip" data-picker-quick="4d">${escapeHtml(tr('home.trip.quick.4d'))}</button>
            </div>
            <div id="trip-range-status" class="form-status" style="display:none;"></div>
            <button type="button" id="trip-view-btn" class="res-submit-btn pl-mt">${tr('trip.view')}</button>
            ${savedBtn}
        </div>`;

    if (badRangeInUrl()) showStatus(root.querySelector('#trip-range-status'), tr('trip.err_link'), 'error');

    const input = root.querySelector('#trip-range');
    if (typeof flatpickr !== 'undefined') {
        const l = lang();
        flatpickr(input, {
            mode: 'range',
            minDate: 'today',
            dateFormat: 'Y-m-d',
            locale: l === 'en' ? 'default' : l,
            defaultDate: saved ? [saved.from, saved.to] : undefined,
        });
    }

    root.querySelector('#trip-view-btn').addEventListener('click', () => {
        const dates = input._flatpickr ? input._flatpickr.selectedDates : [];
        const from = dates[0], to = dates[1] || dates[0];
        if (!from || dayCount(from, to) > MAX_TRIP_DAYS) {
            showStatus(root.querySelector('#trip-range-status'), tr('trip.err_range'), 'error');
            return;
        }
        openTripBriefing(from, to);
    });

    root.querySelectorAll('[data-picker-quick]').forEach(btn => {
        btn.addEventListener('click', () => {
            const [from, to] = getQuickRange(btn.dataset.pickerQuick);
            openTripBriefing(from, to);
        });
    });

    root.querySelector('#trip-saved-btn')?.addEventListener('click', () => {
        if (saved) openTripBriefing(saved.from, saved.to);
    });
}

function switchTripTab(root, tabName) {
    courseState.tab = tabName;
    root.querySelectorAll('.pl-trip-tab').forEach(btn => {
        const active = btn.dataset.tripTab === tabName;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
    });
    root.querySelectorAll('.pl-trip-panel').forEach(panel => {
        panel.hidden = panel.dataset.panel !== tabName;
    });
}

async function renderResult(root, { from, to }) {
    const token = ++renderToken;
    writeSavedTrip(from, to);
    renderHomeTripWidget();

    courseState.tab = 'weather';
    courseState.dayIdx = 0;
    courseState.planIdx = 0;
    courseState.forceRainy = false;
    courseState.lastCards = [];

    const fmt = new Intl.DateTimeFormat(LOCALES[lang()], { month: 'short', day: 'numeric' });
    const dday = ddayLabel(from, to);
    const festivals = getFestivalsBetween(from, to, 8);

    root.innerHTML = `
        <div id="trip-date-bar" class="pl-trip-date-bar"></div>

        <div class="pl-card pl-trip-hero">
            <div class="pl-trip-hero-top">
                <div>
                    <span class="pl-dday-badge ${dday.cls}">${escapeHtml(dday.text)}</span>
                    <div class="pl-summary-range">${escapeHtml(fmt.format(from))} ~ ${escapeHtml(fmt.format(to))}</div>
                    <div class="pl-summary-sub">${escapeHtml(durationLabel(from, to))}<span id="trip-wx-summary"></span></div>
                </div>
                <button type="button" id="trip-share-btn" class="pl-btn-ghost"><i class="ph-duotone ph-link"></i> ${tr('trip.share')}</button>
            </div>
        </div>

        <nav class="pl-trip-tabs" role="tablist" aria-label="Trip briefing tabs">
            <button type="button" role="tab" class="pl-trip-tab active" data-trip-tab="weather" aria-selected="true">${escapeHtml(tr('trip.nav.weather'))}</button>
            <button type="button" role="tab" class="pl-trip-tab" data-trip-tab="plan" aria-selected="false">${escapeHtml(tp('plan.tab'))}${readWish().length ? `<span class="pl-trip-tab-count">${readWish().length}</span>` : ''}</button>
            <button type="button" role="tab" class="pl-trip-tab" data-trip-tab="course" aria-selected="false">${escapeHtml(tr('trip.nav.course'))}</button>
            <button type="button" role="tab" class="pl-trip-tab" data-trip-tab="festival" aria-selected="false">${escapeHtml(tr('trip.nav.festival'))}${festivals.length ? `<span class="pl-trip-tab-count">${festivals.length}</span>` : ''}</button>
            <button type="button" role="tab" class="pl-trip-tab" data-trip-tab="booking" aria-selected="false">${escapeHtml(tr('trip.nav.booking'))}</button>
        </nav>

        <section data-panel="weather" class="pl-trip-panel">
            <div id="trip-weather" class="naver-card pl-wx"><p class="pl-muted"><i class="ph-duotone ph-circle-notch spin"></i> ${tr('trip.loading')}</p></div>
            <div id="trip-outfit"></div>
            <div id="trip-history-compare"></div>
        </section>

        <section data-panel="plan" class="pl-trip-panel" hidden>
            <div id="trip-plan" class="ip"></div>
        </section>

        <section data-panel="course" class="pl-trip-panel" hidden>
            <div id="trip-course-box" class="pl-trip-course-wrap"></div>
        </section>

        <section data-panel="festival" class="pl-trip-panel" hidden>
            <div id="trip-festivals" class="festival-list pl-festivals"></div>
            <button type="button" class="pl-link" onclick="showSection('festival')">${tr('trip.more_festival')} →</button>
        </section>

        <section data-panel="booking" class="pl-trip-panel" hidden>
            ${quickBookingHtml(from, to)}
        </section>`;

    // 1) 축제 렌더링
    const festBox = root.querySelector('#trip-festivals');
    if (festivals.length) renderFestivalItems(festBox, festivals);
    else festBox.outerHTML = `<div class="pl-card"><p class="pl-muted">${tr('trip.no_festival')}</p></div>`;

    // 2) 추천 코스 초기 렌더링
    renderTripCourseBox(root, from, to);

    // 2-1) 내 일정(담은 곳 → 날짜별 경로). 날씨가 오면 다시 짠다. 담기 버튼에서 왔거나 공유 링크면 이 탭부터
    const planTrip = { from, to, fromIso: toIso(from), toIso: toIso(to) };
    let wantPlan = new URLSearchParams(location.search).has('plan');
    try { if (sessionStorage.getItem('jeju_trip_tab') === 'plan') { wantPlan = true; sessionStorage.removeItem('jeju_trip_tab'); } } catch (e) { /* 무시 */ }
    if (wantPlan) switchTripTab(root, 'plan');
    renderPlanPanel(root.querySelector('#trip-plan'), planTrip);

    // 3) 간편 예약 시간 선택기 초기화
    const qresTimeInput = root.querySelector('#trip-qres-time');
    if (qresTimeInput && typeof flatpickr !== 'undefined') {
        const l = lang();
        flatpickr(qresTimeInput, {
            enableTime: true,
            noCalendar: true,
            dateFormat: 'H:i',
            time_24hr: true,
            minuteIncrement: 10,
            defaultHour: 12,
            disableMobile: true,
            locale: l === 'en' ? 'default' : l,
        });
    }

    // 4) 이벤트 바인딩
    root.querySelector('#trip-qres-toggle')?.addEventListener('click', (e) => {
        const body = root.querySelector('#trip-qres-body');
        if (!body) return;
        const opening = body.hidden;
        body.hidden = !opening;
        e.currentTarget.setAttribute('aria-expanded', String(opening));
        const span = e.currentTarget.querySelector('span');
        if (span) span.textContent = tr(opening ? 'trip.qres.close_btn' : 'trip.qres.open_btn');
    });
    root.querySelector('#trip-reco-open')?.addEventListener('click', (e) => {
        root.querySelector('#trip-reco-box').hidden = false;
        e.currentTarget.hidden = true;
    });
    // 상단 날짜 바: 홈과 같은 위젯으로 현재 일정을 미리 채워 두고, 새 날짜를 고르면 바로 다시 조회
    mountTripDateBar(root.querySelector('#trip-date-bar'), 'trip-bar', { from, to });
    root.querySelector('#trip-share-btn').addEventListener('click', async (e) => {
        if (await copyText(window.location.href)) flashLabel(e.currentTarget, tr('common.copied'));
    });
    root.querySelector('#trip-reco-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        submitReco(root, from, to);
    });
    root.querySelector('#trip-qres-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        submitQuickRes(root, from, to);
    });

    // 5) 날씨(단기+중기 예보) 및 최근 3개년(ASOS 실측) 동시 조회
    // 사용자가 언제 방문하든 "과거 3년 같은 날짜 실제 날씨 비교표"를 함께 볼 수 있도록 항상 조회한다
    const days = [];
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) days.push(new Date(d));

    const [forecast, history_] = await Promise.all([
        getForecastDays('jeju').catch(() => ({})),
        getHistoricalDays(from, to).catch(() => ({})),
    ]);
    if (token !== renderToken) return;

    const box = root.querySelector('#trip-weather');
    if (!box) return;
    const cards = days.map((d, idx) => dayCard(d, forecast[toYmd(d)], history_[toYmd(d).slice(4)], idx));
    courseState.lastCards = cards;

    const usesHistoryInCards = cards.some(c => !c.isForecast && c.min !== null);
    box.innerHTML = `<div class="weekly-grid">${cards.map(c => c.html).join('')}</div>
        <p class="pl-muted pl-hint">${tr('trip.loc_note')}${usesHistoryInCards ? ' ' + tr('trip.legend') : ''}</p>`;
    bindTripWeatherRegionEvents(box, days, from, to);

    root.querySelector('#trip-outfit').innerHTML = outfitHtml(cards);
    root.querySelector('#trip-history-compare').innerHTML = historicalComparisonHtml(days, history_);

    // 상단 한 줄 날씨 요약(기온 범위·비 오는 날). 자료가 하나도 없으면 "맑음"으로 단정하지 않고 비워 둔다
    const known = cards.filter(c => c.min !== null);
    const wxSummaryEl = root.querySelector('#trip-wx-summary');
    if (wxSummaryEl && known.length) {
        const rainyDays = known.filter(c => c.rainy).length;
        const temp = `${Math.min(...known.map(c => c.min))}~${Math.max(...known.map(c => c.max))}°`;
        const rain = rainyDays > 0 ? tr('trip.kpi.rain.some', { n: rainyDays }) : tr('trip.kpi.rain.sunny');
        wxSummaryEl.innerHTML = ` · <b>${temp}</b> · <b class="${rainyDays > 0 ? 'is-rain' : ''}">${escapeHtml(rain)}</b>`;
    }

    // 날씨에 맞춰 추천 코스의 비 예보 배지/우천 코스 팁 갱신
    renderTripCourseBox(root, from, to);
    renderPlanPanel(root.querySelector('#trip-plan'), planTrip, { forecast, history: history_ });
}

async function submitReco(root, from, to) {
    const statusEl = root.querySelector('#trip-reco-status');
    const resultEl = root.querySelector('#trip-reco-result');
    const btn = root.querySelector('#trip-reco-submit');
    const form = root.querySelector('#trip-reco-form');

    const code = 'T-' + Date.now().toString(36).slice(-4).toUpperCase();
    const ko = (group, values) => values.map(v => trKo(group === 'hotel' ? `common.hotel.${v}` : `trip.reco.${group}.${v}`)).join(', ') || '-';
    const memo = root.querySelector('#trip-memo').value.trim();
    const note = [
        `[일정번호] ${code}`,
        `[동행] ${ko('who', readChips(form, 'who'))}`,
        `[숙소] ${ko('hotel', readChips(form, 'hotel'))}`,
        `[이동] ${ko('move', readChips(form, 'move'))}`,
        `[취향] ${ko('taste', readChips(form, 'taste'))}`,
        `[속도] ${ko('pace', readChips(form, 'pace'))}`,
        memo,
    ].filter(Boolean).join(' | ');

    try {
        btn.disabled = true;
        resultEl.innerHTML = '';
        showStatus(statusEl, tr('common.submitting'), '');
        await submitRequest({
            reservationType: 'trip',
            wechatId: root.querySelector('#trip-wechat').value.trim(),
            visitDate: `${toIso(from)} ~ ${toIso(to)}`,
            partySize: root.querySelector('#trip-party').value,
            note,
        });
        showStatus(statusEl, tr('trip.reco.done'), 'success');
        resultEl.innerHTML = wechatQrHtml(`<p class="res-fee-label">${tr('trip.reco.code')}</p><p class="res-fee-amount">${code}</p>`);
        resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (e) {
        showStatus(statusEl, tr('common.submit_fail'), 'error');
    } finally {
        btn.disabled = false;
    }
}

function bindTripInteractions(root) {
    if (!root || root.dataset.tripExtraBound) return;
    root.dataset.tripExtraBound = '1';

    root.addEventListener('click', async (e) => {
        // 상단 4대 탭 전환 (또는 KPI 카드 클릭 시 해당 탭으로 전환)
        const tabBtn = e.target.closest('[data-trip-tab]');
        if (tabBtn) {
            switchTripTab(root, tabBtn.dataset.tripTab);
            return;
        }
        // 추천 코스 일차 전환
        const dayBtn = e.target.closest('[data-trip-cday]');
        if (dayBtn) {
            courseState.dayIdx = parseInt(dayBtn.dataset.tripCday, 10) || 0;
            courseState.forceRainy = false;
            const range = readRangeFromUrl();
            if (range) renderTripCourseBox(root, range.from, range.to);
            return;
        }
        // 추천 방안 전환 (여러 날)
        const planBtn = e.target.closest('[data-trip-cplan]');
        if (planBtn) {
            courseState.planIdx = parseInt(planBtn.dataset.tripCplan, 10) || 0;
            courseState.dayIdx = 0;
            courseState.forceRainy = false;
            const range = readRangeFromUrl();
            if (range) renderTripCourseBox(root, range.from, range.to);
            return;
        }
        // 이 방안으로 일정 만들기 → 내 일정 탭에 날짜별로 고정
        const useBtn = e.target.closest('[data-trip-use-plan]');
        if (useBtn) {
            const range = readRangeFromUrl();
            if (!range) return;
            const keys = useBtn.dataset.tripUsePlan.split(',').filter(k => BLOCKS[k] || k === '-');
            const dropped = usePlan(courseAnswersFor(Math.min(dayCount(range.from, range.to), MAX_PLAN_DAYS)), keys);
            if (dropped) window.alert?.(tr('course.use_plan_trim', { n: dropped }));
            goPlan();
            return;
        }
        // 우천 실내 코스 전환 토글
        if (e.target.closest('[data-toggle-rainy]')) {
            courseState.forceRainy = !courseState.forceRainy;
            const range = readRangeFromUrl();
            if (range) renderTripCourseBox(root, range.from, range.to);
            return;
        }
        // 한국어 장소명 복사
        const copyBtn = e.target.closest('[data-copy]');
        if (copyBtn) {
            if (await copyText(copyBtn.dataset.copy)) flashLabel(copyBtn, tr('common.copied'));
            return;
        }
        // 차량 대절 / 동승 바로가기
        const charterBtn = e.target.closest('[data-go-charter]');
        if (charterBtn) {
            window.charterFocus = charterBtn.dataset.goCharter;
            if (charterBtn.dataset.date) window.charterPresetDate = charterBtn.dataset.date;
            window.showSection?.('charter');
        }
    });
}

function render() {
    const root = document.getElementById('trip-root');
    if (!root) return;
    bindChips(root);
    bindPartySteppers(root);
    bindTripInteractions(root);

    const titleEl = document.getElementById('trip-title');
    if (titleEl) titleEl.textContent = tr('trip.title');

    const range = readRangeFromUrl();
    if (range) renderResult(root, range);
    else { renderToken++; renderPicker(root); }
}

window.tripApp = { enter: render, openBriefing: openTripBriefing };

// 초기 로드 시 홈 위젯 렌더링
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderHomeTripWidget);
} else {
    renderHomeTripWidget();
}

window.addEventListener('jeju:langchange', () => {
    renderHomeTripWidget();
    if (document.getElementById('trip')?.classList.contains('active')) render();
});
// 일정 화면 안에서의 뒤로/앞으로 이동(날짜 선택 ↔ 결과)은 섹션이 바뀌지 않으므로 직접 다시 그린다
window.addEventListener('popstate', () => {
    if (window.location.pathname === '/trip' && document.getElementById('trip')?.classList.contains('active')) render();
});
