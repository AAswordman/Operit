package com.ai.assistance.operit.core.tools.mcp

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class McpArgumentTypePreservationTest {
    @Test
    fun numericLookingStringWithoutSchemaTypeRemainsString() {
        val value = MCPToolParameter.smartConvert("98.25336", null)

        assertTrue(value is String)
        assertEquals("98.25336", value)
    }

    @Test
    fun numericLookingStringWithStringSchemaTypeRemainsString() {
        val value = MCPToolParameter.smartConvert("098.25336", "string")

        assertTrue(value is String)
        assertEquals("098.25336", value)
    }

    @Test
    fun numericLookingStringWithNumberSchemaTypeIsConverted() {
        val value = MCPToolParameter.smartConvert("98.25336", "number")

        assertTrue(value is Double)
        assertEquals(98.25336, value as Double, 0.000001)
    }

    @Test
    fun jsonArrayWithoutSchemaPreservesStringElements() {
        val value = MCPToolParameter.smartConvert("""["98.25336", 98.25336, true, null]""", null)

        assertTrue(value is List<*>)
        val elements = value as List<*>
        assertEquals("98.25336", elements[0])
        assertEquals(98.25336, (elements[1] as Number).toDouble(), 0.000001)
        assertEquals(true, elements[2])
        assertNull(elements[3])
    }

    @Test
    fun jsonObjectWithoutSchemaPreservesStringFields() {
        val value = MCPToolParameter.smartConvert(
            """{"from_lng":"098.25336","accuracy":12.5}""",
            null
        )

        assertTrue(value is Map<*, *>)
        val fields = value as Map<*, *>
        assertEquals("098.25336", fields["from_lng"])
        assertEquals(12.5, (fields["accuracy"] as Number).toDouble(), 0.000001)
    }

    @Test
    fun declaredArrayItemTypesAreAppliedWithoutGuessingOtherFields() {
        val schema = JSONObject("""{"type":"object","properties":{"ids":{"type":"array","items":{"type":"integer"}}}}""")
        val value = MCPToolParameter.convertArgument("""{"ids":["42",7],"code":"0042"}""", schema)

        assertEquals(mapOf("ids" to listOf(42, 7), "code" to "0042"), value)
    }
}
