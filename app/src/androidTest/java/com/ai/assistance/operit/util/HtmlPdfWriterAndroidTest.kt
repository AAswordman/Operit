package com.ai.assistance.operit.util

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle
import com.tom_roush.pdfbox.text.PDFTextStripper
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class HtmlPdfWriterAndroidTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    private fun withPdf(html: String, verify: (PDDocument, String) -> Unit) {
        val source = File.createTempFile("文档-", ".html", context.cacheDir)
        val target = File(context.cacheDir, source.nameWithoutExtension + ".pdf")
        try {
            source.writeText(html)
            assertTrue(DocumentConversionUtil.convertFromHtml(context, source, target, "pdf"))
            PDDocument.load(target).use { verify(it, source.nameWithoutExtension) }
        } finally {
            source.delete()
            target.delete()
        }
    }

    @Test
    fun exportsTitleAndVisibleTextWithParagraphsAndEntities() {
        val html = """
            <head><title>ignore</title></head>
            <body>
              <p>中文 <strong>A &amp; B</strong><br>second</p>
              <script>ignore()</script><div hidden>ignore</div>
              <p>third</p>
            </body>
        """.trimIndent()
        withPdf(html) { pdf, title ->
            assertEquals(title, pdf.documentInformation.title)
            assertEquals(1, pdf.numberOfPages)
            assertEquals(PDRectangle.A4.width, pdf.getPage(0).mediaBox.width, 0.01f)
            val lines = PDFTextStripper().getText(pdf).lineSequence()
                .map { it.filterNot(Char::isWhitespace) }
                .filter { it.isNotEmpty() }
                .toList()
            assertEquals(listOf(title, "中文A&B", "second", "third"), lines)
        }
    }

    @Test
    fun wrapsAndPaginatesWithoutDuplicatingOrLosingTextAcrossBatches() {
        val words = (1..900).map { "item-$it" }
        val longLine = "abcdef".repeat(500)
        val html = "<p>$longLine</p>" + words.joinToString("") { "<p>$it</p>" }
        withPdf(html) { pdf, title ->
            assertTrue(pdf.numberOfPages > 16)
            val text = PDFTextStripper().getText(pdf).filterNot(Char::isWhitespace)
            assertEquals(title + longLine + words.joinToString(""), text)
        }
    }

    @Test
    fun emptyBodyStillProducesTheFilenameTitle() {
        withPdf("<body></body>") { pdf, title ->
            assertEquals(1, pdf.numberOfPages)
            assertEquals(title, PDFTextStripper().getText(pdf).trim())
        }
    }
}
