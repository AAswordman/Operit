# quickjsjni

[app 模块](../app/build.gradle.kts) 通过 `implementation(project(":quickjs"))` 引入这个 QuickJS JNI 模块。

目录结构：
- `src/main/cpp/CMakeLists.txt`：原生库构建脚本，并通过 CMake 获取上游 QuickJS C 源码
- `src/main/cpp/quickjs_jni.cpp`：QuickJS JNI Runtime
- `src/main/java/com/ai/assistance/operit/core/tools/javascript/QuickJsNativeRuntime.kt`：Kotlin Runtime 封装
- `src/main/java/com/ai/assistance/operit/core/tools/javascript/QuickJsNativeHostDispatcher.kt`：默认 HostBridge，实现 console 和 timer
- `src/main/java/com/ai/assistance/operit/core/tools/javascript/QuickJsNativeCompatScriptBuilder.kt`：JS 兼容层

[JsEngine](../app/src/main/java/com/ai/assistance/operit/core/tools/javascript/JsEngine.kt) 创建 [OperitQuickJsEngine](src/main/java/com/ai/assistance/operit/core/tools/javascript/OperitQuickJsEngine.kt) 并初始化脚本运行环境。
