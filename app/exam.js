const Exam = (() => {
  let draft,
    matching,
    position = 0,
    startAt = 0,
    showKeys = false,
    original,
    sourcePage = 0,
    originalToken = 0
  function points(d) {
    return Core.round(d.q.reduce((s, q) => s + q.points, 0))
  }
  function score(d) {
    return Core.round(d.q.reduce((s, q) => s + (q.result?.score || 0), 0))
  }
  function pending(d) {
    return d.q.filter((q) => q.result?.review).length
  }
  function scoreLabel(d) {
    if (d.q.every((q) => q.result?.score == null)) return '已交卷 · 待导入答案'
    return (
      (pending(d) ? '暂计 ' : '得分 ') +
      score(d) +
      ' / ' +
      points(d) +
      ' 分' +
      (pending(d) ? ' · ' + pending(d) + ' 题待复核' : '')
    )
  }
  const num = (i) => String(i + 1).padStart(2, '0')
  const abc = (i) => String.fromCharCode(65 + i)
  function duration(s) {
    return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
      .map((x) => String(x).padStart(2, '0'))
      .join(':')
  }
  function editRows() {
    $('#editRows').innerHTML = draft.q
      .map(
        (q, i) => `<div class="qedit" data-i="${i}">
   <div class="editline"><small>${num(i)}</small><label>原题号<input data-field="n" type="number" min="1" max="999" value="${q.n}"></label>
   <select aria-label="第${i + 1}题题型" data-field="type">${Core.types.map((t) => option(t, t, q.type)).join('')}</select>
   <label>分值<input type="number" data-field="points" min="0.01" max="10000" step="any" value="${q.points}"></label><div class="grow"></div>${tool('addAfter:' + i, 'plus', '在下方插入')}${tool('dropQ:' + i, 'trash', '移除这道题')}</div>
   <textarea data-field="body" rows="${Math.max(2, Math.min(8, q.body.split('\n').length + 1))}" aria-label="第${i + 1}题题干" placeholder="填写题目和选项，例如 A. 选项内容">${esc(q.body)}</textarea></div>`,
      )
      .join('')
    $('#nQuestions').textContent = draft.q.length + ' 题'
  }
  async function prepare(file, example) {
    const raw = await Docs.extract(file)
    const q = Core.parsePaper(raw)
    if (q.length > 800) throw Error('一次最多 800 题，请分卷导入。')
    const auto = q.length > 0
    if (!auto) q.push({ body: raw, n: 1, type: '简答', points: 1 })
    exitPage()
    draft = { q, file, example }
    screen = 'prepare'
    appRoot.innerHTML = `<section class="workspace"><header class="bar">${btn('cancelPaper', icon('prev', 16) + '取消', 'quiet')}<h2>核对试卷</h2><div class="grow"></div><small id="nQuestions"></small>${btn('begin', '保存并开始' + icon('next', 15), 'primary')}</header>
   <div class="scroller"><div class="pageform"><input aria-label="试卷名称" id="paperTitle" value="${esc(example ? '茶园笔记 · 模拟卷' : file.title)}" maxlength="150">
   <p>${auto ? '请核对题号、题型和分值，确保选项完整。' : '未识别到标准题号，已把全文放入第一题，请手动拆题。'} 缺少分值时默认每题 1 分。图片与复杂表格可在答题时查看原卷。</p>
   <details><summary>查看提取的原文</summary><pre>${esc(raw)}</pre></details>
   <div id="editRows"></div>${btn('addAfter:last', icon('plus', 16) + '添加题目', 'soft')}</div></div></section>`
    editRows()
    $('#editRows').oninput = (e) => {
      const k = e.target.dataset.field
      if (!k) return
      draft.q[+e.target.closest('.qedit').dataset.i][k] = [
        'n',
        'points',
      ].includes(k)
        ? +e.target.value
        : e.target.value
    }
  }
  async function begin() {
    const title = $('#paperTitle').value.trim()
    if (!title || !draft.q.length) throw Error('请填写卷名，至少保留一道题。')
    const bad = draft.q.findIndex(
      (q) =>
        !q.body.trim() ||
        !Number.isInteger(q.n) ||
        q.n < 1 ||
        q.n > 999 ||
        q.points < 0.01 ||
        q.points > 10000,
    )
    if (bad >= 0) {
      $$('.qedit')[bad].scrollIntoView()
      throw Error('第 ' + (bad + 1) + ' 题的题号、内容或分值无效。')
    }
    const d = {
      id: uid(),
      kind: 'exam',
      title,
      ext: draft.file.ext,
      example: draft.example,
      q: draft.q.map((q) => ({ ...q, mine: '', key: '', flag: false })),
      modified: Date.now(),
      index: 0,
      elapsed: 0,
      done: false,
      history: [],
    }
    await api.create(d, draft.file.bytes)
    items.push(d)
    draft = null
    open(d)
  }
  function pause() {
    if (!active || active.kind !== 'exam' || !startAt) return
    active.elapsed += Math.max(0, Math.floor((Date.now() - startAt) / 1000))
    startAt = 0
    clearInterval(timer)
    save()
  }
  function open(d, i) {
    exitPage()
    active = d
    position = i ?? d.index
    screen = d.done ? 'review' : 'take'
    if (!d.done) {
      startAt = Date.now()
      timer = setInterval(() => {
        if (!$('#timer')) return
        $('#timer').textContent = duration(
          d.elapsed + Math.floor((Date.now() - startAt) / 1000),
        )
      }, 1000)
    }
    appRoot.innerHTML = `<section class="workspace"><header class="bar">${tool('nav:exams', 'prev', '返回模拟卷')}<strong>${esc(d.title)}</strong>
   <div class="grow"></div>${d.done ? '' : '<span class="timer">' + icon('clock', 16) + '<span id="timer">' + duration(d.elapsed) + '</span></span>'}
   ${btn('source', '查看原卷', 'quiet')}${btn('import:key', d.q.some((q) => q.key) ? '更换答案' : '导入答案', 'soft')}
   ${d.done ? btn('redo', '再做一次', 'primary') : btn('submit', '交卷', 'primary')}</header>
   <div class="practice"><div id="problem" class="scroller"></div><aside class="sheet" id="sheet"></aside></div></section>`
    problem()
  }
  function card() {
    const d = active
    const keyCount = d.q.filter((q) => q.key).length
    $('#sheet').innerHTML =
      `<div class="line"><h2>${d.done ? '批改结果' : '答题卡'}</h2><small>${d.done ? duration(d.elapsed) : answered(d) + ' / ' + d.q.length}</small></div>
    ${d.done ? `<div class="total">${keyCount || d.q.some((q) => q.result?.score != null) ? '<strong>' + score(d) + '</strong> / ' + points(d) + ' 分' : '待批改'}<p>${pending(d) ? pending(d) + ' 题待复核，分数为暂计' : '已核对全部题目'}</p></div>` : '<div class="progress"><div style="width:' + progress(d) + '%"></div></div>'}
    <div class="numbers">${d.q
      .map((q, i) => {
        const state = d.done
          ? q.result.review
            ? 'pending'
            : q.result.score === q.points
              ? 'right'
              : 'miss'
          : q.mine.trim()
            ? 'answered'
            : ''
        return btn(
          'question:' + i,
          num(i),
          'num ' +
            state +
            (position === i ? ' here' : '') +
            (q.flag ? ' flagged' : ''),
          '第 ' + (i + 1) + ' 题',
        )
      })
      .join('')}</div>
    <p class="legend">${d.done ? '绿色为满分，红色为失分，橙色待复核。' : '蓝色已作答，角标为待检查。离开试卷时自动暂停计时。'}</p>
    <div class="keybox">${icon('exam', 18)}<span>${keyCount ? '已配答案 ' + keyCount + ' / ' + d.q.length + ' 题' : '可在交卷前后导入答案'}</span></div>
    ${d.example ? btn('demo:key', '使用示例答案', 'text') : ''}
    ${d.history.length ? '<details><summary>历次成绩</summary>' + d.history.map((h) => '<p>' + date(h.when) + '　' + esc(h.label) + '</p>').join('') + '</details>' : ''}`
  }
  function problem() {
    const d = active,
      q = d.q[position],
      done = d.done
    const isChoice = ['单选', '多选'].includes(q.type),
      isTruth = q.type === '判断'
    const parts = Core.options(q.body)
    const list = isChoice
      ? parts.list.length
        ? parts.list
        : ['A', 'B', 'C', 'D']
      : isTruth
        ? ['对', '错']
        : []
    const stem = isChoice && parts.list.length ? parts.stem : q.body
    const input = list.length
      ? `<div class="options">${list
          .map((s, i) => {
            const v = isTruth ? s : abc(i)
            return btn(
              'pick:' + v,
              (isTruth ? '' : '<b>' + v + '</b>') +
                '<span>' +
                esc(s) +
                '</span>',
              'answer ' + (q.mine.includes(v) ? 'picked' : ''),
              '',
              'aria-pressed="' + q.mine.includes(v) + '"',
            )
          })
          .join('')}</div>`
      : `<textarea aria-label="我的答案" id="answer" rows="${q.type === '简答' ? 7 : 3}" placeholder="${q.type === '简答' ? '在这里写下你的回答…' : '填写答案，多个空按顺序用分号隔开'}">${esc(q.mine)}</textarea>`
    $('#problem').innerHTML =
      `<div class="question"><div class="line"><div class="row"><span class="tag">${q.type}</span><small>原题号 ${q.n}　·　${q.points} 分</small></div>${done ? '' : btn('flag', icon('flag', 16) + (q.flag ? '已标记' : '标记'), 'quiet ' + (q.flag ? 'flagOn' : ''))}</div>
   <div class="stem"><b>${num(position)}.</b><div>${esc(stem)}</div></div>
   ${done ? review(q) : input}
   <div class="line foot">${btn('move:-1', icon('prev', 15) + '上一题', 'soft', '', '' + (position === 0 ? 'disabled' : ''))}
   ${done ? '' : btn('clear', '清空作答', 'quiet')}
   ${position < d.q.length - 1 ? btn('move:1', '下一题' + icon('next', 15), 'primary') : done ? btn('nav:wrong', '查看错题集', 'primary') : btn('submit', '交卷', 'primary')}</div></div>`
    $('#problem').scrollTop = 0
    if ($('#answer'))
      $('#answer').oninput = (e) => {
        q.mine = e.target.value
        delayed()
        card()
      }
    card()
  }
  function review(q) {
    const r = q.result
    return `<section class="feedback"><div class="line"><strong>${esc(r.note)}</strong><strong class="${r.review ? 'amber' : r.score === q.points ? 'green' : 'red'}">${r.score ?? '—'} / ${q.points} 分</strong></div>
   ${
     Core.options(q.body).list.length && ['单选', '多选'].includes(q.type)
       ? '<p>' +
         Core.options(q.body)
           .list.map((v, i) => abc(i) + '. ' + esc(v))
           .join('　') +
         '</p>'
       : ''
   }
   <small>我的答案</small><div class="response">${esc(q.mine || '未作答')}</div>
   <small>参考答案</small><div class="response">${esc(q.key ? q.key.replaceAll('|', ' / ').replaceAll(';', '；') : '尚未导入')}</div>
   ${r.hits?.length ? '<p class="green">已匹配 · ' + esc(r.hits.map((p) => p.split('|')[0]).join('、')) + '</p>' : ''}
   ${r.missed?.length ? '<p class="amber">未匹配 · ' + esc(r.missed.map((p) => p.split('|')[0]).join('、')) + '</p>' : ''}
   ${q.type === '简答' ? '<p>简答仅按字面要点给参考分，可能漏掉同义表达或误判语义，请对照原文确认。</p>' : ''}
   <div class="row"><label>复核分数 <input type="number" id="manual" value="${r.score ?? ''}" min="0" max="${q.points}" step="0.1"></label>${btn('correct', '确认分数', 'soft')}</div></section>`
  }
  function move(delta) {
    const i = position + delta
    if (i < 0 || i >= active.q.length) return
    active.index = position = i
    save()
    problem()
  }
  function grade(d) {
    for (const q of d.q) q.result = Core.grade(q, q.mine, q.key)
    d.done = true
    d.index = 0
    save(d)
    open(d, 0)
  }
  async function keys(file) {
    const text = await Docs.extract(file)
    const keys = Core.parseAnswers(text)
    matching = { ...Core.matchKeys(active.q, keys), text }
    exitPage()
    screen = 'keys'
    showKeys = false
    appRoot.innerHTML = `<section class="workspace"><header class="bar">${btn('cancelKeys', icon('prev', 15) + '取消', 'quiet')}<h2>核对参考答案</h2><div class="grow"></div><small id="matched"></small>${btn('applyKeys', active.done ? '确认并重新批改' : '关联答案', 'primary')}</header>
    <div class="scroller"><div class="pageform"><div class="line"><h2>${esc(file.title)}</h2>${btn('reveal', '显示答案', 'soft')}</div>
    <p>按原题号与题型匹配。多选填 AC，判断填对或错。填空多空、简答多要点用分号分开，同义答案用 | 分开。留空的题目可在交卷后手动评分。</p>
    ${matching.unused.length ? '<p class="amber">' + matching.unused.length + ' 条未关联，将跳过。请展开原文检查题号。</p>' : ''}
    ${active.done ? '<p class="amber">重新批改将替换本次所有评分，包括人工复核。</p>' : ''}
    <details><summary>查看答案文件原文</summary><pre>${esc(text)}</pre></details>
    <div id="matches"></div></div></div></section>`
    keyRows()
  }
  function keyRows() {
    $('#matches').innerHTML = active.q
      .map(
        (
          q,
          i,
        ) => `<div class="match"><div><small>${num(i)}　${q.type} · 原题号 ${q.n}</small><div class="cut">${esc(q.body.slice(0, 75))}</div></div>
      <div><textarea aria-label="第${i + 1}题参考答案" rows="${q.type === '简答' ? 3 : 1}" data-key="${i}" placeholder="输入参考答案" class="${showKeys ? '' : 'masked'}">${esc(matching.rows[i].ans)}</textarea><small class="keyStatus"></small></div></div>`,
      )
      .join('')
    $('#matches').oninput = (e) => {
      const i = +e.target.dataset.key
      matching.rows[i] = { ans: e.target.value, warning: '' }
      checkKeys()
    }
    checkKeys()
  }
  function checkKeys() {
    let count = 0
    $$('.keyStatus').forEach((el, i) => {
      const r = matching.rows[i],
        problem = Core.keyProblem(active.q[i], r.ans)
      el.textContent = problem || r.warning || '已匹配'
      el.className = 'keyStatus ' + (problem || r.warning ? 'amber' : 'green')
      if (!problem) count++
    })
    $('#matched').textContent = '可批改 ' + count + ' / ' + active.q.length
  }
  async function originalPage() {
    const i = ++originalToken,
      box = document.createElement('div'),
      holder = $('#original')
    holder.replaceChildren(box)
    holder.scrollTop = 0
    $('#op').textContent = sourcePage + 1 + ' / ' + original.count
    await original.draw(
      sourcePage,
      box,
      Math.min(800, holder.clientWidth - 14),
      1,
    )
    if (i !== originalToken) return
  }
  async function originalView() {
    original = await Docs.open({
      ext: active.ext,
      bytes: await api.load(active.id),
    })
    sourcePage = 0
    dialog.classList.add('wide')
    dialog.innerHTML = `<div class="line"><h2>原卷</h2><div class="row">${tool('oprev', 'prev', '上一页')}<small id="op"></small>${tool('onext', 'next', '下一页')}</div>${tool('dismiss', 'close', '关闭')}</div><div id="original"></div>`
    dialog.addEventListener(
      'close',
      () => {
        dialog.classList.remove('wide')
        original?.close?.()
        original = null
      },
      { once: true },
    )
    dialog.showModal()
    await originalPage()
  }
  function action(a, id) {
    const d = active,
      q = d?.q[position]
    if (a === 'cancelPaper') {
      draft = null
      go('exams')
    }
    if (a === 'begin') return job('正在保存试卷…', begin)
    if (a === 'dropQ') {
      draft.q.splice(+id, 1)
      editRows()
    }
    if (a === 'addAfter') {
      const i = id === 'last' ? draft.q.length : +id + 1
      draft.q.splice(i, 0, {
        type: draft.q[i - 1]?.type || '单选',
        n: (draft.q[i - 1]?.n || 0) + 1,
        body: '',
        points: 1,
      })
      editRows()
      $$('.qedit textarea')[i].focus()
    }
    if (a === 'question' || a === 'move')
      return move(a === 'question' ? +id - position : +id)
    if (a === 'pick') {
      q.mine =
        q.type === '多选'
          ? q.mine.includes(id)
            ? q.mine.replace(id, '')
            : [...q.mine, id].sort().join('')
          : id
      save()
      $$('.answer').forEach((el) => {
        const ok = q.mine.includes(el.dataset.act.split(':')[1])
        el.classList.toggle('picked', ok)
        el.setAttribute('aria-pressed', ok)
      })
      card()
    }
    if (a === 'flag' || a === 'clear') {
      if (a === 'flag') q.flag = !q.flag
      else q.mine = ''
      save()
      problem()
    }
    if (a === 'submit')
      modal(
        '确认交卷？',
        `<p>已答 ${answered(d)} / ${d.q.length} 题，标记 ${d.q.filter((x) => x.flag).length} 题。未配答案的题目会保留，之后可以导入答案自动批改。</p>`,
        '交卷',
        () => {
          pause()
          grade(d)
        },
      )
    if (a === 'reveal') {
      showKeys = !showKeys
      $('[data-act=reveal]').textContent = showKeys ? '隐藏答案' : '显示答案'
      $$('#matches textarea').forEach((el) =>
        el.classList.toggle('masked', !showKeys),
      )
    }
    if (a === 'cancelKeys') {
      matching = null
      open(d)
    }
    if (a === 'applyKeys') {
      const invalid = matching.rows.findIndex(
        (r, i) => r.ans.trim() && Core.keyProblem(d.q[i], r.ans),
      )
      if (invalid >= 0) {
        $('[data-key="' + invalid + '"]').focus()
        return tell(
          '请修正第 ' + (invalid + 1) + ' 题的答案，或清空后手动复核。',
        )
      }
      if (!matching.rows.some((r) => r.ans.trim()))
        return tell('没有匹配的答案，请显示答案后手动填写。')
      d.q.forEach((x, i) => (x.key = matching.rows[i].ans.trim()))
      matching = null
      save()
      if (d.done) grade(d)
      else open(d)
      tell(d.done ? '已重新批改' : '已关联答案，交卷后自动批改')
    }
    if (a === 'correct') {
      const v = $('#manual').value
      if (!v || !Number.isFinite(+v) || +v < 0 || +v > q.points)
        return tell('请输入 0 到 ' + q.points + ' 之间的分数')
      q.result = {
        ...q.result,
        score: Core.round(+v),
        note: '已人工复核',
        review: false,
      }
      save()
      problem()
    }
    if (a === 'redo')
      modal(
        '重新作答？',
        '<p>保留本次总分和参考答案。当前作答、逐题批改和本卷错题记录将清空。</p>',
        '开始新一轮',
        () => {
          d.history.unshift({ when: Date.now(), label: scoreLabel(d) })
          d.q.forEach((x) => {
            x.mine = ''
            x.flag = false
            delete x.result
          })
          d.done = false
          d.index = 0
          d.elapsed = 0
          save()
          open(d)
        },
      )
    if (a === 'source') return job('正在打开原卷…', originalView)
    if (a === 'oprev' || a === 'onext') {
      sourcePage = Math.min(
        original.count - 1,
        Math.max(0, sourcePage + (a === 'oprev' ? -1 : 1)),
      )
      return originalPage()
    }
  }
  return { prepare, open, scoreLabel, pause, move, keys, action }
})()
