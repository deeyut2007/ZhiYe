const Reader = (() => {
  let source,
    layer,
    version = 0,
    viewport,
    pen = -1,
    pending,
    drawer = true,
    rendering = false,
    resizeTimer,
    lastWidth
  const colors = ['yellow', 'green', 'pink']
  const getMarks = () => active.marks.filter((x) => x.page === active.page)
  let searchSeq = 0,
    searchTerm = '',
    searchAt = null,
    cache = new Map()
  function toggleSearch(on) {
    $('#searchReader').hidden = !on
    if (on) {
      $('#term').focus()
      $('#term').select()
    } else {
      searchSeq++
      searchAt = null
      searchTerm = ''
      CSS.highlights.delete('found')
      viewport.focus()
    }
  }
  function clean(s) {
    return s.replace(/\s/g, '').toLowerCase()
  }
  function hitOffsets(term) {
    const offsets = []
    let normalized = ''
    for (const n of ranges()) {
      for (let i = 0; i < n.node.length; i++) {
        const t = clean(n.node.data[i])
        if (t) {
          normalized += t
          offsets.push(n.start + i)
        }
      }
    }
    const list = []
    for (
      let i = normalized.indexOf(term);
      i !== -1;
      i = normalized.indexOf(term, i + term.length)
    )
      list.push({ start: offsets[i], end: offsets[i + term.length - 1] + 1 })
    return list
  }
  async function search(dir) {
    const term = clean($('#term').value)
    if (!term || !layer) return
    const seq = ++searchSeq,
      first = active.page,
      doc = source
    const label = $('#findCount')
    if (term !== searchTerm) searchAt = null
    searchTerm = term
    label.textContent = '查找中…'
    for (let step = 0; step <= doc.count; step++) {
      const i = (doc.count + first + dir * step) % doc.count
      if (step !== 0) {
        if (!cache.has(i)) cache.set(i, clean(await doc.text(i)))
        if (seq !== searchSeq || source !== doc) return
        if (!cache.get(i).includes(term)) continue
        if (i !== active.page) await turn(i)
      }
      if (seq !== searchSeq || !layer) return
      const hits = hitOffsets(term)
      const ordered = dir === 1 ? hits : [...hits].reverse()
      const found = ordered.find(
        (m) =>
          step !== 0 ||
          searchAt?.page !== i ||
          dir * (m.start - searchAt.start) > 0,
      )
      if (found) {
        searchAt = { ...found, page: i }
        const highlight = new Highlight(locate(found))
        highlight.priority = 2
        CSS.highlights.set('found', highlight)
        focusMark(found)
        label.textContent =
          '第 ' +
          (i + 1) +
          ' 页 · ' +
          (hits.indexOf(found) + 1) +
          ' / ' +
          hits.length
        return
      }
    }
    CSS.highlights.delete('found')
    label.textContent = '未找到'
  }
  function ranges() {
    const nodes = [],
      walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
    let pos = 0,
      node
    while ((node = walker.nextNode())) {
      if (!node.length) continue
      nodes.push({ node, start: pos, end: pos + node.length })
      pos += node.length
    }
    return nodes
  }
  function locate(m, nodes = ranges()) {
    const a = nodes.find((x) => m.start >= x.start && m.start < x.end)
    const b = nodes.find((x) => m.end > x.start && m.end <= x.end)
    if (!a || !b) return
    const r = new Range()
    r.setStart(a.node, m.start - a.start)
    r.setEnd(b.node, m.end - b.start)
    return r
  }
  function paint() {
    if (!layer) return
    CSS.highlights.clear()
    const nodes = ranges()
    colors.forEach((c, i) => {
      const ranges = getMarks()
        .filter((m) => m.color === i)
        .map((m) => locate(m, nodes))
        .filter(Boolean)
      CSS.highlights.set(c, new Highlight(...ranges))
    })
  }
  function picks(prefix) {
    return colors
      .map((c, i) =>
        btn(
          prefix + ':' + i,
          '',
          'swatch c' + i + (prefix === 'pen' && i === pen ? ' current' : ''),
          markColors[i] + '荧光笔',
        ),
      )
      .join('')
  }
  function controls() {
    $('#readControls').innerHTML =
      `${tool('prev', 'prev', '上一页（←）')}<input id="pageNum" aria-label="页码" type="number" min="1" max="${source.count}" value="${active.page + 1}"><small title="在正文区域用触控板双指左右滑动翻页">/ ${source.count} 页</small>${tool('next', 'next', '下一页（→）')}
   <i class="divider"></i>${tool('smaller', 'minus', '缩小')}<small>${Math.round(active.zoom * 100)}%</small>${tool('larger', 'plus', '放大')}
   <i class="divider"></i>${btn('togglePen', icon('mark', 17) + '<span>荧光笔</span>', 'quiet ' + (pen < 0 ? '' : 'active'), '连续标记开关')}${picks('pen')}`
    $('[data-act=prev]').disabled = active.page === 0
    $('[data-act=next]').disabled = active.page === source.count - 1
    $('#pageNum').onchange = (e) => turn(+e.target.value - 1)
    $('#pageNum').onkeydown = (e) => {
      if (e.key === 'Enter') e.target.blur()
    }
  }
  function excerpts() {
    const list = [...active.marks].sort(
      (a, b) => a.page - b.page || a.start - b.start,
    )
    $('#annotations').innerHTML =
      `<div class="line"><h2>重点 <small>${list.length}</small></h2>${tool('drawer', 'close', '收起')}</div>
   ${
     list
       .map(
         (
           m,
         ) => `<div class="snippet"><div class="line"><small>第 ${m.page + 1} 页</small><div class="row">${btn('recolor:' + m.id, '', 'swatch c' + m.color, '切换荧光笔颜色')}${tool('erase:' + m.id, 'trash', '删除标记')}</div></div>
     ${btn('locate:' + m.id, '<span class="excerpt c' + m.color + '">' + esc(m.text) + '</span>', 'excerptBtn', '回到原文')}</div>`,
       )
       .join('') ||
     '<div class="hint">' +
       icon('mark', 30) +
       '<p>选中文字，点击颜色。<br>开启荧光笔后，可以连续划重点。</p></div>'
   }`
  }
  function enableSwipe(view) {
    // A wheel stream includes the momentum after fingers leave the trackpad.
    // Keep its decision across page redraws, but never across documents.
    let last = -Infinity,
      dx,
      dy,
      mode,
      direction,
      left,
      right
    view.addEventListener(
      'wheel',
      (event) => {
        if (view !== viewport || screen !== 'reader') return
        if (event.timeStamp - last > 180) {
          dx = dy = 0
          mode = 'pending'
          left = view.scrollLeft
          right = view.scrollWidth - view.clientWidth - left
        }
        last = event.timeStamp
        if (
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.shiftKey ||
          event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
          event.defaultPrevented
        ) {
          mode = 'native'
          return
        }
        if (mode === 'native') return
        if (mode === 'done') {
          if (event.cancelable) event.preventDefault()
          return
        }
        dx += event.deltaX
        dy += Math.abs(event.deltaY)
        if (mode === 'pending') {
          if (Math.max(Math.abs(dx), dy) < 8) return
          // Decide from the starting edge so a pan can't turn into a page flip.
          if (Math.abs(dx) < dy * 1.6 || (dx > 0 ? right : left) > 1) {
            mode = 'native'
            return
          }
          mode = 'horizontal'
          direction = Math.sign(dx)
        }
        if (event.cancelable) event.preventDefault()
        if (direction * dx < 52 || Math.abs(dx) < dy * 1.6) return
        mode = 'done'
        const next = active.page + direction
        if (next < 0 || next >= source.count) return
        searchSeq++
        pending = null
        turn(next)
      },
      { passive: false },
    )
  }
  async function open(doc, mark, ready) {
    const src =
      ready ||
      (await Docs.open({ ext: doc.ext, bytes: await api.load(doc.id) }))
    exitPage()
    screen = 'reader'
    active = doc
    source = src
    pen = -1
    drawer = innerWidth > 920
    cache = new Map()
    searchAt = null
    searchTerm = ''
    pending = null
    const target = doc.marks.find((m) => m.id === mark)
    doc.count = src.count
    doc.page = Math.min(target?.page ?? doc.page, src.count - 1)
    appRoot.innerHTML = `<section class="workspace"><header class="bar">${tool('nav:books', 'prev', '返回资料库')}<strong>${esc(doc.title)}</strong><div class="grow"></div><small id="saved">自动记忆位置</small>${tool('findInBook', 'search', '在资料中查找')}${btn('drawer', icon('panel', 16) + '重点', 'soft')}</header>
   <div id="readControls" class="row"></div><div class="row" id="searchReader" hidden><input type="search" id="term" placeholder="在全文中查找，回车到下一处" aria-label="全文查找"><small id="findCount"></small>${tool('findPrev', 'prev', '上一处')}${tool('findNext', 'next', '下一处')}${tool('findClose', 'close', '关闭查找')}</div><div class="reading"><div id="viewport" tabindex="0"></div><aside id="annotations" ${drawer ? '' : 'hidden'}></aside></div></section>`
    viewport = $('#viewport')
    enableSwipe(viewport)
    $('#term').onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        search(e.shiftKey ? -1 : 1).catch((err) => tell(err.message))
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        toggleSearch(false)
      }
    }
    $('#term').oninput = () => {
      searchSeq++
      searchAt = null
      CSS.highlights.delete('found')
      $('#findCount').textContent = ''
    }
    viewport.addEventListener('scroll', () => {
      $('#tools').hidden = true
      if (!rendering && screen === 'reader') {
        remember()
        delayed()
      }
    })
    viewport.addEventListener('mouseup', () => setTimeout(selection, 0))
    viewport.addEventListener('keyup', (e) => {
      if (e.shiftKey) selection()
    })
    viewport.addEventListener('mousedown', () => {
      $('#tools').hidden = true
    })
    excerpts()
    save()
    await draw(target)
  }
  function remember() {
    if (!viewport || !active || !layer) return
    const max = viewport.scrollHeight - viewport.clientHeight
    active.ratio = max > 0 ? viewport.scrollTop / max : 0
    active.offset = viewport.scrollTop
  }
  async function draw(target) {
    const token = ++version
    rendering = true
    layer = null
    $('#tools').hidden = true
    CSS.highlights.clear()
    controls()
    const box = document.createElement('div')
    viewport.replaceChildren(box)
    lastWidth = viewport.clientWidth
    const width = Math.floor(
      Math.min(895, lastWidth - 46) * (active.ext === 'pdf' ? active.zoom : 1),
    )
    try {
      const content = await source.draw(active.page, box, width, active.zoom)
      if (token !== version) return
      layer = content
      paint()
      const max = viewport.scrollHeight - viewport.clientHeight
      viewport.scrollTop = (active.ratio || 0) * max
      if (target) focusMark(target)
      if (!layer.textContent.trim())
        tell('本页没有可选文字，无法用荧光笔标记。')
      $('#saved').textContent = '已记录 · 第 ' + (active.page + 1) + ' 页'
    } catch (err) {
      if (token === version) {
        box.textContent = '这一页未能显示，请重新打开资料。'
        console.error(err)
        tell(err.message)
      }
    } finally {
      if (token === version) rendering = false
    }
  }
  function focusMark(m) {
    const r = locate(m)
    if (!r) return
    const rect = r.getBoundingClientRect(),
      base = viewport.getBoundingClientRect()
    viewport.scrollTop += rect.top - base.top - base.height * 0.32
    if (rect.left < base.left || rect.right > base.right)
      viewport.scrollLeft += rect.left - base.left - 50
    remember()
    save()
  }
  function turn(i, target) {
    if (i < 0 || i >= source.count || !Number.isInteger(i)) {
      controls()
      return
    }
    active.page = i
    viewport.scrollLeft = 0
    active.ratio = 0
    active.offset = 0
    save()
    return draw(target)
  }
  function selection() {
    if (!layer || screen !== 'reader' || rendering) return
    const sel = getSelection()
    if (!sel.rangeCount || sel.isCollapsed) return
    const r = sel.getRangeAt(0)
    if (!layer.contains(r.startContainer) || !layer.contains(r.endContainer))
      return
    const before = r.cloneRange()
    before.selectNodeContents(layer)
    before.setEnd(r.startContainer, r.startOffset)
    const start = before.toString().length,
      text = r.toString()
    if (!text.trim()) return
    pending = {
      start,
      end: start + text.length,
      text:
        (layer.classList.contains('textLayer')
          ? text
          : sel.toString()
        ).trim() || text.trim(),
      page: active.page,
    }
    if (pen >= 0) {
      highlight(pen)
      return
    }
    const rect = r.getBoundingClientRect(),
      menu = $('#tools')
    menu.innerHTML = picks('highlight') + tool('hideTools', 'close', '取消')
    menu.hidden = false
    menu.onmousedown = (e) => e.preventDefault()
    menu.style.top =
      Math.max(
        45,
        rect.top > 115
          ? rect.top - 55
          : Math.min(innerHeight - 56, rect.bottom + 8),
      ) + 'px'
    menu.style.left =
      Math.max(
        10,
        Math.min(innerWidth - 176, rect.left + rect.width / 2 - 76),
      ) + 'px'
  }
  function highlight(color) {
    if (!pending || pending.page !== active.page) return
    const hit = getMarks().find(
      (m) => m.start === pending.start && m.end === pending.end,
    )
    if (hit) hit.color = color
    else active.marks.push({ ...pending, id: uid(), color, time: Date.now() })
    pending = null
    getSelection()?.removeAllRanges()
    $('#tools').hidden = true
    save()
    paint()
    excerpts()
  }
  function action(a, id) {
    if (a === 'findInBook' || a === 'findClose')
      return toggleSearch(a === 'findInBook')
    if (a === 'findNext' || a === 'findPrev')
      return search(a === 'findNext' ? 1 : -1)
    if (a === 'prev' || a === 'next')
      return turn(active.page + (a === 'prev' ? -1 : 1))
    if (a === 'drawer') {
      $('#annotations').hidden = !(drawer = !drawer)
      return draw()
    }
    if (a === 'larger' || a === 'smaller') {
      active.zoom = Math.min(
        2,
        Math.max(
          0.65,
          Math.round((active.zoom + (a === 'larger' ? 0.1 : -0.1)) * 100) / 100,
        ),
      )
      save()
      return draw()
    }
    if (a === 'togglePen' || a === 'pen') {
      pen = a === 'togglePen' ? (pen < 0 ? 0 : -1) : pen === +id ? -1 : +id
      $('#tools').hidden = true
      getSelection().removeAllRanges()
      controls()
      tell(
        pen < 0
          ? '已关闭连续标记'
          : '已开启' + markColors[pen] + '荧光笔，拖选文字即可标记',
      )
    }
    if (a === 'highlight') highlight(+id)
    if (a === 'hideTools') {
      $('#tools').hidden = true
      getSelection().removeAllRanges()
    }
    if (a === 'recolor') {
      const m = active.marks.find((m) => m.id === id)
      m.color = (m.color + 1) % 3
      paint()
      excerpts()
      save()
    }
    if (a === 'erase') {
      active.marks = active.marks.filter((m) => m.id !== id)
      paint()
      excerpts()
      save()
    }
    if (a === 'locate') {
      const m = active.marks.find((m) => m.id === id)
      if (m.page === active.page && layer) focusMark(m)
      else return turn(m.page, m)
    }
  }
  function key(e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      return toggleSearch(true)
    }
    if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault()
      const dir = e.key === 'PageDown' ? 1 : -1
      if (
        dir > 0 &&
        viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2
      )
        action('next')
      else if (dir < 0 && viewport.scrollTop <= 1) action('prev')
      else viewport.scrollBy(0, dir * viewport.clientHeight * 0.85)
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      if (e.shiftKey) return
      e.preventDefault()
      action(e.key === 'ArrowRight' ? 'next' : 'prev')
    }
    if (e.key === 'Escape' && pen >= 0) action('togglePen')
  }
  function leave() {
    if (!rendering) remember()
    searchSeq++
    cache.clear()
    save()
    clearTimeout(resizeTimer)
    version++
    layer = null
    source?.close?.()
    source = null
    viewport = null
  }
  window.addEventListener('resize', () => {
    if (screen !== 'reader') return
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      if (viewport && lastWidth !== viewport.clientWidth) draw()
    }, 160)
  })
  return { open, action, key, leave }
})()
