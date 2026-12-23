<img src="app/logo.png" width="88" alt="知页">

# 知页 · 复习与模拟考试

把复习资料、试卷和参考答案放在同一张书桌上。用荧光笔划出重点，下次从离开的地方接着读。做完一套卷后，可以逐题核对答案、调整得分，再从错题集回顾薄弱点。

知页是一款独立的中文桌面应用。无需登录，阅读、标记和批改都在本机完成。

[下载 Mac 版](https://github.com/deeyut2007/ZhiYe/releases/download/v1.1.0/ZhiYe-macOS-arm64.zip) · [下载 Windows 版](https://github.com/deeyut2007/ZhiYe/releases/download/v1.1.0/ZhiYe-Windows-x64.zip) · [试用资料](https://github.com/deeyut2007/ZhiYe/releases/download/v1.1.0/ZhiYe-Samples.zip) · [使用与构建说明](docs/guide.md) · [所有版本](https://github.com/deeyut2007/ZhiYe/releases)

![我的书桌](docs/home.png)

## 安装

| 平台 | 如何打开 | 验证情况 |
| --- | --- | --- |
| macOS 14 及以上，Apple 芯片 | 解压后把「知页.app」拖入「应用程序」 | 在 macOS 26.6.2 上测试过。仅有本地临时签名，未通过 Apple 公证，首次启动可能被拦截 |
| Windows 10 / 11 x64 | 完整解压后打开 `win/ZhiYe.exe`，保留同目录下的文件 | 未签名。已检查架构、文件结构和压缩包完整性，尚未在 Windows 实机运行 |

[版本页](https://github.com/deeyut2007/ZhiYe/releases/tag/v1.1.0)提供 SHA-256 校验值。请保留原始文档，定期备份本地资料库。

## 从一份示例开始

1. 在「我的书桌」选「体验示例 → 阅读 PDF」。拖选文字，挑一个颜色。打开「重点摘录」就能点回原文。退出后重新打开会恢复页码、缩放和页内位置。
2. 下载并解压试用资料。点「导入试卷」选 `02-模拟卷.docx`，确认题型和分值后开始作答。可随时暂停，返回时继续答题。
3. 点「导入答案」选 `03-参考答案.docx`。交卷后查看逐题得分。这份模拟卷共 6 题、20 分，也提供 PDF 版。

### 荧光笔与阅读

**1.1 新增双指翻页。** 把指针放在正文上，用触控板双指左右滑动。开启自然滚动时，向左滑到下一页，向右滑回上一页。放大后如果页面比窗口宽，先平移到边缘，停一下再滑才会翻页。

支持 PDF、Word（.docx）和文本。PDF 保留原页面，Word 在应用内重新排版。扫描件里的图片文字不能直接划选或拆题。

![阅读时划重点](docs/read.png)

### 模拟作答

导入后可修改识别结果。答题时可以标记待检查的题目，或打开原卷核对图表。

![模拟作答](docs/exam.png)

### 批改与复核

单选、多选、判断和填空题按规则核对。简答题只按关键词和预设的替代表达给参考分，请人工复核。详见[参考答案格式和评分规则](docs/guide.md#自己的试卷怎么排版)。

![批改与复核](docs/review.png)

## 本地构建

需要 Python 3.10+ 和 Node.js 22+。在项目根目录用 `node --test tests/core.cjs` 运行核心测试。

- Apple 芯片 Mac 执行 `python3 build.py mac --zip`。
- Windows x64 先执行 `npm install`，再执行 `py -3 build.py win --zip`。

构建脚本会下载并校验 Electron。更多说明见[构建与复测](docs/guide.md#构建与复测)。项目保留了 [PDF.js](app/pdf/LICENSE)、[fflate](app/fflate.LICENSE) 及相关字体和解码组件的许可文件。
