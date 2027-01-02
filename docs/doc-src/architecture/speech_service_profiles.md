# 语音服务独立档案

## 存储

TTS 和 STT 档案保存在独立的 `speech_service_profiles` DataStore。每个档案包含稳定 ID、名称、创建和更新时间，以及该服务类型的完整参数；DataStore 同时保存 TTS、STT 的当前档案 ID。

`SpeechServiceProfilesPreferences` 是唯一的档案读写入口。工厂、设置页、聊天朗读、悬浮窗和内置软件设置工具都通过当前档案读取配置。

## 已发布版本迁移

已发布版本的单配置位于 `speech_services_preferences` DataStore。首次访问新档案存储时，迁移会把旧 TTS 和 STT 配置分别写成固定 ID 的档案，并写入版本标记。重复访问不会重复创建档案。

创建、更新或切换当前档案后，当前档案会同步投影到旧 DataStore。该投影只用于保持现有 Provider 和旧版本读取接口的兼容性，新代码不通过旧 DataStore 选择或管理档案。

原始快照备份已经包含整个应用的 `datastore/` 目录，因此新的档案存储会随现有备份自动导出和恢复。

## 生命周期约束

- 创建档案时复制当前档案的参数，并分配新的 UUID。
- 更新档案保留 ID 和创建时间，只修改内容和更新时间。
- 当前档案不能删除；其他档案可以删除。
- 档案损坏或不存在时报告明确错误，不创建隐式默认档案。

## 设置页交互

设置页将档案管理与参数表单分离：顶部管理卡片分别列出当前 TTS/STT 档案，使用整行 Surface 选择档案，提供新建和重命名入口，并在档案菜单中删除非当前档案。参数表单使用 `LazyColumn` 承载，保存异常通过 Snackbar 呈现，保持 Provider 专属字段的原有编辑逻辑。

## 硅基流动语音转写

麦克风输入使用当前的 OpenAI STT 档案。填写完整地址 `https://api.siliconflow.cn/v1/audio/transcriptions` 和模型名，例如 `FunAudioLLM/SenseVoiceSmall`。硅基流动官方转写接口使用 multipart 的 `file` 和 `model` 字段。其他 OpenAI STT 地址沿用原有的可选 `language` 和 `response_format=json`。

音频文件转写使用独立的 AI 模型配置。填写同一转写地址和模型名，在“功能配置 → 音频识别”中选择该模型即可，无需开启“模型支持音频解析”。连接测试会上传应用内置的音频样本。专用转写接口只返回录音文字，聊天模型请单独配置 `/v1/chat/completions`。
