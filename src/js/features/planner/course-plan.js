// 추천 코스 방안 만들기 — 코스 페이지(course.js)와 여행 브리핑 추천 코스 탭(trip.js)이 같은 방식으로 쓴다.
// a = 코스 질문 답 { days, arrive, depart, with, hotel, concepts, move, pace } (빠진 항목은 기본값)
import { tr, pick } from './strings.js';
import { BLOCKS } from '../../../data/courses.js';
import { COURSE_HOTEL_KEYS, fitDay, hotelLegs, hhmm, FLIGHT_ARRIVE, FLIGHT_DEPART, ARRIVE_READY, DEPART_BEFORE } from './course-view.js';
import { buildPlans } from './course-match.js';
import { readWish, writeWish, WISH_MAX } from './wishlist.js';
import { setProfile, writePendingPlan } from './trip-profile.js';

export const MOVE_BUDGET = { bus: 3, taxi: 4, charter: 4 };      // 이동수단 → 예산 단계 (4부터 택시 기준 비용)
export const PACE_VALUE = { relaxed: 1.5, normal: 3, packed: 4.5 };

export const daysOf = (a) => Number(a.days) || 1;
export const hotelKeyOf = (a) => (COURSE_HOTEL_KEYS.includes(a.hotel) ? a.hotel : 'jeju');
export const budgetOf = (a) => MOVE_BUDGET[a.move] || 3;
export const shortTitle = (b) => pick(b.title).split(/[:：]/)[0].trim();

export function prefsOf(a) {
    const concepts = (a.concepts || []).filter(c => c !== 'any');
    const pace = a.pace ? PACE_VALUE[a.pace] : a.with === 'parents' ? PACE_VALUE.relaxed : 3;
    return {
        pace, budget: budgetOf(a), concepts, companion: a.with || 'all',
        hotel: COURSE_HOTEL_KEYS.includes(a.hotel) ? a.hotel : null,
    };
}

/**
 * 날짜별 하루 틀: 첫날은 공항에서 착륙 뒤 출발, 마지막 날은 이륙 2시간 전까지 공항 도착.
 * 저녁 도착·오전 출발이면 그날은 코스 없이 이동만(skip). 비행기 시각을 모르면 오전 도착·저녁 출발로 본다.
 * 가운데 날과 당일치기는 null (오전 10시 숙소 출발 → 숙소 복귀)
 */
export function dayFramesOf(a) {
    const D = daysOf(a);
    if (D < 2) return [null];
    const ar = FLIGHT_ARRIVE[a.arrive] ? a.arrive : 'am';
    const de = FLIGHT_DEPART[a.depart] ? a.depart : 'eve';
    return Array.from({ length: D }, (_, i) => {
        if (i === 0) return { kind: 'arrive', from: 'airport', to: 'hotel', landAt: FLIGHT_ARRIVE[ar], start: FLIGHT_ARRIVE[ar] + ARRIVE_READY, skip: ar === 'eve', assumed: ar !== a.arrive };
        if (i === D - 1) return { kind: 'depart', from: 'hotel', to: 'airport', deadline: FLIGHT_DEPART[de] - DEPART_BEFORE, skip: de === 'am', assumed: de !== a.depart };
        return null;
    });
}
export const courseDaysOf = (a) => dayFramesOf(a).filter(f => !f?.skip).length;

/**
 * 코스 일수만큼 고른 하루 코스를 여행 날짜에 놓는다 ('-' = 이동만 하는 날).
 * 도착하는 날·떠나는 날에는 공항·숙소를 오가는 시간이 가장 짧은 코스를 놓고(우도는 배 시간 때문에 제외),
 * 나머지는 원래 순서(섬 한 바퀴)대로 가운데 날에 채운다.
 */
export function planDaysOf(a, blocks) {
    const frames = dayFramesOf(a);
    const hk = hotelKeyOf(a);
    const pool = [...blocks];
    const keys = frames.map(f => (f?.skip ? '-' : null));
    const endsMin = (k, f) => {
        const h = hotelLegs(fitDay(BLOCKS[k], hk, f), hk, f);
        return h ? (h.out.min || 0) + (h.back.min || 0) : Infinity;
    };
    frames.forEach((f, i) => {
        if (!f || f.skip) return;
        const cands = pool.filter(k => BLOCKS[k].transport !== 'udo');
        if (!cands.length) return;
        const best = cands.reduce((x, k) => (endsMin(k, f) < endsMin(x, f) ? k : x));
        keys[i] = best;
        pool.splice(pool.indexOf(best), 1);
    });
    return keys.map(k => k || pool.shift());
}

/** 여러 날 방안 n개 (날짜별 코스 키 배열, '-' = 이동만). 당일치기이거나 관광할 날이 없으면 [] */
export function plansFor(a, n = 3) {
    const c = courseDaysOf(a);
    if (daysOf(a) < 2 || c === 0) return [];
    return buildPlans(c, prefsOf(a), n).map(b => planDaysOf(a, b));
}

// 그 날 이름: 코스 짧은 제목, 이동만 하는 날은 '도착·체크인' / '체크아웃·공항'
export const dayName = (k, i) => (BLOCKS[k] ? shortTitle(BLOCKS[k]) : tr(i === 0 ? 'course.day_arrive_only' : 'course.day_depart_only'));
// 저장된 일정 키와 지금 답이 어긋나면(날 수가 다르면) 틀 없이 보여준다
export const framesForOf = (a, keys) => { const f = dayFramesOf(a); return f.length === keys.length ? f : keys.map(() => null); };

/** 도착하는 날·떠나는 날 안내 한 줄 */
export function frameNoteHtml(frame, shown, total) {
    if (!frame) return '';
    const base = frame.kind === 'arrive'
        ? tr('course.frame.arrive', { t: hhmm(frame.landAt), s: hhmm(frame.start) })
        : tr('course.frame.depart', { t: hhmm(frame.deadline) });
    const trim = shown < total ? ` ${tr('course.frame.trim', { n: shown, m: total })}` : '';
    const assumed = frame.assumed ? `<small>${tr('course.frame.assumed')}</small>` : '';
    return `<p class="pl-frame-note"><i class="ph-duotone ph-airplane-tilt"></i> <span>${base}${trim}${assumed}</span></p>`;
}

/**
 * '이 방안으로 일정 만들기': 방안의 장소(도착·떠나는 날은 시간 안에 가는 곳만)를 담고,
 * 날짜별 배치를 남겨 두면 '내 일정'이 여행 날짜에 맞춰 그대로 고정한다. 반환: 찜 한도 때문에 빠진 예전 항목 수
 */
export function usePlan(a, keys) {
    const frames = framesForOf(a, keys);
    const hk = hotelKeyOf(a);
    const days = keys.map((k, i) => (BLOCKS[k]
        ? fitDay(BLOCKS[k], hk, frames[i]).stops.map(s => ({ id: `stop:${s.name.ko}`, k: 'stop', key: s.name.ko, name: s.name }))
        : []));
    const items = [];
    const seen = new Set();
    days.flat().forEach(x => { if (!seen.has(x.id)) { seen.add(x.id); items.push(x); } });
    // 방안 장소를 앞에 (찜 한도를 넘으면 예전 항목부터 빠진다)
    const list = [...items, ...readWish().filter(x => !seen.has(x.id))];
    writeWish(list);
    writePendingPlan(days.map(d => d.map(x => x.id)));
    setProfile({ plan: { keys, at: Date.now() } });
    return Math.max(0, list.length - WISH_MAX);
}
