// 여행 설정 한 곳: 추천 코스 질문(course.js)과 여행 브리핑 '내 일정' 설정(itinerary-view.js)이 같이 읽고 쓴다.
// 사용자가 직접 고른 값만 저장한다(기본값은 넣지 않음) → 다른 화면에서 '이미 답한 것'으로 그대로 쓸 수 있다.
// { hotel, arrive: 'am'|'pm'|'eve', depart, pace: 1|3|5, move: 'bus'|'taxi'|'charter', plan: { keys, at } }

const KEY = 'jeju_trip_profile_v1';
const WIZ_KEY = 'jeju_course_wiz_v1';           // 코스 질문 답 (course.js가 쓴다, 여기서는 읽기만)
const SAVED_TRIP_KEY = 'jeju_saved_trip_v1';    // 여행 브리핑 날짜 (trip.js가 쓴다)
const PENDING_KEY = 'jeju_plan_pending_v1';     // '이 방안으로 일정 만들기' → 내 일정이 받아 갈 날짜별 장소

const HOTELS = ['jeju', 'hamdeok', 'aewol', 'jungmun', 'seogwipo', 'east'];
const TIMES = ['am', 'pm', 'eve'];
const PACE_NUM = { relaxed: 1, normal: 3, packed: 5 };
const NUM_PACE = { 1: 'relaxed', 3: 'normal', 5: 'packed' };
const MOVES = ['bus', 'taxi', 'charter'];

const get = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch (e) { return fb; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 불가 환경 */ } };

export function readProfile() {
    const p = get(KEY, {});
    return p && typeof p === 'object' ? p : {};
}

/** 값을 바꾼다. null·undefined면 그 항목을 지운다(모른다·안 정했다) */
export function setProfile(patch) {
    const p = readProfile();
    for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined) delete p[k]; else p[k] = v;
    }
    put(KEY, p);
}

/** 코스 질문 답 하나 → 설정 (설정에 없는 질문이면 null) */
export function profilePatchFromAnswer(id, v) {
    if (id === 'hotel') return { hotel: HOTELS.includes(v) ? v : null };
    if (id === 'arrive' || id === 'depart') return { [id]: TIMES.includes(v) ? v : null };
    if (id === 'pace') return { pace: PACE_NUM[v] ?? null };
    if (id === 'move') return { move: MOVES.includes(v) ? v : null };
    return null;
}

/** 설정 → 코스 질문 답 (설정에 있는 것만) */
export function answersFromProfile(p = readProfile()) {
    const a = {};
    if (HOTELS.includes(p.hotel)) a.hotel = p.hotel;
    if (TIMES.includes(p.arrive)) a.arrive = p.arrive;
    if (TIMES.includes(p.depart)) a.depart = p.depart;
    if (NUM_PACE[p.pace]) a.pace = NUM_PACE[p.pace];
    if (MOVES.includes(p.move)) a.move = p.move;
    return a;
}

/** 설정 → '내 일정' 엔진 설정 (설정에 있는 것만. 대절은 택시처럼 계산) */
export function itineraryFromProfile(p = readProfile()) {
    const s = {};
    if (HOTELS.includes(p.hotel)) s.hotel = p.hotel;
    if (TIMES.includes(p.arrive)) s.arrive = p.arrive;
    if (TIMES.includes(p.depart)) s.depart = p.depart;
    if (NUM_PACE[p.pace]) s.pace = p.pace;
    if (MOVES.includes(p.move)) s.move = p.move === 'charter' ? 'taxi' : p.move;
    return s;
}

/** 여행 브리핑에 저장된 날짜가 아직 끝나지 않았으면 { days, at } */
export function savedTripDays() {
    const t = get(SAVED_TRIP_KEY, null);
    const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
    const from = parse(t?.from), to = parse(t?.to);
    if (!from || !to || to < from) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (to < today) return null;
    return { days: Math.round((to - from) / 86400000) + 1, at: t.at || 0 };
}

/** 여행 브리핑에서 쓸 코스 답: 코스 질문 답(누구와·취향) + 설정 + 여행 날짜 일수 */
export function courseAnswersFor(days) {
    const wiz = get(WIZ_KEY, null);
    const base = wiz && typeof wiz.answers === 'object' ? { ...wiz.answers } : {};
    return { ...base, ...answersFromProfile(), days: String(days) };
}

/** '이 방안으로 일정 만들기': 날짜별 장소 id 목록을 남겨 두면 '내 일정'이 그 여행에 맞춰 받아 간다 */
export function writePendingPlan(dayIds) { put(PENDING_KEY, { days: dayIds, at: Date.now() }); }
export function takePendingPlan() {
    const p = get(PENDING_KEY, null);
    try { localStorage.removeItem(PENDING_KEY); } catch (e) { /* 무시 */ }
    return p && Array.isArray(p.days) ? p : null;
}
