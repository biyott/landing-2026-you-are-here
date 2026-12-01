import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

// 추린 글꼴에 없는 글자는 다른 글꼴로 섞여 나온다. 화면 글자를 바꾸면 scripts/subset-font.py를 다시 돌려야 한다.
test('화면에 쓰는 글자가 모두 추린 글꼴에 들어 있다', () => {
  const dir = new URL('.', import.meta.url)
  const glyphs = new Set(readFileSync(new URL('fonts/glyphs.txt', dir), 'utf8'))
  const files = [new URL('../index.html', dir), ...readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => new URL(f, dir))]
  const missing = new Set<string>()
  for (const f of files) for (const c of readFileSync(f, 'utf8')) if (c.codePointAt(0)! > 0x7e && c.trim() && !glyphs.has(c)) missing.add(c)
  assert.deepEqual([...missing], [], 'scripts/subset-font.py를 다시 돌리세요')
})
