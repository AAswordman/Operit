package com.ai.assistance.operit.core.tools

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class ChatInfoMemberCardIdsTest {
    @Test
    fun `list and find expose the ordered member ids and available cards`() {
        val chat = chatInfo(
            "group-1",
            listOf("card-b", "deleted-card", "card-a"),
            listOf(
                ChatListResultData.GroupMember("card-b", "B"),
                ChatListResultData.GroupMember("card-a", "A")
            )
        )
        val listed = listChatJson(chat)
        val findResult = Json.parseToJsonElement(ChatFindResultData(1, chat).toJson()).jsonObject

        assertEquals(listed, findResult.getValue("chat").jsonObject)
        assertEquals(Json.parseToJsonElement("""["card-b","deleted-card","card-a"]"""), listed["memberCardIds"])
        assertEquals(
            Json.parseToJsonElement("""[{"cardId":"card-b","cardName":"B"},{"cardId":"card-a","cardName":"A"}]"""),
            listed["members"]
        )
    }

    @Test
    fun `an empty group roster is serialized as empty arrays`() {
        val chat = listChatJson(chatInfo("group-1", emptyList(), emptyList()))

        assertEquals(JsonArray(emptyList()), chat["memberCardIds"])
        assertEquals(JsonArray(emptyList()), chat["members"])
    }

    @Test
    fun `direct chats and deleted groups omit the unavailable roster`() {
        for (groupId in listOf(null, "deleted-group")) {
            val chat = listChatJson(chatInfo(groupId, null, null))
            assertFalse(chat.containsKey("memberCardIds"))
            assertFalse(chat.containsKey("members"))
        }
    }

    private fun listChatJson(chat: ChatListResultData.ChatInfo): JsonObject {
        val result = ChatListResultData(1, null, listOf(chat))
        return Json.parseToJsonElement(result.toJson()).jsonObject
            .getValue("chats").jsonArray.single().jsonObject
    }

    private fun chatInfo(
        groupId: String?,
        memberCardIds: List<String>?,
        members: List<ChatListResultData.GroupMember>?
    ): ChatListResultData.ChatInfo =
        ChatListResultData.ChatInfo(
            id = "chat-1",
            title = "Example",
            messageCount = 0,
            createdAt = "2026-11-22T00:00:00",
            updatedAt = "2026-11-22T00:00:00",
            isCurrent = false,
            inputTokens = 0L,
            outputTokens = 0L,
            characterGroupId = groupId,
            memberCardIds = memberCardIds,
            members = members,
        )
}
