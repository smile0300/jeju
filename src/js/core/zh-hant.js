/**
 * zh-hant.js — 중국어 번체(대만) 표시 모드
 *
 * 언어 코드는 그대로 'zh'(간체 문구·모듈별 사전·시트 데이터를 그대로 씀)이고,
 * 화면에 그려진 중국어 글자를 번체(대만 표기)로 바꿔 보여 준다.
 *   - 켜짐: localStorage 'jeju_zh_script' = 'hant' (대만·홍콩·마카오 기기 언어, ?lang=tw 링크, '繁' 버튼)
 *   - 사전: hant-dict.js (tools/build-hant.mjs 로 생성) — 번체 모드일 때만 내려받음 (본토 이용자는 안 받음)
 *   - 입력칸의 값(고객이 쓴 글)은 건드리지 않는다
 */
const KEY = 'jeju_zh_script';
let conv = null;      // 변환 함수 (사전 로드 뒤)
let observer = null;
const mine = new WeakMap();   // 우리가 바꿔 넣은 글 — 감시가 다시 잡아도 또 바꾸지 않게 (무한 반복 방지)

export function isHant() {
    try { return localStorage.getItem(KEY) === 'hant'; } catch (e) { return false; }
}
export function setHantPref(on) {
    try { on ? localStorage.setItem(KEY, 'hant') : localStorage.setItem(KEY, 'hans'); } catch (e) { /* 저장 못 해도 이번 화면은 바뀜 */ }
}
/** 기기 언어가 번체권인지 (zh-TW·zh-HK·zh-MO·zh-Hant) */
export function deviceIsHant() {
    const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (const l of langs) {
        const c = String(l).toLowerCase();
        if (c.startsWith('zh')) return /hant|tw|hk|mo/.test(c);
    }
    return false;
}
/** 저장된 선택이 없을 때만 기기 언어로 정한다 */
export function hantPrefOrDevice() {
    try { const v = localStorage.getItem(KEY); if (v) return v === 'hant'; } catch (e) { /* 무시 */ }
    return deviceIsHant();
}

function buildConverter(d) {
    const pairs = (s) => s ? s.split('|').map(p => { const i = p.indexOf(' '); return [p.slice(0, i), p.slice(i + 1)]; }) : [];
    const chars = new Map();
    for (let i = 0; i < d.CHARS.length; i += 2) chars.set(d.CHARS[i], d.CHARS[i + 1]);
    const twChars = new Map();
    for (let i = 0; i < d.TW_CHARS.length; i += 2) twChars.set(d.TW_CHARS[i], d.TW_CHARS[i + 1]);
    const phrases = new Map(pairs(d.PHRASES));
    const tw = new Map(pairs(d.TW));
    const maxLen = (m) => Math.max(1, ...[...m.keys()].map(k => k.length));
    const pMax = maxLen(phrases), tMax = maxLen(tw);
    // 최장일치: 단어표에 있으면 단어째, 아니면 글자표
    const run = (text, dict, max, charMap) => {
        let out = '';
        for (let i = 0; i < text.length;) {
            let hit = false;
            for (let L = Math.min(max, text.length - i); L >= 2; L--) {
                const v = dict.get(text.substr(i, L));
                if (v !== undefined) { out += v; i += L; hit = true; break; }
            }
            if (!hit) { const c = text[i]; out += (charMap && charMap.get(c)) || c; i++; }
        }
        return out;
    };
    const HAN = /[㐀-鿿]/;
    return (text) => {
        if (!text || !HAN.test(text)) return text;
        return run(run(text, phrases, pMax, chars), tw, tMax, twChars);
    };
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT']);
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-tooltip'];

function convertNode(node) {
    if (node.nodeType === 3) {
        const p = node.parentNode;
        if (!p || SKIP.has(p.nodeName) || (p.closest && p.closest('[data-no-hant],[contenteditable="true"]'))) return;
        if (mine.get(node) === node.nodeValue) return;
        const v = conv(node.nodeValue);
        if (v !== node.nodeValue) node.nodeValue = v;
        mine.set(node, v);
        return;
    }
    if (node.nodeType !== 1 || SKIP.has(node.nodeName) || node.hasAttribute('data-no-hant')) return;
    for (const a of ATTRS) {
        const old = node.getAttribute(a);
        if (old) { const v = conv(old); if (v !== old) node.setAttribute(a, v); }
    }
    // 버튼형 input 의 글자는 화면 문구 (입력칸 값은 고객 글이라 그대로)
    if (node.nodeName === 'INPUT' && /^(button|submit|reset)$/i.test(node.type) && node.value) {
        const v = conv(node.value); if (v !== node.value) node.value = v;
    }
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = walker.nextNode())) {
        if (n.nodeType === 1) {
            if (SKIP.has(n.nodeName)) continue;
            for (const a of ATTRS) {
                const old = n.getAttribute(a);
                if (old) { const v = conv(old); if (v !== old) n.setAttribute(a, v); }
            }
        } else convertNode(n);
    }
}

function convertTitle() {
    const v = conv(document.title);
    if (v !== document.title) document.title = v;
}

/** 번체 모드 시작 (사전을 받아 지금 화면을 바꾸고, 이후 새로 그려지는 글도 계속 바꿈) */
export async function enableHant() {
    if (!conv) conv = buildConverter(await import('./hant-dict.js'));
    if (!document.body) await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
    convertNode(document.body);
    convertTitle();
    if (observer) return;
    observer = new MutationObserver(muts => {
        for (const m of muts) {
            if (m.type === 'characterData') convertNode(m.target);
            else if (m.type === 'attributes') { const el = m.target, a = m.attributeName, old = el.getAttribute(a); if (old) { const v = conv(old); if (v !== old) el.setAttribute(a, v); } }
            else m.addedNodes.forEach(convertNode);
        }
        convertTitle();
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    // alert·confirm·prompt 문구도 (t() 결과가 그대로 넘어옴)
    ['alert', 'confirm', 'prompt'].forEach(fn => {
        const orig = window[fn].bind(window);
        window[fn] = (msg, ...rest) => orig(conv(String(msg ?? '')), ...rest);
    });
}

/** 번체 모드에서 쓰는 변환 함수 (없으면 그대로) — 공유 문구 등 화면 밖 글에 */
export function toHant(text) {
    return conv && isHant() ? conv(text) : text;
}
