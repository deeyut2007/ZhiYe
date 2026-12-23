const { _electron } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const zip = require('../app/fflate.js')
const samples = path.join(__dirname, '../app/samples')
const dir = fs.mkdtempSync(path.resolve('zqa-swipe-'))
const exe = path.resolve(process.argv[2])

async function run() {
  const app = await _electron.launch({
    executablePath: exe,
    args: ['--user-data-dir=' + dir],
  })
  try {
    const w = await app.firstWindow()
    w.setDefaultTimeout(6000)
    const errors = []
    w.on('pageerror', (e) => errors.push(e))
    const view = w.locator('#viewport')
    const page = () => w.inputValue('#pageNum')
    const click = (act) =>
      w
        .locator('[data-act="' + act + '"]')
        .first()
        .click()
    const ready = (n) =>
      w.waitForFunction(
        (num) =>
          document.querySelector('#saved')?.textContent ===
            '已记录 · 第 ' + num + ' 页' &&
          document.querySelector('#pageNum')?.value === String(num),
        n,
      )
    const open = async (file) => {
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [file],
        })
      }, file)
      await click('import:book')
      await ready(1)
      await view.hover()
    }
    const pause = () => w.waitForTimeout(240)
    const wheel = async (x, y = 0) => {
      await w.mouse.wheel(x, y)
      await w.waitForTimeout(35)
    }
    await open(path.join(samples, '01-阅读资料.pdf'))
    await wheel(-112)
    await pause()
    assert.equal(await page(), '1')
    await wheel(24, 125)
    await w.waitForFunction(
      () => document.querySelector('#viewport').scrollTop > 10,
    )
    await wheel(100, 3)
    await pause()
    assert.equal(await page(), '1')
    await wheel(14, 1)
    await pause()
    assert.equal(await page(), '1')
    await wheel(20, 1)
    await wheel(21, 1)
    await wheel(24, 2)
    await ready(2)
    await pause()
    await wheel(110)
    await pause()
    assert.equal(await page(), '2')
    await wheel(-100)
    await ready(1)
    console.log(
      'PASS PDF, page boundaries, vertical scroll, horizontal threshold and reverse',
    )
    await click('larger')
    await w.waitForFunction(() => {
      const v = document.querySelector('#viewport')
      return v.scrollWidth > v.clientWidth + 10
    })
    await view.hover()
    await pause()
    await wheel(600)
    await w.waitForFunction(() => {
      const v = document.querySelector('#viewport')
      return v.scrollWidth - v.clientWidth - v.scrollLeft <= 1
    })
    await wheel(120)
    await pause()
    assert.equal(await page(), '1')
    await wheel(100)
    await ready(2)
    assert.equal(await view.evaluate((v) => v.scrollLeft), 0)
    await w.locator('#annotations').hover()
    await pause()
    await wheel(-100)
    await pause()
    assert.equal(await page(), '2')
    const records = await w.evaluate(
      async () => (await window.study.all()).items,
    )
    assert.equal(records[0].page, 1)
    console.log('PASS zoom pan, edge restart, sidebar isolation and page save')
    await click('nav:books')

    // Reuse the sample Word package with a deterministic four-page body.
    const parts = zip.unzipSync(
      fs.readFileSync(path.join(samples, '02-模拟卷.docx')),
    )
    const pages = [1, 2, 3, 4].map(
      (n) =>
        '<w:p><w:r><w:t>阅读练习 ' +
        n +
        '</w:t><w:br w:type="page"/></w:r></w:p>',
    )
    parts['word/document.xml'] = zip.strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        pages.join('') +
        '</w:body></w:document>',
    )
    const doc = path.join(dir, '翻页.docx')
    fs.writeFileSync(doc, zip.zipSync(parts))
    await open(doc)
    for (const amount of [60, 120, 95, 70, 42, 18, 9, 4, 2]) await wheel(amount)
    await pause()
    assert.equal(await page(), '2')
    assert.match(await w.innerText('article'), /阅读练习 2/)
    await wheel(100)
    await ready(3)
    await pause()
    await wheel(-100)
    await ready(2)
    await pause()
    for (const extra of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { deltaMode: 1 },
    ]) {
      const consumed = await view.evaluate(
        (v, options) =>
          !v.dispatchEvent(
            new WheelEvent('wheel', {
              deltaX: 120,
              cancelable: true,
              ...options,
            }),
          ),
        extra,
      )
      assert.equal(consumed, false)
      await pause()
    }
    assert.equal(await page(), '2')
    await w.keyboard.press('ArrowRight')
    await ready(3)
    console.log(
      'PASS DOCX, single turn with momentum, new swipe, modifiers, keyboard',
    )
    await click('nav:books')
    const txt = path.join(dir, '翻页.txt')
    fs.writeFileSync(txt, '复习笔记'.repeat(1400))
    await open(txt)
    await wheel(92)
    await ready(2)
    await pause()
    await wheel(-92)
    await ready(1)
    assert.deepEqual(errors, [])
    console.log('PASS text, reverse and document isolation')
  } finally {
    await app.close()
  }
}
run().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
