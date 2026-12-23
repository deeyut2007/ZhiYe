const { _electron } = require('playwright'),
  path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
const user = fs.mkdtempSync(path.resolve('zqa-')),
  exe = path.resolve(process.argv[2]),
  samples = path.resolve(__dirname, '../app/samples')
console.log(user)
let a, w
const errors = []
const snapshot = (name) =>
  w.screenshot({ path: path.join(user, name + '.png'), scale: 'css' })
const click = (act) =>
  w
    .locator('[data-act="' + act + '"]')
    .first()
    .click()
const getItems = async () =>
  await w.evaluate(async () => (await window.study.all()).items)
const choose = async (kind, file) => {
  await a.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, file)
  await click('import:' + kind)
  await w.waitForSelector('#busy', { state: 'hidden' })
}
async function start() {
  a = await _electron.launch({
    executablePath: exe,
    args: ['--user-data-dir=' + user],
    timeout: 14000,
  })
  w = await a.firstWindow()
  w.setDefaultTimeout(6000)
  w.on('pageerror', (e) => {
    console.log(e)
    errors.push(e)
  })
  w.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180))
  })
  await w.waitForSelector('.hero')
}
async function select(begin, end, first = 0, last = 7) {
  const xy = await w.evaluate(
    ({ begin, end, first, last }) => {
      const coords = (needle, k) => {
        const nodes = [
          ...document.querySelectorAll('.textLayer span,article p'),
        ]
        const elem = nodes.find((t) => t.textContent.includes(needle))
        if (!elem) throw Error('找不到 ' + needle)
        const r = new Range()
        r.setStart(elem.firstChild, k)
        r.setEnd(elem.firstChild, k + 1)
        const b = r.getBoundingClientRect()
        return [b.left + 2, b.top + b.height / 2]
      }
      return [coords(begin, first), coords(end, last)]
    },
    { begin, end, first, last },
  )
  await w.mouse.move(...xy[0])
  await w.mouse.down()
  await w.mouse.move(...xy[1], { steps: 12 })
  await w.mouse.up()
  await w.waitForTimeout(200)
}
;(async () => {
  await start()
  await snapshot('home')
  await choose('book', path.join(samples, '01-阅读资料.pdf'))
  await w.waitForSelector('.textLayer span')
  await select('四月十二', '刚刚开门', 0, 13)
  await click('highlight:0')
  await w.waitForSelector('.snippet')
  console.log('highlight text', await w.innerText('.excerptBtn'))
  await click('pen:1')
  await select('依次写着', '依次写着', 0, 14)
  assert.equal(await w.locator('.snippet').count(), 2)
  await w.waitForTimeout(3500)
  await snapshot('read')
  await click('findInBook')
  await w.fill('#term', '回到村口')
  await w.press('#term', 'Enter')
  await w.waitForFunction(() => CSS.highlights.get('found')?.size === 1)
  assert.equal(await w.inputValue('#pageNum'), '2')
  await click('findClose')
  await click('prev')
  await w.waitForSelector('.textLayer span')
  await w.locator('[data-act^="recolor:"]').first().click()
  assert.equal(await w.evaluate(() => CSS.highlights.get('green').size), 2)
  await w.locator('[data-act^="recolor:"]').first().click()
  await w.locator('[data-act^="recolor:"]').first().click()
  console.log('PASS search across pages and recoloring')
  await click('larger')
  await w.waitForFunction(() => CSS.highlights.get('yellow')?.size === 1)
  await click('next')
  await w.waitForSelector('.textLayer span')
  await w.evaluate(() => (document.querySelector('#viewport').scrollTop = 280))
  await w.waitForTimeout(420)
  const info = (await getItems())[0]
  console.log('progress', info.page, info.offset, info.marks.length)
  assert.equal(info.page, 1)
  assert.ok(info.offset > 200)
  await a.close()
  await start()
  await w.click('.hero [data-act^="open:"]')
  await w.waitForFunction(
    () => document.querySelector('#viewport')?.scrollTop > 200,
  )
  assert.equal(await w.inputValue('#pageNum'), '2')
  await w.locator('.excerptBtn').first().click()
  await w.waitForFunction(() => CSS.highlights.get('yellow')?.size === 1)
  await w.locator('[data-act^="erase:"]').first().click()
  assert.equal(await w.locator('.snippet').count(), 1)
  await click('nav:books')
  await choose('book', path.join(samples, '01-阅读资料.pdf'))
  assert.equal((await getItems()).length, 1)
  await click('nav:books')
  await choose('book', path.join(samples, '02-模拟卷.docx'))
  await w.waitForSelector('article p')
  await select('共 6', '共 6')
  await click('highlight:2')
  await w.waitForSelector('.snippet')
  await click('nav:books')
  await click('nav:marks')
  await a.evaluate(
    ({ dialog }, filePath) =>
      (dialog.showSaveDialog = async () => ({ canceled: false, filePath })),
    path.join(user, 'marks.txt'),
  )
  await click('export')
  await w.waitForTimeout(300)
  assert.ok(
    fs.readFileSync(path.join(user, 'marks.txt'), 'utf8').includes('荧光笔'),
  )
  console.log('PASS excerpt export')
  assert.equal(await w.locator('.reviewCard').count(), 2)
  await w.locator('.reviewCard').first().click()
  await w.waitForFunction(() => CSS.highlights.get('pink')?.size === 1)
  await click('nav:books')
  console.log(
    'PASS PDF & DOCX highlights, multiple colors, zoom, delete, restart, page & scroll restore, jump',
  )
  await choose('exam', path.join(samples, '02-模拟卷.docx'))
  assert.equal(await w.locator('.qedit').count(), 6)
  await click('begin')
  await click('source')
  await w.waitForSelector('#original article')
  await click('dismiss')
  await click('pick:B')
  await click('move:1')
  await click('pick:A')
  await click('move:1')
  await click('pick:C')
  await click('pick:A')
  await click('flag')
  await click('nav:exams')
  await w.locator('.filebtn').first().click()
  assert.equal(await w.locator('.picked').count(), 2)
  await snapshot('exam')
  await click('move:1')
  await click('pick:错')
  await click('move:1')
  await w.fill('#answer', '观察；核对')
  await click('move:1')
  await w.fill('#answer', '查阅收购单；回访周师傅')
  await click('submit')
  await w.click('dialog .primary')
  await w.waitForSelector('.feedback')
  await choose('key', path.join(samples, '03-参考答案.docx'))
  assert.equal(await w.innerText('#matched'), '可批改 6 / 6')
  await click('applyKeys')
  const doc = (await getItems()).find((t) => t.kind === 'exam')
  const scores = doc.q.map((x) => x.result.score)
  console.log('SCORES', scores)
  assert.deepEqual(scores, [2, 0, 4, 2, 2, 4])
  await click('question:5')
  await w.waitForTimeout(3600)
  await snapshot('review')
  await w.fill('#manual', '6')
  await click('correct')
  assert.equal(await w.innerText('.total strong'), '16')
  await click('nav:wrong')
  assert.equal(await w.locator('.reviewCard').count(), 2)
  await w.locator('.reviewCard').first().click()
  assert.ok((await w.innerText('.feedback')).includes('错误'))
  await click('redo')
  await w.click('dialog .primary')
  assert.equal(await w.locator('.picked').count(), 0)
  console.log(
    'PASS exam progress, review, partial credit, manual adjustment, mistakes and retake',
  )
  if (process.argv[3]) {
    await click('nav:exams')
    await choose('exam', path.resolve(process.argv[3], 'paper.pdf'))
    console.log('PDF questions', await w.locator('.qedit').count())
    assert.equal(await w.locator('.qedit').count(), 6)
    await click('begin')
    await choose('key', path.resolve(process.argv[3], 'answers.pdf'))
    console.log('PDF keys', await w.innerText('#matched'))
    assert.equal(await w.innerText('#matched'), '可批改 6 / 6')
    await click('applyKeys')
    await click('pick:B')
    await click('submit')
    await w.click('dialog .primary')
    assert.equal(await w.innerText('.total strong'), '2')
    console.log('PASS PDF paper and pre-linked PDF key')
  }
  assert.deepEqual(errors, [])
})()
  .catch(async (e) => {
    console.error(e)
    if (w && !w.isClosed()) {
      console.error((await w.innerText('body')).slice(-680))
      await snapshot('error')
    }
    process.exitCode = 1
  })
  .finally(async () => {
    await a?.close()
  })
