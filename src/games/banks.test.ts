import { describe, expect, it } from 'vitest'
import { aiPrompt, builtinBanks, MAX_WORDS, parseBank, parseStoredBanks } from './banks'

const json = (words: unknown, name: unknown = '動物') => JSON.stringify({ name, words })
const six = ['貓', '狗', '兔子', '大象', '企鵝', '青蛙']

describe('parseBank', () => {
  it('parses plain JSON', () => {
    expect(parseBank(json(six))).toEqual({ ok: true, bank: { name: '動物', words: six } })
  })

  it('extracts the object from a ```json fence with surrounding prose', () => {
    const text = `好的，這是你要的題庫：\n\`\`\`json\n${json(six)}\n\`\`\`\n希望對你有幫助 {笑}`
    expect(parseBank(text)).toEqual({ ok: true, bank: { name: '動物', words: six } })
  })

  it('keeps braces that appear inside strings', () => {
    const text = `前言 ${json(['{a}', 'b}', '"c"', 'd', 'e'])} 後記`
    expect(parseBank(text)).toEqual({
      ok: true,
      bank: { name: '動物', words: ['{a}', 'b}', '"c"', 'd', 'e'] },
    })
  })

  it('trims, drops empties and dedupes while keeping first-seen order', () => {
    const result = parseBank(json([' 貓 ', '狗', '', '  ', '貓', '兔子', '狗', '大象', '企鵝']))
    expect(result).toEqual({
      ok: true,
      bank: { name: '動物', words: ['貓', '狗', '兔子', '大象', '企鵝'] },
    })
  })

  it('trims the name', () => {
    expect(parseBank(json(six, '  動物  '))).toMatchObject({ ok: true, bank: { name: '動物' } })
  })

  it('caps words at 200', () => {
    const many = Array.from({ length: 250 }, (_, i) => `題目${i}`)
    const result = parseBank(json(many))
    expect(result.ok && result.bank.words).toEqual(many.slice(0, MAX_WORDS))
  })

  it.each([
    ['not JSON at all', '隨便打的文字'],
    ['broken JSON', '{"name":"動物","words":["貓",]}'],
    ['unterminated object', '{"name":"動物","words":["貓"'],
  ])('rejects %s with a 無法解析 JSON message', (_label, text) => {
    expect(parseBank(text)).toEqual({ ok: false, error: expect.stringContaining('無法解析 JSON') })
  })

  it.each([
    ['missing', { words: six }],
    ['blank', { name: '   ', words: six }],
    ['not a string', { name: 5, words: six }],
  ])('rejects a %s name', (_label, value) => {
    expect(parseBank(JSON.stringify(value))).toEqual({
      ok: false,
      error: expect.stringContaining('缺少 name'),
    })
  })

  it('rejects missing or non-array words', () => {
    for (const value of [{ name: '動物' }, { name: '動物', words: '貓,狗' }]) {
      expect(parseBank(JSON.stringify(value))).toEqual({
        ok: false,
        error: expect.stringContaining('缺少 words'),
      })
    }
  })

  it('rejects non-string words', () => {
    expect(parseBank(json(['貓', 2, '狗', '兔子', '大象', '企鵝']))).toEqual({
      ok: false,
      error: expect.stringContaining('必須是文字'),
    })
  })

  it('requires at least 5 distinct words after cleaning and reports the count', () => {
    expect(parseBank(json(['貓', '貓', '狗', ' ', '兔子', '大象']))).toEqual({
      ok: false,
      error: expect.stringContaining('至少要 5 個'),
    })
    expect(parseBank(json(['貓', '貓', '狗', ' ', '兔子', '大象']))).toEqual({
      ok: false,
      error: expect.stringContaining('目前只有 4 個'),
    })
  })
})

describe('parseStoredBanks', () => {
  const stored = { id: 'custom-1', name: '食物', words: six, custom: true }

  it('returns valid banks', () => {
    expect(parseStoredBanks(JSON.stringify([stored]))).toEqual([stored])
  })

  it('returns [] for null, corrupt or non-array data', () => {
    expect(parseStoredBanks(null)).toEqual([])
    expect(parseStoredBanks('{oops')).toEqual([])
    expect(parseStoredBanks('{"id":"x"}')).toEqual([])
  })

  it('drops malformed entries and keeps the good ones', () => {
    const raw = JSON.stringify([
      null,
      'str',
      { id: 'a', name: 'x', words: ['只有一個'] },
      { id: '', name: 'x', words: six },
      { id: 'b', name: ' ', words: six },
      { id: 'c', name: 'x', words: [...six, 7] },
      stored,
    ])
    expect(parseStoredBanks(raw)).toEqual([stored])
  })
})

describe('builtinBanks', () => {
  it('has the built-in categories in order', () => {
    expect(builtinBanks.map((bank) => bank.name)).toEqual([
      '動物', '電影', '職業', '成語', '日常動作', '運動', '食物', '台灣在地',
    ])
  })

  it.each(builtinBanks.map((bank) => [bank.name, bank] as const))(
    '%s has 300-500 unique non-empty words',
    (_name, bank) => {
      expect(bank.words.length).toBeGreaterThanOrEqual(300)
      expect(bank.words.length).toBeLessThanOrEqual(500)
      expect(new Set(bank.words).size).toBe(bank.words.length)
      expect(bank.words.every((word) => word.trim() === word && word.length > 0)).toBe(true)
      expect(bank.custom).toBe(false)
    },
  )

  it('never repeats a word across categories', () => {
    const words = builtinBanks.flatMap((bank) => bank.words)
    expect(new Set(words).size).toBe(words.length)
  })

  it('has unique ids', () => {
    expect(new Set(builtinBanks.map((bank) => bank.id)).size).toBe(builtinBanks.length)
  })
})

describe('aiPrompt', () => {
  it('contains the exact output format that parseBank accepts', () => {
    expect(aiPrompt).toContain('{"name":"分類名","words":["題目1","題目2"]}')
    expect(aiPrompt).toContain('主題：＿＿＿')
  })
})
