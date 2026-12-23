'use strict'
const Core = (() => {
  const types = ['单选', '多选', '判断', '填空', '简答']
  const tidy = (s) =>
    String(s ?? '')
      .normalize('NFKC')
      .replace(/[\u200B\uFEFF]/g, '')
      .trim()
  function kind(s) {
    if (/多项选择|多选|不定项/.test(s)) return '多选'
    if (/选择|单选/.test(s)) return '单选'
    if (/判断|是非|正误/.test(s)) return '判断'
    if (/填空|补空/.test(s)) return '填空'
    if (/简答|简述|论述|问答|解答|名词解释|分析题|材料题|阅读题/.test(s))
      return '简答'
    return ''
  }
  function heading(s) {
    if (
      !/^(?:第?[一二三四五六七八九十百]+[题部分、.: ]*\s*|[【\[])?(?:单项选择|多项选择|选择|单选|多选|不定项|判断|是非|正误|填空|补空|简答|简述|问答|论述|解答|分析题|材料题|名词解释|阅读题)/.test(
        s,
      )
    )
      return ''
    return kind(s)
  }
  const marker =
    /^(?:第\s*)?[\(]?(\d{1,3})(?:\s*(?:[.、:)]|题[.:、]?)\s*|\s+)(.*)$/
  function options(s) {
    let hits = [...s.matchAll(/([A-H])\s*[.、:)]\s*/g)]
    if (hits.length < 2) hits = [...s.matchAll(/(?:^|\s)([A-H])\s+(?=\S)/g)]
    const start = hits.findIndex((x) => x[1] === 'A')
    const found = []
    if (start >= 0)
      for (const m of hits.slice(start))
        if (m[1] === String.fromCharCode(65 + found.length)) found.push(m)
    if (found.length < 2) return { stem: s, list: [] }
    const list = found.map((m, i) =>
      s.slice(m.index + m[0].length, found[i + 1]?.index).trim(),
    )
    return {
      stem: s.slice(0, found[0].index).trim().replace(/\($/, ''),
      list: list.map((v, i) =>
        i < list.length - 1 ? v.replace(/\($/, '').trim() : v,
      ),
    }
  }
  function parsePaper(text) {
    const questions = []
    let type = '',
      q = null,
      defaultPoints = 0
    for (let line of text.split(/\r?\n/).map(tidy)) {
      if (!line || /^第\s*\d+\s*页|^[-—]\s*\d+\s*[-—]$/.test(line)) continue
      if (
        /^(参考答案|答案与解析|标准答案)\s*[:：]?\s*$/.test(line) &&
        questions.length
      )
        break
      const h = heading(line)
      if (h) {
        type = h
        defaultPoints = Number(
          line.match(/每(?:小)?题\s*(\d+(?:\.\d+)?)\s*分/)?.[1] || 0,
        )
        q = null
        continue
      }
      const m = line.match(marker)
      if (m && Number(m[1]) > 0 && !/^\d+\s*分$/.test(m[2])) {
        q = {
          n: +m[1],
          type: kind(m[2].match(/^[【\[(](.*?)[】\])]/)?.[1] || '') || type,
          body: m[2],
          points: defaultPoints,
        }
        questions.push(q)
      } else if (q) q.body += '\n' + line
    }
    return questions.map((q) => {
      const { stem, list } = options(q.body)
      const type =
        q.type ||
        (list.length
          ? '单选'
          : /_{2,}|＿{2,}/.test(q.body)
            ? '填空'
            : /对错|正确还是错误|判断正误/.test(q.body)
              ? '判断'
              : '简答')
      const points = Number(
        q.body.match(/[(【\[]\s*(\d+(?:\.\d+)?)\s*分\s*[)】\]]/)?.[1] ||
          q.points ||
          1,
      )
      return { ...q, body: q.body.trim(), type, points }
    })
  }
  function parseAnswers(text) {
    const out = []
    let type = '',
      last = null,
      table
    function add(n, ans) {
      const a = tidy(ans).replace(/^(?:参考|标准)?答案\s*[:：]?\s*/, '')
      last = { n: +n, ans: a, type }
      out.push(last)
    }
    for (let raw of text.split(/\r?\n/)) {
      let line = tidy(raw)
      if (!line || /^第\s*\d+\s*页/.test(line)) continue
      const h = heading(line)
      if (h) {
        type = h
        last = null
        line = line.replace(/^.*?(?=\d{1,3}\s*[.、:)]\s*\D|$)/, '')
        if (!line) continue
      }
      const cells = line.split(/[\t,，\s]+/).filter(Boolean)
      if (
        /^(题号|编号)$/.test(cells[0]) &&
        cells.length > 2 &&
        cells.slice(1).every((s) => /^\d+$/.test(s))
      ) {
        table = cells.slice(1)
        continue
      }
      if (table && /^答案/.test(line)) {
        cells.slice(1).forEach((v, i) => {
          if (table[i]) add(table[i], v)
        })
        table = null
        continue
      }
      if (/^(?:参考答案|标准答案|答案|题号[,\s]+答案)\s*[:：]?$/.test(line))
        continue
      line = line.replace(/^(参考答案|答案)\s*:\s*/, '')
      const batches = [
        ...line.matchAll(
          /(\d{1,3})\s*[-~—至]\s*(\d{1,3})\s*[:.、]?\s*([A-H√×✓✗对错TF]+)/gi,
        ),
      ]
      if (
        batches.length > 1 &&
        batches.every((m) => m[3].length === +m[2] - m[1] + 1)
      ) {
        for (const group of batches)
          [...group[3]].forEach((v, i) => add(+group[1] + i, v))
        continue
      }
      const group = line.match(
        /^(\d{1,3})\s*[-~—至]\s*(\d{1,3})\s*[:.、]?\s*([A-H√×✓✗对错TF\s]+)$/i,
      )
      if (group) {
        const chars = group[3].replace(/\s/g, '').split('')
        if (chars.length === +group[2] - group[1] + 1) {
          chars.forEach((v, i) => add(+group[1] + i, v))
          continue
        }
      }
      const packed = line.replace(/[，,；;、\s]+/g, ' ').trim()
      if (
        /^(?:\d{1,3}[.、:)]?\s*(?:[A-H]{1,8}|对|错|正确|错误|[√×✓✗TF])\s*)+$/i.test(
          packed,
        )
      ) {
        for (const m of packed.matchAll(
          /(\d{1,3})[.:)]?\s*([A-H]{1,8}|对|错|正确|错误|[√×✓✗TF])/gi,
        ))
          add(m[1], m[2])
        continue
      }
      if (
        /^[A-H√×✓✗]{2,}$/i.test(line) &&
        type !== '多选' &&
        (!last || last.n === 0)
      ) {
        ;[...line].forEach((a, i) => add(i + 1, a))
        continue
      }
      if (type === '简答' && last && /^\(\d+\)/.test(line)) {
        last.ans += '\n' + line
        continue
      }
      const m = line.replace(/^(\d{1,3})[,，]/, '$1.').match(marker)
      if (m) {
        add(m[1], m[2])
        continue
      }
      if (last) last.ans += '\n' + line
    }
    return out
  }
  function matchKeys(questions, keys) {
    const used = new Set()
    const rows = questions.map((q) => {
      const candidates = keys.filter((k) => k.n === q.n && !used.has(k))
      const typed = candidates.filter((k) => k.type === q.type)
      const k = typed[0] || candidates.find((k) => !k.type) || candidates[0]
      if (!k) return { ans: '', warning: '未匹配' }
      const ambiguous =
        typed.length > 1 ||
        (!typed.length &&
          (candidates.length > 1 ||
            questions.filter((x) => x.n === q.n).length > 1))
      used.add(k)
      return {
        ans: k.ans,
        warning: ambiguous
          ? '重号，请核对'
          : k.type && k.type !== q.type
            ? '题型不同'
            : '',
      }
    })
    return { rows, unused: keys.filter((k) => !used.has(k)) }
  }
  const strip = (s) =>
    tidy(s)
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[。；;，,]$/, '')
  const objective = (s) =>
    tidy(s)
      .split(/(?:【解析】|(?:解析|说明|理由)\s*[:：])/)[0]
      .trim()
  function choice(s) {
    let v = objective(s)
      .toUpperCase()
      .replace(/^(?:选|答案是|答案:|正确答案:)\s*/, '')
      .replace(/[\s.,，、;；/()【】+和及]/g, '')
    if (!/^[A-H]+$/.test(v)) return ''
    return [...new Set(v)].sort().join('')
  }
  function truth(s) {
    let v = strip(objective(s)).replace(/[()【】]/g, '')
    return /^(?:是|对|正确|√|✓|✔|true|t|1|v)$/.test(v)
      ? '对'
      : /^(?:否|错|错误|×|✗|✘|false|f|0|x)$/.test(v)
        ? '错'
        : ''
  }
  function keyProblem(q, ans) {
    if (!tidy(ans)) return '缺少答案'
    if (
      q.type === '填空' &&
      objective(ans)
        .split(/[;；\n]/)
        .some((v) => !v.trim())
    )
      return '请核对空缺的答案'
    if (q.type === '判断' && !truth(ans)) return '请填对或错'
    if (q.type === '单选' || q.type === '多选') {
      const s = choice(ans),
        { list } = options(q.body)
      if (!s || (q.type === '单选' && s.length !== 1)) return '请检查选项'
      if ([...s].some((c) => c.charCodeAt(0) - 65 >= (list.length || 4)))
        return '超出选项范围'
    }
    return ''
  }
  const round = (v) => Math.round(v * 100) / 100
  function grade(q, answer, key) {
    const max = q.points
    const issue = keyProblem(q, key)
    if (issue) return { score: null, note: issue, review: true }
    if (!tidy(answer)) return { score: 0, note: '未作答' }
    if (q.type === '简答') {
      const targets = tidy(key)
        .split(/[;；。\n]+/)
        .map((s) => s.trim().replace(/^[（(]?\d+[)）、.]\s*/, ''))
        .filter(Boolean)
      const response = strip(answer)
      const hits = [],
        missed = []
      for (const point of targets) {
        const words = point.split('|').map(strip).filter(Boolean)
        const ok = words.some((v) => {
          const index = response.indexOf(v)
          if (index < 0) return false
          return !/(?:不|未|无|非|没|不是|没有|不能|不会)$/.test(
            response.slice(Math.max(0, index - 2), index),
          )
        })
        ;(ok ? hits : missed).push(point)
      }
      return {
        score: round((max * hits.length) / Math.max(1, targets.length)),
        hits,
        missed,
        review: true,
        note: '要点匹配 ' + hits.length + ' / ' + targets.length,
      }
    }
    if (q.type === '填空') {
      const parts = (s) =>
        tidy(s)
          .split(/[;；\n]+/)
          .map(strip)
      const correct = parts(objective(key)),
        mine = parts(answer)
      const n = correct.filter(
        (v, i) => mine[i] && v.split('|').includes(mine[i]),
      ).length
      return {
        score:
          mine.length > correct.length ? 0 : round((max * n) / correct.length),
        note:
          mine.length > correct.length
            ? '答案数量过多'
            : '按顺序匹配 ' + n + ' / ' + correct.length + ' 空',
      }
    }
    const normalize = q.type === '判断' ? truth : choice
    const good = normalize(answer) === normalize(key)
    return { score: good ? max : 0, note: good ? '正确' : '错误' }
  }
  return {
    types,
    tidy,
    kind,
    options,
    parsePaper,
    parseAnswers,
    matchKeys,
    keyProblem,
    grade,
    round,
  }
})()
if (typeof module !== 'undefined') module.exports = Core
