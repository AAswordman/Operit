package com.ai.assistance.operit.util

import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.StaticLayout
import android.text.TextPaint
import android.text.style.AbsoluteSizeSpan
import android.text.style.StyleSpan
import com.tom_roush.pdfbox.multipdf.LayerUtility
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.PDPage
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle
import com.tom_roush.pdfbox.util.Matrix
import org.jsoup.Jsoup
import org.jsoup.nodes.Element
import org.jsoup.nodes.Node
import org.jsoup.nodes.TextNode
import org.jsoup.select.NodeVisitor
import java.io.ByteArrayOutputStream
import java.io.File

/** Text-only HTML export. Android shapes the text, PDFBox places the text layers on A4 pages. */
internal object HtmlPdfWriter {
    private const val MARGIN = 36f
    private const val PAGES_PER_BATCH = 16
    private val width = (PDRectangle.A4.width - 2 * MARGIN).toInt()
    private val height = (PDRectangle.A4.height - 2 * MARGIN).toInt()

    fun write(source: File, target: File) {
        val title = source.nameWithoutExtension
        val text = SpannableStringBuilder(title).apply {
            if (title.isNotEmpty()) {
                setSpan(StyleSpan(Typeface.BOLD), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                setSpan(AbsoluteSizeSpan(16), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
        val body = bodyText(source)
        if (title.isNotEmpty() && body.isNotEmpty()) text.append("\n\n")
        text.append(body)

        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 12f }
        PDDocument().use { output ->
            output.documentInformation.title = title
            // Bound native page buffers while sharing embedded fonts across pages in a batch.
            for (pages in pageSlices(textLayout(text, paint)).chunked(PAGES_PER_BATCH)) {
                PDDocument.load(renderLayers(pages, paint)).use { batch ->
                    appendLayers(output, batch)
                }
            }
            output.save(target)
        }
    }

    private fun pageSlices(layout: StaticLayout): Sequence<CharSequence> = sequence {
        // Drawing a clipped copy of the entire layout can leave invisible, duplicated text
        // in search results. Give each page exactly its own range of complete lines.
        var line = 0
        while (line < layout.lineCount) {
            val top = layout.getLineTop(line)
            var end = line + 1
            while (end < layout.lineCount && layout.getLineBottom(end) - top <= height) {
                end++
            }
            yield(layout.text.subSequence(layout.getLineStart(line), layout.getLineStart(end)))
            line = end
        }
    }

    private fun renderLayers(pages: List<CharSequence>, paint: TextPaint): ByteArray {
        val bytes = ByteArrayOutputStream()
        // android.graphics.pdf.PdfDocument is not Closeable/AutoCloseable in any SDK, so `use {}` does not compile.
        val layers = PdfDocument()
        try {
            pages.forEachIndexed { index, text ->
                val page = layers.startPage(PdfDocument.PageInfo.Builder(width, height, index + 1).create())
                try {
                    textLayout(text, paint).draw(page.canvas)
                } finally {
                    layers.finishPage(page)
                }
            }
            layers.writeTo(bytes)
        } finally {
            layers.close()
        }
        return bytes.toByteArray()
    }

    private fun textLayout(text: CharSequence, paint: TextPaint): StaticLayout =
        StaticLayout.Builder.obtain(text, 0, text.length, paint, width)
            .setIncludePad(false)
            .setBreakStrategy(Layout.BREAK_STRATEGY_SIMPLE)
            .setLineSpacing(0f, 1.2f)
            .build()

    private fun appendLayers(output: PDDocument, batch: PDDocument) {
        // Base-14 Helvetica cannot encode Chinese. Import the platform's shaped glyphs
        // and font resources as PDF forms without rasterizing the page.
        val importer = LayerUtility(output)
        for (index in 0 until batch.numberOfPages) {
            val form = importer.importPageAsForm(batch, index)
            val page = PDPage(PDRectangle.A4)
            output.addPage(page)
            PDPageContentStream(output, page).use { stream ->
                val bottom = PDRectangle.A4.height - height - MARGIN
                stream.transform(Matrix.getTranslateInstance(MARGIN, bottom))
                stream.drawForm(form)
            }
        }
    }

    private fun bodyText(source: File): String {
        val body = Jsoup.parse(source, "UTF-8").body()
        body.select("script, style, noscript, template, [hidden]").remove()
        val text = StringBuilder()
        fun blockBreak() {
            if (text.isNotEmpty() && text.last() != '\n') text.append('\n')
        }
        body.traverse(object : NodeVisitor {
            override fun head(node: Node, depth: Int) {
                when {
                    node is TextNode -> {
                        val value = node.text()
                        // Indentation between HTML blocks must not introduce a paragraph.
                        val atBoundary = text.isEmpty() || text.last() == '\n' || text.last() == ' '
                        text.append(if (atBoundary) value.trimStart(' ') else value)
                    }
                    node is Element && node.normalName() == "br" -> text.append('\n')
                    node is Element && node.isBlock -> blockBreak()
                }
            }

            override fun tail(node: Node, depth: Int) {
                if (node is Element && node.isBlock) blockBreak()
            }
        })
        return text.toString().trim()
    }
}
