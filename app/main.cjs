const { app, BrowserWindow, Menu, ipcMain, dialog } = require('electron')
const fs = require('node:fs'),
  path = require('node:path')
app.setName('知页')
const mac = process.platform === 'darwin'
let win
const show = () => {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', show)
  app.on('activate', show)
  app.on('window-all-closed', () => app.quit())
  app
    .whenReady()
    .then(() => {
      const root = path.join(app.getPath('userData'), 'library-v1')
      fs.mkdirSync(root, { recursive: true, mode: 0o700 })
      function target(id, suffix = '.json') {
        if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id))
          throw Error('编号无效')
        return path.join(root, id + suffix)
      }
      function store(doc) {
        const file = target(doc.id),
          json = JSON.stringify(doc)
        if (json.length > 20000000) throw Error('记录过大，请拆分后重试')
        fs.writeFileSync(file + '.tmp', json, { mode: 0o600, flush: true })
        fs.renameSync(file + '.tmp', file)
      }
      function read(file) {
        const ext = path.extname(file).toLowerCase().slice(1)
        if (!['pdf', 'docx', 'txt', 'md', 'csv'].includes(ext))
          throw Error('请使用 PDF、DOCX 或文本文件')
        if (fs.statSync(file).size > 150 * 1024 ** 2)
          throw Error('文件超过 150 MB，请先拆分。')
        return {
          title: path.basename(file, path.extname(file)),
          ext,
          bytes: fs.readFileSync(file),
        }
      }
      ipcMain.handle('choose', async (_, kind) => {
        const choice = await dialog.showOpenDialog(win, {
          title: {
            book: '导入复习资料',
            exam: '导入模拟卷',
            key: '导入参考答案',
          }[kind],
          properties: ['openFile'],
          filters: [
            {
              name: '学习文档',
              extensions: ['pdf', 'docx', 'txt', 'md', 'csv'],
            },
          ],
        })
        return choice.canceled ? null : read(choice.filePaths[0])
      })
      ipcMain.handle('example', (_, kind) => {
        const names = {
          book: '01-阅读资料.pdf',
          exam: '02-模拟卷.docx',
          key: '03-参考答案.docx',
        }
        if (!Object.hasOwn(names, kind)) throw Error('未知示例')
        return read(path.join(__dirname, 'samples', names[kind]))
      })
      ipcMain.handle('all', () => {
        let skipped = 0,
          items = []
        for (const name of fs
          .readdirSync(root)
          .filter((f) => f.endsWith('.json'))) {
          try {
            const d = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'))
            if (path.basename(target(d.id)) !== name) throw Error()
            items.push(d)
          } catch {
            skipped++
          }
        }
        return { items, skipped, mac }
      })
      ipcMain.handle('create', (_, doc, bytes) => {
        const file = target(doc.id, '.source')
        fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 })
        try {
          store(doc)
        } catch (e) {
          fs.unlinkSync(file)
          throw e
        }
      })
      ipcMain.handle('load', (_, id) => fs.readFileSync(target(id, '.source')))
      ipcMain.on('save', (event, doc) => {
        try {
          if (!fs.existsSync(target(doc.id))) throw Error('资料不存在')
          store(doc)
          event.returnValue = ''
        } catch (e) {
          event.returnValue = e.message
        }
      })
      ipcMain.handle('delete', (_, id) => {
        for (const suffix of ['.json', '.source']) {
          const filename = target(id, suffix)
          if (fs.existsSync(filename)) fs.unlinkSync(filename)
        }
      })
      ipcMain.handle('export', async (_, text) => {
        const choice = await dialog.showSaveDialog(win, {
          defaultPath: '知页摘录.txt',
          filters: [{ name: '文本', extensions: ['txt'] }],
        })
        if (choice.canceled) return false
        fs.writeFileSync(choice.filePath, '\uFEFF' + text)
        return true
      })
      win = new BrowserWindow({
        width: 1160,
        height: 816,
        minWidth: 760,
        minHeight: 570,
        title: '知页',
        titleBarStyle: mac ? 'hiddenInset' : 'default',
        autoHideMenuBar: true,
        show: false,
        backgroundColor: '#f7f9fd',
        webPreferences: {
          preload: path.join(__dirname, 'preload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      })
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      win.webContents.on('will-navigate', (e) => e.preventDefault())
      win.webContents.session.setPermissionRequestHandler((wc, perm, cb) =>
        cb(false),
      )
      Menu.setApplicationMenu(
        mac
          ? Menu.buildFromTemplate([
              {
                label: '知页',
                submenu: [
                  { role: 'about', label: '关于知页' },
                  { role: 'hide', label: '隐藏知页' },
                  { role: 'quit', label: '退出知页' },
                ],
              },
              {
                label: '编辑',
                submenu: [
                  'undo',
                  'redo',
                  'cut',
                  'copy',
                  'paste',
                  'selectAll',
                ].map((role) => ({ role })),
              },
              {
                label: '窗口',
                submenu: [
                  { role: 'minimize', label: '最小化' },
                  { role: 'close', label: '关闭窗口' },
                ],
              },
            ])
          : null,
      )
      win.once('ready-to-show', show)
      win.loadFile('index.html')
    })
    .catch((e) => {
      dialog.showErrorBox('无法打开知页', e.message)
      app.quit()
    })
}
