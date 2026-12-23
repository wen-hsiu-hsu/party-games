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
      '導遊', '運動員', '偵探', '模特兒', '雕刻家',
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
