const Docs = (() => {
  const local = (path) => new URL('pdf/' + path, location.href).href
  let pdfjs
  async function pdf(bytes) {
    pdfjs = await import('./pdf/pdf.min.mjs')
    pdfjs.GlobalWorkerOptions.workerSrc = local('pdf.worker.min.mjs')
    try {
      return await pdfjs.getDocument({
        data: bytes.slice(),
        isEvalSupported: false,
        cMapUrl: local('cmaps/'),
        cMapPacked: true,
        standardFontDataUrl: local('standard_fonts/'),
        wasmUrl: local('wasm/'),
        iccUrl: local('iccs/'),
        useWorkerFetch: false,
        stopAtErrors: false,
      }).promise
    } catch (e) {
      throw Error(
        e.name === 'PasswordException'
          ? '请先移除 PDF 阅读密码，再导入。'
          : '无法读取此 PDF，请检查文件是否完整。',
      )
    }
  }
  async function pdfView(doc, index, host, width) {
    const page = await doc.getPage(index + 1),
      base = page.getViewport({ scale: 1 })
    const scale = Math.min(width / base.width, 5400 / base.height)
    const viewport = page.getViewport({ scale }),
      density = Math.min(
        devicePixelRatio,
        2,
        Math.sqrt(16000000 / (viewport.width * viewport.height)),
      )
    const canvas = document.createElement('canvas'),
      layer = document.createElement('div')
    host.className = 'paper pdf'
    host.style.width = viewport.width + 'px'
    host.style.height = viewport.height + 'px'
    host.style.setProperty('--total-scale-factor', scale)
    canvas.width = Math.round(viewport.width * density)
    canvas.height = Math.round(viewport.height * density)
    layer.className = 'textLayer'
    host.replaceChildren(canvas, layer)
    const ctx = canvas.getContext('2d')
    const textLayer = new pdfjs.TextLayer({
      textContentSource: page.streamTextContent(),
      container: layer,
      viewport,
    })
    await Promise.all([
      page.render({
        canvasContext: ctx,
        viewport,
        transform: [density, 0, 0, density, 0, 0],
      }).promise,
      textLayer.render(),
    ])
    return layer
  }
  async function pageText(doc, i) {
    const page = await doc.getPage(i + 1),
      content = await page.getTextContent()
    let out = '',
      prev = null
    for (const t of content.items) {
      if (typeof t.str !== 'string') continue
      if (
        prev &&
        !prev.hasEOL &&
        Math.abs(t.transform[5] - prev.transform[5]) >
          Math.max(3, t.height * 0.62)
      )
        out += '\n'
      else if (
        prev &&
        !prev.hasEOL &&
        t.transform[4] - prev.transform[4] - prev.width >
          Math.max(1, t.height * 0.25)
      )
        out += ' '
      out += t.str + (t.hasEOL ? '\n' : '')
      prev = t
    }
    return out.trim()
  }
  const tag = (node, name) =>
    Array.from(node?.getElementsByTagNameNS('*', name) || [])
  const attr = (node, name) =>
    [...(node?.attributes || [])].find((x) => x.localName === name)?.value
  function docx(bytes) {
    let total = 0
    const files = fflate.unzipSync(bytes, {
      filter: (f) => {
        if (
          !/^word\/(document\.xml|numbering\.xml|_rels\/document\.xml\.rels|media\/[^/]+\.(png|jpe?g|gif|webp))$/i.test(
            f.name,
          )
        )
          return false
        if ((total += f.originalSize) > 125 * 1024 ** 2)
          throw Error('Word 内嵌资源过多，请分卷导入。')
        return true
      },
    })
    function read(name) {
      if (!files[name]) return null
      const text = fflate.strFromU8(files[name])
      if (/<!DOCTYPE/i.test(text)) throw Error('不支持这种 XML。')
      const tree = new DOMParser().parseFromString(text, 'application/xml')
      if (tree.querySelector('parsererror')) throw Error('文档结构损坏')
      return tree
    }
    const root = read('word/document.xml'),
      body = tag(root, 'body')[0]
    if (!body) throw Error('找不到正文，请另存为标准 .docx 文件。')
    const links = Object.fromEntries(
      tag(read('word/_rels/document.xml.rels'), 'Relationship').map((x) => [
        attr(x, 'Id'),
        'word/' + attr(x, 'Target'),
      ]),
    )
    const blocks = [],
      nums = {},
      counters = {}
    const numbering = read('word/numbering.xml')
    for (const num of tag(numbering, 'num')) {
      const id = attr(num, 'numId'),
        ref = attr(tag(num, 'abstractNumId')[0], 'val')
      const group = tag(numbering, 'abstractNum').find(
        (x) => attr(x, 'abstractNumId') === ref,
      )
      for (const level of tag(group, 'lvl')) {
        const k = id + '-' + attr(level, 'ilvl')
        nums[k] = attr(tag(level, 'numFmt')[0], 'val')
        counters[k] =
          +(
            attr(tag(num, 'startOverride')[0], 'val') ||
            attr(tag(level, 'start')[0], 'val') ||
            1
          ) - 1
      }
    }
    function paragraph(p) {
      const style = attr(tag(p, 'pStyle')[0], 'val') || ''
      const text = tag(p, '*')
        .filter((t) => ['t', 'tab', 'br', 'cr'].includes(t.localName))
        .map((t) =>
          t.localName === 't'
            ? t.textContent
            : t.localName === 'tab'
              ? '\t'
              : '\n',
        )
        .join('')
        .trim()
      let prefix = ''
      const num = tag(p, 'numPr')[0]
      if (num && text) {
        const k =
          attr(tag(num, 'numId')[0], 'val') +
          '-' +
          (attr(tag(num, 'ilvl')[0], 'val') || '0')
        if (nums[k] && nums[k] !== 'bullet' && nums[k] !== 'none') {
          const index = ++counters[k]
          prefix =
            (nums[k] === 'upperLetter'
              ? String.fromCharCode(index + 64)
              : nums[k] === 'lowerLetter'
                ? String.fromCharCode(index + 96)
                : index) + '. '
        }
      }
      return {
        text: prefix + text,
        heading: /heading|title|标题|^[12]$/i.test(style),
        images: tag(p, 'blip')
          .map((x) => links[attr(x, 'embed')])
          .filter((x) => files[x]),
        break: tag(p, 'br').some((x) => attr(x, 'type') === 'page'),
      }
    }
    function emit(node) {
      if (node.localName === 'p') blocks.push(paragraph(node))
      else if (node.localName === 'tbl') {
        for (const row of [...node.children].filter(
          (x) => x.localName === 'tr',
        )) {
          const cells = [...row.children]
            .filter((x) => x.localName === 'tc')
            .map((c) =>
              tag(c, 'p')
                .map((p) => paragraph(p).text)
                .join(' '),
            )
          blocks.push({ text: cells.join('\t'), cells })
        }
      } else if (['sdt', 'sdtContent', 'customXml'].includes(node.localName))
        for (const e of node.children) emit(e)
    }
    for (const el of body.children) emit(el)
    return { files, blocks }
  }
  function flow(blocks, files = {}) {
    const pages = []
    let current = [],
      length = 0
    const flush = () => {
      if (current.length) pages.push(current)
      current = []
      length = 0
    }
    for (const b of blocks) {
      if (b.text || b.images?.length) {
        if (length > 1450 || (b.heading && length > 640)) flush()
        if (b.text.length > 2400 && !b.cells) {
          for (let i = 0; i < b.text.length; i += 1400) {
            current.push({ text: b.text.slice(i, i + 1400) })
            flush()
          }
        } else {
          current.push(b)
          length += b.text.length + 28 + (b.images?.length || 0) * 620
        }
      }
      if (b.break) flush()
    }
    flush()
    if (!pages.length) throw Error('没有读取到可用内容，请先导出 PDF 后再试。')
    return {
      count: pages.length,
      text: async (i) => pages[i].map((b) => b.text).join('\n'),
      headings: pages.map(
        (p) => p.find((x) => x.heading)?.text || p[0]?.text || '',
      ),
      draw: async (i, host, width, zoom) => {
        host.className = 'paper flow'
        host.style.width = width + 'px'
        host.style.fontSize = 18 * zoom + 'px'
        const article = document.createElement('article')
        let table
        for (const b of pages[i]) {
          if (b.cells) {
            if (!table) {
              table = document.createElement('table')
              article.append(table)
            }
            const row = table.insertRow()
            b.cells.forEach((s) => {
              row.insertCell().textContent = s
            })
            continue
          }
          table = null
          if (b.text) {
            const p = document.createElement(b.heading ? 'h2' : 'p')
            p.textContent = b.text
            article.append(p)
          }
          for (const path of b.images || []) {
            const img = new Image(),
              url = URL.createObjectURL(new Blob([files[path]]))
            img.src = url
            img.onload = img.onerror = () => URL.revokeObjectURL(url)
            article.append(img)
          }
        }
        host.replaceChildren(article)
        await Promise.allSettled(
          [...article.querySelectorAll('img')].map((i) => i.decode()),
        )
        return article
      },
    }
  }
  async function open({ ext, bytes }) {
    if (ext === 'pdf') {
      const file = await pdf(bytes)
      return {
        count: file.numPages,
        text: (i) => pageText(file, i),
        draw: (i, host, width) => pdfView(file, i, host, width),
        close: () => file.destroy(),
      }
    }
    if (ext === 'docx') {
      const { blocks, files } = docx(bytes)
      return flow(blocks, files)
    }
    let text
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      text = new TextDecoder('gb18030').decode(bytes)
    }
    return flow(
      text
        .split(/\r?\n/)
        .map((s) => ({
          text: s.trim().replace(/^#{1,6}\s+/, ''),
          heading: /^#|^第.{1,6}[章篇节]/.test(s),
        })),
    )
  }
  async function extract(file) {
    const doc = await open(file),
      lines = []
    try {
      if (doc.count > 350) throw Error('试卷超过 350 页，请按套拆分。')
      for (let i = 0; i < doc.count; i++) {
        if (doc.count > 3)
          document.querySelector('#busy').textContent =
            '正在读取第 ' + (i + 1) + ' / ' + doc.count + ' 页'
        lines.push(await doc.text(i))
      }
      const text = lines.join('\n').trim()
      if (!text)
        throw Error('没有可识别的文字。扫描版请先做文字识别，再导入试卷。')
      return text
    } finally {
      await doc.close?.()
    }
  }
  return { open, extract }
})()
