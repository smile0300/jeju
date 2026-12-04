/**
 * 분실신고 데이터를 받아서 구글 드라이브에 이미지를 저장하고 시트에 기록하는 GAS 스크립트
 * [설정 방법]
 * 1. 구글 시트 -> 확장 프로그램 -> Apps Script
 * 2. 아래 코드를 복합하여 붙여넣고 SHEET_ID와 FOLDER_ID(선택)를 입력하세요.
 * 3. [배포] -> [배포 관리] -> 기존 배포 [편집] -> 버전: 새 버전 (주소가 바뀌지 않음)
 *
 * [스크립트 속성] (프로젝트 설정 → 스크립트 속성)
 * - GAS_SHARED_SECRET : Cloudflare 환경변수와 같은 값. 설정하면 Cloudflare를 거치지 않은 직접 요청을 거절한다.
 *                       (비워 두면 예전처럼 누구나 접수 가능 — 배포 순서 맞추는 동안만)
 * - ADMIN_LOOKUP_SECRET : 관리자 페이지 조회·수정용
 * - PHOTO_FOLDER_ID   : 사진 폴더 ID (없으면 FOLDER_NAME으로 찾아서 자동 저장)
 * - LEDGER_SHEET_ID   : 정산표를 다른 스프레드시트로 옮겼을 때 그 ID (없으면 운영 시트의 '정산표' 탭)
 */

var SHEET_ID = '1M5dzVG2_iWtVkL-hlYSWaS-Sjw_3z0PwAkmBn_G1XAA';
var FOLDER_NAME = 'Jeju_Lost_Photos'; // 이미지가 저장될 드라이브 폴더 이름

// 관리자 앱 알림을 보낼 Cloudflare Worker 주소
var WORKER_NOTIFY_URL = 'https://jeju-weather-alerts.smile0300.workers.dev/api/notify-admin';

// LostReport 번역 칸: 헤더 이름이 있으면 그 열, 없으면 예전 위치(V=22, W=23)
var LOST_KO_HEADER = 'Desc_ko';
var LOST_SRC_HEADER = 'Desc_src';
var LOST_KO_COL = 22;
var LOST_SRC_COL = 23;

var LOST_REPORT_HEADERS = [
  'Timestamp', 'ItemCategory', 'City', 'Specifics', 'RegionCategory', 'Date', 'Time',
  'DetailLocation', 'HotelName', 'HotelBooker', 'HotelDates',
  'CarNumber', 'BoardLoc', 'BoardTime', 'AlightLoc', 'AlightTime',
  'PhotoURL', 'WechatId', 'UserAgent', 'Labels'
];

// 번체 고객인지 (tools/minwon24.js 가 안내 멘트를 번체로 고름) — UA 언어 zh_TW/HK/MO, 대만·홍콩·마카오 지명,
// 또는 고객이 쓴 글에 번체 전용 글자가 간체 전용 글자보다 많을 때 (台·里·后·表처럼 양쪽에서 쓰는 글자는 뺌)
var TRAD_ONLY_ = '們個這說處號機場遺錢車鑰飯點東過還經關問請謝麼從現發時間電話門館區縣鄉寫對應沒見錯樓買賣藍綠黃紅頭臉鏡衛視聽讀護證開書邊會來為與給幫筆記灣學實將當萬達帶夾銀鐵線單華國歲張計舊顏氣魚雙';
var SIMP_ONLY_ = '们个这说处号机场遗钱车钥饭点东过还经关问请谢么从现发时间电话门馆区县乡写对应没见错楼买卖蓝绿黄红头脸镜卫视听读护证开书边会来为与给帮笔记湾学实将当万达带夹银铁线单华国岁张计旧颜气鱼双';
function isTraditional_(text, ua) {
  if (/zh[_-](TW|HK|MO)|zh[_-]Hant/i.test(String(ua || ''))) return true;
  var s = String(text || '');
  if (/台灣|臺灣|台湾|香港|澳門|澳门/.test(s)) return true;
  var t = 0, m = 0;
  for (var i = 0; i < s.length; i++) {
    if (TRAD_ONLY_.indexOf(s[i]) !== -1) t++;
    else if (SIMP_ONLY_.indexOf(s[i]) !== -1) m++;
  }
  return t >= 2 && t > m;
}
var RESERVATION_HEADERS = [
  'Timestamp', 'ReservationType', 'WechatId',
  'PreferredStore', 'VisitDate', 'PartySize', 'RequestNote', 'UserAgent', 'BookerName', 'AltTime'
];

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** 관리자(Admin) FCM 푸시 알림 전송 */
function notifyAdmin(title, body) {
  try {
    var options = {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ title: title, body: body }),
      muteHttpExceptions: true
    };
    UrlFetchApp.fetch(WORKER_NOTIFY_URL, options);
  } catch (err) {
    console.warn('[notifyAdmin] 알림 전송 실패 (주요 기능에 영향 없음):', err.message);
  }
}

/** Cloudflare만 아는 비밀값이 맞는지 (스크립트 속성이 비어 있으면 통과) */
function publicRequestAllowed_(data) {
  var secret = PropertiesService.getScriptProperties().getProperty('GAS_SHARED_SECRET');
  return !secret || data._secret === secret;
}

function headerRow_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (!lastCol) return [];
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return h ? h.toString().trim() : ''; });
}

/** 헤더 행에 없는 열 이름을 맨 오른쪽에 추가 (기존 열 위치는 건드리지 않음) */
function ensureHeaders_(sheet, names) {
  var headers = headerRow_(sheet);
  var missing = names.filter(function (n) { return headers.indexOf(n) === -1; });
  if (missing.length) {
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    headers = headers.concat(missing);
  }
  return headers;
}

/** 헤더 이름 순서대로 한 줄을 만든다 */
function rowByHeaders_(headers, rowData) {
  return headers.map(function (h) { return rowData[h] !== undefined ? rowData[h] : ''; });
}

/**
 * A열 기준 마지막 행 다음 줄에 한 줄을 한 번에 쓴다.
 * (아래쪽에 수식이 깔려 있어도 appendRow처럼 맨 밑으로 밀리지 않게 A열로 판단)
 * 잠금 안에서 '빈 행 찾기 + 쓰기'를 같이 해서 동시 접수가 같은 행을 덮어쓰지 않게 한다.
 */
function writeRowAtEnd_(sheet, row) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var lastRow = sheet.getLastRow();
    var target = 1;
    if (lastRow > 0) {
      var colA = sheet.getRange(1, 1, lastRow, 1).getValues();
      for (var i = colA.length - 1; i >= 0; i--) {
        if (colA[i][0] !== '') { target = i + 2; break; }
      }
    }
    sheet.getRange(target, 1, 1, row.length).setValues([row]);
    return target;
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);

    // 관리자 페이지 수정 (functions/api/admin/sheet.js) — 관리자 키로 따로 인증
    if (data.type === 'admin_update') return adminUpdate(data);
    if (data.type === 'admin_lost_update') return adminLostUpdate(data);
    if (data.type === 'admin_lost_to_proxy') return adminLostToProxy(data);
    if (data.type === 'admin_ledger_save') return adminLedgerSave(data);
    if (data.type === 'admin_res_update') return adminResUpdate(data);

    // 작업 큐 (workers/task-triage) — TASK_SECRET으로 따로 인증
    if (/^(task_list|task_get|task_update|task_append|lost_get|lost_update|lost_pending|lost_contact|focus_list|proxy_list|proxy_update|res_list|res_update|health_get|health_set|heartbeat|private_purge)$/.test(data.type)) {
      return handleTaskQueue_(data);
    }

    if (!publicRequestAllowed_(data)) return json_({ result: 'error', message: 'forbidden' });

    // 동승 달력 · 코스/대절 시트 준비 (planner.js)
    if (data.type === 'planner_setup' || data.type === 'course_log' || String(data.type || '').indexOf('carpool_') === 0) {
      return handlePlanner(data);
    }

    if (data.type === 'proxy_pickup') return handleProxyPickup_(data);
    if (data.type === 'lost_report') return handleLostReport_(data);
    if (data.type === 'lost_plan') return handleLostPlan_(data);
    if (data.type === 'reservation') return handleReservation_(data);
    if (data.type === 'event_order') return handleEventOrder_(data);
    if (data.type === 'event_busy') return handleEventBusy_(data);
    if (data.type === 'feature' || data.type === 'customer_service' || data.type === 'cctv_apply') {
      return handleSimpleForm_(data);
    }
    return json_({ result: 'error', message: 'Unknown type' });
  } catch (err) {
    return json_({ result: 'error', message: err.toString() });
  }
}

/**
 * 작업 큐 시트 (위챗 접수 → 운영자가 등록 → Jev 판정 → Claude 처리)
 * 스크립트 속성: TASK_SHEET_ID (작업 큐 스프레드시트 ID), TASK_SECRET (Worker와 같은 값)
 * - task_list   : { status: '대기' } → 그 상태의 행 목록 (상태 칸이 비어 있으면 '대기'로 본다)
 * - task_get    : { row: 3 } → 그 한 줄 (고객 후보 페이지용, Worker /match 가 필요한 칸만 골라 공개)
 * - task_update : { row: 3, fields: { '상태': '처리가능', ... } } → 헤더 이름 기준으로 칸만 덮어쓴다
 * - task_append : { fields: {...} } → 맨 아래에 한 줄 추가 ('참고' 값이 이미 있으면 추가하지 않음)
 * - lost_get    : { row: 612 } → 운영 시트 LostReport 한 줄 (연락처·기기 정보는 빼고 돌려준다)
 * - lost_update : { row: 612, fields: { '경찰접수번호': 'L2026…' } } → LOST_WRITABLE_HEADERS 칸만 (없으면 맨 오른쪽에 추가)
 * - lost_pending: { limit: 3 } → 아직 작업 큐에 없는 LostReport 행 번호 (스크립트 속성 LOST_TRIAGE_FROM 행부터, 기본 612)
 */
var LOST_PRIVATE_HEADERS = ['WechatId', 'UserAgent', 'PhotoURL', 'HotelBooker', 'CarNumber', 'hotelRoom'];
var LOST_WRITABLE_HEADERS = ['경찰접수번호', '경찰접수일', '경찰관서', '위챗친구', '집중안내'];
var PROXY_WRITABLE_HEADERS = ['위챗안내'];
var RES_WRITABLE_HEADERS = ['위챗안내'];
function handleTaskQueue_(data) {
  var props = PropertiesService.getScriptProperties();
  var secret = String(props.getProperty('TASK_SECRET') || '').trim();
  var given = String(data._secret || '').trim();
  // 어느 쪽이 틀렸는지 알 수 있게 길이만 알려 준다 (값은 절대 돌려주지 않음)
  if (!secret) return json_({ result: 'error', message: 'task forbidden: 스크립트 속성 TASK_SECRET 없음' });
  if (given !== secret) {
    return json_({ result: 'error', message: 'task forbidden: 값 불일치 (받은 길이 ' + given.length + ', 설정 길이 ' + secret.length + ')' });
  }

  if (data.type === 'private_purge') return json_(purgePrivatePhotos_(!!data.dry));

  if (data.type === 'lost_get') {
    var lostSheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
    var lostRow = parseInt(data.row, 10);
    if (!lostSheet || !(lostRow >= 2) || lostRow > lostSheet.getLastRow()) return json_({ result: 'error', message: 'bad row' });
    var lostHeaders = headerRow_(lostSheet);
    var lostValues = lostSheet.getRange(lostRow, 1, 1, lostHeaders.length).getDisplayValues()[0];
    var fields = {};
    var photoIds = [];
    lostHeaders.forEach(function (h, c) {
      var v = String(lostValues[c] || '').trim();
      // 사진은 주소 대신 드라이브 파일 ID만 따로 (경찰 신고서 첨부용)
      if (h === 'PhotoURL') photoIds = (v.match(/[-\w]{25,}/g) || []);
      if (!h || LOST_PRIVATE_HEADERS.indexOf(h) !== -1) return;
      if (v && v !== '#N/A') fields[h] = v;
    });
    // 장소 칸은 자동번역이 없어 중국어 그대로 → 경찰 신고서(한자는 ?로 깨짐)용으로 한국어 번역을 같이 준다
    var ko = {};
    ['DetailLocation', 'HotelName', 'BoardLoc', 'AlightLoc', 'City'].forEach(function (h) {
      if (fields[h]) ko[h] = /[㐀-鿿]/.test(fields[h]) ? MY_DEEPL(fields[h], 'ko') : fields[h];
    });
    return json_({ result: 'success', row: lostRow, fields: fields, ko: ko, photoIds: photoIds.slice(0, 3) });
  }

  // 경찰 접수 후 고객 위챗 안내용 — 위챗 ID 한 칸만 (tools/minwon24.js wechat 이 바로 발송에 쓰고 출력하지 않음)
  if (data.type === 'lost_contact') {
    var cSheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
    var cRow = parseInt(data.row, 10);
    if (!cSheet || !(cRow >= 2) || cRow > cSheet.getLastRow()) return json_({ result: 'error', message: 'bad row' });
    var cHeaders = headerRow_(cSheet);
    var cVals = cSheet.getRange(cRow, 1, 1, cHeaders.length).getDisplayValues()[0];
    var cGet = function (h) { var i = cHeaders.indexOf(h); return i === -1 ? '' : String(cVals[i] || '').trim(); };
    // plan·pay·friend: 친구 수락 뒤 보내는 안내 멘트를 고르는 데 쓴다 (tools/minwon24.js friends)
    // tw: 번체로 접수한 고객(대만·홍콩) → 안내도 번체로
    var cText = cHeaders.filter(function (h) { return ['UserAgent', 'PhotoURL', 'WechatId'].indexOf(h) === -1; }).map(cGet).join(' ');
    return json_({ result: 'success', wechatId: cGet('WechatId'), plan: cGet('찾기상품'), pay: cGet('결제상태'), friend: cGet('위챗친구'),
      tw: isTraditional_(cText, cGet('UserAgent')) });
  }

  // 사이트 점검(Worker 크론) 상태와 PC 자동화 생존 신호 — 스크립트 속성에 JSON으로 둔다
  // health_get → { state, hb: { pc: {at, wechat} } } / health_set { state } / heartbeat { name, info }
  if (data.type === 'health_get') {
    var hProps = PropertiesService.getScriptProperties();
    var parse = function (k) { try { return JSON.parse(hProps.getProperty(k) || 'null'); } catch (e) { return null; } };
    return json_({ result: 'success', state: parse('HEALTH_STATE') || {}, hb: { pc: parse('HB_PC') } });
  }
  if (data.type === 'health_set') {
    PropertiesService.getScriptProperties().setProperty('HEALTH_STATE', JSON.stringify(data.state || {}).slice(0, 8000));
    return json_({ result: 'success' });
  }
  if (data.type === 'heartbeat') {
    var hbName = String(data.name || '').replace(/\W/g, '').toUpperCase().slice(0, 20);
    if (!hbName) return json_({ result: 'error', message: 'name 없음' });
    PropertiesService.getScriptProperties().setProperty('HB_' + hbName, JSON.stringify({ at: Date.now(), info: data.info || {} }).slice(0, 2000));
    return json_({ result: 'success' });
  }

  // 대리수령(SuccessStories) 위챗 자동 안내용 (tools/minwon24.js proxy)
  // proxy_list  : { from: 60 } → 그 번호 이후 케이스의 단계·위챗 ID·물건·공개 노트·위챗안내 기록 (위챗 ID는 발송에만 쓰고 출력하지 않음)
  // proxy_update: { caseId, fields: { '위챗안내': … } } → PROXY_WRITABLE_HEADERS 칸만
  if (data.type === 'proxy_list') {
    var pSheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('SuccessStories');
    if (!pSheet || pSheet.getLastRow() < 2) return json_({ result: 'success', cases: [] });
    var pHeaders = headerRow_(pSheet);
    var pVals = pSheet.getRange(2, 1, pSheet.getLastRow() - 1, pHeaders.length).getDisplayValues();
    var pFrom = parseInt(data.from, 10) || 0;
    var pGet = function (r, h) { var i = pHeaders.indexOf(h); return i === -1 ? '' : String(r[i] || '').trim(); };
    var cases = [];
    pVals.forEach(function (r) {
      var id = pGet(r, 'CaseId');
      var num = parseInt((id.match(/(\d+)\s*$/) || [])[1], 10);
      if (!(num >= pFrom)) return;
      cases.push({
        caseId: id, num: num, step: pGet(r, 'Step'), wechatId: pGet(r, 'WeChatId'),
        item: pGet(r, 'Item') || pGet(r, 'Item_zh'), note: pGet(r, 'Note'),
        tw: isTraditional_(pHeaders.filter(function (h) { return !/^(UserAgent|WeChatId|ItemImg|PassportPhoto|ReservationPhoto)$|_(zh|en)$/.test(h); })
          .map(function (h) { return pGet(r, h); }).join(' '), pGet(r, 'UserAgent')),
        notice: pGet(r, '위챗안내')
      });
    });
    return json_({ result: 'success', cases: cases });
  }
  if (data.type === 'proxy_update') {
    var puSheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('SuccessStories');
    var puId = String(data.caseId || '').trim().toLowerCase();
    var puNames = Object.keys(data.fields || {}).filter(function (h) { return PROXY_WRITABLE_HEADERS.indexOf(h) !== -1; });
    if (!puSheet || !puId || !puNames.length) return json_({ result: 'error', message: 'bad case or fields' });
    var puLock = LockService.getScriptLock();
    puLock.waitLock(10000);
    try {
      var puHeaders = ensureHeaders_(puSheet, puNames);
      var ids = puSheet.getRange(2, puHeaders.indexOf('CaseId') + 1, puSheet.getLastRow() - 1, 1).getDisplayValues();
      var puRow = -1;
      for (var q = 0; q < ids.length; q++) if (String(ids[q][0]).trim().toLowerCase() === puId) { puRow = q + 2; break; }
      if (puRow === -1) return json_({ result: 'error', message: puId + ' 없음' });
      puNames.forEach(function (h) { puSheet.getRange(puRow, puHeaders.indexOf(h) + 1).setValue(data.fields[h]); });
    } finally {
      puLock.releaseLock();
    }
    return json_({ result: 'success' });
  }

  // 예약(Reservation) 위챗 자동 안내용 (tools/minwon24.js res)
  // res_list  : { from: 행 } → 그 행 이후 예약의 진행 단계·위챗 ID·유형·매장·날짜·인원·위챗안내 기록 + last(마지막 행)
  //             확정·불가(2·3) 안내를 아직 안 보낸 행만 안내메모(한국어)를 고객 언어로 번역해 준다
  // res_update: { row, fields: { '위챗안내': … } } → RES_WRITABLE_HEADERS 칸만
  if (data.type === 'res_list') {
    var rSheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Reservation');
    if (!rSheet || rSheet.getLastRow() < 2) return json_({ result: 'success', last: 1, rows: [] });
    var rHeaders = headerRow_(rSheet);
    var rLast = rSheet.getLastRow();
    var rFrom = Math.max(2, parseInt(data.from, 10) || 2);
    var rRows = [];
    if (rFrom <= rLast) {
      var rVals = rSheet.getRange(rFrom, 1, rLast - rFrom + 1, rHeaders.length).getDisplayValues();
      var rGet = function (r, h) { var i = rHeaders.indexOf(h); return i === -1 ? '' : String(r[i] || '').trim(); };
      rVals.forEach(function (r, i) {
        if (!rGet(r, 'Timestamp') && !rGet(r, 'WechatId')) return;
        var step = parseInt(rGet(r, '진행'), 10) || 1;
        var sentStep = parseInt((rGet(r, '위챗안내').match(/^s(\d)/) || [])[1], 10) || 0;
        var tw = isTraditional_([rGet(r, 'PreferredStore'), rGet(r, 'RequestNote'), rGet(r, 'BookerName')].join(' '), rGet(r, 'UserAgent'));
        var memo = rGet(r, '안내메모');
        rRows.push({
          row: rFrom + i, step: step, type: rGet(r, 'ReservationType'), wechatId: rGet(r, 'WechatId'),
          store: rGet(r, 'PreferredStore'), date: rGet(r, 'VisitDate'), party: rGet(r, 'PartySize'),
          tw: tw, notice: rGet(r, '위챗안내'),
          memo: memo && (step === 2 || step === 3) && sentStep < step ? MY_DEEPL(memo, tw ? 'zh-tw' : 'zh') : ''
        });
      });
    }
    return json_({ result: 'success', last: rLast, rows: rRows });
  }
  if (data.type === 'res_update') {
    var ruSheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Reservation');
    var ruRow = parseInt(data.row, 10);
    var ruNames = Object.keys(data.fields || {}).filter(function (h) { return RES_WRITABLE_HEADERS.indexOf(h) !== -1; });
    if (!ruSheet || !(ruRow >= 2) || ruRow > ruSheet.getLastRow() || !ruNames.length) return json_({ result: 'error', message: 'bad row or fields' });
    var ruLock = LockService.getScriptLock();
    ruLock.waitLock(10000);
    try {
      var ruHeaders = ensureHeaders_(ruSheet, ruNames);
      ruNames.forEach(function (h) { ruSheet.getRange(ruRow, ruHeaders.indexOf(h) + 1).setValue(data.fields[h]); });
    } finally {
      ruLock.releaseLock();
    }
    return json_({ result: 'success' });
  }

  // 19.9 집중 찾기 결과 안내 대기 (tools/minwon24.js focus): 관리자가 '집중결과'를 넣었고 '집중안내'가 빈 행
  // → { rows: [{ row, result, memo(번역), tw }] } — 메모(한국어)는 고객 언어(간체/번체)로 번역해 준다
  if (data.type === 'focus_list') {
    var fSheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
    var fHeaders = headerRow_(fSheet);
    var fRes = fHeaders.indexOf('집중결과');
    if (!fSheet || fRes === -1 || fSheet.getLastRow() < 2) return json_({ result: 'success', rows: [] });
    var fVals = fSheet.getRange(2, 1, fSheet.getLastRow() - 1, fHeaders.length).getDisplayValues();
    var fGet = function (r, h) { var i = fHeaders.indexOf(h); return i === -1 ? '' : String(r[i] || '').trim(); };
    var fRows = [];
    fVals.forEach(function (r, i) {
      if (!fGet(r, '집중결과') || fGet(r, '집중안내')) return;
      var tw = isTraditional_(fHeaders.filter(function (h) { return ['UserAgent', 'PhotoURL', 'WechatId'].indexOf(h) === -1; })
        .map(function (h) { return fGet(r, h); }).join(' '), fGet(r, 'UserAgent'));
      var memo = fGet(r, '집중메모');
      fRows.push({ row: i + 2, result: fGet(r, '집중결과'), plan: fGet(r, '찾기상품'), tw: tw,
        memo: memo ? MY_DEEPL(memo, tw ? 'zh-tw' : 'zh') : '' });
    });
    return json_({ result: 'success', rows: fRows });
  }

  if (data.type === 'lost_update') {
    var upSheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
    var upRow = parseInt(data.row, 10);
    var names = Object.keys(data.fields || {}).filter(function (h) { return LOST_WRITABLE_HEADERS.indexOf(h) !== -1; });
    if (!upSheet || !(upRow >= 2) || upRow > upSheet.getLastRow() || !names.length) return json_({ result: 'error', message: 'bad row or fields' });
    var upLock = LockService.getScriptLock();
    upLock.waitLock(10000);
    try {
      var upHeaders = ensureHeaders_(upSheet, names);
      names.forEach(function (h) { upSheet.getRange(upRow, upHeaders.indexOf(h) + 1).setValue(data.fields[h]); });
    } finally {
      upLock.releaseLock();
    }
    return json_({ result: 'success' });
  }

  var sheet = SpreadsheetApp.openById(props.getProperty('TASK_SHEET_ID')).getSheets()[0];
  var headers = headerRow_(sheet);

  if (data.type === 'lost_pending') {
    // 큐 '참고' 칸에 이미 있는 LostReport!N 은 건너뛴다 (판정이 실패한 행은 다음 크론에 다시 잡힘)
    var queued = {};
    var refCol = headers.indexOf('참고(링크·위챗ID 등)');
    if (refCol !== -1 && sheet.getLastRow() >= 2) {
      sheet.getRange(2, refCol + 1, sheet.getLastRow() - 1, 1).getDisplayValues().forEach(function (r) { queued[r[0]] = true; });
    }
    var lostSh = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
    var from = Math.max(2, parseInt(props.getProperty('LOST_TRIAGE_FROM') || '612', 10));
    var last = lostSh.getLastRow();
    var pending = [];
    if (last >= from) {
      lostSh.getRange(from, 1, last - from + 1, 1).getDisplayValues().forEach(function (r, i) {
        var n = from + i;
        if (String(r[0]).trim() && !queued['LostReport!' + n]) pending.push(n);
      });
    }
    // 관리자가 고객 칸을 고친 건('재판정' = 요청)을 먼저 — 다시 판정하면 task_append 가 그 줄의 요청을 지운다
    var reCol = headers.indexOf('재판정');
    if (reCol !== -1 && refCol !== -1 && sheet.getLastRow() >= 2) {
      var reVals = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getDisplayValues();
      var again = [];
      reVals.forEach(function (r) {
        var m = String(r[refCol]).match(/^LostReport!(\d+)$/);
        if (m && String(r[reCol]).trim() === '요청') again.push(Number(m[1]));
      });
      pending = again.concat(pending.filter(function (n) { return again.indexOf(n) === -1; }));
    }
    return json_({ result: 'success', rows: pending.slice(0, parseInt(data.limit, 10) || 3), total: pending.length });
  }

  if (data.type === 'task_append') {
    if (!data.fields) return json_({ result: 'error', message: 'no fields' });
    var refIdx = headers.indexOf('참고(링크·위챗ID 등)');
    var ref = data.fields['참고(링크·위챗ID 등)'];
    if (ref && refIdx !== -1 && sheet.getLastRow() >= 2) {
      var refs = sheet.getRange(2, refIdx + 1, sheet.getLastRow() - 1, 1).getDisplayValues();
      for (var k = 0; k < refs.length; k++) {
        if (refs[k][0] !== ref) continue;
        // 다시 판정된 건: 재판정 요청을 지우고, 관리자가 고친 영문명을 10일 감시에 반영
        var reIdx = headers.indexOf('재판정');
        if (reIdx !== -1) sheet.getRange(k + 2, reIdx + 1).setValue('');
        var enIdx = headers.indexOf('영문명');
        if (enIdx !== -1 && data.fields['영문명'] !== undefined) sheet.getRange(k + 2, enIdx + 1).setValue(data.fields['영문명']);
        return json_({ result: 'success', row: k + 2, existed: true });
      }
    }
    headers = ensureHeaders_(sheet, Object.keys(data.fields));
    return json_({ result: 'success', row: writeRowAtEnd_(sheet, rowByHeaders_(headers, data.fields)) });
  }

  if (data.type === 'task_get') {
    var gRow = parseInt(data.row, 10);
    if (!(gRow >= 2) || gRow > sheet.getLastRow()) return json_({ result: 'success', row: null });
    var gVals = sheet.getRange(gRow, 1, 1, headers.length).getDisplayValues()[0];
    var gObj = { row: gRow };
    headers.forEach(function (h, c) { gObj[h] = gVals[c]; });
    return json_({ result: 'success', row: gObj });
  }

  if (data.type === 'task_list') {
    var want = data.status || '대기';
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return json_({ result: 'success', rows: [] });
    var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getDisplayValues();
    var statusIdx = headers.indexOf('상태');
    var rows = [];
    values.forEach(function (r, i) {
      if (!r.join('').trim()) return;
      var status = String(r[statusIdx] || '').trim() || '대기';
      if (status !== want) return;
      var obj = { row: i + 2 };
      headers.forEach(function (h, c) { obj[h] = r[c]; });
      obj['상태'] = status;
      rows.push(obj);
    });
    return json_({ result: 'success', rows: rows });
  }

  var row = parseInt(data.row, 10);
  if (!(row >= 2) || !data.fields) return json_({ result: 'error', message: 'bad row' });
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    headers = ensureHeaders_(sheet, Object.keys(data.fields));
    Object.keys(data.fields).forEach(function (h) {
      sheet.getRange(row, headers.indexOf(h) + 1).setValue(data.fields[h]);
    });
  } finally {
    lock.releaseLock();
  }
  return json_({ result: 'success' });
}

/**
 * 사이트 공개용 경찰청 등록 사례 (접수 화면 신뢰 띠·진행상황 페이지)
 * 지역·물건 분류·장소 유형(칩 값만)·접수일·경찰서명·가린 접수번호만 — 위챗 ID·상세 장소·설명·사진은 내보내지 않는다
 */
var PUBLIC_PLACE_TYPES_ = ['공항', '호텔', '버스', '택시', '지하철/기차', '식당/카페', '관광지/거리', '기타'];
function publicLostCases_() {
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
  if (!sheet || sheet.getLastRow() < 2) return json_({ total: 0, cases: [] });
  var headers = headerRow_(sheet);
  var col = function (h) { return headers.indexOf(h); };
  var snCol = col('경찰접수번호');
  if (snCol === -1) return json_({ total: 0, cases: [] });
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getDisplayValues();
  var cases = [];
  values.forEach(function (r) {
    var sn = String(r[snCol] || '').trim();
    if (!/^L\d{12,}$/.test(sn)) return;
    cases.push({
      d: String(col('경찰접수일') === -1 ? '' : r[col('경찰접수일')]).slice(0, 10),
      city: String(col('City') === -1 ? '' : r[col('City')]).slice(0, 10),
      cat: String(col('ItemCategory') === -1 ? '' : r[col('ItemCategory')]).slice(0, 12),
      // 장소는 신고서 칩 값일 때만 (자유 입력이 섞이지 않게)
      place: (function (p) { return PUBLIC_PLACE_TYPES_.indexOf(p) === -1 ? '' : p; })(String(col('RegionCategory') === -1 ? '' : r[col('RegionCategory')]).trim()),
      po: (function (o) { return /^[가-힣]{2,12}경찰서$/.test(o) ? o : ''; })(String(col('경찰관서') === -1 ? '' : r[col('경찰관서')]).trim()),
      sn:sn.slice(0, -6) + '*****' + sn.slice(-1)  // 맨 끝 1자리 앞 5자리를 가림 (LOST112에서 개별 건 조회 불가하게)
    });
  });
  cases.reverse();
  return json_({ total: cases.length, cases: cases.slice(0, 30) });
}

/** SuccessStories A열(CaseId)만 읽어서 다음 번호 */
function nextCaseId_(sheet) {
  var lastRow = sheet.getLastRow();
  var maxNum = 0;
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, 1).getValues().forEach(function (r) {
      var m = String(r[0] || '').match(/(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
  }
  return 'jeju-' + String(maxNum + 1).padStart(4, '0');
}

/**
 * 받을 주소(비공개)에서 성·시까지만 뽑아 진행상황 카드의 도착지(Region, 공개)로 쓴다 — 상세 주소·이름·번호는 버림
 *   '中国江苏省苏州市吴中区…' → '江苏省苏州市' / '上海市徐汇区…' → '上海市' / '所在地区: 湖北省武汉市…'(택배앱 복사) → '湖北省武汉市'
 *   '苏州市吴江区…' → '江苏省苏州市' (주요 도시만 성을 채움) / '寄回中国深圳' → '广东省深圳市' / '台灣臺北市…' → '臺北市'
 *   '경상남도 창원시…' → '경상남도 창원시' / 알 수 없으면 '' (카드는 '도착 장소 확인 중')
 */
var CN_CITY_PROV_ = {
  '深圳': '广东', '广州': '广东', '东莞': '广东', '佛山': '广东', '珠海': '广东', '苏州': '江苏', '南京': '江苏', '无锡': '江苏',
  '常州': '江苏', '南通': '江苏', '杭州': '浙江', '宁波': '浙江', '温州': '浙江', '绍兴': '浙江', '嘉兴': '浙江', '成都': '四川',
  '武汉': '湖北', '长沙': '湖南', '郑州': '河南', '西安': '陕西', '济南': '山东', '青岛': '山东', '合肥': '安徽', '福州': '福建',
  '厦门': '福建', '大连': '辽宁', '沈阳': '辽宁', '哈尔滨': '黑龙江', '长春': '吉林', '昆明': '云南', '南昌': '江西', '石家庄': '河北'
};
var CN_PROVS_ = ['河北', '山西', '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南', '广东',
  '海南', '四川', '贵州', '云南', '陕西', '甘肃', '青海', '台湾'];
function regionFromAddress_(addr) {
  var s = String(addr || '');
  var area = s.match(/所在地区\s*[:：]\s*([^\n]+)/);   // 택배앱에서 복사한 주소는 이 줄이 성·시·구
  if (area) s = area[1];
  s = s.replace(/[\s,，、()（）\d]/g, '').replace(/中国|中國/g, '');
  var m = s.match(/(北京|上海|天津|重庆)/);
  if (m) return m[1] + '市';
  if (/台[灣湾]|臺灣/.test(s)) { m = s.match(/(臺北|台北|新北|桃園|桃园|臺中|台中|臺南|台南|高雄|基隆|新竹|嘉義|嘉义|宜蘭|花蓮|屏東)[市縣县]?/); return m ? m[1] + (/[縣县]/.test(s.charAt(s.indexOf(m[1]) + m[1].length)) ? '縣' : '市') : '台灣'; }
  m = s.match(/([一-鿿]{2,3}省|内蒙古自治区|广西壮族自治区|西藏自治区|宁夏回族自治区|新疆维吾尔自治区)([一-鿿]{2,4}?(?:市|自治州|地区|盟))?/);
  if (m) return m[1] + (m[2] || '');
  for (var i = 0; i < CN_PROVS_.length; i++) {   // '辽宁大连…'처럼 '省' 없이 쓴 경우
    if (s.indexOf(CN_PROVS_[i]) === 0) {
      var after = s.slice(CN_PROVS_[i].length), rest = after.match(/^([一-鿿]{2,4}?)市/);
      if (!rest) for (var c in CN_CITY_PROV_) if (after.indexOf(c) === 0) rest = [c, c];
      return CN_PROVS_[i] + '省' + (rest ? rest[1] + '市' : '');
    }
  }
  for (var city in CN_CITY_PROV_) if (s.indexOf(city) !== -1) return CN_CITY_PROV_[city] + '省' + city + '市';
  m = s.match(/([一-鿿]{2,4}?)市/);
  if (m) return m[1] + '市';
  m = String(addr || '').match(/([가-힣]+(?:특별자치도|특별자치시|특별시|광역시|도))\s*([가-힣]+?시)?(?=[\s가-힣]|$)/);
  if (m) return m[1] + (m[2] ? ' ' + m[2] : '');
  return '';
}

function handleProxyPickup_(data, foundRoute) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var timestamp = new Date();

  var successSheet = ss.getSheetByName('SuccessStories');
  if (!successSheet) {
    successSheet = ss.insertSheet('SuccessStories');
    successSheet.appendRow([
      'CaseId', 'Step', 'Date', 'WeChatId', 'Item', 'Region', 'Place', 'ItemImg', 'Note',
      'Item_zh', 'Item_en', 'Region_zh', 'Region_en', 'Place_zh', 'Place_en',
      'Timestamp', 'RequesterName', 'Contact', 'Address',
      'PassportPhoto', 'ReservationPhoto', 'MgmtNumber',
      'UserAgent', 'AdminNote'
    ]);
  }

  // 잠금은 접수번호 발급 + 자리 잡기(행 추가)까지만. 사진 저장·번역(수 초)은 잠금 밖에서 한다.
  // 예전엔 이 전부를 잠금 안에서 해서, 그동안 다른 접수·관리자 수정이 10초를 넘기면 실패했다.
  var headers = ensureHeaders_(successSheet, ['LostRef']);   // 후보 페이지에서 온 신청이면 그 분실 접수(JL) 행 번호
  var newCaseId, rowNum;
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    newCaseId = nextCaseId_(successSheet);
    successSheet.appendRow(rowByHeaders_(headers, { CaseId: newCaseId, Timestamp: timestamp }));
    rowNum = successSheet.getLastRow();
  } catch (e) {
    return json_({ result: 'error', message: '동시 접속자가 많습니다. 잠시 후 다시 시도해주세요.' });
  } finally {
    lock.releaseLock();
  }

  var today = Utilities.formatDate(timestamp, 'Asia/Seoul', 'yyyy-MM-dd');

  // 물건 사진만 공개(진행상황에 노출), 여권·호텔 예약 사진은 비공개
  var passportUrl    = '';
  var itemPhotoUrl   = '';
  var reservationUrl = '';
  if (data.passportPhoto && data.passportPhoto.includes('base64,')) {
    passportUrl = saveBase64ImageToDrive(data.passportPhoto, 'Passport_' + newCaseId, false);
  }
  if (data.itemPhoto && data.itemPhoto.includes('base64,')) {
    itemPhotoUrl = saveBase64ImageToDrive(data.itemPhoto, 'Item_' + newCaseId, true);
  }
  if (data.reservationPhoto && data.reservationPhoto.includes('base64,')) {
    reservationUrl = saveBase64ImageToDrive(data.reservationPhoto, 'Reservation_' + newCaseId, false);
  }

  var extraNotes = [];
  if (data.proxyLocationType) extraNotes.push('장소: ' + data.proxyLocationType);
  if (data.hotelName) extraNotes.push('호텔명: ' + data.hotelName);
  if (data.hotelBooker) extraNotes.push('예약자: ' + data.hotelBooker);
  if (data.roomNum) extraNotes.push('객실번호: ' + data.roomNum);
  if (data.vehicleInfo) extraNotes.push('차량/기사: ' + data.vehicleInfo);
  if (data.boardTime) extraNotes.push('탑승시간: ' + data.boardTime);
  if (data.locDetail) extraNotes.push('상세: ' + data.locDetail);

  var itemText = data.itemName || '';
  var regionText = data.region || regionFromAddress_(data.address);
  var placeText = (data.proxyLocationType || '') + (data.hotelName ? ' - ' + data.hotelName : '');

  var fieldMap = {
    'CaseId'          : newCaseId,
    'Step'            : 1,
    'Date'            : today,
    'WeChatId'        : data.contact || data.originalWechat || data.wechatId || '',
    'Item'            : itemText,
    'Item_zh'         : MY_DEEPL(itemText, 'ZH'),
    'Item_en'         : MY_DEEPL(itemText, 'EN-US'),
    'Region'          : regionText,
    'Region_zh'       : MY_DEEPL(regionText, 'ZH'),
    'Region_en'       : MY_DEEPL(regionText, 'EN-US'),
    'Place'           : placeText,
    'Place_zh'        : MY_DEEPL(placeText, 'ZH'),
    'Place_en'        : MY_DEEPL(placeText, 'EN-US'),
    'ItemImg'         : itemPhotoUrl,
    'Note'            : '',
    'Timestamp'       : timestamp,
    'RequesterName'   : data.requesterName  || '',
    'Contact'         : data.phone          || '',
    'Address'         : data.address        || '',
    'PassportPhoto'   : passportUrl,
    'ReservationPhoto': reservationUrl,
    'MgmtNumber'      : data.mgmtNumber     || '',
    'UserAgent'       : data.userAgent      || '',
    'AdminNote'       : extraNotes.join(' / '),
    'LostRef'         : /^\d{2,6}$/.test(String(data.lostRef || '')) ? String(data.lostRef) : ''
  };
  successSheet.getRange(rowNum, 1, 1, headers.length).setValues([rowByHeaders_(headers, fieldMap)]);
  // 후보 페이지 '这是我的' → 대리수령: 고객이 그 습득물을 자기 것이라고 고른 것 → 분실 접수에 정답으로 남김 (실패해도 접수는 그대로)
  if (fieldMap.LostRef && data.mgmtNumber) {
    try { recordFoundItem_(fieldMap.LostRef, data.mgmtNumber, (foundRoute || '후보페이지') + '→대리수령 ' + newCaseId); } catch (err) { Logger.log('recordFoundItem_ ' + err); }
  }

  notifyAdmin(
    '📦 대리수령 신청 접수',
    '[케이스] ' + newCaseId + '  [상품] ' + (data.itemName || '(unknown)') + '  [어디] ' + (data.proxyLocationType || '') + (data.hotelName ? ' - ' + data.hotelName : '') + '  [위챗] ' + (data.contact || data.originalWechat || '')
  );

  return json_({ result: 'success', caseId: newCaseId });
}

function handleLostReport_(data) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sheet = ss.getSheetByName('LostReport') || ss.insertSheet('LostReport');
  if (!sheet.getLastColumn()) sheet.appendRow(LOST_REPORT_HEADERS);

  var photoUrl = 'No Photo';
  if (data.photo && data.photo.includes('base64,')) {
    photoUrl = saveBase64ImageToDrive(data.photo, (data.itemCategory || 'Item') + '_' + data.wechatId, true);
  }

  var rowData = {
    'Timestamp': new Date(),
    'ItemCategory': data.itemCategory || '',
    'City': data.city || '',
    'Specifics': data.specifics || '',
    'RegionCategory': data.regionCategory || '',
    'Date': data.date || '',
    'Time': data.time ? "'" + data.time : '',
    'DetailLocation': data.detailLocation || '',
    'HotelName': data.hotelName || '',
    'hotelRoom': data.hotelRoom || '',
    'HotelBooker': data.hotelBooker || '',
    'HotelDates': data.hotelDates || '',
    'CarNumber': data.carNumber || '',
    'BoardLoc': data.boardLoc || '',
    'BoardTime': data.boardTime ? "'" + data.boardTime : '',
    'AlightLoc': data.alightLoc || '',
    'AlightTime': data.alightTime ? "'" + data.alightTime : '',
    'PhotoURL': photoUrl,
    'WechatId': data.wechatId || '',
    'UserAgent': data.userAgent || '',
    'Labels': '',
    // 2026-11 양식 추가 칸 (경찰 신고서 색상 코드·신분증 긴급 표시에 바로 쓰임)
    'ItemColor': data.itemColor || '',
    'HasIdCard': data.hasIdCard || '',
    // 여권·신분증 분실 시 영문 이름 (경찰청 습득물 대조용 — 공개 목록·경찰 신고서 본문에는 넣지 않음)
    'EnglishName': String(data.englishName || '').toUpperCase().replace(/[^A-Z' .-]/g, '').slice(0, 60)
  };

  if (data.itemColor || data.hasIdCard) ensureHeaders_(sheet, ['ItemColor', 'HasIdCard']);
  if (rowData.EnglishName) ensureHeaders_(sheet, ['EnglishName']);
  var headers = headerRow_(sheet);
  if (!headers.some(function (h) { return rowData[h] !== undefined; })) headers = LOST_REPORT_HEADERS;
  var row = rowByHeaders_(headers, rowData);

  // 관리자용 한국어 번역: 상세 칸들을 이어 붙인 원문(Desc_src)과 번역(Desc_ko)
  var srcText = ['Specifics', 'DetailLocation', 'HotelName', 'hotelRoom', 'HotelBooker', 'HotelDates',
    'CarNumber', 'BoardLoc', 'BoardTime', 'AlightLoc', 'AlightTime']
    .map(function (k) { return rowData[k]; })
    .filter(function (v) { return v && String(v).trim() !== ''; }).join(' ');
  if (srcText) {
    var koCol = headers.indexOf(LOST_KO_HEADER) !== -1 ? headers.indexOf(LOST_KO_HEADER) : LOST_KO_COL - 1;
    var srcCol = headers.indexOf(LOST_SRC_HEADER) !== -1 ? headers.indexOf(LOST_SRC_HEADER) : LOST_SRC_COL - 1;
    while (row.length <= Math.max(koCol, srcCol)) row.push('');
    row[koCol] = MY_DEEPL(srcText, 'KO');
    row[srcCol] = srcText;
  }

  var writtenRow = writeRowAtEnd_(sheet, row);

  notifyAdmin(
    '🔍 분실물 신고 접수',
    '[분류] ' + (data.itemCategory || '') + '  [도시] ' + (data.city || '') + '  [위챗] ' + (data.wechatId || '')
  );
  // row: 접수 직후 찾기 서비스(lost_plan)를 고를 때 어느 행인지 알려 주는 용도
  return json_({ result: 'success', status: 'success', row: writtenRow });
}

/**
 * 접수 직후 팝업에서 고른 찾기 서비스 기록 (기본 9.9元 / 집중 19.9元)
 * { row, wechatId, plan } — 그 행의 WechatId 와 같을 때만 쓴다 (남의 접수 건 표시 방지)
 * 결제 확인은 운영자가 위챗에서 하고 '결제상태'를 '확인'으로 바꾼다.
 */
var LOST_PLANS = { basic: '기본 9.9元', focus: '집중 19.9元' };
function handleLostPlan_(data) {
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
  var row = parseInt(data.row, 10);
  if (!sheet || !(row >= 2) || row > sheet.getLastRow() || !LOST_PLANS[data.plan]) return json_({ result: 'error', message: 'bad request' });
  var headers = ensureHeaders_(sheet, ['찾기상품', '결제상태']);
  var wechatCol = headers.indexOf('WechatId');
  var owner = wechatCol === -1 ? '' : String(sheet.getRange(row, wechatCol + 1).getValue()).trim();
  if (!owner || owner !== String(data.wechatId || '').trim()) return json_({ result: 'error', message: 'forbidden' });
  sheet.getRange(row, headers.indexOf('찾기상품') + 1).setValue(LOST_PLANS[data.plan]);
  sheet.getRange(row, headers.indexOf('결제상태') + 1).setValue('대기');
  notifyAdmin('💰 찾기 서비스 선택 #' + row, LOST_PLANS[data.plan] + '  [위챗] ' + owner + ' — 결제 확인 필요');
  return json_({ result: 'success' });
}

function handleReservation_(data) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sheet = ss.getSheetByName('Reservation') || ss.insertSheet('Reservation');
  // 예약자 이름·대체 시간은 예전엔 요청사항에 문자열로 합쳐 넣었다 → 이제 각자 열에 (열이 없으면 오른쪽에 추가)
  var headers = ensureHeaders_(sheet, RESERVATION_HEADERS);
  sheet.appendRow(rowByHeaders_(headers, {
    'Timestamp': new Date(),
    'ReservationType': data.reservationType || '',
    'WechatId': data.wechatId || '',
    'PreferredStore': data.preferredStore || '',
    'VisitDate': data.visitDate || '',
    'PartySize': data.partySize || '',
    'RequestNote': data.requestNote || '',
    'UserAgent': data.userAgent || '',
    'BookerName': data.bookerName || '',
    'AltTime': data.altTime || ''
  }));

  notifyAdmin(
    '📅 예약신청 접수',
    '[유형] ' + (data.reservationType || '') +
    (data.bookerName ? '  [예약자] ' + data.bookerName : '') +
    '  [매장] ' + (data.preferredStore || '-') +
    '  [날짜] ' + (data.visitDate || '') +
    '  [인원] ' + (data.partySize || '') +
    '  [위챗] ' + (data.wechatId || '')
  );
  return json_({ result: 'success' });
}

/**
 * 기념일 파티박스 주문 (BETA) — functions/api/event.js 가 값 검사·금액 계산 후 보냄 → 'EventOrder' 시트 (없으면 새로 만듦)
 * 세팅 대행은 하루 setupPerDay(1)건만: 같은 이용일에 취소 아닌 세팅 대행 건이 있으면 setup_full
 * '진행' 칸은 운영자가 채운다 (비어 있으면 접수). 관리자 페이지 🎁 이벤트 탭에서 조회
 */
var EVENT_HEADERS = [
  '접수시각', '진행', '이용일', '체크인', '받는방법', '입실방식', '누구와', '숙소유형', '숙소명', '주소', '예약자', '위챗ID', '서프라이즈',
  '옵션', '상품(¥)', '세팅비(¥)', '배송비(¥)', '합계(¥)', '셀프세팅분', '카드문구', '레터링', '요청사항', '언어', '메모', 'UserAgent'
];
var EVENT_WHO_KO = { couple: '커플', lite: '커플 라이트', propose: '프로포즈', friends: '우정', family: '가족', other: '기타' };
var EVENT_STAY_KO = { hotel: '호텔', airbnb: '에어비앤비·민박', other: '기타' };

function eventDay_(v) {
  return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : String(v || '').trim().slice(0, 10);
}

/**
 * 세팅 대행이 다 찬 날짜 목록 (오늘 이후) — 파티박스 화면 날짜 칩에 '마감' 표시용.
 * 개인정보 없이 날짜만 돌려준다. 세는 기준은 handleEventOrder_ 와 같다 (취소 건 제외).
 */
function handleEventBusy_(data) {
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('EventOrder');
  if (!sheet) return json_({ result: 'success', full: [] });
  var rows = sheet.getDataRange().getValues();
  var headers = rows[0] || [];
  var cDay = headers.indexOf('이용일'), cWay = headers.indexOf('받는방법'), cSt = headers.indexOf('진행');
  var perDay = Number(data.setupPerDay) || 1;
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var count = {};
  for (var i = 1; i < rows.length; i++) {
    var day = eventDay_(rows[i][cDay]);
    if (day < today) continue;
    if (String(rows[i][cWay]).indexOf('세팅 대행') === -1) continue;
    if (/취소/.test(String(rows[i][cSt] || ''))) continue;
    count[day] = (count[day] || 0) + 1;
  }
  var full = Object.keys(count).filter(function (d) { return count[d] >= perDay; }).sort();
  return json_({ result: 'success', full: full });
}

function handleEventOrder_(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.openById(SHEET_ID);
    var sheet = ss.getSheetByName('EventOrder');
    if (!sheet) {
      sheet = ss.insertSheet('EventOrder');
      sheet.appendRow(EVENT_HEADERS);
      sheet.setFrozenRows(1);
    }
    var headers = ensureHeaders_(sheet, EVENT_HEADERS);

    if (data.method === 'setup') {
      var rows = sheet.getDataRange().getValues();
      var cDay = headers.indexOf('이용일'), cWay = headers.indexOf('받는방법'), cSt = headers.indexOf('진행');
      var taken = 0;
      for (var i = 1; i < rows.length; i++) {
        if (eventDay_(rows[i][cDay]) !== data.date) continue;
        if (String(rows[i][cWay]).indexOf('세팅 대행') === -1) continue;
        if (/취소/.test(String(rows[i][cSt] || ''))) continue;
        taken++;
      }
      if (taken >= (Number(data.setupPerDay) || 1)) return json_({ result: 'error', message: 'setup_full' });
    }

    sheet.appendRow(rowByHeaders_(headers, {
      '접수시각': new Date(),
      '진행': '',
      '이용일': "'" + data.date,             // 날짜로 자동 변환되지 않게 글자로
      '체크인': data.checkin ? "'" + data.checkin : '',
      '받는방법': data.methodKo || data.method || '',
      '입실방식': data.setupWayKo || '',
      '누구와': EVENT_WHO_KO[data.who] || '',
      '숙소유형': EVENT_STAY_KO[data.stayType] || '',
      '숙소명': data.stayName || '',
      '주소': data.stayAddr || '',
      '예약자': data.booker || '',
      '위챗ID': data.wechatId || '',
      '서프라이즈': data.surprise || '',
      '옵션': data.optionsKo || '',
      '상품(¥)': Number(data.itemsCny) || 0,
      '세팅비(¥)': Number(data.setupCny) || 0,
      '배송비(¥)': Number(data.deliveryCny) || 0,
      '합계(¥)': Number(data.totalCny) || 0,
      '셀프세팅분': Number(data.minutes) || '',
      '카드문구': data.card || '',
      '레터링': data.lettering || '',
      '요청사항': data.note || '',
      '언어': data.lang || '',
      'UserAgent': data.userAgent || ''
    }));
  } finally {
    lock.releaseLock();
  }

  notifyAdmin(
    '🎁 파티박스 주문 (BETA)',
    '[날짜] ' + data.date + '  [받기] ' + (data.methodKo || data.method) + (data.setupWayKo ? '(' + data.setupWayKo + ')' : '') +
    '  [숙소] ' + (data.stayName || '') + '  [합계] ¥' + Number(data.totalCny || 0) + '  [위챗] ' + (data.wechatId || '')
  );
  return json_({ result: 'success' });
}

/** 기능 제안 · 고객센터 문의 · CCTV 신청 */
function handleSimpleForm_(data) {
  var spec = {
    feature: { sheet: 'FeatureRequest', headers: ['Timestamp', 'Feature', 'Contact', 'UserAgent'] },
    customer_service: { sheet: 'CustomerService', headers: ['Timestamp', 'Content', 'WechatId', 'UserAgent'] },
    cctv_apply: { sheet: 'VIP', headers: ['Timestamp', 'WechatId', 'Region', 'StartDate', 'EndDate', 'UserAgent'] }
  }[data.type];
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sheet = ss.getSheetByName(spec.sheet) || ss.insertSheet(spec.sheet);
  if (!sheet.getLastColumn()) sheet.appendRow(spec.headers);

  var rowData;
  if (data.type === 'feature') {
    // 화면은 content로 보내는데 예전 코드는 feature만 읽어서 내용이 빈 채로 저장됐다
    rowData = { 'Timestamp': new Date(), 'Feature': data.feature || data.content || '', 'Contact': data.contact || '', 'UserAgent': data.userAgent || '' };
  } else if (data.type === 'customer_service') {
    rowData = { 'Timestamp': new Date(), 'Content': data.content || '', 'WechatId': data.wechat || '', 'UserAgent': data.userAgent || '' };
  } else {
    rowData = { 'Timestamp': new Date(), 'WechatId': data.wechat || '', 'Region': data.region || '', 'StartDate': data.startDate || '', 'EndDate': data.endDate || '', 'UserAgent': data.userAgent || '' };
  }
  var headers = headerRow_(sheet);
  if (!headers.some(function (h) { return rowData[h] !== undefined; })) headers = spec.headers;
  writeRowAtEnd_(sheet, rowByHeaders_(headers, rowData));

  if (data.type === 'customer_service') {
    notifyAdmin('💬 고객센터 문의', String(rowData.Content).slice(0, 80) + (rowData.WechatId ? '  [위챗] ' + rowData.WechatId : ''));
  }
  return json_({ result: 'success' });
}

/** 사진 폴더: 매번 이름으로 검색하지 않도록 ID를 스크립트 속성에 기억 */
function photoFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* 지워졌으면 아래에서 다시 찾음 */ }
  }
  var folders = DriveApp.getFoldersByName(FOLDER_NAME);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

/** isPublic=false(여권·예약 캡처)는 링크 공유를 켜지 않는다 — 관리자는 구글 로그인 상태로 링크를 연다 */
function saveBase64ImageToDrive(base64Data, fileNamePrefix, isPublic) {
  try {
    var splitData = base64Data.split('base64,');
    var contentType = splitData[0].split(':')[1].split(';')[0];
    var decoded = Utilities.base64Decode(splitData[1]);
    var blob = Utilities.newBlob(decoded, contentType, fileNamePrefix + "_" + new Date().getTime());
    var file = photoFolder_().createFile(blob);
    if (isPublic !== false) file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return file.getUrl();
  } catch (e) {
    return "Error saving photo: " + e.toString();
  }
}

/** 위챗 ID 가리기 — 공개 목록은 GAS에서부터 가린 값만 내보낸다 (GAS 주소로 직접 불러도 원본이 안 나가게) */
function maskWechat_(v) {
  var id = String(v || '');
  if (!id) return '';
  return id.length > 4 ? id.substring(0, 2) + '***' + id.substring(id.length - 2) : '***';
}

/**
 * 공개 사진 한 장을 base64로 (Cloudflare image-proxy가 받아 엣지에 캐시 → 중국에서도 jeju-live.com 주소로 보임)
 * 링크 공유가 켜진 파일만 내준다 — 여권 등 비공개 사진은 ID를 알아도 받을 수 없다.
 */
function publicImage_(id) {
  if (!/^[a-zA-Z0-9_-]{10,100}$/.test(String(id || ''))) return json_({ error: 'invalid id' });
  try {
    var file = DriveApp.getFileById(id);
    if (file.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) return json_({ error: 'not public' });
    // 원본(휴대폰 사진은 수 MB) 대신 드라이브가 만들어 주는 폭 1000px 축소본 — 실패하면 원본
    var blob = null;
    try {
      var thumb = UrlFetchApp.fetch('https://drive.google.com/thumbnail?sz=w1000&id=' + id, {
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true
      });
      if (thumb.getResponseCode() === 200 && /^image\//.test(thumb.getHeaders()['Content-Type'] || '')) blob = thumb.getBlob();
    } catch (e) { /* 원본으로 */ }
    if (!blob) blob = file.getBlob();
    if (blob.getBytes().length > 8 * 1024 * 1024) return json_({ error: 'too large' });
    return json_({ mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) });
  } catch (e) {
    return json_({ error: 'not found' });
  }
}

function doGet(e) {
  try {
    var action = (e.parameter && e.parameter.action) ? e.parameter.action : '';
    if (action === 'admin_lookup') return adminLookup(e.parameter);
    if (action === 'admin_list') return adminList(e.parameter);
    if (action === 'admin_ledger') return adminLedger(e.parameter);
    if (action === 'admin_candidates') return adminCandidates(e.parameter);
    if (action === 'image') return publicImage_(e.parameter.id);
    if (action === 'lost_cases') return publicLostCases_();
    var ss = SpreadsheetApp.openById(SHEET_ID);
    var sheetName = (action === 'success') ? 'SuccessStories' : 'RewardList';
    var sheet = ss.getSheetByName(sheetName);

    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify([])).setMimeType(ContentService.MimeType.JSON);
    }

    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) {
      return ContentService.createTextOutput(JSON.stringify([])).setMimeType(ContentService.MimeType.JSON);
    }

    var headers = data[0];

    // Note(내부 메모)는 공개하지 않는다
    var PUBLIC_COLUMNS = [
      'CaseId', 'Step', 'Date', 'WeChatId', 'Item', 'Region', 'Place', 'ItemImg',
      'Item_zh', 'Item_en', 'Item_ko',
      'Region_zh', 'Region_en', 'Region_ko',
      'Place_zh', 'Place_en', 'Place_ko',
      'LostPlace', 'LostPlace_zh', 'LostPlace_en', 'LostPlace_ko'
    ];
    var isSuccessSheet = (action === 'success');

    var result = [];

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var obj = {};
      for (var j = 0; j < headers.length; j++) {
        var header = headers[j] ? headers[j].toString().trim() : '';
        if (!header) continue;
        if (isSuccessSheet && PUBLIC_COLUMNS.indexOf(header) === -1) continue;
        obj[header] = (isSuccessSheet && header === 'WeChatId') ? maskWechat_(row[j]) : row[j];
      }
      if (isSuccessSheet && (!obj['Date'] || obj['Date'].toString().trim() === '')) continue;
      result.push(obj);
    }

    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ "error": err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * [관리자 전용] 위챗 답변 도우미용 조회 — functions/api/admin/reply.js 에서만 호출
 * 스크립트 속성 ADMIN_LOOKUP_SECRET 과 일치하는 key 가 있어야 응답함
 * 파라미터: key, wechat(위챗ID), caseId(jeju-0001 형식)
 */
function adminLookup(params) {
  var json = function (obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  };
  var secret = PropertiesService.getScriptProperties().getProperty('ADMIN_LOOKUP_SECRET');
  if (!secret || params.key !== secret) return json({ error: 'unauthorized' });

  var wechat = String(params.wechat || '').trim().toLowerCase();
  var caseId = String(params.caseId || '').trim().toLowerCase();
  if (!wechat && !caseId) return json({ LostReport: [], SuccessStories: [], Reservation: [] });

  // AI에 넘길 필요 없는 개인정보·대용량 컬럼은 제외
  var EXCLUDE = ['PassportPhoto', 'ReservationPhoto', 'UserAgent', 'Contact', 'Address', 'PhotoURL', 'ItemImg'];
  var WECHAT_COLS = ['WeChatId', 'WechatId', 'wechatId'];
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var result = {};

  ['LostReport', 'SuccessStories', 'Reservation'].forEach(function (name) {
    result[name] = [];
    var sheet = ss.getSheetByName(name);
    if (!sheet) return;
    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) return;
    var headers = data[0].map(function (h) { return h ? h.toString().trim() : ''; });

    // 최신 행부터 탐색, 시트당 최대 5건
    for (var i = data.length - 1; i >= 1 && result[name].length < 5; i--) {
      var row = data[i];
      var hit = false;
      for (var j = 0; j < headers.length; j++) {
        var cell = String(row[j] || '').trim().toLowerCase();
        if (!cell) continue;
        if (wechat && WECHAT_COLS.indexOf(headers[j]) !== -1 && cell === wechat) hit = true;
        if (caseId && headers[j] === 'CaseId' && cell === caseId) hit = true;
      }
      if (!hit) continue;
      var obj = {};
      for (var k = 0; k < headers.length; k++) {
        if (!headers[k] || EXCLUDE.indexOf(headers[k]) !== -1) continue;
        if (row[k] === '' || row[k] === null) continue;
        obj[headers[k]] = row[k];
      }
      result[name].push(obj);
    }
  });
  return json(result);
}

/**
 * [관리자 전용] 관리자 페이지(public/admin.html) — functions/api/admin/sheet.js 에서만 호출
 * adminLookup 과 같은 ADMIN_LOOKUP_SECRET 사용
 */
var ADMIN_SHEETS = ['LostReport', 'SuccessStories', 'Reservation', 'EventOrder'];
var ADMIN_READONLY_COLS = ['CaseId', 'Timestamp'];

function adminJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function adminAuthorized_(key) {
  var secret = PropertiesService.getScriptProperties().getProperty('ADMIN_LOOKUP_SECRET');
  return !!secret && key === secret;
}

// 시트의 Date 객체를 화면용 문자열로 (시간이 00:00이면 날짜만)
function adminCell_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm').replace(/ 00:00$/, '');
  }
  return v === null ? '' : v;
}

/**
 * 후보 모니터 (admin-candidates.html) — 작업 큐의 분실 건별 습득물 후보(후보JSON)를 품목과 함께. 읽기 전용.
 * 위챗 ID·이름·연락처는 넣지 않는다. 파라미터: key
 */
function adminCandidates(params) {
  if (!adminAuthorized_(params.key)) return adminJson_({ error: 'unauthorized' });
  var id = PropertiesService.getScriptProperties().getProperty('TASK_SHEET_ID');
  if (!id) return adminJson_({ rows: [] });
  var q = SpreadsheetApp.openById(id).getSheets()[0].getDataRange().getValues();
  if (q.length <= 1) return adminJson_({ rows: [] });
  var qh = q[0].map(function (h) { return String(h || '').trim(); });
  var col = function (n) { return qh.indexOf(n); };
  var cRef = col('참고(링크·위챗ID 등)'), cSt = col('상태'), cReg = col('등록일'), cDone = col('처리일시'), cForm = col('신고서'), cCand = col('후보JSON'), cWatch = col('감시알림');
  var lost = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport').getDataRange().getValues();
  var lh = lost[0].map(function (h) { return String(h || '').trim(); });
  var lc = function (n) { return lh.indexOf(n); };
  var L = { cat: lc('ItemCategory'), spec: lc('Specifics'), date: lc('Date'), plan: lc('찾기상품'), paid: lc('결제상태'), police: lc('경찰접수번호'), found: lc('찾은습득물'), route: lc('찾은경로'), focus: lc('집중결과') };
  var cell = function (r, i) { return i === -1 || r[i] === undefined ? '' : adminCell_(r[i]); };
  var rows = [];
  for (var i = q.length - 1; i >= 1; i--) {
    var m = String(cell(q[i], cRef)).match(/^LostReport!(\d+)$/);
    if (!m) continue;
    var lr = +m[1], l = lost[lr - 1] || [];
    var form = {}, cands = [];
    try { form = JSON.parse(cell(q[i], cForm) || '{}'); } catch (e) { form = {}; }
    try { cands = JSON.parse(cell(q[i], cCand) || '[]'); } catch (e) { cands = []; }
    rows.push({
      lostRow: lr, status: cell(q[i], cSt), registered: cell(q[i], cReg), done: cell(q[i], cDone),
      lclsf: form.lclsf || '', mclsf: form.mclsf || '', itemName: form.itemName || '', brand: form.brand || '', lostYmd: form.lostYmd || cell(l, L.date),
      category: cell(l, L.cat), specifics: String(cell(l, L.spec)).slice(0, 120),
      plan: cell(l, L.plan), paid: cell(l, L.paid), police: cell(l, L.police), found: cell(l, L.found), foundRoute: cell(l, L.route), focus: cell(l, L.focus),
      watched: String(cell(q[i], cWatch)).split(/\s+/).filter(Boolean).length,
      cands: Array.isArray(cands) ? cands : []
    });
  }
  return adminJson_({ rows: rows });
}

/** 시트 전체를 최신순으로. 파라미터: key, sheet */
function adminList(params) {
  if (!adminAuthorized_(params.key)) return adminJson_({ error: 'unauthorized' });
  var name = String(params.sheet || '');
  if (ADMIN_SHEETS.indexOf(name) === -1) return adminJson_({ error: 'unknown sheet' });

  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(name);
  if (!sheet) return adminJson_({ headers: [], rows: [] });
  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return adminJson_({ headers: [], rows: [] });
  var headers = data[0].map(function (h) { return h ? h.toString().trim() : ''; });

  var proxyOf = name === 'LostReport' ? proxyByLostRef_() : null;   // 이미 대리수령으로 넘어간 분실 건 표시
  var rows = [];
  for (var i = data.length - 1; i >= 1; i--) {
    var row = data[i];
    if (row.every(function (c) { return c === '' || c === null; })) continue;
    var obj = { _row: i + 1 };
    for (var j = 0; j < headers.length; j++) {
      if (headers[j]) obj[headers[j]] = adminCell_(row[j]);
    }
    // LostReport 한국어 번역 칸 — Desc_ko 헤더가 있으면 그 열, 없으면 예전 V열(헤더 없음)
    if (name === 'LostReport') { var koIdx = lostTranslateCols_(headers).ko - 1; obj._ko = adminCell_(row[koIdx] !== undefined ? row[koIdx] : ''); }
    if (proxyOf && proxyOf[i + 1]) obj._proxy = proxyOf[i + 1];
    rows.push(obj);
  }
  return adminJson_({ headers: headers.filter(Boolean), rows: rows });
}

/**
 * 관리자 페이지에서 LostReport 한 줄의 운영 칸만 수정 (찾기 서비스 결제 확인, 경찰 접수 기록 등)
 * data: { key, row, fields } — 고객이 쓴 칸은 건드리지 않게 ADMIN_LOST_COLS 만 허용, 없는 열은 맨 오른쪽에 추가
 */
var ADMIN_LOST_COLS = ['찾기상품', '결제상태', '경찰접수번호', '경찰접수일', '경찰관서', 'AdminNote', '집중결과', '집중메모', '찾은습득물', '찾은경로', '찾은일'];
// 고객이 쓴 칸 — 관리자가 위챗으로 받은 정정 내용을 반영할 때. 고치면 한국어 번역을 다시 만들고 작업 큐에 '재판정' 요청
// (Worker 크론이 lost_pending 으로 다시 받아 분류·추정리스트·신고서를 새로 만듦. 경찰에 이미 낸 신고 내용은 바뀌지 않음)
var ADMIN_LOST_CUSTOMER_COLS = ['ItemCategory', 'ItemColor', 'HasIdCard', 'EnglishName', 'Specifics', 'City', 'RegionCategory',
  'Date', 'Time', 'DetailLocation', 'HotelName', 'hotelRoom', 'HotelBooker', 'HotelDates',
  'CarNumber', 'BoardLoc', 'BoardTime', 'AlightLoc', 'AlightTime'];
// 위챗 ID — 고객이 잘못 적은 경우 운영자가 고친다. 재판정은 필요 없고, '위챗친구' 칸에 다시 확인하라고 남긴다
var ADMIN_LOST_CONTACT_COLS = ['WechatId'];
function adminLostCustomerValue_(h, v) {
  if (h === 'WechatId') return v.replace(/\s/g, '');
  if (h === 'EnglishName') return v.toUpperCase().replace(/[^A-Z' .-]/g, '').slice(0, 60);
  if ((h === 'Time' || h === 'BoardTime' || h === 'AlightTime') && v) return "'" + v;   // 접수 때처럼 시각을 글자로
  return v;
}
// 작업 큐의 그 분실 건에 '재판정' = '요청' (큐에 아직 없으면 어차피 새로 판정되므로 그대로)
function markLostRetriage_(lostRow) {
  var id = PropertiesService.getScriptProperties().getProperty('TASK_SHEET_ID');
  if (!id) return 'no-queue';
  var sheet = SpreadsheetApp.openById(id).getSheets()[0];
  var headers = ensureHeaders_(sheet, ['재판정']);
  var refCol = headers.indexOf('참고(링크·위챗ID 등)');
  if (refCol === -1 || sheet.getLastRow() < 2) return 'not-queued';
  var refs = sheet.getRange(2, refCol + 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  for (var i = 0; i < refs.length; i++) {
    if (refs[i][0] !== 'LostReport!' + lostRow) continue;
    sheet.getRange(i + 2, headers.indexOf('재판정') + 1).setValue('요청');
    return '재판정 요청';
  }
  return 'not-queued';
}

/**
 * 추정리스트 적중률 측정용 정답 기록 — LostReport 에 실제로 찾은 습득물 관리번호(atcId)와 어떻게 찾았는지
 * 이미 적힌 값은 덮지 않는다 (먼저 확정된 기록이 우선). route 예: '후보페이지→대리수령', '집중'
 */
function recordFoundItem_(lostRow, atcId, route) {
  var row = parseInt(lostRow, 10);
  var id = String(atcId || '').trim().replace(/-\d+$/, '');   // 'F2026072800004620-1' 처럼 순번이 붙어 오기도 함
  if (!(row >= 2) || !/^[FV][0-9A-Z]{10,}$/.test(id)) return '';
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
  if (!sheet || row > sheet.getLastRow()) return '';
  var headers = ensureHeaders_(sheet, ['찾은습득물', '찾은경로', '찾은일']);
  var col = headers.indexOf('찾은습득물') + 1;
  if (String(sheet.getRange(row, col).getValue() || '').trim()) return 'exists';
  sheet.getRange(row, col).setValue(id);
  sheet.getRange(row, headers.indexOf('찾은경로') + 1).setValue(route || '');
  sheet.getRange(row, headers.indexOf('찾은일') + 1).setValue(Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'));
  return 'ok';
}
/** 분실 접수 행 번호(LostRef) → 대리수령 케이스 번호. 같은 분실 건이 여러 개면 가장 나중 것 */
function proxyByLostRef_() {
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('SuccessStories');
  var out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  var headers = headerRow_(sheet);
  var ref = headers.indexOf('LostRef'), id = headers.indexOf('CaseId');
  if (ref === -1 || id === -1) return out;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getDisplayValues().forEach(function (r) {
    var n = parseInt(r[ref], 10);
    if (n >= 2 && String(r[id]).trim()) out[n] = String(r[id]).trim();
  });
  return out;
}

/**
 * 관리자 페이지 '대리수령으로' — 분실 접수 한 건을 대리수령(SuccessStories) 새 케이스로 만든다
 * data: { key, row, fields: { itemName, proxyLocationType, hotelName, roomNum, locDetail, mgmtNumber, requesterName, phone, address } }
 * 위챗 ID·기기 정보는 LostReport 에서 가져온다. 여권·예약 사진은 없음. 이미 넘긴 건이면 새로 만들지 않는다.
 */
var LOST_TO_PROXY_FIELDS = ['itemName', 'proxyLocationType', 'hotelName', 'hotelBooker', 'roomNum', 'locDetail', 'mgmtNumber', 'requesterName', 'phone', 'address'];
function adminLostToProxy(data) {
  if (!adminAuthorized_(data.key)) return adminJson_({ result: 'error', message: 'unauthorized' });
  var row = parseInt(data.row, 10);
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
  if (!sheet || !(row >= 2) || row > sheet.getLastRow()) return adminJson_({ result: 'error', message: '행 없음' });
  var req = {};
  LOST_TO_PROXY_FIELDS.forEach(function (k) { req[k] = String((data.fields || {})[k] || '').trim(); });
  if (!req.itemName || !req.proxyLocationType) return adminJson_({ result: 'error', message: '물품 이름과 보관 장소는 꼭 필요합니다' });
  // 두 번 눌러도 케이스가 두 개 생기지 않게 (handleProxyPickup_ 이 자기 잠금을 쓰므로 여기서는 표시만)
  var cache = CacheService.getScriptCache(), guard = 'lost2proxy_' + row;
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var exist = proxyByLostRef_()[row];
    if (exist) return adminJson_({ result: 'error', message: '이미 대리수령 ' + exist + ' 로 접수된 건입니다' });
    if (cache.get(guard)) return adminJson_({ result: 'error', message: '접수 처리 중입니다. 잠시 뒤 새로고침해 주세요' });
    cache.put(guard, '1', 120);
  } finally {
    lock.releaseLock();
  }
  var headers = headerRow_(sheet);
  var vals = sheet.getRange(row, 1, 1, headers.length).getDisplayValues()[0];
  var get = function (h) { var i = headers.indexOf(h); return i === -1 ? '' : String(vals[i] || '').trim(); };
  req.contact = get('WechatId');
  req.userAgent = get('UserAgent');
  req.lostRef = String(row);
  try {
    var res = JSON.parse(handleProxyPickup_(req, '관리자').getContent());
    if (res.result !== 'success') { cache.remove(guard); return adminJson_({ result: 'error', message: res.message || '접수 실패' }); }
    return adminJson_({ result: 'success', caseId: res.caseId, row: row });
  } catch (err) {
    // 케이스 줄이 이미 만들어졌을 수 있어 표시는 지우지 않는다 (2분 뒤 풀림)
    return adminJson_({ result: 'error', message: '접수 중 오류: ' + err + ' — 대리수령 탭에 줄이 생겼는지 확인해 주세요' });
  }
}

function adminLostUpdate(data) {
  if (!adminAuthorized_(data.key)) return adminJson_({ result: 'error', message: 'unauthorized' });
  var row = parseInt(data.row, 10);
  var names = Object.keys(data.fields || {}).filter(function (h) { return ADMIN_LOST_COLS.indexOf(h) !== -1 || ADMIN_LOST_CUSTOMER_COLS.indexOf(h) !== -1 || ADMIN_LOST_CONTACT_COLS.indexOf(h) !== -1; });
  if (!(row >= 2) || !names.length) return adminJson_({ result: 'error', message: '수정할 수 없는 칸' });
  var custNames = names.filter(function (h) { return ADMIN_LOST_CUSTOMER_COLS.indexOf(h) !== -1; });
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('LostReport');
    if (!sheet || row > sheet.getLastRow()) return adminJson_({ result: 'error', message: '행 없음' });
    var headers = ensureHeaders_(sheet, names);
    var before = sheet.getRange(row, 1, 1, headers.length).getDisplayValues()[0];
    names.forEach(function (h) {
      var v = String(data.fields[h]).trim();
      if (custNames.indexOf(h) !== -1 || h === 'WechatId') v = adminLostCustomerValue_(h, v);
      sheet.getRange(row, headers.indexOf(h) + 1).setValue(v);
    });
    if (names.indexOf('WechatId') !== -1 && before[headers.indexOf('WechatId')] !== String(data.fields.WechatId).replace(/\s/g, '')) {
      var fc = ensureHeaders_(sheet, ['위챗친구']).indexOf('위챗친구') + 1;
      headers = headerRow_(sheet);
      sheet.getRange(row, fc).setValue('위챗ID 수정 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd HH:mm') + ' — 친구 확인 다시 필요');
    }
    var retriage = '';
    if (custNames.length) {
      if (custNames.some(function (h) { return LOST_SOURCE_HEADERS.indexOf(h) !== -1; })) translateLostRow_(sheet, headers, row);
      try { retriage = markLostRetriage_(row); } catch (err) { retriage = '오류: ' + err; }
    }
    var vals = sheet.getRange(row, 1, 1, headers.length).getValues()[0];
    // 결제 확인(또는 기본→집중 업그레이드) → 받은 금액을 정산표에 한 줄 (실패해도 결제 저장은 그대로)
    var ledgerNote = '';
    try { ledgerNote = ledgerAddLostPayment_(row, headers, before, vals); } catch (err) { ledgerNote = '오류: ' + err; }
    var obj = { _row: row };
    headers.forEach(function (h, j) { if (h) obj[h] = adminCell_(vals[j]); });
    var koIdx = lostTranslateCols_(headers).ko - 1;
    obj._ko = adminCell_(vals[koIdx] !== undefined ? vals[koIdx] : '');
    // 결제 확인 → 작업 큐의 그 분실 건을 바로 '등록대기'로 (자동 등록 작업이 경찰민원24에 제출)
    var queued = String(data.fields['결제상태'] || '').trim() === '확인' ? markLostQueueReady_(row) : '';
    return adminJson_({ result: 'success', row: obj, written: names, queue: queued, ledger: ledgerNote, retriage: retriage });
  } finally {
    lock.releaseLock();
  }
}

/**
 * 관리자 페이지에서 Reservation 한 줄의 운영 칸만 수정 — 진행 단계·고객 안내 메모·관리자 메모
 * 진행: 1 접수 / 2 예약확정 / 3 예약불가 / 4 이용완료 / 5 취소 (2·3은 tools/minwon24.js 가 위챗으로 안내)
 * data: { key, row, fields } — 고객이 쓴 칸은 건드리지 않음, 없는 열은 맨 오른쪽에 추가
 */
var ADMIN_RES_COLS = ['진행', '안내메모', 'AdminNote', '위챗안내'];
function adminResUpdate(data) {
  if (!adminAuthorized_(data.key)) return adminJson_({ result: 'error', message: 'unauthorized' });
  var row = parseInt(data.row, 10);
  var names = Object.keys(data.fields || {}).filter(function (h) { return ADMIN_RES_COLS.indexOf(h) !== -1; });
  if (!(row >= 2) || !names.length) return adminJson_({ result: 'error', message: '수정할 수 없는 칸' });
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Reservation');
    if (!sheet || row > sheet.getLastRow()) return adminJson_({ result: 'error', message: '행 없음' });
    var headers = ensureHeaders_(sheet, names);
    names.forEach(function (h) {
      var v = String(data.fields[h]).trim();
      sheet.getRange(row, headers.indexOf(h) + 1).setValue(h === '진행' && v !== '' && !isNaN(v) ? Number(v) : v);
    });
    var vals = sheet.getRange(row, 1, 1, headers.length).getValues()[0];
    var obj = { _row: row };
    headers.forEach(function (h, j) { if (h) obj[h] = adminCell_(vals[j]); });
    return adminJson_({ result: 'success', row: obj, written: names });
  } finally {
    lock.releaseLock();
  }
}

// 작업 큐에서 LostReport!row 줄의 상태를 '등록대기'로 — 경찰 등록 전 단계일 때만 (완료 건은 그대로)
var LOST_QUEUE_PROMOTABLE = ['', '대기', '확인필요', '결제대기', '등록필요'];
function markLostQueueReady_(lostRow) {
  var id = PropertiesService.getScriptProperties().getProperty('TASK_SHEET_ID');
  if (!id) return 'no-queue';
  var sheet = SpreadsheetApp.openById(id).getSheets()[0];
  var headers = headerRow_(sheet);
  var refCol = headers.indexOf('참고(링크·위챗ID 등)');
  var stCol = headers.indexOf('상태');
  if (refCol === -1 || stCol === -1 || sheet.getLastRow() < 2) return 'no-queue';
  var refs = sheet.getRange(2, refCol + 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  for (var i = 0; i < refs.length; i++) {
    if (refs[i][0] !== 'LostReport!' + lostRow) continue;
    var cell = sheet.getRange(i + 2, stCol + 1);
    var cur = String(cell.getDisplayValue()).trim();
    if (LOST_QUEUE_PROMOTABLE.indexOf(cur) === -1) return cur;
    cell.setValue('등록대기');
    return '등록대기';
  }
  return 'not-queued';
}

/**
 * SuccessStories 한 건 수정. data: { key, caseId, fields: { 헤더명: 값 } }
 * 스크립트로 쓴 값에는 translateOnEdit 트리거가 돌지 않으므로,
 * Item/Region/Place 를 고치고 zh/en 을 직접 지정하지 않았으면 여기서 번역함
 */
function adminUpdate(data) {
  if (!adminAuthorized_(data.key)) return adminJson_({ result: 'error', message: 'unauthorized' });
  var caseId = String(data.caseId || '').trim().toLowerCase();
  var fields = data.fields || {};
  if (!caseId) return adminJson_({ result: 'error', message: 'caseId 없음' });

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('SuccessStories');
    if (!sheet) return adminJson_({ result: 'error', message: 'SuccessStories 시트 없음' });
    var values = sheet.getDataRange().getValues();
    var headers = values[0].map(function (h) { return h ? h.toString().trim() : ''; });
    var idCol = headers.indexOf('CaseId');

    var rowIdx = -1;
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][idCol] || '').trim().toLowerCase() === caseId) { rowIdx = i; break; }
    }
    if (rowIdx === -1) return adminJson_({ result: 'error', message: caseId + ' 를 찾을 수 없음' });

    ['Item', 'Region', 'Place'].forEach(function (base) {
      if (fields[base] === undefined) return;
      var text = String(fields[base]).trim();
      if (fields[base + '_zh'] === undefined && headers.indexOf(base + '_zh') !== -1) {
        fields[base + '_zh'] = text ? MY_DEEPL(text, 'ZH') : '';
      }
      if (fields[base + '_en'] === undefined && headers.indexOf(base + '_en') !== -1) {
        fields[base + '_en'] = text ? MY_DEEPL(text, 'EN-US') : '';
      }
    });

    var written = [];
    Object.keys(fields).forEach(function (h) {
      var col = headers.indexOf(h);
      if (col === -1 || ADMIN_READONLY_COLS.indexOf(h) !== -1) return;
      var v = fields[h];
      if (h === 'Step' && v !== '' && !isNaN(v)) v = Number(v);
      sheet.getRange(rowIdx + 1, col + 1).setValue(v);
      written.push(h);
    });

    var updated = { _row: rowIdx + 1 };
    var newRow = sheet.getRange(rowIdx + 1, 1, 1, headers.length).getValues()[0];
    for (var k = 0; k < headers.length; k++) {
      if (headers[k]) updated[headers[k]] = adminCell_(newRow[k]);
    }
    return adminJson_({ result: 'success', written: written, row: updated });
  } catch (err) {
    return adminJson_({ result: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

/**
 * [관리자 전용] 정산표 — 열 이름·수식을 고정하지 않고 시트에서 읽음
 * - 헤더 = 위쪽 5행 안에서 '일자' 칸이 있는 행, 그 위 행들은 요약(환율·총수익)
 * - 수식 칸은 수정 불가, 새 행은 마지막 행의 수식·서식을 복사
 * - 행 번호로 수정하므로 저장 직전 행 내용(orig)이 화면과 같은지 확인
 */
var LEDGER_SHEET = '정산표';

// 매출 정산표는 별도 스프레드시트로 옮길 수 있다 (스크립트 속성 LEDGER_SHEET_ID). 없으면 운영 시트의 탭.
function ledgerSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('LEDGER_SHEET_ID') || SHEET_ID;
  return SpreadsheetApp.openById(id).getSheetByName(LEDGER_SHEET);
}

function ledgerLayout_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (!lastRow || !lastCol) throw new Error('정산표가 비어 있음');
  var top = sheet.getRange(1, 1, Math.min(5, lastRow), lastCol).getDisplayValues();
  var headerRow = -1;
  for (var i = 0; i < top.length; i++) {
    if (top[i].some(function (c) { return String(c).trim() === '일자'; })) { headerRow = i + 1; break; }
  }
  if (headerRow === -1) throw new Error("정산표에서 '일자' 헤더 행을 찾을 수 없음");
  var headers = top[headerRow - 1].map(function (h) { return String(h).trim(); });
  var dateCol = headers.indexOf('일자');

  // 마지막 데이터 행 = 일자가 채워진 마지막 행 (아래에 미리 깔린 수식 행은 무시)
  var lastData = headerRow;
  if (lastRow > headerRow) {
    var dates = sheet.getRange(headerRow + 1, dateCol + 1, lastRow - headerRow, 1).getDisplayValues();
    for (var r = dates.length - 1; r >= 0; r--) {
      if (String(dates[r][0]).trim()) { lastData = headerRow + 1 + r; break; }
    }
  }
  return { headerRow: headerRow, lastCol: lastCol, lastData: lastData, headers: headers, dateCol: dateCol, top: top };
}

// 맨 아래에 새 행을 만든다 — 마지막 데이터 행의 서식·수식(순수익 등)을 복사. 돌려주는 값 = 새 행 번호
function ledgerNewRow_(sheet, L) {
  var target = L.lastData + 1;
  if (L.lastData > L.headerRow) {
    var tpl = sheet.getRange(L.lastData, 1, 1, L.lastCol);
    var dest = sheet.getRange(target, 1, 1, L.lastCol);
    tpl.copyTo(dest, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    var tplF = tpl.getFormulasR1C1()[0];
    var destF = dest.getFormulas()[0];
    for (var c = 0; c < L.lastCol; c++) {
      if (tplF[c] && !destF[c]) sheet.getRange(target, c + 1).setFormulaR1C1(tplF[c]);
    }
  }
  return target;
}

/**
 * 분실 접수 찾기 서비스 결제 → 정산표 자동 입력 (관리자 9.9元/19.9元 버튼, 상태 수정 폼 공통)
 * - 결제상태가 '확인'일 때, 전에 받은 금액과의 차액만 적는다 (기본→집중 업그레이드 = +10元)
 * - 비고에 'JL<행번호> …' 를 적고, 같은 비고가 이미 있으면 다시 적지 않는다 (버튼을 두 번 눌러도 한 줄)
 * 돌려주는 값: '' (해당 없음) | '¥9.9 입력' | '이미 있음' | 사유
 */
var LOST_PLAN_PRICE = { '기본 9.9元': 9.9, '집중 19.9元': 19.9 };
function ledgerAddLostPayment_(lostRow, headers, before, after) {
  var planCol = headers.indexOf('찾기상품'), payCol = headers.indexOf('결제상태');
  if (planCol === -1 || payCol === -1) return '';
  var plan = String(after[planCol] || '').trim();
  if (String(after[payCol] || '').trim() !== '확인') return '';
  var price = LOST_PLAN_PRICE[plan];
  if (!price) return '';
  var prevPaid = String(before[payCol] || '').trim() === '확인' ? (LOST_PLAN_PRICE[String(before[planCol] || '').trim()] || 0) : 0;
  var amount = Math.round((price - prevPaid) * 100) / 100;
  if (!(amount > 0)) return '';
  var note = 'JL' + lostRow + ' ' + (prevPaid ? '집중 업그레이드 +' + amount + '元' : plan);

  var sheet = ledgerSheet_();
  if (!sheet) return LEDGER_SHEET + ' 시트 없음';
  var L = ledgerLayout_(sheet);
  var col = function (name) { return L.headers.indexOf(name); };
  var feeCol = col('수거비'), noteCol = col('비고'), itemCol = col('항목');
  if (feeCol === -1 || noteCol === -1) return "정산표에 '수거비'·'비고' 열이 없음";
  if (L.lastData > L.headerRow) {
    var notes = sheet.getRange(L.headerRow + 1, noteCol + 1, L.lastData - L.headerRow, 1).getDisplayValues();
    for (var i = 0; i < notes.length; i++) if (String(notes[i][0]).trim() === note) return '이미 있음';
  }
  var target = ledgerNewRow_(sheet, L);
  var formulas = sheet.getRange(target, 1, 1, L.lastCol).getFormulas()[0];
  var put = function (c, v) { if (c !== -1 && !formulas[c]) sheet.getRange(target, c + 1).setValue(v); };
  put(L.dateCol, Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'));
  put(itemCol, '찾기 서비스');
  put(feeCol, amount);
  put(noteCol, note);
  return '¥' + amount + ' 입력';
}

function ledgerValue_(v) {
  return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : v;
}

function ledgerList_(sheet) {
  var L = ledgerLayout_(sheet);
  var n = L.lastData - L.headerRow;
  var result = { headers: [], summary: L.top.slice(0, L.headerRow - 1), rows: [] };

  // 열 정보는 마지막 데이터 행 기준 (수식 여부, 통화 서식, 숫자 여부)
  var sample = L.lastData > L.headerRow ? L.lastData : L.headerRow + 1;
  var sRange = sheet.getRange(sample, 1, 1, L.lastCol);
  var sFormulas = sRange.getFormulas()[0];
  var sFormats = sRange.getNumberFormats()[0];
  var sValues = sRange.getValues()[0];
  var seen = {};
  L.headers.forEach(function (h, c) {
    var currency = sFormats[c].indexOf('¥') !== -1 ? '¥' : (sFormats[c].indexOf('₩') !== -1 ? '₩' : '');
    var label = h || ('열' + (c + 1));
    seen[label] = (seen[label] || 0) + 1;
    result.headers.push({
      name: label,
      currency: currency,
      formula: !!sFormulas[c],
      number: typeof sValues[c] === 'number' || !!currency,
      date: c === L.dateCol
    });
  });
  // 이름이 겹치는 열(배송비 ¥/₩)은 통화로 구분
  result.headers.forEach(function (h) {
    if (seen[h.name] > 1) h.name += h.currency ? '(' + h.currency + ')' : '';
  });

  if (n > 0) {
    var range = sheet.getRange(L.headerRow + 1, 1, n, L.lastCol);
    var values = range.getValues();
    var display = range.getDisplayValues();
    for (var i = 0; i < n; i++) {
      if (!display[i].some(function (c) { return String(c).trim(); })) continue;
      result.rows.push({ _row: L.headerRow + 1 + i, v: values[i].map(ledgerValue_), d: display[i] });
    }
  }
  return result;
}

/** 파라미터: key */
function adminLedger(params) {
  if (!adminAuthorized_(params.key)) return adminJson_({ error: 'unauthorized' });
  try {
    var sheet = ledgerSheet_();
    if (!sheet) return adminJson_({ error: LEDGER_SHEET + ' 시트 없음' });
    return adminJson_(ledgerList_(sheet));
  } catch (err) {
    return adminJson_({ error: err.toString() });
  }
}

/**
 * data: { key, row(없으면 새 행 추가), orig(수정 시 화면에 보이던 행 표시값), values: { 열번호(0부터): 값 } }
 * 성공 시 정산표 전체를 다시 돌려줌
 */
function adminLedgerSave(data) {
  if (!adminAuthorized_(data.key)) return adminJson_({ result: 'error', message: 'unauthorized' });
  var values = data.values || {};
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sheet = ledgerSheet_();
    if (!sheet) return adminJson_({ result: 'error', message: LEDGER_SHEET + ' 시트 없음' });
    var L = ledgerLayout_(sheet);
    var target;

    if (data.row) {
      target = Number(data.row);
      if (!(target > L.headerRow && target <= L.lastData)) {
        return adminJson_({ result: 'error', message: '잘못된 행 번호' });
      }
      var now = sheet.getRange(target, 1, 1, L.lastCol).getDisplayValues()[0];
      if (JSON.stringify(now) !== JSON.stringify(data.orig || [])) {
        return adminJson_({ result: 'error', message: '시트 내용이 바뀌었습니다. 새로고침 후 다시 수정하세요.' });
      }
    } else {
      target = ledgerNewRow_(sheet, L);
    }

    var formulas = sheet.getRange(target, 1, 1, L.lastCol).getFormulas()[0];
    var written = 0;
    Object.keys(values).forEach(function (k) {
      var c = Number(k);
      if (!(c >= 0 && c < L.lastCol) || formulas[c]) return;
      sheet.getRange(target, c + 1).setValue(values[k]);
      written++;
    });
    SpreadsheetApp.flush();
    return adminJson_({ result: 'success', row: target, written: written, ledger: ledgerList_(sheet) });
  } catch (err) {
    return adminJson_({ result: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

// MY_DEEPL 함수는 deepl.js에 정의되어 있습니다. (이름과 달리 지금은 GAS 내장 Google 번역을 씀)

// LostReport에서 관리자용 번역의 원문이 되는 칸들 (헤더 이름 기준)
var LOST_SOURCE_HEADERS = ['Specifics', 'DetailLocation', 'HotelName', 'hotelRoom', 'HotelBooker', 'HotelDates',
  'CarNumber', 'BoardLoc', 'BoardTime', 'AlightLoc', 'AlightTime'];

/** LostReport 번역 칸 위치 (1부터): 헤더 이름이 있으면 그 열, 없으면 예전 V/W */
function lostTranslateCols_(headers) {
  var ko = headers.indexOf(LOST_KO_HEADER);
  var src = headers.indexOf(LOST_SRC_HEADER);
  return { ko: ko !== -1 ? ko + 1 : LOST_KO_COL, src: src !== -1 ? src + 1 : LOST_SRC_COL };
}

/** 한 행의 원문 칸들을 이어 붙여 원문·번역 칸에 기록 */
function translateLostRow_(sheet, headers, row) {
  var values = sheet.getRange(row, 1, 1, headers.length).getValues()[0];
  var srcText = LOST_SOURCE_HEADERS
    .map(function (h) { var c = headers.indexOf(h); return c === -1 ? '' : values[c]; })
    .filter(function (v) { return v && String(v).trim() !== ''; }).join(' ');
  var cols = lostTranslateCols_(headers);
  if (srcText) {
    sheet.getRange(row, cols.src).setValue(srcText);
    sheet.getRange(row, cols.ko).setValue(MY_DEEPL(srcText, 'KO'));
  } else {
    sheet.getRange(row, cols.src).clearContent();
    sheet.getRange(row, cols.ko).clearContent();
  }
  return !!srcText;
}

/**
 * 구글 시트 편집 시 자동 실행되는 함수 (설치형 트리거 '수정 시'로 등록해야 동작)
 * - LostReport: 원문 칸(상세·호텔·차량 등)을 고치면 관리자용 한국어 번역을 다시 만든다
 * - SuccessStories: Item/Region/Place를 고치면 _zh/_en 칸을 다시 번역한다
 * 열 위치가 아니라 헤더 이름으로 찾으므로 열을 끼워 넣어도 엉뚱한 칸에 쓰지 않는다.
 */
function translateOnEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  var row = e.range.getRow();
  if (row <= 1) return;
  var headers = headerRow_(sheet);
  var edited = headers[e.range.getColumn() - 1];

  if (sheet.getName() === 'LostReport') {
    if (LOST_SOURCE_HEADERS.indexOf(edited) !== -1) translateLostRow_(sheet, headers, row);
  } else if (sheet.getName() === 'SuccessStories') {
    if (['Item', 'Region', 'Place'].indexOf(edited) === -1) return;
    var text = e.range.getValue();
    [['_zh', 'ZH'], ['_en', 'EN-US']].forEach(function (pair) {
      var col = headers.indexOf(edited + pair[0]);
      if (col === -1) return;
      var cell = sheet.getRange(row, col + 1);
      if (text) cell.setValue(MY_DEEPL(text, pair[1]));
      else cell.clearContent();
    });
  }
}

/**
 * 기존에 등록된 LostReport 데이터에 원문·번역 칸을 소급 적용하는 함수
 * Apps Script 편집기에서 이 함수를 선택하고 [▶ 실행] 버튼을 눌러주세요.
 * 번역 칸이 비어 있는 행만 처리합니다.
 */
function backfillLostReport() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sheet = ss.getSheetByName('LostReport');
  if (!sheet) {
    Logger.log('LostReport 시트를 찾을 수 없습니다.');
    return;
  }

  var headers = headerRow_(sheet);
  var cols = lostTranslateCols_(headers);
  var lastRow = sheet.getLastRow();
  Logger.log('총 행 수: ' + lastRow);

  var processedCount = 0;
  var skippedCount = 0;
  var koValues = lastRow > 1 ? sheet.getRange(2, cols.ko, lastRow - 1, 1).getValues() : [];

  for (var row = 2; row <= lastRow; row++) {
    var vCell = koValues[row - 2][0];
    if (vCell && String(vCell).trim() !== '') {
      skippedCount++;
      continue;
    }
    if (translateLostRow_(sheet, headers, row)) {
      processedCount++;
      Utilities.sleep(500); // 번역 과부하 방지
    } else {
      skippedCount++;
    }
  }

  Logger.log('완료! 처리: ' + processedCount + '행 / 건너뜀: ' + skippedCount + '행');
  SpreadsheetApp.getUi().alert('소급 적용 완료!\n처리: ' + processedCount + '행\n건너뜀: ' + skippedCount + '행');
}

/**
 * 대리수령 여권·호텔 예약 사진 자동 파기 — 안내 문구 "수령 완료 후 여권사진을 포함한 개인정보는 즉시 삭제"와 맞춘다 (2026-11-23)
 * task-triage Worker 가 매일 KST 04시에 { type: 'private_purge' } 로 부른다. dry 면 바꾸지 않고 대상만 돌려준다.
 *   - Step 4(발송완료)·5(직접수령): 완료를 처음 본 날(스크립트 속성 PURGE_SEEN)부터 PURGE_DONE_DAYS 뒤 파기
 *     (재발송·분쟁에 잠깐 필요할 수 있음). 기록이 없어도 접수 PURGE_OLD_DONE_DAYS 넘은 완료 건은 바로 (밀린 예전 건)
 *   - Step 1~3: 접수 PURGE_STALE_DAYS 넘게 멈춘 건 파기
 *   - 파기 = Drive 휴지통으로 이동(영구 삭제 아님 — 30일 뒤 Drive가 비움) + 셀을 '파기 yyyy-MM-dd' 로 (관리자 화면은 https 가 아니면 링크를 안 그림)
 */
var PURGE_DONE_DAYS = 3;
var PURGE_OLD_DONE_DAYS = 30;
var PURGE_STALE_DAYS = 60;
function purgePrivatePhotos_(dry) {
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('SuccessStories');
  if (!sheet) return { result: 'error', message: 'SuccessStories 없음' };
  var data = sheet.getDataRange().getValues();
  var headers = data[0].map(function (h) { return h ? h.toString().trim() : ''; });
  var col = function (h) { return headers.indexOf(h); };
  var cId = col('CaseId'), cStep = col('Step'), cDate = col('Date'), cTs = col('Timestamp');
  var photoCols = ['PassportPhoto', 'ReservationPhoto'].map(col).filter(function (c) { return c !== -1; });
  if (cId === -1 || cStep === -1 || !photoCols.length) return { result: 'error', message: '열 이름 확인 필요' };

  var props = PropertiesService.getScriptProperties();
  var seen = {};
  try { seen = JSON.parse(props.getProperty('PURGE_SEEN') || '{}'); } catch (e) { seen = {}; }
  var tz = 'Asia/Seoul', now = new Date(), today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var daysSince = function (d) { return d ? (now.getTime() - d.getTime()) / 864e5 : -1; };
  // 접수일 — Date 칸은 '2026. 7. 22' · '2026-08-07' · 날짜 값이 섞여 있음
  var toDate = function (v) {
    if (v instanceof Date && !isNaN(v)) return v;
    var m = String(v || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };
  var idOf = function (v) { var m = String(v || '').match(/\/d\/([a-zA-Z0-9_-]{10,})|[?&]id=([a-zA-Z0-9_-]{10,})/); return m ? (m[1] || m[2]) : ''; };

  var due = [], waiting = [], trashed = 0, missing = 0;
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    var caseId = String(r[cId] || '').trim();
    var links = photoCols.filter(function (c) { return idOf(r[c]); });
    if (!caseId) continue;
    var step = parseInt(r[cStep], 10) || 0;
    var created = toDate(r[cDate]) || (cTs !== -1 ? toDate(r[cTs]) : null);
    var age = daysSince(created);
    var why = '';
    if (step >= 4) {
      if (!seen[caseId]) seen[caseId] = today;   // 완료를 처음 본 날
      var doneFor = daysSince(new Date(seen[caseId] + 'T00:00:00+09:00'));
      if (doneFor >= PURGE_DONE_DAYS) why = '완료 ' + Math.floor(doneFor) + '일';
      else if (age > PURGE_OLD_DONE_DAYS) why = '완료·접수 ' + Math.floor(age) + '일';
    } else if (age > PURGE_STALE_DAYS) {
      why = '진행 멈춤·접수 ' + Math.floor(age) + '일';
    }
    if (!links.length) continue;   // 사진이 없거나 이미 파기됨
    if (!why) { if (step >= 4) waiting.push(caseId); continue; }
    due.push(caseId + '(' + why + ', 사진 ' + links.length + ')');
    if (dry) continue;
    links.forEach(function (c) {
      var mark = '파기 ' + today;
      try { DriveApp.getFileById(idOf(r[c])).setTrashed(true); trashed++; }
      catch (e) { missing++; mark = '파기(파일 없음) ' + today; }
      sheet.getRange(i + 1, c + 1).setValue(mark);
    });
  }
  // 파기까지 끝났거나 시트에서 사라진 케이스는 기록에서 뺀다 (속성 크기 9KB 제한)
  var live = {};
  for (var j = 1; j < data.length; j++) {
    var id = String(data[j][cId] || '').trim();
    if (id && photoCols.some(function (c) { return idOf(data[j][c]); })) live[id] = true;
  }
  if (!dry) {
    Object.keys(seen).forEach(function (k) { if (!live[k] || due.some(function (d) { return d.indexOf(k + '(') === 0; })) delete seen[k]; });
    props.setProperty('PURGE_SEEN', JSON.stringify(seen));
  }
  return { result: 'success', dry: dry, due: due, count: due.length, waiting: waiting, trashed: trashed, missing: missing };
}

/**
 * [1회 실행용] 이미 올라가 있는 여권·호텔 예약 사진의 '링크 공유'를 끈다.
 * (새로 올라오는 사진은 처음부터 비공개 — saveBase64ImageToDrive isPublic=false)
 * Apps Script 편집기에서 이 함수를 선택하고 [▶ 실행]. 여러 번 실행해도 안전하다.
 */
function unsharePrivatePhotos() {
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('SuccessStories');
  if (!sheet) return;
  var data = sheet.getDataRange().getValues();
  var headers = data[0].map(function (h) { return h ? h.toString().trim() : ''; });
  var cols = ['PassportPhoto', 'ReservationPhoto'].map(function (h) { return headers.indexOf(h); }).filter(function (c) { return c !== -1; });
  var changed = 0, failed = 0;
  for (var i = 1; i < data.length; i++) {
    cols.forEach(function (c) {
      var m = String(data[i][c] || '').match(/\/d\/([a-zA-Z0-9_-]{10,})|[?&]id=([a-zA-Z0-9_-]{10,})/);
      if (!m) return;
      try {
        var file = DriveApp.getFileById(m[1] || m[2]);
        if (file.getSharingAccess() !== DriveApp.Access.PRIVATE) {
          file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
          changed++;
        }
      } catch (e) { failed++; }
    });
  }
  Logger.log('비공개 전환: ' + changed + '개 / 실패: ' + failed + '개');
  SpreadsheetApp.getUi().alert('여권·예약 사진 비공개 전환: ' + changed + '개 (실패 ' + failed + '개)');
}
