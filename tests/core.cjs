const test = require('node:test'),
  assert = require('node:assert/strict')
const C = require('../app/core')
test('分节、分值与选项', () => {
  const p = C.parsePaper(
    '一、单项选择题（每题 2 分）\n1、甲乙选一\nA. 甲 B. 乙\n二、多选题（每小题 4 分）\n1. 再选择\nA、春 B、夏 C、秋 D、冬',
  )
  assert.deepEqual(
    p.map((q) => [q.n, q.type, q.points]),
    [
      [1, '单选', 2],
      [1, '多选', 4],
    ],
  )
  assert.deepEqual(C.options(p[1].body).list, ['春', '夏', '秋', '冬'])
  assert.deepEqual(
    C.matchKeys(
      p,
      C.parseAnswers('二、多选题\n1. AB\n一、单选题\n1. B'),
    ).rows.map((r) => r.ans),
    ['B', 'AB'],
  )
})
test('横排答案、连续题号、表格和全角字符', () => {
  for (const s of [
    '1.A 2.B 3.C 4.D',
    '１、Ａ　２、Ｂ　３、Ｃ　４、Ｄ',
    '1-4 ABCD',
    '题号\t1\t2\t3\t4\n答案\tA\tB\tC\tD',
    '1-2 AB 3-4 CD',
    '1,A\n2,B\n3,C\n4,D',
  ]) {
    assert.deepEqual(
      C.parseAnswers(s).map((k) => k.ans),
      ['A', 'B', 'C', 'D'],
      s,
    )
  }
})
test('多选顺序无关，少选和多选不给分', () => {
  const q = { body: '测试', type: '多选', points: 4 }
  for (const [v, score] of [
    ['CA', 4],
    ['ABC', 0],
    ['A', 0],
    ['', 0],
  ])
    assert.equal(C.grade(q, v, 'A、C').score, score)
})
test('未匹配或题号重复有提示，缺答案不直接判错', () => {
  const p = [
    { type: '单选', n: 1, body: '选项', points: 2 },
    { type: '判断', n: 1 },
    { type: '简答', n: 3 },
  ]
  const { rows, unused } = C.matchKeys(
    p,
    C.parseAnswers('1. A\n1. 对\n4. 其他'),
  )
  assert.ok(rows[0].warning && rows[2].warning)
  assert.equal(unused.length, 1)
  assert.equal(C.grade(p[0], 'B', '').score, null)
  assert.equal(C.grade(p[0], 'B', 'F').score, null)
})
test('填空按空给分并兼容多种写法', () => {
  const q = { type: '填空', points: 4 }
  assert.equal(C.grade(q, '红色；蓝', '红色|红；蓝色|蓝').score, 4)
  assert.equal(C.grade(q, '红；紫', '红色|红；蓝色|蓝').score, 2)
  assert.equal(C.grade(q, '；蓝', '红色|红；蓝色|蓝').score, 2)
})
test('判断题符号', () => {
  assert.equal(C.grade({ type: '判断', points: 2 }, '对', '√').score, 2)
  assert.equal(C.grade({ type: '判断', points: 2 }, '错', 'False').score, 2)
})
test('简答按要点给参考分并等待复核', () => {
  const r = C.grade(
    { type: '简答', points: 6 },
    '核实记录，回访当事人',
    '核实记录|查阅档案；回访当事人；修订文稿',
  )
  assert.equal(r.score, 4)
  assert.deepEqual(r.missed, ['修订文稿'])
  assert.equal(r.review, true)
  assert.equal(
    C.grade({ type: '简答', points: 3 }, '没有完成', '完成').score,
    0,
  )
})
