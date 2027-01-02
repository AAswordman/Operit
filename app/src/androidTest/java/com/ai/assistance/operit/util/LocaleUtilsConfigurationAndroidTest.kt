package com.ai.assistance.operit.util

import android.content.res.Configuration
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.ai.assistance.operit.R
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LocaleUtilsConfigurationAndroidTest {

    @Test fun localeOverride_onlyDefinesLocaleFields() {
        val override = LocaleUtils.createLocaleOverrideConfiguration(Locale.US)

        assertEquals(Locale.US, override.locales[0])
        assertEquals(Configuration.ORIENTATION_UNDEFINED, override.orientation)
        assertEquals(Configuration.SCREEN_WIDTH_DP_UNDEFINED, override.screenWidthDp)
        assertEquals(Configuration.SCREEN_HEIGHT_DP_UNDEFINED, override.screenHeightDp)
        assertEquals(
            Configuration.SMALLEST_SCREEN_WIDTH_DP_UNDEFINED,
            override.smallestScreenWidthDp
        )
    }

    @Test fun localizedContext_inheritsBaseWindowDimensions() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val baseConfiguration = context.resources.configuration
        val localizedContext =
            context.createConfigurationContext(
                LocaleUtils.createLocaleOverrideConfiguration(Locale.US)
            )
        val localizedConfiguration = localizedContext.resources.configuration

        assertEquals(baseConfiguration.orientation, localizedConfiguration.orientation)
        assertEquals(baseConfiguration.screenWidthDp, localizedConfiguration.screenWidthDp)
        assertEquals(baseConfiguration.screenHeightDp, localizedConfiguration.screenHeightDp)
        assertEquals(
            baseConfiguration.smallestScreenWidthDp,
            localizedConfiguration.smallestScreenWidthDp
        )
    }

    @Test fun chineseLocales_respectScriptBeforeRegion() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        fun settingsLabel(tag: String): String {
            val locale = LocaleUtils.getLocaleForLanguageCode(tag)
            val config = LocaleUtils.createLocaleOverrideConfiguration(locale)
            return context.createConfigurationContext(config).getString(R.string.nav_settings)
        }

        for (tag in listOf("zh-TW", "zh-Hant", "zh-Hant-CN", "zh-HK", "zh-MO")) {
            assertEquals(tag, "設定", settingsLabel(tag))
        }
        for (tag in listOf("zh", "zh-CN", "zh-SG", "zh-Hans-HK")) {
            assertEquals(tag, "设置", settingsLabel(tag))
        }
    }

    @Test fun turkishRegion_usesTurkishResourcesWithoutAddingAnotherLocale() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val locale = LocaleUtils.getLocaleForLanguageCode("tr-TR")
        val config = LocaleUtils.createLocaleOverrideConfiguration(locale)
        assertEquals("tr", config.locales.toLanguageTags())
        assertEquals("tr", LocaleUtils.createCompatLocaleList(locale).toLanguageTags())
        val localized = context.createConfigurationContext(config)
        assertEquals("Ayarlar", localized.getString(R.string.nav_settings))
        assertEquals("Konum", localized.getString(R.string.floating_position))
    }

    @Test fun japaneseOverride_usesEnglishAfterJapanese() {
        val override = LocaleUtils.createLocaleOverrideConfiguration(Locale.JAPANESE)

        assertEquals(Locale.JAPANESE, override.locales[0])
        assertEquals(Locale.ENGLISH, override.locales[1])
    }

    @Test fun japaneseContext_usesJapaneseThenEnglishResources() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val localizedContext =
            context.createConfigurationContext(
                LocaleUtils.createLocaleOverrideConfiguration(Locale.JAPANESE)
            )

        assertEquals("設定", localizedContext.getString(R.string.nav_settings))
        assertEquals(
            "生データのスナップショット",
            localizedContext.getString(R.string.data_recovery_raw_snapshot_section)
        )
        assertEquals(
            "Show Model Selector",
            localizedContext.getString(R.string.model_selector_toggle)
        )
    }
}
