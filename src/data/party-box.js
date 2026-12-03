// 셀프 파티박스 (기념일 이벤트, BETA) — 상품·가격·문구·사진의 단일 출처
// 화면(src/js/features/party.js)과 접수 API(functions/api/event.js)가 같은 표를 쓴다 → 가격을 고치면 둘 다 바뀜.
// 금액은 위안화(¥, 위챗 결제 기준). 문구는 ko/en/zh 3개 모두 채울 것.
// 사진: public/img/party/*.webp (Gemini Neon으로 만든 효과 예시 이미지 — 화면에 '效果示意图' 표시)

export const PARTY_UPDATED = '2026-11-29';
export const KRW_PER_CNY = 200; // 한국어 화면 참고용 원화 환산 (결제는 위안화)
const IMG = '/img/party/';

// 베이스 박스 (필수, 약 ₩50,000). 정가는 오픈특가 비교 표시용
export const PARTY_BASE = {
    key: 'base', price: 258, listPrice: 328, min: 3, img: IMG + 'p-base.webp',
    name: { zh: '基础派对盒', ko: '베이스 박스', en: 'Base box' },
    desc: {
        zh: '透明礼盒 + 仿真花+当季鲜花绿叶混搭花艺（仿真花可带走留念）+ LED灯串 + 定制留言卡 + 迷你欢迎牌和木画架',
        ko: '투명 기프트 박스 + 조화+제철 생화·생잎 믹스 어레인지(조화는 가져가서 소장) + LED 와이어 전구 + 맞춤 메시지 카드 + 미니 웰컴보드·이젤',
        en: 'Clear gift box + a mix of silk flowers and seasonal fresh flowers & greens (silk flowers are yours to keep) + LED fairy lights + custom message card + mini welcome board & easel',
    },
};

// 커플 라이트 (¥298, 배송 포함) — 베이스 박스 대신 쓰는 고정 구성. 원가를 낮추려고
// 꽃 양 절반 · 18인치 풍선 · 와인잔 제외(객실 잔 사용). 버블풍선·커플 무드 팩은 이미 들어 있어 추가 목록에서 뺀다
export const PARTY_LITE = {
    key: 'lite', price: 298, min: 7, excludes: ['balloon', 'couple'],
    parts: [
        { img: IMG + 'p-base.webp', name: { zh: '迷你派对盒', ko: '미니 베이스 박스', en: 'Mini base box' } },
        { img: IMG + 'p-balloon.webp', name: { zh: '18寸波波球', ko: '18인치 버블풍선', en: '18" bubble balloon' } },
        { img: IMG + 'p-couple.webp', name: { zh: '轻量氛围包', ko: '라이트 무드 팩', en: 'Light mood pack' } },
    ],
    desc: {
        zh: '透明礼盒+迷你仿真花+鲜花绿叶混搭（约基础款一半）+LED灯串+留言卡+迷你欢迎牌 · 18寸波波球+定制字贴 · 桌旗+LED蜡烛2支+花瓣（不含红酒杯，用房间里的杯子）',
        ko: '투명 박스+미니 조화+생화·생잎 믹스(베이스의 약 절반)+LED 전구+메시지 카드+미니 웰컴보드 · 18인치 버블풍선+맞춤 레터링 · 테이블 러너+LED 캔들 2p+꽃잎 (와인잔 없음, 객실 잔 사용)',
        en: 'Clear box + mini silk + fresh flower mix (about half the base box) + LED lights + message card + mini welcome board · 18" bubble balloon with lettering · table runner + 2 LED candles + petals (no wine glasses — use the room’s)',
    },
};

// 추가 옵션 (¥). min = 손님이 직접 꾸미는 데 걸리는 대략 시간(분)
export const PARTY_OPTIONS = [
    { key: 'balloon', price: 128, min: 1, lettering: true, img: IMG + 'p-balloon.webp',
      name: { zh: '透明波波球', ko: '버블풍선', en: 'Bubble balloon' },
      desc: { zh: '20寸波波球+支架+定制字贴，充好气送到', ko: '20인치 버블풍선+지지대+맞춤 레터링, 바람 넣어 배송', en: '20" balloon + stand + custom lettering, arrives inflated' } },
    // 프로포즈 팩: 레퍼런스(타 업체 ₩50만 세팅)에서 생화 어레인지 3개→베이스 박스 꽃 1개, 꽃다발 1개는 따로(bouquet),
    // 풍선 15개→10개(하트 호일 2), 캔들 8개→5개로 줄여 ¥824(약 ₩16.5만, 꽃다발 ¥298)에 맞춤
    { key: 'propose', price: 268, min: 15, img: IMG + 'p-propose.webp',
      name: { zh: '求婚布置包', ko: '프로포즈 세팅 팩', en: 'Proposal decor kit' },
      desc: { zh: '白色纱幔3m+LED蜡烛5支+定制求婚语相框+仿真花瓣+8个气球和2个爱心铝膜球（充好氦气送到）', ko: '화이트 튤 3m+LED 캔들 5p+문구 맞춤 액자+조화 꽃잎+풍선 8개·하트 호일 2개 (헬륨 넣어 배송)', en: '3m white tulle + 5 LED candles + custom message frame + silk petals + 8 balloons & 2 heart foils (helium-filled)' } },
    { key: 'bouquet', price: 298, min: 1, img: IMG + 'p-bouquet.webp',
      name: { zh: '玫瑰花束11朵', ko: '장미 꽃다발 11송이', en: '11-rose bouquet' },
      desc: { zh: '鲜玫瑰8朵+仿真玫瑰3朵，共11朵手绑花束（仿真玫瑰可带走留念，求婚套餐按主题配色）', ko: '생화 장미 8송이+조화 장미 3송이, 총 11송이 핸드타이드 (조화는 가져가서 소장, 프로포즈는 테마 색에 맞춤)', en: '8 fresh + 3 silk roses, 11 in total, hand-tied (silk roses are yours to keep; matches the proposal theme colour)' } },
    { key: 'couple', price: 98, min: 5, img: IMG + 'p-couple.webp',
      name: { zh: '情侣氛围包', ko: '커플 무드 팩', en: 'Couple mood pack' },
      desc: { zh: '桌旗+LED蜡烛2支+红酒杯2只+花瓣', ko: '테이블 러너+LED 캔들 2p+와인잔 2p+꽃잎', en: 'Table runner + 2 LED candles + 2 wine glasses + petals' } },
    { key: 'friends', price: 78, min: 1, img: IMG + 'p-friends.webp',
      name: { zh: '闺蜜拍照包', ko: '우정 포토 팩', en: 'Friends photo pack' },
      desc: { zh: '爱心墨镜2副+迷你皇冠+珍珠发夹', ko: '하트 선글라스 2p+미니 티아라+진주 리본핀', en: '2 heart sunglasses + mini tiara + pearl clips' } },
    { key: 'family', price: 78, min: 2, img: IMG + 'p-family.webp',
      name: { zh: '家庭派对包', ko: '가족 파티 팩', en: 'Family party pack' },
      desc: { zh: '派对帽4顶+彩旗拉花+生日蜡烛', ko: '고깔모자 4p+삼각 가랜드+생일 초', en: '4 party hats + bunting garland + birthday candles' } },
    { key: 'volume', price: 98, min: 0, img: IMG + 'p-volume.webp',
      name: { zh: '花艺加量', ko: '꽃 볼륨업', en: 'More flowers' },
      desc: { zh: '仿真花+鲜花花量升级为1.5~2倍，更显隆重', ko: '조화+생화 꽃 양 1.5~2배, 더 화려하게', en: '1.5–2× the silk + fresh flowers for a bigger wow' } },
    { key: 'photos', price: 38, min: 4, img: IMG + 'p-photos.webp',
      name: { zh: '照片冲印', ko: '추억 사진 인화', en: 'Photo prints' },
      desc: { zh: '微信发5张照片，冲印+木夹麻绳', ko: '위챗으로 사진 5장, 인화+집게·마끈', en: 'Send 5 photos on WeChat; prints + clips & twine' } },
    { key: 'cake', price: 235, min: 1, img: IMG + 'p-cake-zh.webp',
      // 레터링이 화면 언어와 맞게 (tw = 번체)
      imgs: { zh: IMG + 'p-cake-zh.webp', tw: IMG + 'p-cake-tw.webp', ko: IMG + 'p-cake-ko.webp', en: IMG + 'p-cake-en.webp' },
      name: { zh: '字母定制蛋糕', ko: '레터링 케이크', en: 'Lettering cake' },
      desc: { zh: '济州市手工蛋糕店制作，迷你和1号（圆形/爱心）可选，可写字，一起送到', ko: '제주시 수제 케이크 매장 제작, 미니·1호(원형/하트), 문구 가능, 함께 배송', en: 'Made by a Jeju City cake shop, mini or No. 1 (round/heart), custom message, delivered together' } },
    // 크리스마스 한정 (PARTY_XMAS.until 까지만 보이고 접수됨)
    { key: 'xtree', price: 168, min: 1, season: true, img: IMG + 'p-xtree.webp',
      name: { zh: '圣诞迷你树', ko: '크리스마스 미니 트리', en: 'Mini Christmas tree' },
      desc: { zh: '45cm桌面圣诞树+LED灯+彩球+酒红丝绒大蝴蝶结', ko: '45cm 탁상 트리+LED 전구+장식볼+버건디 벨벳 리본', en: '45cm table tree + LED lights + baubles + big burgundy velvet bow' } },
    { key: 'xdeco', price: 138, min: 4, season: true, img: IMG + 'p-xdeco.webp',
      name: { zh: '经典红绿圣诞包', ko: '클래식 레드&그린 팩', en: 'Classic red & green pack' },
      desc: { zh: '仿真松枝花环条+丝绒蝴蝶结3个+松果4个+LED蜡烛2支（全部摆放式）', ko: '조화 솔잎 가랜드+벨벳 리본 3개+솔방울 4개+LED 캔들 2p (모두 올려두는 방식)', en: 'Faux pine garland + 3 velvet bows + 4 pine cones + 2 LED candles (all just placed)' } },
    { key: 'xburgundy', price: 158, min: 4, season: true, img: IMG + 'p-xburgundy.webp',
      name: { zh: '酒红丝绒氛围包', ko: '버건디 벨벳 무드 팩', en: 'Burgundy velvet mood pack' },
      desc: { zh: '酒红丝绒桌旗+LED蜡烛2支+红酒杯2只（系蝴蝶结）+大蝴蝶结1个', ko: '버건디 벨벳 러너+LED 캔들 2p+리본 와인잔 2p+큰 리본 1개', en: 'Burgundy velvet runner + 2 LED candles + 2 wine glasses with bows + 1 large bow' } },
    { key: 'xgirls', price: 108, min: 1, season: true, img: IMG + 'p-xgirls.webp',
      name: { zh: '蝴蝶结圣诞拍照包', ko: '리본 크리스마스 포토 팩', en: 'Ribbon Christmas photo pack' },
      desc: { zh: '圣诞发箍4个（鹿角2+圣诞帽2）+珍珠发夹2个+粉色缎面大蝴蝶结2个', ko: '크리스마스 머리띠 4개(루돌프 2+산타 2)+진주 리본핀 2개+핑크 새틴 리본 2개', en: '4 Christmas headbands (2 reindeer, 2 Santa) + 2 pearl clips + 2 pink satin bows' } },
    { key: 'xfamily', price: 118, min: 2, season: true, img: IMG + 'p-xfamily.webp',
      name: { zh: '圣诞老人家庭包', ko: '산타 패밀리 팩', en: 'Santa family pack' },
      desc: { zh: '圣诞帽4顶+红绿毛毡彩旗1条（摆放式，不贴墙）', ko: '산타 모자 4개+레드·그린 펠트 가랜드 1개 (벽에 붙이지 않음)', en: '4 Santa hats + 1 red & green felt bunting (no wall tape)' } },
    { key: 'xballoon', price: 88, min: 5, season: true, img: IMG + 'p-xballoon.webp',
      name: { zh: '圣诞立式气球3件', ko: '크리스마스 스탠딩 풍선 3종', en: '3 standing Christmas balloons' },
      desc: { zh: '圣诞老人+雪人+圣诞树立式气球，摆放式，不贴墙', ko: '산타+눈사람+트리 스탠딩 풍선. 세워 두는 방식, 벽에 붙이지 않음', en: 'Santa + snowman + tree balloons that stand by themselves, no wall tape' } },
    { key: 'xtable', price: 68, min: 2, season: true, img: IMG + 'p-xtable.webp',
      name: { zh: '圣诞餐桌包（4人）', ko: '크리스마스 테이블 팩 (4인)', en: 'Christmas table pack (for 4)' },
      desc: { zh: '圣诞图案盘子2款+纸杯+餐巾纸各4份+蛋糕插牌3个', ko: '크리스마스 접시 2종+컵+냅킨 각 4개+케이크 토퍼 3개', en: '4 each of two Christmas plates, cups and napkins + 3 cake toppers' } },
    { key: 'xcookie', price: 148, min: 0, season: true, img: IMG + 'p-xcookie.webp',
      name: { zh: '圣诞饼干屋DIY', ko: '크리스마스 과자집 만들기', en: 'Christmas cookie house kit' },
      desc: { zh: '一起动手搭饼干屋，制作约1小时。过敏原与保质期以包装标示为准', ko: '함께 만드는 과자집 키트, 만드는 데 약 1시간. 알레르기·소비기한은 포장 표시 확인', en: 'Build a cookie house together, about 1 hour. See the pack for allergens and best-before date' } },
    { key: 'xsnow', price: 198, min: 0, season: true, img: IMG + 'p-xsnow.webp',
      name: { zh: '圣诞水晶球音乐灯', ko: '크리스마스 워터볼 오르골 조명', en: 'Christmas snow globe lantern' },
      desc: { zh: '灯笼造型飘雪水晶球+音乐+灯光，可带走留念。内含液体，乘机请托运', ko: '랜턴형 눈 내리는 워터볼+음악+조명, 가져가서 소장. 액체가 들어 있어 비행기는 위탁 수하물로', en: 'Lantern snow globe with music and light, yours to keep. Contains liquid — check it in when flying' } },
    { key: 'xcape', price: 198, min: 1, season: true, img: IMG + 'p-xcape.webp',
      name: { zh: '圣诞红斗篷2套', ko: '산타 망토 세트 2벌', en: '2 Santa cape sets' },
      desc: { zh: '丝绒红斗篷+圣诞帽，各2件（女款均码），可带走', ko: '벨벳 레드 망토+산타 모자 각 2개 (여성 프리 사이즈), 가져가세요', en: '2 red velvet capes + 2 Santa hats (women’s one size), yours to keep' } },
    { key: 'xproj', price: 88, min: 2, season: true, img: IMG + 'p-xproj.webp',
      name: { zh: '圣诞迷你投影灯', ko: '크리스마스 미니빔 조명', en: 'Christmas mini projector' },
      desc: { zh: '把圣诞图案投在墙上拍照，附图案片，电池式', ko: '벽에 크리스마스 그림을 비춰 사진 찍기. 그림 필름 포함, 건전지식', en: 'Project Christmas pictures on the wall for photos. Slides included, battery powered' } },
    { key: 'xapple', price: 38, min: 0, season: true, img: IMG + 'p-xapple.webp',
      name: { zh: '平安夜平安果', ko: '이브 평안과 (사과 선물)', en: 'Christmas Eve peace apple' },
      desc: { zh: '红苹果1个+礼盒+丝带+小卡片。苹果请在济州享用', ko: '빨간 사과 1개+선물 상자+리본+미니 카드. 사과는 제주에서 드세요', en: '1 red apple + gift box + ribbon + mini card. Please enjoy the apple in Jeju' } },
    // 주류는 술 종류·시세에 따라 값이 달라 고정가 없음(variable) → 합계에서 빼고 위챗으로 따로 견적
    { key: 'liquor', price: 0, variable: true, min: 0, img: IMG + 'p-sparkling.webp',
      name: { zh: '酒类（烧酒·红酒等）', ko: '주류 (소주·와인 등)', en: 'Drinks (soju, wine, etc.)' },
      desc: { zh: '按您喜好准备济州烧酒、红酒等，价格随酒款变动，微信另行报价。需年满19岁', ko: '원하는 소주·와인 등을 준비해 드려요. 술 종류에 따라 가격이 달라 위챗으로 따로 안내. 만 19세 이상', en: 'Jeju soju, wine, etc. as you like. Price depends on the bottle — quoted separately on WeChat. 19+ only' } },
    { key: 'camera', price: 138, min: 0, img: IMG + 'p-camera.webp',
      name: { zh: '一次性胶片相机', ko: '일회용 필름카메라', en: 'Disposable film camera' },
      desc: { zh: '柯达/富士正品，旅行回忆用', ko: '코닥/후지 정품, 여행 추억용', en: 'Genuine Kodak/Fuji, for trip memories' } },
];

// 누구와 — 화면 맨 위 탭. 고르면 완성 사진·추천 조합이 바뀐다. 커플은 상대가 씻는 동안(약 10분) 끝낼 수 있는 구성만
// 크리스마스 한정 상품: 이용일이 until 까지만 보이고 접수된다
export const PARTY_XMAS = {
    until: '2026-12-31',
    title: { zh: '🎄 圣诞限定', ko: '🎄 크리스마스 한정', en: '🎄 Christmas limited' },
    lead: { zh: '使用日期截至12月31日，数量有限', ko: '이용일 12월 31일까지 · 수량 한정', en: 'For dates up to 31 Dec · limited stock' },
    rest: { zh: '全年套餐', ko: '연중 상품', en: 'All-year sets' },
    late: { zh: '圣诞商品的使用日期截至12月31日，请改日期或套餐。', ko: '크리스마스 상품은 12월 31일까지만 이용할 수 있어요. 날짜나 상품을 바꿔 주세요.', en: 'Christmas items are only available up to 31 Dec. Please change the date or the set.' },
};
/** 시즌 상품·옵션이 섞였는데 이용일이 기간 밖이면 true */
export const xmasLate = (who, keys, date) => date > PARTY_XMAS.until
    && (!!PARTY_COMBOS[who]?.season || PARTY_OPTIONS.some(o => o.season && keys.includes(o.key)));

export const PARTY_COMBOS = {
    // 크리스마스 한정
    xclassic: { season: true, options: ['xtree', 'xdeco'], img: IMG + 'hero-xclassic.webp',
        tab: { zh: '🎄 经典圣诞', ko: '🎄 클래식', en: '🎄 Classic' },
        name: { zh: '经典红绿圣诞布置', ko: '클래식 레드&그린 크리스마스 세팅', en: 'Classic red & green Christmas set-up' },
        scene: { zh: '窗边一棵亮灯的小树，圣诞感拉满', ko: '창가에 불 켠 작은 트리, 크리스마스 느낌 가득', en: 'A lit little tree by the window' },
        hint: { zh: '自己布置约10分钟', ko: '직접 세팅 약 10분', en: 'About 10 min to set up' },
        note: { zh: '基础盒的花为红白配色', ko: '베이스 박스 꽃은 레드·화이트', en: 'Base box flowers in red & white' } },
    xcouple: { season: true, options: ['xburgundy', 'xapple'], img: IMG + 'hero-xcouple.webp',
        tab: { zh: '🍷 平安夜情侣', ko: '🍷 커플 이브', en: '🍷 Couple Eve' },
        name: { zh: '酒红丝绒平安夜布置', ko: '버건디 벨벳 이브 세팅', en: 'Burgundy velvet Christmas Eve set-up' },
        scene: { zh: '两个人的平安夜，附平安果', ko: '둘만의 크리스마스이브, 평안과(사과) 선물 포함', en: 'Christmas Eve for two, with a peace apple' },
        hint: { zh: 'TA洗澡的10分钟就能布置好', ko: '상대가 씻는 10분 안에 세팅 끝', en: 'Done in the 10 minutes they spend in the shower' },
        note: { zh: '基础盒的花为深红白配色，酒类另选', ko: '베이스 박스 꽃은 딥레드·화이트, 술은 별도', en: 'Base box flowers in deep red & white; drinks not included' } },
    xgirls: { season: true, options: ['balloon', 'xgirls'], img: IMG + 'hero-xgirls.webp',
        tab: { zh: '🎀 闺蜜圣诞', ko: '🎀 우정', en: '🎀 Friends' },
        name: { zh: '粉白蝴蝶结圣诞睡衣派对', ko: '핑크 리본 크리스마스 파자마 파티', en: 'Pink ribbon Christmas pyjama party' },
        scene: { zh: '大蝴蝶结+圣诞发箍，出片率高', ko: '큰 리본+크리스마스 머리띠로 사진 남기기', en: 'Big bows and headbands made for photos' },
        hint: { zh: '自己布置约5分钟，边玩边拍', ko: '직접 세팅 약 5분, 꾸미며 찍기', en: 'About 5 min — set up and shoot' },
        note: { zh: '基础盒的花为粉白配色，睡衣不含', ko: '베이스 박스 꽃은 핑크·화이트, 잠옷은 미포함', en: 'Base box flowers in pink & white; pyjamas not included' } },
    xfamily: { season: true, options: ['xtree', 'xfamily'], img: IMG + 'hero-xfamily.webp',
        tab: { zh: '🎅 家庭圣诞', ko: '🎅 가족', en: '🎅 Family' },
        name: { zh: '圣诞老人家庭派对布置', ko: '산타 패밀리 파티 세팅', en: 'Santa family party set-up' },
        scene: { zh: '全家戴圣诞帽拍一张合影', ko: '온 가족이 산타 모자 쓰고 한 컷', en: 'A family photo in Santa hats' },
        hint: { zh: '自己布置约6分钟', ko: '직접 세팅 약 6분', en: 'About 6 min to set up' },
        note: { zh: '基础盒的花为红白配色，蛋糕可加购', ko: '베이스 박스 꽃은 레드·화이트, 케이크는 추가', en: 'Base box flowers in red & white; cake optional' } },
    xcape: { season: true, options: ['xcape', 'xproj'], img: IMG + 'hero-xcape.webp',
        tab: { zh: '📸 红斗篷', ko: '📸 망토', en: '📸 Capes' },
        name: { zh: '红斗篷圣诞写真夜', ko: '레드 망토 크리스마스 포토 나이트', en: 'Red cape Christmas photo night' },
        scene: { zh: '穿上红斗篷，投影墙就是你们的影棚', ko: '빨간 망토를 두르고 빔 조명 벽 앞에서 찰칵', en: 'Red capes and a projector wall for your photo shoot' },
        hint: { zh: '自己布置约6分钟，关灯效果更好', ko: '직접 세팅 약 6분, 불을 끄면 더 예뻐요', en: 'About 6 min; best with the lights off' },
        note: { zh: '基础盒的花为深红白配色', ko: '베이스 박스 꽃은 딥레드·화이트', en: 'Base box flowers in deep red & white' } },
    xgift: { season: true, options: ['xsnow', 'xapple'], img: IMG + 'hero-xgift.webp',
        tab: { zh: '🔮 水晶球', ko: '🔮 워터볼', en: '🔮 Snow globe' },
        name: { zh: '水晶球平安夜礼物', ko: '워터볼 이브 선물 세트', en: 'Snow globe Christmas Eve gift' },
        scene: { zh: '一个会下雪的礼物，再配一颗平安果', ko: '눈 내리는 워터볼에 평안과(사과)까지', en: 'A globe that snows, plus a peace apple' },
        hint: { zh: '摆好只需约3分钟', ko: '놓기만 하면 약 3분', en: 'About 3 min to set out' },
        note: { zh: '水晶球可带走，苹果请在济州享用', ko: '워터볼은 가져가고, 사과는 제주에서 드세요', en: 'Keep the globe; enjoy the apple in Jeju' } },
    xhome: { season: true, options: ['xballoon', 'xtable', 'xfamily'], img: IMG + 'hero-xhome.webp',
        tab: { zh: '🎁 家庭派对', ko: '🎁 홈파티', en: '🎁 Home party' },
        name: { zh: '4人圣诞派对全套', ko: '4인 크리스마스 홈파티 풀세트', en: 'Christmas party set for 4' },
        scene: { zh: '气球、餐具、圣诞帽一次备齐', ko: '풍선·접시·산타 모자까지 한 번에', en: 'Balloons, tableware and hats in one set' },
        hint: { zh: '自己布置约12分钟', ko: '직접 세팅 약 12분', en: 'About 12 min to set up' },
        note: { zh: '基础盒的花为红白配色，蛋糕可加购', ko: '베이스 박스 꽃은 레드·화이트, 케이크는 추가', en: 'Base box flowers in red & white; cake optional' } },
    xkids: { season: true, options: ['xcookie', 'xballoon'], img: IMG + 'hero-xkids.webp',
        tab: { zh: '🍪 亲子', ko: '🍪 아이와', en: '🍪 With kids' },
        name: { zh: '亲子饼干屋圣诞', ko: '아이와 과자집 크리스마스', en: 'Cookie house Christmas with kids' },
        scene: { zh: '和孩子一起搭一座圣诞饼干屋', ko: '아이와 함께 크리스마스 과자집 만들기', en: 'Build a Christmas cookie house with the kids' },
        hint: { zh: '布置约8分钟，做饼干屋约1小时', ko: '세팅 약 8분, 과자집 만들기 약 1시간', en: 'About 8 min to set up, 1 hour to build' },
        note: { zh: '请确认包装上的过敏原标示', ko: '포장의 알레르기 표시를 확인해 주세요', en: 'Please check allergens on the pack' } },
    lite: { options: [], img: IMG + 'hero-lite.webp',
            tab: { zh: '💑 情侣·轻量版', ko: '💑 커플 라이트', en: '💑 Couple Light' },
            name: { zh: '情侣纪念日布置 · 轻量版', ko: '커플 기념일 세팅 · 라이트', en: 'Couple anniversary set-up · Light' },
            scene: { zh: '预算不多也能给TA一个小惊喜', ko: '부담 없는 가격으로 작은 서프라이즈', en: 'A small surprise on a smaller budget' },
            hint: { zh: 'TA洗澡的10分钟就能布置好', ko: '상대가 씻는 10분 안에 세팅 끝', en: 'Done in the 10 minutes they spend in the shower' },
            note: { zh: '和情侣款相比：花量约一半、气球18寸、不含红酒杯', ko: '커플 세트보다 꽃 양 절반·18인치 풍선·와인잔 없음', en: 'Vs. the Couple set: about half the flowers, an 18" balloon, no wine glasses' } },
    couple: { options: ['balloon', 'couple'], img: IMG + 'hero-couple.webp',
              tab: { zh: '💑 情侣', ko: '💑 커플', en: '💑 Couple' },
              name: { zh: '情侣纪念日布置', ko: '커플 기념일 세팅', en: 'Couple anniversary set-up' },
              scene: { zh: '1周年·纪念日·求婚·生日惊喜', ko: '1주년·기념일·프로포즈·생일 서프라이즈', en: 'Anniversaries, proposals, birthday surprises' },
              hint: { zh: 'TA洗澡的10分钟就能布置好', ko: '상대가 씻는 10분 안에 세팅 끝', en: 'Done in the 10 minutes they spend in the shower' } },
    propose: { options: ['propose', 'bouquet'], img: IMG + 'hero-propose.webp',
               tab: { zh: '💍 求婚', ko: '💍 프로포즈', en: '💍 Proposal' },
               name: { zh: '求婚布置', ko: '프로포즈 세팅', en: 'Proposal set-up' },
               scene: { zh: '在济州酒店房间说出「嫁给我好吗」', ko: '제주 호텔 객실에서 "나랑 결혼해 줄래?"', en: '"Will you marry me?" in your Jeju hotel room' },
               hint: { zh: '自己布置约20分钟，推荐加代布置', ko: '직접 세팅 약 20분, 세팅 대행 추천', en: 'About 20 min to set up yourself — set-up service recommended' },
               note: { zh: '红玫瑰 / 奶油黄 两种主题可选', ko: '레드 로즈 / 크림 옐로 테마 중 선택', en: 'Red rose or cream-yellow theme' } },
    friends: { options: ['balloon', 'friends', 'photos'], img: IMG + 'hero-friends.webp',
               tab: { zh: '👯 闺蜜', ko: '👯 우정', en: '👯 Friends' },
               name: { zh: '闺蜜旅行派对布置', ko: '우정여행 파티 세팅', en: 'Friends trip party set-up' },
               scene: { zh: '生日·30岁·10周年友情旅行', ko: '생일·서른 기념·10주년 우정여행', en: 'Birthdays, milestone trips with friends' },
               hint: { zh: '拍照道具齐全，一起布置一起拍', ko: '포토 소품까지, 같이 꾸미고 같이 찍기', en: 'Props included — set up and shoot together' } },
    family: { options: ['balloon', 'family', 'cake'], img: IMG + 'hero-family.webp',
              tab: { zh: '👨‍👩‍👧 家庭', ko: '👨‍👩‍👧 가족', en: '👨‍👩‍👧 Family' },
              name: { zh: '家庭生日布置', ko: '가족 생일 세팅', en: 'Family birthday set-up' },
              scene: { zh: '爸妈生日·宝宝生日·家庭旅行纪念', ko: '부모님 생일·아이 생일·가족여행 기념', en: "Parents' or kids' birthdays on a family trip" },
              hint: { zh: '蛋糕和派对帽一起送到房间', ko: '케이크·고깔모자까지 한 번에 배송', en: 'Cake and party hats arrive together' } },
};
// 프로포즈 테마 색 (꽃·풍선 색이 바뀜, 가격 같음)
export const PARTY_THEMES = [
    { key: 'red', img: IMG + 'hero-propose.webp', name: { zh: '🌹 红玫瑰', ko: '🌹 레드 로즈', en: '🌹 Red rose' } },
    { key: 'cream', img: IMG + 'hero-propose-yellow.webp', name: { zh: '🌼 奶油黄', ko: '🌼 크림 옐로', en: '🌼 Cream yellow' } },
];
export const COUPLE_MINUTES = 10; // 커플: 이 시간을 넘으면 화면에서 경고

// 배송 (제주시내만). ¥398 이상 무료
export const PARTY_DELIVERY = { fee: 40, freeFrom: 398 };

// 받는 방법
export const PARTY_METHODS = [
    { key: 'front',
      name: { zh: '酒店前台寄存', ko: '호텔 프런트 보관', en: 'Hotel front desk' },
      desc: { zh: '入住前送到前台，办理入住时一起领取。能否寄存由我们提前与酒店确认。', ko: '체크인 전에 프런트에 맡겨 두고, 체크인할 때 함께 받습니다. 보관 가능 여부는 저희가 호텔에 미리 확인합니다.', en: 'Left at the front desk before check-in and handed to you when you check in. We confirm with the hotel in advance.' } },
    { key: 'door',
      name: { zh: '民宿门口无接触', ko: '문 앞 비대면 (에어비앤비·민박)', en: 'Doorstep drop (Airbnb / guesthouse)' },
      desc: { zh: '按约定时间放在门口或玄关内，拍照通知您已送达。', ko: '정한 시간에 문 앞이나 현관 안쪽에 두고 사진으로 배송 완료를 알려드립니다.', en: 'Left at the door or inside the entrance at the agreed time, with a photo to confirm.' } },
    { key: 'hand',
      name: { zh: '当面交付', ko: '직접 전달', en: 'Hand-over' },
      desc: { zh: '在大堂或停车场当面交给您，可安排在TA不在场的时间。', ko: '로비나 주차장에서 직접 전해 드립니다. 상대방이 자리에 없는 시간으로 맞춰요.', en: 'We meet you in the lobby or car park, timed for when your partner is away.' } },
];

// 세팅 대행 (유료, 하루 1건, 호텔 문의 필요)
export const PARTY_SETUP = {
    price: 148, perDay: 1, // ¥ (약 ₩30,000)
    name: { zh: '代布置服务', ko: '세팅 대행', en: 'We set it up for you' },
    desc: {
        zh: '我们进房间帮您布置好（约20–30分钟）。每天仅限1组，需要先向酒店确认，确认后才算预约成功。',
        ko: '저희가 객실에 들어가 꾸며 드립니다 (약 20~30분). 하루 1건만 받으며, 호텔 확인이 끝나야 예약이 확정됩니다.',
        en: 'We go into the room and set everything up (about 20–30 min). One booking per day, confirmed only after we check with the hotel.',
    },
    ways: [
        { key: 'cardkey',
          name: { zh: '前台交房卡（最常用）', ko: '프런트에서 카드키 받기 (가장 많음)', en: 'Card key at the front desk (most common)' },
          desc: { zh: '您办理入住后把房卡交给我们，布置完归还。大多数酒店可行。', ko: '체크인 후 로비·프런트에서 카드키를 받아 세팅하고 돌려드립니다. 대부분의 호텔에서 가능.', en: 'You check in and pass us the card key in the lobby; we return it when done. Works at most hotels.' } },
        { key: 'proxy',
          name: { zh: '代办入住', ko: '대리 체크인', en: 'We check in for you' },
          desc: { zh: '在您同意且酒店允许时，由我们代为入住并布置，您按时到达即可。部分酒店不可。', ko: '예약자 동의와 호텔 정책이 허용되면 저희가 대신 체크인해 세팅합니다. 호텔에 따라 불가.', en: 'With your consent and the hotel’s OK, we check in and set up; you just arrive on time. Not every hotel allows it.' } },
        { key: 'escort',
          name: { zh: '陪同进房', ko: '동반 입실', en: 'Enter together' },
          desc: { zh: '安保严格的酒店，由您陪同进房，在TA不在时布置。所有酒店可行。', ko: '보안이 엄격한 호텔은 고객님과 함께 들어가, 상대방이 자리를 비운 사이 세팅합니다. 모든 호텔 가능.', en: 'For strict hotels, you walk us in and we set up while your partner is out. Works everywhere.' } },
    ],
};

// 화면 문구
export const PARTY_TEXT = {
    zh: {
        title: '纪念日派对盒',
        beta: '测试版：开业特价仅限前20组，下单后通过微信确认并付款。',
        hero: '不贴墙、不用归还 — 在房间1分钟变出纪念日布置',
        point1: '🧷 不粘墙不留痕，不违反住宿规定',
        point2: '🛎️ 入住前也能送到前台',
        point3: '🎁 全部归您，无需回收',
        who: '和谁一起？',
        kind: '酒店房间布置套装 · 送货上门', sample: '效果示意图', from: '起', pick_combo: '选这套', picked: '✓ 已选这套',
        combo_title: '推荐组合', base_title: '必选：基础派对盒', opt_title: '自由加购（点击选择）', add: '加入', added: '✓ 已加',
        step1: '选套餐', step2: '加购', step3: '填写预约', next: '下一步', back: '上一步', change: '更改',
        pkg_title: '① 选择套餐', pkg_select: '选这个', pkg_selected: '✓ 已选', base_note: '以下套餐都包含（轻量版除外）：', lite_delivery: '含配送',
        add_title: '② 加购物品（可选）', add_sub: '想更有氛围可以加，不加也可以直接下一步', included: '套餐已含', no_extra: '未加购',
        info_title: '③ 填写预约信息', your_order: '您的选择', extra: '加购',
        base: '必选', open_price: '开业特价', options: '自由加购',
        minutes: '自己布置约{n}分钟', minutes_over: '⚠️ 约{n}分钟，超过洗澡的10分钟。想偷偷准备的话可以减少选项，或选择代布置。',
        combo_apply: '一键选择',
        delivery: '怎么收到？', setup_way: '进房方式',
        setup_note: '住宿由您自行预订，费用不含房费。告诉我们酒店名称，我们会提前确认能否带入、可布置的时间和所需手续。',
        setup_full: '这一天的代布置已约满（每天1组），请换日期或选择其他收货方式。',
        stay_type: '住宿类型', stay_hotel: '酒店', stay_airbnb: '民宿/Airbnb', stay_other: '其他',
        stay_name: '住宿名称', stay_name_ph: '例：济州新罗酒店 / Airbnb链接',
        stay_addr: '地址（民宿必填）', stay_addr_ph: '韩文或英文地址',
        area_note: '目前只配送济州市区，其他地区请在备注里说明，我们微信沟通。',
        date: '使用日期', checkin: '预计入住时间', booker: '酒店预订人姓名', booker_ph: '前台寄存/核对用（拼音/英文）',
        wechat: '微信ID', wechat_ph: '请输入您的微信ID',
        surprise: '这是惊喜，请避开TA联系我',
        card: '留言卡内容', card_ph: '想写在卡片上的话（中文可以）',
        lettering: '波波球字贴', lettering_ph: '例：HAPPY 1st ANNIVERSARY',
        note: '其他要求', note_ph: '颜色偏好、过敏、特殊情况等',
        theme_title: '选择主题色', sign: '相框求婚语', sign_ph: '例：嫁给我好吗？/ Will you marry me?',
        variable: '时价', liquor: '想要的酒', liquor_ph: '例：汉拿山烧酒2瓶、红酒1瓶（预算约¥200）', sum_liquor: '酒类', sum_liquor_v: '时价·微信报价', sum_plus: '另加酒类费用',
        how_title: '收到后怎么用？', how1: '送达：按约定放前台或门口，送到后微信通知您', how2: '布置：照盒内说明顺序摆放，约10分钟，情侣套餐趁TA洗澡就够', how3: '拍照：关大灯、开氛围灯，打卡出片', how4: '收纳：用完把装饰装回袋子，退房前收好',
        clean: '🧹 酒店清洁提醒：请勿用胶带贴墙，蜡烛均为LED（无明火）；花瓣、气球请在退房前收回袋中，以免酒店收取额外清洁费。仿真花可以带走，鲜花和绿叶请留在济州（入境多有限制）。',
        busy_warn: '这天代布置已约满，请换一天或选择其他收货方式',
        sum_items: '商品', sum_setup: '代布置', sum_delivery: '配送费', sum_free: '免费（满¥398）', sum_free_lite: '已含在套餐里', sum_total: '合计',
        agree: '我已了解：本商品为定制制作。D-7前全额退款 / D-4~6 退70% / D-2~3 退50% / D-1~当天不退。航班因天气取消（凭证明）可免费改期1次。',
        submit: '提交预约', submitting: '提交中...', fill: '请填写必填项', agree_err: '请先勾选同意退改规则',
        success: '✅ 已收到！我们会通过微信确认库存、酒店情况并发送付款方式。', fail: '❌ 提交失败，请稍后再试。',
        qr: '请扫码添加微信，付款后预约生效', qr_hint: '长按图片保存二维码',
    },
    ko: {
        title: '기념일 파티박스',
        beta: '베타: 오픈특가는 선착순 20팀. 주문 후 위챗으로 확인·결제합니다.',
        hero: '벽에 안 붙이고, 반납도 없이 — 숙소에서 1분 만에 기념일 연출',
        point1: '🧷 테이프 없이 세우는 구성, 숙소 규정 걱정 없음',
        point2: '🛎️ 체크인 전에도 프런트로 배송',
        point3: '🎁 모두 소장, 수거 없음',
        who: '누구와 함께?',
        kind: '호텔 객실 기념일 세팅 박스 · 숙소로 배송', sample: '연출 예시 이미지', from: '부터', pick_combo: '이 구성 담기', picked: '✓ 담은 구성',
        combo_title: '추천 조합', base_title: '필수: 베이스 박스', opt_title: '추가 옵션 (눌러서 선택)', add: '담기', added: '✓ 담음',
        step1: '상품 선택', step2: '추가 물품', step3: '예약 정보', next: '다음', back: '이전', change: '변경',
        pkg_title: '① 상품 선택', pkg_select: '선택', pkg_selected: '✓ 선택됨', base_note: '모든 상품에 포함 (라이트 제외):', lite_delivery: '배송 포함',
        add_title: '② 추가 물품 (선택)', add_sub: '더 풍성하게 하고 싶다면 추가하세요. 없이 바로 다음으로 가도 됩니다', included: '상품에 포함', no_extra: '추가 없음',
        info_title: '③ 예약 정보 입력', your_order: '선택한 구성', extra: '추가',
        base: '필수', open_price: '오픈특가', options: '추가 옵션',
        minutes: '직접 세팅 약 {n}분', minutes_over: '⚠️ 약 {n}분 — 씻는 10분을 넘습니다. 몰래 준비하려면 옵션을 줄이거나 세팅 대행을 고르세요.',
        combo_apply: '한 번에 담기',
        delivery: '어떻게 받을까요?', setup_way: '객실 입실 방식',
        setup_note: '숙소는 고객님이 직접 예약하며, 숙박비는 포함되지 않습니다. 호텔명을 알려주시면 반입 가능 여부·세팅 가능 시간·필요한 절차를 미리 확인해 안내드립니다.',
        setup_full: '이 날짜의 세팅 대행은 마감입니다 (하루 1건). 다른 날짜나 다른 받는 방법을 골라 주세요.',
        stay_type: '숙소 유형', stay_hotel: '호텔', stay_airbnb: '에어비앤비·민박', stay_other: '기타',
        stay_name: '숙소명', stay_name_ph: '예: 제주신라호텔 / 에어비앤비 링크',
        stay_addr: '주소 (민박은 필수)', stay_addr_ph: '한글 또는 영문 주소',
        area_note: '지금은 제주시내만 배송합니다. 다른 지역은 요청사항에 적어 주시면 위챗으로 상의드려요.',
        date: '이용 날짜', checkin: '체크인 예정 시간', booker: '숙소 예약자 이름', booker_ph: '프런트 보관·확인용 (영문)',
        wechat: '위챗 ID', wechat_ph: '위챗 ID를 입력하세요',
        surprise: '서프라이즈예요 — 상대방 몰래 연락해 주세요',
        card: '메시지 카드 문구', card_ph: '카드에 쓸 말',
        lettering: '풍선 레터링', lettering_ph: '예: HAPPY 1st ANNIVERSARY',
        note: '요청사항', note_ph: '색상 취향, 알레르기, 특별한 상황 등',
        theme_title: '테마 색 고르기', sign: '액자 문구', sign_ph: '예: 나랑 결혼해 줄래? / Will you marry me?',
        variable: '가격 변동', liquor: '원하는 술', liquor_ph: '예: 한라산 소주 2병, 레드와인 1병 (예산 ¥200 정도)', sum_liquor: '주류', sum_liquor_v: '변동·위챗 견적', sum_plus: '주류 금액 별도',
        how_title: '받은 뒤에는 이렇게', how1: '도착: 약속한 대로 프런트나 문 앞에 두고 위챗으로 알려드려요', how2: '세팅: 박스 안 안내 순서대로 약 10분, 커플은 상대가 씻는 동안이면 충분', how3: '촬영: 큰 불 끄고 무드등 켜고 인생샷', how4: '정리: 다 쓰면 장식을 봉투에 다시 담아 체크아웃 전에 정리',
        clean: '🧹 호텔 청소 안내: 벽에 테이프를 붙이지 마세요. 초는 모두 LED(불꽃 없음)예요. 꽃잎·풍선은 체크아웃 전에 봉투에 담아 주세요. 호텔 추가 청소비를 막을 수 있어요. 조화는 가져가셔도 되고, 생화·생잎은 제주에 두고 가세요(해외 반입이 제한돼요).',
        busy_warn: '이 날은 세팅 대행이 마감됐어요. 다른 날이나 다른 받는 방법을 골라 주세요',
        sum_items: '상품', sum_setup: '세팅 대행', sum_delivery: '배송비', sum_free: '무료 (¥398 이상)', sum_free_lite: '상품가에 포함', sum_total: '합계',
        agree: '주문 제작 상품임을 확인했습니다. D-7 전액 환불 / D-4~6 70% / D-2~3 50% / D-1~당일 환불 불가. 기상 악화로 항공편 결항 시(증빙) 1회 무료 일정 변경.',
        submit: '예약 신청', submitting: '제출 중...', fill: '필수 항목을 입력해 주세요', agree_err: '환불 규정에 동의해 주세요',
        success: '✅ 접수됐습니다! 위챗으로 재고·호텔 확인 후 결제 방법을 보내드립니다.', fail: '❌ 제출에 실패했습니다. 잠시 후 다시 시도해 주세요.',
        qr: '위챗을 추가해 주세요. 결제하면 예약이 확정됩니다', qr_hint: '이미지를 길게 눌러 저장',
    },
    en: {
        title: 'Anniversary Party Box',
        beta: 'Beta: launch price for the first 20 bookings. We confirm and take payment on WeChat after you order.',
        hero: 'No tape on the walls, nothing to return — your room turns into a celebration in a minute',
        point1: '🧷 Free-standing pieces — no tape, no house-rule trouble',
        point2: '🛎️ Delivered to the front desk even before check-in',
        point3: '🎁 Everything is yours to keep',
        who: 'Who is it for?',
        kind: 'Hotel room celebration set · delivered to your stay', sample: 'Illustrative image', from: 'from', pick_combo: 'Pick this set', picked: '✓ Selected',
        combo_title: 'Recommended set', base_title: 'Required: base box', opt_title: 'Add-ons (tap to add)', add: 'Add', added: '✓ Added',
        step1: 'Package', step2: 'Add-ons', step3: 'Booking', next: 'Next', back: 'Back', change: 'Change',
        pkg_title: '① Choose a package', pkg_select: 'Choose', pkg_selected: '✓ Chosen', base_note: 'Included in every package (except Light):', lite_delivery: 'delivery included',
        add_title: '② Add extras (optional)', add_sub: 'Add more if you like, or skip straight to the next step', included: 'Included', no_extra: 'No extras',
        info_title: '③ Booking details', your_order: 'Your selection', extra: 'Extras',
        base: 'Required', open_price: 'Launch price', options: 'Add-ons',
        minutes: 'About {n} min to set up yourself', minutes_over: '⚠️ About {n} min — longer than a 10-minute shower. Drop a few add-ons, or let us set it up.',
        combo_apply: 'Pick this',
        delivery: 'How do you want to receive it?', setup_way: 'How we get into the room',
        setup_note: 'You book the room yourself; the price does not include accommodation. Tell us the hotel and we will check whether items can be brought in, when we can set up and what the hotel needs.',
        setup_full: 'Set-up for this date is fully booked (one per day). Pick another date or another delivery option.',
        stay_type: 'Accommodation', stay_hotel: 'Hotel', stay_airbnb: 'Airbnb / guesthouse', stay_other: 'Other',
        stay_name: 'Name of the place', stay_name_ph: 'e.g. The Shilla Jeju / Airbnb link',
        stay_addr: 'Address (required for Airbnb)', stay_addr_ph: 'Korean or English address',
        area_note: 'We deliver in Jeju City only for now. For other areas, note it below and we will discuss on WeChat.',
        date: 'Date', checkin: 'Check-in time', booker: 'Name on the booking', booker_ph: 'For the front desk (as on the booking)',
        wechat: 'WeChat ID', wechat_ph: 'Enter your WeChat ID',
        surprise: "It's a surprise — contact me discreetly",
        card: 'Message card', card_ph: 'What should the card say?',
        lettering: 'Balloon lettering', lettering_ph: 'e.g. HAPPY 1st ANNIVERSARY',
        note: 'Other requests', note_ph: 'Colours, allergies, anything special',
        theme_title: 'Pick a theme', sign: 'Frame message', sign_ph: 'e.g. Will you marry me?',
        variable: 'Market price', liquor: 'Drinks you want', liquor_ph: 'e.g. 2 bottles of Hallasan soju, 1 red wine (budget ~¥200)', sum_liquor: 'Drinks', sum_liquor_v: 'Varies · quoted on WeChat', sum_plus: 'drinks extra',
        how_title: 'After it arrives', how1: 'Delivery: left at the front desk or your door as agreed — we message you on WeChat', how2: 'Set-up: follow the guide in the box, about 10 min (fits in your partner\'s shower)', how3: 'Photos: lights off, mood lights on, shoot away', how4: 'Pack up: put the decorations back in the bag before check-out',
        clean: '🧹 Hotel tip: no tape on the walls, all candles are LED (no flame). Bag up petals and balloons before check-out to avoid extra cleaning fees. Take the silk flowers home; please leave fresh flowers and greens in Jeju (most countries restrict bringing them in).',
        busy_warn: 'Set-up service is fully booked that day — pick another day or another delivery method',
        sum_items: 'Items', sum_setup: 'Set-up', sum_delivery: 'Delivery', sum_free: 'Free (¥398+)', sum_free_lite: 'Included in the price', sum_total: 'Total',
        agree: 'I understand this is made to order. Full refund up to 7 days before / 70% at 4–6 days / 50% at 2–3 days / none from 1 day before. One free date change if your flight is cancelled by weather (with proof).',
        submit: 'Send booking', submitting: 'Sending...', fill: 'Please fill in the required fields', agree_err: 'Please accept the refund policy',
        success: '✅ Received! We will confirm stock and the hotel on WeChat and send you how to pay.', fail: '❌ Could not send. Please try again later.',
        qr: 'Add us on WeChat — your booking is confirmed once paid', qr_hint: 'Long-press to save the QR code',
    },
};

// 레터링 케이크 사이즈 (촐리케이크에서 주문·픽업). 가격을 바꾸려면 이 표만 고친다. 첫 줄이 기본값
// 주석의 매장가 = 촐리케이크(2026-12-03 카톡 채널 안내). 판매가 = 매장가 + 보냉가방 5,000원 + 수익 5,000원
export const PARTY_CAKE = {
    sizes: [
        { key: 's', price: 235, name: { zh: '迷你', ko: '미니', en: 'Mini' }, desc: { zh: '12cm · 1~2人', ko: '12cm · 1~2인', en: '12 cm · 1–2 people' } }, // 매장가 37000원
        { key: 'm', price: 275, name: { zh: '1号', ko: '1호', en: 'No. 1' }, desc: { zh: '16cm · 2~4人', ko: '16cm · 2~4인', en: '16 cm · 2–4 people' } }, // 매장가 45000원
        { key: 'heart', price: 285, name: { zh: '1号 爱心', ko: '1호 하트', en: 'No. 1 heart' }, desc: { zh: '16cm · 2~4人', ko: '16cm · 2~4인', en: '16 cm · 2–4 people' } }, // 매장가 47000원
    ],
    title: { zh: '选择蛋糕尺寸', ko: '케이크 사이즈 고르기', en: 'Choose a cake size' },
    from: { zh: '起', ko: '부터', en: 'from' },
    note: { zh: '含单色底+文字+彩糖，附保冷袋。复古裱花约+¥20~170、皇冠约+¥60~170、立体造型+¥90起，金额在微信确认。请至少提前3天预约，蛋糕店周一休息，周一使用请先在微信确认。', ko: '배경 한 가지 색+레터링+스프링클 포함, 보냉가방 제공. 빈티지 디자인 약 +¥20~170, 왕관 약 +¥60~170, 입체 +¥90부터는 위챗에서 금액을 확인해 드려요. 최소 3일 전에 예약해 주세요. 케이크 매장은 월요일 휴무라 월요일 이용은 위챗에서 먼저 확인해 드려요.', en: 'Includes one background colour, lettering and sprinkles, with a cooler bag. Vintage piping about +¥20–170, crown about +¥60–170, 3D from +¥90, quoted on WeChat. Please order at least 3 days ahead. The bakery is closed on Mondays, so check with us first.' },
    letter: { zh: '蛋糕文字', ko: '케이크 문구', en: 'Cake lettering' },
    letterPh: { zh: '例：小雨 生日快乐（20字以内）', ko: '예: 한나야 생일 축하해 (20자 이내)', en: 'e.g. Happy Birthday Hanna (max 20 characters)' },
    design: { zh: '蛋糕口味·颜色·图案', ko: '케이크 맛·색·디자인', en: 'Cake flavour, colour, design' },
    designPh: { zh: '例：巧克力味，粉色底。参考图请发微信', ko: '예: 초코 맛, 핑크 바탕. 참고 사진은 위챗으로 보내 주세요', en: 'e.g. chocolate, pink base. Send reference photos on WeChat' },
};
export const cakeSizeOf = (key) => PARTY_CAKE.sizes.find(s => s.key === key) || PARTY_CAKE.sizes[0];

/** 고른 옵션 키·세팅 대행 여부·상품(who) → 금액 (화면과 API가 같은 계산을 쓴다)
 *  라이트는 베이스 대신 고정가(배송 포함)이고, 이미 든 풍선·무드 팩은 따로 받지 않는다 */
export function partyQuote(optionKeys = [], setup = false, who = '', cakeSize = '') {
    const lite = who === PARTY_LITE.key;
    const picked = PARTY_OPTIONS.filter(o => optionKeys.includes(o.key) && !(lite && PARTY_LITE.excludes.includes(o.key)));
    const items = (lite ? PARTY_LITE.price : PARTY_BASE.price) + picked.reduce((s, o) => s + (o.key === 'cake' ? cakeSizeOf(cakeSize).price : o.price), 0);
    const setupFee = setup ? PARTY_SETUP.price : 0;
    const delivery = lite || items >= PARTY_DELIVERY.freeFrom ? 0 : PARTY_DELIVERY.fee;
    const minutes = (lite ? PARTY_LITE.min : PARTY_BASE.min) + picked.reduce((s, o) => s + o.min, 0);
    return { items, setupFee, delivery, total: items + setupFee + delivery, minutes, picked: picked.map(o => o.key) };
}
