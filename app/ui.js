'use strict'
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s))
const api = window.study,
  appRoot = $('#app'),
  dialog = $('dialog'),
  uid = () => crypto.randomUUID()
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  )
const glyphs = {
  home: 'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
  book: 'M12 6Q6 3 2 5v14q4-2 10 1 6-3 10-1V5q-4-2-10 1v14',
  exam: 'M6 3h10l4 4v14H4V3z M15 3v6h5M8 12h6m-6 4h8',
  mark: 'M3 21h6m0-5 10-12 3 3-11 11-5 1 1-4z M14 10l3 3',
  wrong: 'M5 3h14v18l-7-4-7 4zM10 8l4 4m0-4-4 4',
  plus: 'M5 12h14M12 5v14',
  next: 'm9 5 7 7-7 7',
  prev: 'm15 5-7 7 7 7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  clock: 'M12 3a9 9 0 1 0 .01 0M12 7v5l3 2',
  close: 'M6 6l12 12M6 18 18 6',
  check: 'M5 12l5 5L20 7',
  edit: 'm4 16 13-13 4 4-13 13-5 1zM14 6l4 4',
  list: 'M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10',
  trash: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
  search: 'M10 3a7 7 0 1 0 .01 0M15 15l6 6',
  flag: 'M5 21V4q4-2 8 0t7 0v10q-4 2-7 0t-8 0',
  more: 'M5 12h.5m6.5 0h.5m6 0h.5',
  help: 'M12 3a9 9 0 1 0 .01 0M9 9a3 3 0 1 1 4 3q-1 .3-1 2m0 3h.01',
  folder: 'M3 6h7l2 2h9v12H3z',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  minus: 'M5 12h14',
  panel: 'M3 4h18v16H3z M14 4v16',
  copy: 'M8 8h12v13H8zM4 16V3h12',
}
function icon(name, size = 19) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3 : 1.75}" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[name]}"/></svg>`
}
function btn(act, html, cls = 'quiet', label = '', attrs = '') {
  return `<button type="button" data-act="${esc(act)}" class="${cls}" ${label ? 'title="' + esc(label) + '" aria-label="' + esc(label) + '"' : ''} ${attrs}>${html}</button>`
}
const tool = (act, ico, title, cls = 'quiet square') =>
  btn(act, icon(ico), cls, title)
const option = (v, t, selected) =>
  `<option value="${esc(v)}" ${selected === v ? 'selected' : ''}>${esc(t)}</option>`
let items = [],
  screen = 'home',
  section = 'home',
  active,
  toastTimer,
  busy = false,
  query = '',
  timer,
  saveTimer
const get = (id) => items.find((d) => d.id === id)
const date = (ms) =>
  new Date(ms).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
const progress = (d) =>
  d.kind === 'book'
    ? Math.round(100 * Math.min(1, (d.page + (d.ratio || 0)) / d.count))
    : d.done
      ? 100
      : Math.round((100 * answered(d)) / d.q.length)
const answered = (d) => d.q.filter((q) => q.mine?.trim()).length
const displayType = (d) => (d.kind === 'book' ? '资料' : '试卷')
const markColors = ['黄色', '绿色', '粉色']
function tell(s) {
  const el = $('#toast')
  el.textContent = s
  el.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('on'), 3500)
}
function modal(title, body, confirm, run) {
  dialog.innerHTML = `<form><div class="line"><h2>${esc(title)}</h2>${tool('dismiss', 'close', '关闭')}</div>${body}<div class="error"></div><div class="row end">${btn('dismiss', run ? '取消' : '知道了', 'soft')}${run ? '<button class="primary">' + esc(confirm) + '</button>' : ''}</div></form>`
  if (!dialog.open) dialog.showModal()
  dialog.querySelector('form').onsubmit = async (e) => {
    e.preventDefault()
    try {
      if (run) await run(new FormData(e.target))
      dialog.close()
    } catch (err) {
      dialog.querySelector('.error').textContent = err.message
    }
  }
}
function save(d = active) {
  clearTimeout(saveTimer)
  if (!d?.id || !get(d.id)) return
  d.modified = Date.now()
  const err = api.save(d)
  if (err) tell('未能保存：' + err)
}
function delayed() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => save(), 320)
}
function exitPage() {
  clearInterval(timer)
  if (screen === 'reader') Reader.leave()
  if (screen === 'take') Exam.pause()
  clearTimeout(saveTimer)
  $('#tools').hidden = true
  if (CSS.highlights) CSS.highlights.clear()
}
window.addEventListener('beforeunload', exitPage)
async function job(label, fn) {
  if (busy) return
  busy = true
  $('#busy').hidden = false
  $('#busy').textContent = label
  try {
    return await fn()
  } catch (err) {
    console.error(err)
    tell(err.message || '无法读取，请检查文档格式。')
  } finally {
    busy = false
    $('#busy').hidden = true
  }
}
function go(page = 'home') {
  exitPage()
  active = null
  screen = 'home'
  section = page
  query = ''
  const nav = (act, ico, t, n) =>
    btn(
      'nav:' + act,
      icon(ico) +
        '<span>' +
        t +
        '</span>' +
        (n ? '<small>' + n + '</small>' : ''),
      'nav ' + (page === act ? 'selected' : ''),
      t,
    )
  const books = items.filter((d) => d.kind === 'book'),
    exams = items.filter((d) => d.kind === 'exam')
  const titles = {
    home: '我的书桌',
    books: '复习资料',
    exams: '模拟卷',
    marks: '重点摘录',
    wrong: '错题集',
  }
  appRoot.innerHTML = `<div class="library"><aside class="sidebar">
 <div class="brand"><img src="logo.svg" alt="">知页</div>
 <nav>${nav('home', 'home', '我的书桌')}${nav('books', 'book', '复习资料', books.length)}${nav('exams', 'exam', '模拟卷', exams.length)}
 <div class="caption">回顾</div>${nav('marks', 'mark', '重点摘录', highlights().length)}${nav('wrong', 'wrong', '错题集', wrong().length)}</nav>
 <div class="bottom">${btn('help', icon('help') + '<span>导入与批改说明</span>', 'nav', '导入与批改说明')}<small>${icon('lock', 14)}<span>仅保存在本机</span></small></div></aside>
 <main class="desk"><header class="line"><h1>${titles[page]}</h1><div class="row">${page === 'marks' && highlights().length ? btn('export', icon('download', 16) + '导出摘录', 'soft') : ''}${btn('import:book', icon('book', 17) + '导入资料', 'soft')}${btn('import:exam', icon('plus', 17) + '导入试卷', 'primary')}</div></header>
 <div id="feature"></div><div id="find" class="line"><h2>${page === 'home' ? '最近打开' : titles[page]}</h2><label class="search">${icon('search', 16)}<input type="search" placeholder="${page === 'marks' ? '搜索重点' : page === 'wrong' ? '搜索错题' : '搜索标题'}" aria-label="搜索"></label></div>
 <div id="results"></div></main></div>`
  if (page === 'home') feature()
  if (items.length && page === 'home')
    $('#find h2').insertAdjacentHTML(
      'afterend',
      '<div class="grow"></div>' + btn('sample', '体验示例', 'text'),
    )
  $('#find input').oninput = (e) => {
    query = e.target.value.toLowerCase().trim()
    listing()
  }
  listing()
}
function ordered() {
  return [...items].sort((a, b) => b.modified - a.modified)
}
function highlights() {
  return ordered()
    .flatMap((d) => (d.marks || []).map((m) => ({ ...m, doc: d })))
    .sort((a, b) => b.time - a.time)
}
function wrong() {
  return ordered()
    .filter((d) => d.done)
    .flatMap((d) =>
      d.q
        .map((q, i) => ({ q, i, d }))
        .filter(
          ({ q }) => q.result?.score != null && q.result.score < q.points,
        ),
    )
}
function feature() {
  const last = ordered()[0],
    isBook = last?.kind === 'book'
  $('#feature').innerHTML =
    `<section class="hero"><div class="kicker">${icon(last ? 'clock' : 'book', 16)}${last ? (isBook ? '继续阅读' : last.done ? '最近批改' : '继续作答') : '开始一次复习'}</div>
 <h2>${last ? esc(last.title) : '从一份资料开始'}</h2>
 <p>${last ? summary(last) : '导入讲义划重点，或打开模拟卷，在这里作答和批改。'}</p>
 <div class="row">${last ? btn('open:' + last.id, (isBook ? '回到上次位置' : last.done ? '查看批改' : '继续答题') + icon('next', 15), 'primary') : btn('sample', '体验示例' + icon('next', 15), 'primary')}${last ? '' : btn('help', '支持的格式', 'text')}</div></section>`
}
function summary(d) {
  if (d.kind === 'book')
    return (
      '第 ' +
      (d.page + 1) +
      ' / ' +
      d.count +
      ' 页　·　' +
      d.marks.length +
      ' 处重点'
    )
  return d.done
    ? Exam.scoreLabel(d)
    : '已答 ' +
        answered(d) +
        ' / ' +
        d.q.length +
        ' 题　·　' +
        (d.q.some((q) => q.key) ? '已配答案' : '待导入答案')
}
function listing() {
  const match = (s) => s.toLowerCase().includes(query)
  let html = '',
    empty = ''
  if (section === 'marks') {
    empty = '选中文字后点击荧光笔，重点会汇总在这里。'
    html = highlights()
      .filter((m) => match(m.text + m.doc.title))
      .map((m) =>
        btn(
          'jump:' + m.doc.id + ':' + m.id,
          `<small>${esc(m.doc.title)} · 第 ${m.page + 1} 页</small><span class="excerpt c${m.color}">${esc(m.text)}</span>`,
          'reviewCard',
        ),
      )
      .join('')
  } else if (section === 'wrong') {
    empty = '批改后未得满分的题目会显示在这里。'
    html = wrong()
      .filter(({ d, q }) => match(q.body + d.title))
      .map(({ q, d, i }) =>
        btn(
          'review:' + d.id + ':' + i,
          `<small>${esc(d.title)} · ${q.type} ${q.n}　${q.result.score} / ${q.points} 分</small><span>${esc(q.body.slice(0, 135))}</span>`,
          'reviewCard',
        ),
      )
      .join('')
  } else {
    const list = ordered().filter(
      (d) => (section === 'home' || section === d.kind + 's') && match(d.title),
    )
    html = list
      .map(
        (d) =>
          `<div class="docrow">${btn('open:' + d.id, `<i class="file ${d.kind}">${icon(d.kind, 23)}</i><span class="docname"><strong>${esc(d.title)}</strong><small>${d.ext.toUpperCase()}　·　${summary(d)}</small></span><span class="meter"><i style="width:${progress(d)}%"></i></span><small class="date">${date(d.modified)}</small>`, 'filebtn')}${tool('manage:' + d.id, 'more', '管理 ' + d.title)}</div>`,
      )
      .join('')
    empty =
      section === 'exams'
        ? '导入模拟卷，作答前后都能添加答案文件。'
        : '选择 PDF、Word 或文本文件。'
  }
  if (!html && section === 'home' && !items.length) {
    $('#find').hidden = true
    html = `<h2 class="intro">选择复习方式</h2><div class="tiles">
   ${btn('import:book', '<i class="file book">' + icon('mark', 24) + '</i><strong>阅读与荧光笔</strong><span>选中文字标记重点，下次回到上次读的位置。</span>', 'tile')}
   ${btn('import:exam', '<i class="file exam">' + icon('exam', 24) + '</i><strong>模拟卷与批改</strong><span>逐题作答，导入参考答案后核对得分和错题。</span>', 'tile')}</div>`
  }
  $('#results').innerHTML =
    html ||
    `<div class="empty">${icon('folder', 30)}<p>${query ? '没有匹配的内容' : empty}</p>${query ? '' : btn('sample', '导入试用示例', 'text')}</div>`
}
async function importFile(kind, example = false) {
  const file = example ? await api.example(kind) : await api.choose(kind)
  if (!file) return
  if (kind === 'book') {
    const hash = [
      ...new Uint8Array(await crypto.subtle.digest('SHA-256', file.bytes)),
    ]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
    const old = items.find((x) => x.kind === 'book' && x.hash === hash)
    if (old) {
      await Reader.open(old)
      tell('已打开资料库中的同一份文件')
      return
    }
    const source = await Docs.open(file)
    const doc = {
      id: uid(),
      hash,
      title: example ? '茶园笔记 · 阅读资料' : file.title,
      ext: file.ext,
      kind,
      page: 0,
      ratio: 0,
      zoom: 1,
      count: source.count,
      marks: [],
      modified: Date.now(),
    }
    await api.create(doc, file.bytes)
    items.push(doc)
    await Reader.open(doc, null, source)
  } else if (kind === 'exam') await Exam.prepare(file, example)
  else await Exam.keys(file)
}
function manage(d) {
  modal(
    '管理' + displayType(d),
    `<label>标题<input name="title" value="${esc(d.title)}" maxlength="150" required></label>
 <div class="row">${btn('remove:' + d.id, '从书桌移除', 'danger')}</div>`,
    '保存',
    (form) => {
      const name = form.get('title').trim()
      if (!name) throw Error('请填写标题')
      d.title = name
      save(d)
      go(section)
    },
  )
}
function sample() {
  modal(
    '体验示例',
    `<p>「茶园笔记」包含一份两页 PDF、一份 6 题模拟卷和独立答案。选择后会将示例添加到本机书桌。</p>
 <div class="row">${btn('demo:book', '阅读 PDF', 'soft')}${btn('demo:exam', '做模拟卷', 'primary')}</div>`,
  )
}
function help() {
  modal(
    '导入与批改说明',
    `<p><b>资料</b>　可选文字的 PDF、Word（.docx）、TXT、MD 和 CSV。Word 以正文、表格和常见图片重排，复杂版面请保存为 PDF。扫描件需先做文字识别。</p>
 <p><b>荧光笔</b>　拖选文字，点击颜色。也可先开启荧光笔，再连续划选。阅读页和滚动位置自动保存。按 ⌘F 或 Ctrl+F 查找全文，左右方向键翻页。</p>
 <p><b>试卷</b>　用“1. 题干”分题，选项写作“A. 内容 B. 内容”。用“单选题”“多选题”“判断题”“填空题”“简答题”分节，导入前可以修改。</p>
 <p><b>答案</b>　推荐一行一题，例如“1. A”“2. AC”“3. 对”。多空按顺序用分号分隔，可接受的同义写法用 | 分隔。简答题按分号分开的要点匹配，仅给参考分，请人工复核。</p>
 <p>原文件不会被修改。单个文件最大 150 MB，试卷与答案最多 350 页。请另存好原始资料。</p>`,
  )
}
async function act(action, el) {
  const [a, id, arg] = action.split(':')
  if (a === 'dismiss') return dialog.close()
  if (a === 'nav') return go(id)
  if (a === 'help') return help()
  if (a === 'sample') return sample()
  if (a === 'manage') return manage(get(id))
  if (a === 'remove') {
    const d = get(id)
    return modal(
      '移除这份' + displayType(d) + '？',
      '<p>同时移除本机副本和关联记录。导入前的原文件会保留。</p>',
      '确认移除',
      async () => {
        await api.delete(id)
        items = items.filter((x) => x !== d)
        go(section)
      },
    )
  }
  if (a === 'open' || a === 'jump') {
    const d = get(id)
    if (d.kind === 'book')
      return job('正在打开资料…', () => Reader.open(d, arg))
    return Exam.open(d)
  }
  if (a === 'review') return Exam.open(get(id), +arg)
  if (a === 'demo' || a === 'import') {
    dialog.close()
    return job('正在读取文档…', () => importFile(id, a === 'demo'))
  }
  if (a === 'export') {
    const text = highlights()
      .map(
        (m) =>
          '《' +
          m.doc.title +
          '》 第 ' +
          (m.page + 1) +
          ' 页 · ' +
          markColors[m.color] +
          '荧光笔\n' +
          m.text,
      )
      .join('\n\n')
    if (await api.export(text)) tell('已导出重点摘录')
    return
  }
  if (screen === 'reader') return Reader.action(a, id, arg)
  return Exam.action(a, id, arg, el)
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]')
  if (el && !busy)
    act(el.dataset.act, el).catch((err) => {
      console.error(err)
      tell(err.message)
    })
})
document.addEventListener('keydown', (e) => {
  if (dialog.open || busy) return
  if (e.key === 'Escape' && !$('#tools').hidden) {
    $('#tools').hidden = true
    return
  }
  if (e.target.matches('input,textarea,select')) return
  if (screen === 'reader') Reader.key(e)
  if (screen === 'take' && ['ArrowLeft', 'ArrowRight'].includes(e.key))
    Exam.move(e.key === 'ArrowLeft' ? -1 : 1)
  if (
    screen === 'home' &&
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === 'o'
  ) {
    e.preventDefault()
    act('import:book')
  }
})
document.addEventListener('DOMContentLoaded', async () => {
  const result = await api.all()
  items = result.items
  document.body.classList.toggle('mac', result.mac)
  go()
  if (result.skipped)
    tell('有 ' + result.skipped + ' 份记录无法读取，已保留原文件。')
})
