// Semantic dictionary: small tagged primitives. Worlds are composed from these by constraint,
// and no entry describes a finished world, plot, deck or enemy.
export const NEEDS = {
  breath: { word: '呼吸', lack: '息苦しさ', mod: ['清気', '息'], tags: ['wind', 'life'] },
  warmth: { word: '暖かさ', lack: '凍え', mod: ['暖気', '温み'], tags: ['heat'] },
  coolness: { word: '涼しさ', lack: '熱病', mod: ['冷気', '涼'], tags: ['cold'] },
  water: { word: '飲み水', lack: '渇き', mod: ['真水', '水'], tags: ['water'] },
  food: { word: '食べ物', lack: '飢え', mod: ['糧', '実り'], tags: ['life'] },
  light: { word: '明かり', lack: '目の濁り', mod: ['灯', '光'], tags: ['light'] },
  sleep: { word: '眠り', lack: '不眠', mod: ['安眠', '眠り'], tags: ['dream', 'silence'] },
  memory: { word: '記憶', lack: '物忘れの病', mod: ['記憶', '憶え'], tags: ['memory'] },
  name: { word: '名前', lack: '名の薄れ', mod: ['名', '呼び名'], tags: ['name', 'sound'] },
  footing: { word: '足場', lack: '目まい', mod: ['重し', '錨'], tags: ['stone', 'metal'] },
  tuning: { word: '調律', lack: '体の軋み', mod: ['調律', '音合わせ'], tags: ['sound', 'metal'] },
  sap: { word: '樹液', lack: '枯れ', mod: ['樹液', '露'], tags: ['life', 'water'] },
};
export const MEDIA = [
  { id: 'ice', word: '氷原', tags: ['cold', 'water'], needs: ['warmth', 'light', 'food'], places: ['氷棚', '雪原', '凍湖', '氷窟'], routes: ['雪道', '氷路'], spans: ['氷橋', '索道'], beasts: ['白狼', '氷喰い'], terrain: 'shard' },
  { id: 'sea', word: '群島の海', tags: ['water', 'wind'], needs: ['water', 'food', 'light'], places: ['入り江', '岩礁', '砂州', '小島'], routes: ['航路', '浅瀬道'], spans: ['浮橋', '渡し場'], beasts: ['大鰻', '潮喰い'], terrain: 'wave' },
  { id: 'sky', word: '浮き島の空', tags: ['wind', 'light'], needs: ['footing', 'breath', 'water'], places: ['浮き島', '雲棚', '風穴', '吊り庭'], routes: ['風路', '綱道'], spans: ['吊り橋', '係留索'], beasts: ['翼蛇', '風喰い'], terrain: 'cloud' },
  { id: 'desert', word: '砂海', tags: ['heat', 'stone'], needs: ['water', 'coolness', 'food'], places: ['砂丘', '岩陰', '涸れ谷', '泉地'], routes: ['隊商路', '砂道'], spans: ['石橋', '砂除け道'], beasts: ['砂蟲', '塩蠍'], terrain: 'dune' },
  { id: 'forest', word: '大樹海', tags: ['life', 'dark'], needs: ['light', 'sleep', 'water'], places: ['樹洞', '林床', '苔原', '根の広間'], routes: ['獣道', '枝道'], spans: ['蔓橋', '枝渡し'], beasts: ['角獣', '蔦蜘蛛'], terrain: 'leaf' },
  { id: 'cavern', word: '地の底', tags: ['stone', 'dark'], needs: ['light', 'breath', 'warmth'], places: ['空洞', '鍾乳洞', '縦穴', '地底湖'], routes: ['坑道', '岩の裂け目'], spans: ['桟道', '昇降路'], beasts: ['盲いた蜥蜴', '石喰い'], terrain: 'rock' },
  { id: 'void', word: '星の海', tags: ['dark', 'cold'], needs: ['breath', 'warmth', 'footing'], places: ['小惑星', '漂流船', '環礁台', '停泊環'], routes: ['航宙路', '牽引路'], spans: ['連絡橋', '接舷路'], beasts: ['虚空鯨', '船喰い'], terrain: 'star' },
  { id: 'marsh', word: '霧の湿原', tags: ['water', 'dream'], needs: ['footing', 'warmth', 'sleep'], places: ['泥沼', '葦原', '浮き草地', '霧の淵'], routes: ['畦道', '水路'], spans: ['板橋', '杭の道'], beasts: ['泥蛙', '霧鷺'], terrain: 'reed' },
  { id: 'archive', word: '果てのない書庫', tags: ['memory', 'name'], needs: ['light', 'memory', 'name'], places: ['書架の谷', '目録室', '写本の間', '紙塚'], routes: ['回廊', '梯子道'], spans: ['渡り廊下', '跳ね梯子'], beasts: ['紙魚の王', '墨犬'], terrain: 'grid' },
  { id: 'beast', word: '巨獣の背', tags: ['life', 'heat'], needs: ['sleep', 'coolness', 'food'], places: ['背びれの丘', '鱗の野', '毛深い谷', '肩の台地'], routes: ['鱗道', '毛分け道'], spans: ['腱の橋', '骨組みの道'], beasts: ['大蚤', '寄生蔓'], terrain: 'scale' },
  { id: 'ruin', word: '滅びた都', tags: ['metal', 'memory'], needs: ['water', 'light', 'food'], places: ['崩れた塔', '広場跡', '地下街', '工廠跡'], routes: ['大通り', '地下道'], spans: ['高架橋', '鉄橋'], beasts: ['錆犬', '番人像'], terrain: 'grid' },
  { id: 'dream', word: '夢の浅瀬', tags: ['dream', 'light'], needs: ['name', 'memory', 'footing'], places: ['逆さの庭', '薄明の野', '忘れられた部屋', '鏡の浜'], routes: ['夢路', '薄明の道'], spans: ['虹の橋', '鏡の回廊'], beasts: ['夢喰い', '影猫'], terrain: 'cloud' },
];
// How machinery and craft work in a world. need: tags of substance it can consume.
export const PRINCIPLES = [
  { id: 'burn', word: '燃焼', tags: ['heat', 'light'], fuels: ['heat', 'life', 'light', 'memory', 'dream'], facility: ['炉', '竈', '大灯'], skill: '火継ぎ', staff: '火守', part: '火床', tool: ['火箸', '種火筒'], strike: '焼き打ち', ward: '火垣', effects: ['damage', 'damage', 'energy'] },
  { id: 'flow', word: '流れ', tags: ['water', 'wind'], fuels: ['water', 'wind', 'life', 'dream'], facility: ['水門', '導管', '噴井'], skill: '水読み', staff: '水門番', part: '弁', tool: ['弁回し', '測り竿'], strike: '押し流し', ward: '流し受け', effects: ['draw', 'block', 'heal'] },
  { id: 'resonate', word: '共鳴', tags: ['sound', 'metal'], fuels: ['sound', 'metal', 'stone', 'name', 'silence'], facility: ['大鐘', '共鳴柱', '風琴'], skill: '調律', staff: '鐘守', part: '共鳴板', tool: ['音叉', '調律槌'], strike: '響き打ち', ward: '消音の構え', effects: ['damage', 'status', 'draw'] },
  { id: 'grow', word: '生育', tags: ['life', 'water'], fuels: ['life', 'water', 'light', 'memory'], facility: ['苗床', '母樹', '菌床'], skill: '接ぎ木', staff: '庭師', part: '根組み', tool: ['剪定鋏', '添え木'], strike: '茨絡め', ward: '樹皮の守り', effects: ['heal', 'block', 'status'] },
  { id: 'weave', word: '織り', tags: ['thread', 'name'], fuels: ['thread', 'life', 'dream', 'light', 'name'], facility: ['大機', '織り台', '紡ぎ車'], skill: '綴れ織り', staff: '織り手', part: '経糸', tool: ['梭', '縫い針'], strike: '糸断ち', ward: '織り囲い', effects: ['block', 'status', 'draw'] },
  { id: 'oath', word: '誓約', tags: ['oath', 'name'], fuels: ['name', 'memory', 'sound', 'metal'], facility: ['誓約壇', '契印台', '証石'], skill: '契約読み', staff: '証人', part: '契印', tool: ['封蝋', '印章'], strike: '違約の戒め', ward: '守りの誓い', effects: ['block', 'status', 'energy'] },
  { id: 'reckon', word: '計算', tags: ['count', 'metal'], fuels: ['metal', 'light', 'stone', 'memory', 'sound'], facility: ['演算機', '天球儀', '歯車塔'], skill: '算術', staff: '計算士', part: '主歯車', tool: ['計算尺', 'ねじ回し'], strike: '急所割り出し', ward: '先読み', effects: ['draw', 'energy', 'damage'] },
  { id: 'rite', word: '祈り', tags: ['dream', 'light'], fuels: ['dream', 'light', 'life', 'silence', 'name', 'memory'], facility: ['祭壇', '祠', '御柱'], skill: '祝詞', staff: '祭司', part: '御鏡', tool: ['鈴', '香炉'], strike: '祓い', ward: '加護', effects: ['heal', 'energy', 'block'] },
  { id: 'crystal', word: '結晶', tags: ['stone', 'light'], fuels: ['stone', 'light', 'cold', 'silence', 'water'], facility: ['晶窟', '晶炉', '集光塔'], skill: '結晶研ぎ', staff: '晶師', part: '核晶', tool: ['研ぎ石', '晶槌'], strike: '晶片撃ち', ward: '晶壁', effects: ['block', 'damage', 'status'] },
];
export const QUALITIES = [
  { word: '光る', tags: ['light'] }, { word: '眠り', tags: ['dream', 'silence'] }, { word: '鳴き', tags: ['sound'] }, { word: '記憶', tags: ['memory'] },
  { word: '燃え', tags: ['heat'] }, { word: '凍て', tags: ['cold'] }, { word: '名入り', tags: ['name'] }, { word: '生き', tags: ['life'] },
  { word: '影', tags: ['dark'] }, { word: '風', tags: ['wind'] }, { word: '鉄', tags: ['metal'] }, { word: '誓い', tags: ['oath'] },
];
export const MATTERS = [
  { word: '砂', tags: ['stone'] }, { word: '塩', tags: ['stone', 'water'] }, { word: '水', tags: ['water'] }, { word: '油', tags: ['heat', 'water'] }, { word: '糸', tags: ['thread'] },
  { word: '石', tags: ['stone'] }, { word: '灰', tags: ['heat'] }, { word: '種', tags: ['life'] }, { word: '蜜', tags: ['life', 'water'] }, { word: '粉', tags: ['metal'] },
  { word: '羽', tags: ['wind', 'life'] }, { word: '苔', tags: ['life'] },
];
// harm: what an active phenomenon visibly does. mod: attributive form.
export const BLIGHTS = [
  { mod: '忘却', tags: ['memory'], harm: '人から思い出を奪う' }, { mod: '静寂', tags: ['silence', 'sound'], harm: '声も足音も呑み込む' }, { mod: '錆', tags: ['metal'], harm: '触れた物を朽ちさせる' },
  { mod: '眠り', tags: ['dream'], harm: '人を覚めない眠りに誘う' }, { mod: '渇き', tags: ['heat', 'water'], harm: '水気を吸い尽くす' }, { mod: '影', tags: ['dark'], harm: '明かりを食べる' },
  { mod: '名無し', tags: ['name'], harm: '人の名を薄れさせる' }, { mod: '凍え', tags: ['cold'], harm: '体の芯を冷やす' }, { mod: '重み', tags: ['stone'], harm: '人を地面に縫いつける' }, { mod: '棘', tags: ['life'], harm: '生き物の皮膚を裂く' },
];
export const FORMS = [
  { word: '霧', tags: ['water', 'wind', 'dream'] }, { word: '潮', tags: ['water'] }, { word: '嵐', tags: ['wind'] }, { word: '蔦', tags: ['life'] }, { word: '熱', tags: ['heat'] },
  { word: '雪', tags: ['cold'] }, { word: '波紋', tags: ['sound', 'light'] }, { word: '染み', tags: ['dark', 'memory', 'name'] }, { word: '砂塵', tags: ['stone', 'metal'] },
];
export const SAPIENTS = [
  { id: 'human', word: '人間', tags: ['flesh', 'life'], needs: ['food', 'sleep', 'water'], body: ['拳', '踏み込み'], guard: '身構え' },
  { id: 'construct', word: '自動人形', tags: ['metal', 'count'], needs: ['tuning', 'light'], body: ['鋼の腕', '歯車打ち'], guard: '装甲を閉じる' },
  { id: 'shade', word: '影人', tags: ['dark', 'memory'], needs: ['memory', 'name'], body: ['影爪', '影縫い'], guard: '影に沈む' },
  { id: 'plantfolk', word: '樹人', tags: ['life', 'water'], needs: ['sap', 'light'], body: ['枝の鞭', '根の一撃'], guard: '樹皮を固める' },
  { id: 'beastfolk', word: '獣人', tags: ['flesh', 'wind'], needs: ['food', 'warmth'], body: ['爪', '体当たり'], guard: '身をかわす' },
  { id: 'blade', word: '意思ある道具', tags: ['metal', 'oath'], needs: ['name', 'tuning'], body: ['刃', '柄打ち'], guard: '刃を立てる' },
  { id: 'spirit', word: '精霊', tags: ['dream', 'light'], needs: ['name', 'sleep'], body: ['燐光', '突風'], guard: '姿を薄める' },
];
export const GROUPS = { heat: ['組', '結社'], water: ['船団', '組合'], sound: ['楽団', '講'], life: ['氏族', '里衆'], thread: ['座', '工房'], oath: ['盟約団', '法廷'], count: ['学院', '研究所'], dream: ['教団', '講'], stone: ['鉱山組', '同盟'], metal: ['工廠', '同盟'], light: ['教団', '学院'], other: ['自治会', '衆'] };
export const OFFICE_TITLES = ['長', '総代', '守護役', '筆頭', '評定役'];
export const ROLES = {
  healer: ['薬師', '治療師', '癒し手'], trader: ['行商人', '仲買人', '両替商'], scholar: ['記録係', '語り部', '測量士'], guard: ['見張り番', '護衛', '用心棒'],
  mender: ['修繕工', '大工', '継ぎ師'], teacher: ['師範', '指南役'], hermit: ['隠者', '世捨て人'], hunter: ['狩人', '採り手'], common: ['運び屋', '仕立屋', '料理人', '船頭', '掃除人', '郵便屋', '見習い'],
  keeper: ['番人', '管理人'],
};
export const LOCKABLE = ['独房', '檻', '隔離室', '石牢'];
export const RELICS = [
  { word: '指輪', tags: ['metal', 'oath'] }, { word: '手記', tags: ['memory', 'name'] }, { word: '仮面', tags: ['dark', 'name'] }, { word: '楽器', tags: ['sound'] }, { word: '人形', tags: ['life', 'dream'] }, { word: '懐中時計', tags: ['count', 'metal'] },
];
export const GEAR = [
  { word: '短剣', tags: ['metal'], lean: 'damage' }, { word: '杖', tags: ['life'], lean: 'damage' }, { word: '弓', tags: ['wind', 'thread'], lean: 'damage' }, { word: '外套', tags: ['thread'], lean: 'block' }, { word: '盾', tags: ['metal', 'stone'], lean: 'block' },
  { word: '薬瓶', tags: ['water', 'life'], lean: 'heal' }, { word: '呼子', tags: ['sound'], lean: 'draw' }, { word: '護符', tags: ['name', 'oath'], lean: 'block' }, { word: '灯籠', tags: ['light', 'heat'], lean: 'energy' }, { word: '砂時計', tags: ['count', 'stone'], lean: 'energy' },
];
export const GOODS = [{ word: '織物', tags: ['thread'] }, { word: '干し肉', tags: ['life'] }, { word: '茶葉', tags: ['life', 'water'] }, { word: '硝子玉', tags: ['light', 'stone'] }, { word: '古銭', tags: ['metal', 'memory'] }, { word: '香木', tags: ['dream', 'life'] }, { word: '楽譜', tags: ['sound'] }, { word: '地図の切れ端', tags: ['memory'] }];
export const COINS = ['銀片', '刻印貨', '塩貨', '珠', '証票', '鈴銭'];
// Kanji roots by meaning, shared by naming and technique names.
export const KANJI = {
  heat: ['焔', '灯', '灼'], cold: ['氷', '冴', '霜'], light: ['暁', '光', '燐'], dark: ['宵', '影', '玄'], sound: ['鈴', '響', '鳴'], silence: ['寂', '凪', '黙'], memory: ['憶', '遺', '昔'], name: ['名', '銘', '字'],
  life: ['芽', '苔', '樹'], metal: ['鋼', '鉄', '錫'], thread: ['糸', '絹', '綾'], count: ['数', '環', '算'], oath: ['誓', '契', '約'], dream: ['夢', '幻', '朧'], wind: ['風', '颯', '嵐'], water: ['澪', '潮', '雫'], stone: ['岩', '砂', '晶'],
};
// Emotional reasons that can weigh on a bond; used when describing why someone cares.
export const SKILL_ARTS = [
  { op: 'slip', word: '忍び足', tags: ['dark', 'silence', 'wind'], effects: ['block', 'draw'], use: '気づかれずに通り抜ける' },
  { op: 'calm', word: '鎮めの声', tags: ['sound', 'dream', 'life'], effects: ['heal', 'status'], use: '荒ぶる相手をなだめる' },
  { op: 'debate', word: '弁舌', tags: ['name', 'oath', 'count'], effects: ['status', 'draw'], use: '理を説いて譲らせる' },
];
