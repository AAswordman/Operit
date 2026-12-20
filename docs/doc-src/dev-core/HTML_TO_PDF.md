# HTML 转 PDF

`DocumentConversionUtil.convertFromHtml(context, sourceFile, targetFile, "pdf")` 导出以文字为主的 A4 文档。首行和 PDF 标题使用源文件名，不含扩展名。导出成功返回 `true`，异常由转换入口记录并返回 `false`。

## 处理流程

- Jsoup 按 UTF-8 解析本地文件，提取正文、解码 HTML 实体并保留块级元素和 `br` 的换行。脚本、样式、模板和带 `hidden` 属性的内容不进入正文。
- `HtmlPdfWriter` 用 Android 的 `StaticLayout` 和系统字体排版，标题为 16 pt 粗体，正文为 12 pt。按完整行分页，长段落可跨页。
- Android 在内存中按批次绘制文字层。PdfBox-Android 导入每页文字层和字体资源，设置 A4 页面、36 pt 页边距与文档标题，保存最终 PDF。导出的字形覆盖范围取决于设备系统字体。
- 这个入口不执行网页脚本，不请求远程资源，也不渲染 CSS、图片或网页布局。TXT、DOC 和 DOCX 的导出逻辑独立。

## 回归检查

`HtmlPdfWriterAndroidTest` 通过转换入口生成 PDF，再用 PDFBox 读取正文和元数据。用例覆盖中英文混排、实体、换行、空正文、连续长文本和跨批次分页。手动检查时可在 PDF 阅读器中搜索跨页文本，并复制分页处的段落，确认没有重行或缺字。
