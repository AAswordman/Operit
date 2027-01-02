---
For_Agent: native dependency FetchContent migration notes
---

# Native Dependency FetchContent

## 旧状况

- `ufbx`、`Bullet3`、`Saba`、`ncnn`、`llama.cpp`、`sherpa-ncnn`、WAMR、QuickJS 和 MNN 由 Git 子模块固定到仓库路径
- MNN 的 KleidiAI 子依赖原本由 MNN CMake 在深层构建目录中下载
- `sherpa-ncnn` 内置的 `ncnn.cmake` 使用固定 zip 包

## 本次意图

- 将这些原生依赖改成 CMake `FetchContent`
- 默认使用各依赖声明的稳定版本或不可变提交；MNN 固定为官方 3.6.1 发布提交 `d407447ed56c4121a11ccbd266dc184ca1ead0c2`
- 每次配置先解析远端 ref 的 commit，再下载对应 GitHub archive
- 保留 `OPERIT_*_GIT_REF` 参数，便于 CI 或发布构建指定 ref
- FetchContent 源码和构建目录落在各模块 `.cxx/operit_deps`，降低 Windows native build 路径长度

## 作用域

- `.gitmodules`
- `avator/fbx/CMakeLists.txt`
- `avator/mmd/CMakeLists.txt`
- `llm/llama/CMakeLists.txt`
- `quickjs/src/main/cpp/CMakeLists.txt`
- `llm/mnn/CMakeLists.txt`
- `cmake/operit_git_source.cmake`
- `app/src/main/cpp/cmake/ncnn.cmake`
- `app/src/main/cpp/CMakeLists.txt`
- 开发构建文档

## 状态

MMD 的 Bullet3 默认固定到原子模块提交 `63c4d67e337017f9d8b298c900e9aabdb69296e7`。上游主分支已切换为 Bullet 4，后者要求 CMake 3.24。MMD 继续使用 Bullet3 和现有的 CMake 3.22.1 工具链。

[DONE]
