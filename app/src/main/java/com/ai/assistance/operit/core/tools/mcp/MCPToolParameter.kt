package com.ai.assistance.operit.core.tools.mcp

import kotlinx.serialization.Serializable
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Represents a parameter for an MCP tool */
@Serializable
data class MCPToolParameter(
        val name: String,
        val type: String,
        val description: String,
        val required: Boolean = false,
        val defaultValue: String? = null
) {
    /**
     * 尝试根据参数类型自动转换字符串值
     *
     * @param value 输入值（通常是字符串）
     * @return 经过类型转换的值
     */
    fun convertParameterValue(value: Any): Any = smartConvert(value, type)

    companion object {
        // Text arguments need an explicit schema before they can become numbers or booleans.
        fun smartConvert(value: Any, typeName: String?): Any {
            if (value !is String) return value

            return when (typeName?.lowercase()) {
                // 显式声明为 string：原样返回，不做任何类型猜测
                "string" -> value
                "number" -> {
                    try {
                        if (value.contains(".")) value.toDouble() else value.toLong()
                    } catch (e: Exception) {
                        value
                    }
                }
                "boolean" -> value.lowercase() == "true"
                "integer" -> {
                    try {
                        value.toInt()
                    } catch (e: Exception) {
                        value
                    }
                }
                "float", "double" -> {
                    try {
                        value.toDouble()
                    } catch (e: Exception) {
                        value
                    }
                }
                "array" -> parseArray(value)
                "object" -> parseObject(value)
                else -> {
                    val trimmed = value.trim()
                    when {
                        trimmed.startsWith('{') && trimmed.endsWith('}') -> parseObject(value)
                        trimmed.startsWith('[') && trimmed.endsWith(']') -> parseArray(value)
                        else -> value
                    }
                }
            }
        }

        private fun jsonValue(value: Any): Any? = when (value) {
            JSONObject.NULL -> null
            is JSONArray -> value.toValues()
            is JSONObject -> value.toValues()
            else -> value
        }

        private fun JSONArray.toValues() = List(length()) { jsonValue(get(it)) }

        private fun JSONObject.toValues() = keys().asSequence().associateWith { jsonValue(get(it)) }

        private fun parseArray(value: String): Any = try {
            JSONArray(value).toValues()
        } catch (e: JSONException) {
            value
        }

        private fun parseObject(value: String): Any = try {
            JSONObject(value).toValues()
        } catch (e: JSONException) {
            value
        }
    }
}
