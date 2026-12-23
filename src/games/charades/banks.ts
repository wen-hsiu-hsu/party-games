export type WordBank = { id: string; name: string; words: string[]; custom: boolean }

export type ParseResult =
  | { ok: true; bank: { name: string; words: string[] } }
  | { ok: false; error: string }

export const MIN_WORDS = 5
export const MAX_WORDS = 200
export const STORAGE_KEY = 'party-games:custom-banks'

export const builtinBanks: WordBank[] = [
  {
    id: 'animals',
    name: '動物',
    custom: false,
    words: [
      '貓', '狗', '兔子', '大象', '長頸鹿', '猴子', '企鵝', '青蛙', '蛇', '烏龜',
      '蝴蝶', '蜜蜂', '老鷹', '蝙蝠', '袋鼠', '無尾熊', '熊貓', '獅子', '老虎', '鱷魚',
      '螃蟹', '章魚', '海豚', '鯊魚', '天鵝', '孔雀', '公雞', '蝸牛', '蜘蛛', '毛毛蟲',
      '駱駝', '河馬', '犀牛', '刺蝟', '松鼠', '貓頭鷹', '水母', '螞蟻', '蚊子', '鴨子',
      '馬', '牛', '豬', '羊', '老鼠', '火雞', '鴕鳥', '紅鶴', '啄木鳥', '鸚鵡',
      '海豹', '烏鴉', '北極熊', '狐狸', '狼', '鹿', '斑馬', '大猩猩', '樹懶', '穿山甲',
      '變色龍', '蜥蜴', '壁虎', '蟑螂', '蒼蠅', '蚱蜢', '螢火蟲', '瓢蟲', '蠍子', '蚯蚓',
      '金魚', '鯨魚', '蝦子', '海星', '海馬', '浣熊', '臭鼬', '土撥鼠', '倉鼠', '水獺',
    ],
  },
  {
    id: 'movies',
    name: '電影',
    custom: false,
    words: [
      '鐵達尼號', '哈利波特', '玩具總動員', '冰雪奇緣', '獅子王', '蜘蛛人', '蝙蝠俠', '鋼鐵人', '侏羅紀公園', '神鬼奇航',
      '星際大戰', '駭客任務', '魔戒', '海底總動員', '怪獸電力公司', '功夫熊貓', '小小兵', '變形金剛', '阿凡達', '復仇者聯盟',
      '神隱少女', '龍貓', '全面啟動', '捍衛戰士', '人猿星球', '金剛', '哥吉拉', '小美人魚', '阿拉丁', '美女與野獸',
      '白雪公主', '睡美人', '腦筋急轉彎', '瘋狂動物城', '海洋奇緣', '蟻人', '雷神索爾', '黑豹', '魔鬼終結者', '大白鯊',
      '可可夜總會', '天外奇蹟', '料理鼠王', '超人特攻隊', '汽車總動員', '瓦力', '馬達加斯加', '史瑞克', '冰原歷險記', '神偷奶爸',
      '魔髮奇緣', '花木蘭', '小飛象', '彼得潘', '木偶奇遇記', '仙履奇緣', '小鹿斑比', '大英雄天團', '美國隊長', '綠巨人浩克',
      '奇異博士', '死侍', 'X戰警', '神力女超人', '回到未來', 'E.T.外星人', '阿甘正傳', '鬼店', '寄生上流', '屍速列車',
      '海角七號', '賽德克·巴萊', '少林足球', '功夫', '臥虎藏龍', '葉問', '霍爾的移動城堡', '魔女宅急便', '天空之城', '玩命關頭',
    ],
  },
  {
    id: 'jobs',
    name: '職業',
    custom: false,
    words: [
      '醫生', '護理師', '老師', '警察', '消防員', '廚師', '農夫', '畫家', '歌手', '舞者',
      '司機', '飛行員', '太空人', '魔術師', '小丑', '攝影師', '理髮師', '郵差', '清潔工', '建築工人',
      '水電工', '牙醫', '獸醫', '記者', '律師', '軍人', '漁夫', '裁縫師', '麵包師傅', '服務生',
      '導遊', '運動員', '偵探', '模特兒', '雕刻家', '工程師', '程式設計師', '會計師', '藥師', '法官',
      '保全', '空服員', '船長', '火車司機', '外送員', '快遞員', '收銀員', '銀行行員', '房仲', '主播',
      'YouTuber', '直播主', 'DJ', '指揮家', '鋼琴家', '作家', '漫畫家', '服裝設計師', '木匠', '鎖匠',
      '花店店員', '救生員', '健身教練', '裁判', '保母', '按摩師', '美甲師', '刺青師', '科學家', '考古學家',
      '園丁', '礦工', '潛水員', '特技演員', '演員', '街頭藝人', '算命師', '馴獸師', '拳擊手', '修車師傅',
    ],
  },
  {
    id: 'idioms',
    name: '成語',
    custom: false,
    words: [
      '畫蛇添足', '守株待兔', '掩耳盜鈴', '亡羊補牢', '對牛彈琴', '雞飛狗跳', '狐假虎威', '井底之蛙', '杯弓蛇影', '拔苗助長',
      '刻舟求劍', '葉公好龍', '鶴立雞群', '虎頭蛇尾', '一箭雙鵰', '笑裡藏刀', '愚公移山', '騎虎難下', '手舞足蹈', '瞠目結舌',
      '垂頭喪氣', '捧腹大笑', '目瞪口呆', '抱頭鼠竄', '蜻蜓點水', '五體投地', '打草驚蛇', '魚貫而入', '龍飛鳳舞', '如坐針氈',
      '邯鄲學步', '鷸蚌相爭', '盲人摸象', '畫龍點睛', '紙上談兵', '見風轉舵', '左右為難', '東張西望', '提心吊膽', '愛不釋手',
      '狗急跳牆', '望梅止渴', '聞雞起舞', '臥薪嘗膽', '破釜沉舟', '三顧茅廬', '負荊請罪', '完璧歸趙', '指鹿為馬', '張牙舞爪',
      '搖頭晃腦', '手忙腳亂', '七上八下', '咬牙切齒', '眉開眼笑', '狼吞虎嚥', '大海撈針', '雪中送炭', '火上加油', '如魚得水',
      '騎驢找馬', '九牛一毛', '一刀兩斷', '落井下石', '過河拆橋', '順手牽羊', '翻來覆去', '東倒西歪', '呆若木雞', '大搖大擺',
      '爭先恐後', '走馬看花', '雞同鴨講', '人山人海', '口沫橫飛', '水中撈月', '一鳴驚人', '老態龍鍾', '拳打腳踢', '鬼鬼祟祟',
    ],
  },
  {
    id: 'actions',
    name: '日常動作',
    custom: false,
    words: [
      '刷牙', '洗臉', '洗澡', '吹頭髮', '穿衣服', '綁鞋帶', '吃飯', '喝水', '煮菜', '切菜',
      '洗碗', '掃地', '拖地', '曬衣服', '摺衣服', '開車', '騎腳踏車', '打電話', '滑手機', '打字',
      '看書', '寫字', '睡覺', '打呵欠', '伸懶腰', '打噴嚏', '咳嗽', '敲門', '開門', '關燈',
      '搭電梯', '排隊', '拍照', '自拍', '照鏡子', '化妝', '刮鬍子', '跑步', '游泳', '做瑜伽',
      '洗手', '剪指甲', '梳頭髮', '戴隱形眼鏡', '敷面膜', '穿襪子', '戴手錶', '繫領帶', '撐傘', '倒垃圾',
      '澆花', '遛狗', '餵貓', '燙衣服', '換燈泡', '鋪床', '洗車', '剝香蕉', '削蘋果', '打蛋',
      '泡茶', '煎蛋', '用筷子', '喝湯', '吹蠟燭', '拆禮物', '包禮物', '寫信', '貼郵票', '掏耳朵',
      '挖鼻孔', '打蚊子', '搔癢', '看電視', '玩電動', '戴耳機', '講悄悄話', '揮手道別', '鼓掌', '擁抱',
    ],
  },
  {
    id: 'sports',
    name: '運動',
    custom: false,
    words: [
      '籃球', '棒球', '足球', '排球', '桌球', '羽毛球', '網球', '高爾夫球', '保齡球', '撞球',
      '躲避球', '美式足球', '曲棍球', '手球', '水球', '板球', '拳擊', '柔道', '跆拳道', '空手道',
      '摔角', '相撲', '擊劍', '射箭', '射擊', '舉重', '體操', '跳水', '衝浪', '滑雪',
      '花式滑冰', '滑板', '直排輪', '攀岩', '騎馬', '划船', '獨木舟', '跳高', '跳遠', '撐竿跳',
      '跨欄', '擲鉛球', '標槍', '鐵餅', '馬拉松', '接力賽', '競走', '跳繩', '呼拉圈', '踢毽子',
      '拔河', '扯鈴', '太極拳', '有氧舞蹈', '潛水', '釣魚', '飛盤', '伏地挺身', '仰臥起坐', '高空彈跳',
      '滑翔翼', '賽車',
    ],
  },
  {
    id: 'food',
    name: '食物',
    custom: false,
    words: [
      '珍珠奶茶', '牛肉麵', '滷肉飯', '小籠包', '臭豆腐', '雞排', '蚵仔煎', '鹽酥雞', '刈包', '肉圓',
      '鳳梨酥', '豆花', '剉冰', '芒果冰', '湯圓', '粽子', '月餅', '火鍋', '麻辣鍋', '燒烤',
      '炸雞', '漢堡', '薯條', '披薩', '熱狗', '三明治', '壽司', '拉麵', '咖哩飯', '義大利麵',
      '牛排', '荷包蛋', '玉米', '西瓜', '鳳梨', '葡萄', '榴槤', '檸檬', '甘蔗', '棉花糖',
      '冰淇淋', '甜甜圈', '蛋糕', '爆米花', '巧克力', '口香糖', '棒棒糖', '布丁', '果凍', '泡麵',
      '飯糰', '蔥油餅', '烤地瓜', '茶葉蛋', '烤香腸', '糖葫蘆', '龍蝦', '生魚片', '水餃', '麻糬',
    ],
  },
  {
    id: 'taiwan',
    name: '台灣在地',
    custom: false,
    words: [
      '台北101', '日月潭', '阿里山', '太魯閣', '墾丁', '九份', '野柳女王頭', '淡水老街', '綠島', '蘭嶼',
      '撈金魚', '套圈圈', '射氣球', '夾娃娃', '彈珠台', '拜拜', '擲筊', '求籤', '放天燈', '划龍舟',
      '舞龍舞獅', '媽祖遶境', '八家將', '布袋戲', '歌仔戲', '電子花車', '辦桌', '跨年煙火', '猜燈謎', '中秋烤肉',
      '追垃圾車', '騎機車', '機車待轉', '搭捷運', '刷悠遊卡', '搭高鐵', '颱風假', '地震', '早餐店', '檳榔攤',
      '土地公', '七爺八爺', '放鞭炮', '發紅包', '圍爐', '掃墓', '立蛋', '泡溫泉', '爬象山', '騎YouBike',
      '收驚', '刮刮樂', '發票對獎', '唱KTV', '網咖', '熱炒店', '路邊攤', '便利商店', '搶年貨', '排隊名店',
    ],
  },
]

export const aiPrompt = `請幫我產生一份「比手畫腳」遊戲的題庫。
主題：＿＿＿

規則：
- 題目要適合用肢體動作演出來讓別人猜，演的人不能說話
- 30 到 50 個題目，全部使用繁體中文，不要重複
- 每個題目盡量簡短（2 到 6 個字）
- 只輸出 JSON，不要任何說明文字，也不要加上 Markdown 程式碼區塊
- 格式必須完全如下：
{"name":"分類名","words":["題目1","題目2"]}`

function extractObject(text: string): string | null {
  const start = text.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
    } else if (c === '"') {
      inString = true
    } else if (c === '{') {
      depth++
    } else if (c === '}' && --depth === 0) {
      return text.slice(start, i + 1)
    }
  }
  return null
}

export function parseBank(text: string): ParseResult {
  const block = extractObject(text)
  if (!block) return { ok: false, error: '無法解析 JSON：找不到以 { 開頭、} 結尾的完整內容' }

  let data: Record<string, unknown>
  try {
    data = JSON.parse(block)
  } catch {
    return { ok: false, error: '無法解析 JSON：格式有誤，請確認貼上的是 AI 輸出的完整內容' }
  }

  const { name, words } = data
  if (typeof name !== 'string' || !name.trim()) {
    return { ok: false, error: '缺少 name：需要一個分類名稱（文字）' }
  }
  if (!Array.isArray(words)) {
    return { ok: false, error: '缺少 words：需要一個題目陣列' }
  }
  if (words.some((word) => typeof word !== 'string')) {
    return { ok: false, error: 'words 裡的每一項都必須是文字' }
  }

  const unique = [...new Set((words as string[]).map((word) => word.trim()).filter(Boolean))]
  if (unique.length < MIN_WORDS) {
    return {
      ok: false,
      error: `words 至少要 ${MIN_WORDS} 個不重複的題目，目前只有 ${unique.length} 個`,
    }
  }
  return { ok: true, bank: { name: name.trim(), words: unique.slice(0, MAX_WORDS) } }
}

export function parseStoredBanks(raw: string | null): WordBank[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  return data.flatMap((item): WordBank[] => {
    if (typeof item !== 'object' || item === null) return []
    const { id, name, words } = item as Record<string, unknown>
    if (typeof id !== 'string' || !id) return []
    if (typeof name !== 'string' || !name.trim()) return []
    if (!Array.isArray(words) || words.length < MIN_WORDS) return []
    if (words.some((word) => typeof word !== 'string' || !word)) return []
    return [{ id, name, words: words as string[], custom: true }]
  })
}

export function loadCustomBanks(): WordBank[] {
  try {
    return parseStoredBanks(localStorage.getItem(STORAGE_KEY))
  } catch {
    return []
  }
}

export function saveCustomBanks(banks: WordBank[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(banks))
  } catch {
    // storage full or unavailable (private mode): banks stay in memory for this session
  }
}
