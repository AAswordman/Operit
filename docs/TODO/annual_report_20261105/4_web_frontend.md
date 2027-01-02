# 4. 年度报告前端

## 实现方式

年度报告沿用独立 Vite 子项目。原来的翻页引擎、强制揭晓与逐页样式已经移除。`src/main.ts` 只启动一条连续的旅程，仍由既有 CI 使用 npm 锁文件安装依赖、构建前端并同步至 Android assets。

运行时使用严格模式 TypeScript 和 Three.js。二维木刻、SVG 轮廓、Canvas 纹理和着色器均随包提供。Rough.js 用于入口徽章生成脚本。

## 时间线与绘制

- `world/path.ts` 以纵深为轴，分段插值相机位置、俯仰、偏航、倾角和焦距。宽幅构图的偏移也进入逆投影矩阵
- `world/land.ts` 把开场的平面航图展开成山谷，回程时收拢为个人海报。`world/atlas.ts` 为同一张网格准备两种印刷内容
- `world/city.ts` 与 `bazaar.ts` 生成城市、版本拱门、署名河灯和沿岸集市。每次提交对应一扇窗，每件新上架作品对应所属类型的一颗灯点
- `world/stars.ts` 按快照次序建立点云，使用同一份星标名单与日期计算高峰、纪念点和个人位置
- `story/woodcut.ts` 让二维日轮、飞鸟与远山进入镜头，`world/letter.ts` 将本机第一句话的摘录印在一张可展开的信纸上
- `world/current.ts` 处理用量光带、模型行星、逐日山脊和小时表盘。`world/work.ts` 处理回声、工具、沙漏和通往树根的沙流
- `world/tree.ts` 绘制记忆关系和年轮。星点代表节点，连线代表当前关系。树干、叶片和背景粒子属于美术造型

## 阅读与导航

`story/script.ts` 按可用数据生成旁白，`director.ts` 把文字与世界坐标同步。`flow.ts` 将触屏、滚轮、鼠标拖动、键盘和航线导航映射到同一条轨迹。`pace.ts` 计算距离与轨迹之间的双向映射，记录稀少时仍能连续穿过没有数据的空间。

`story/archive.ts`、`ledger.ts` 和 `reading.ts` 提供可选详情。读者可以对比月份、更换指标、查看某天的记录、追溯记忆或查阅项目数据。`ending.ts` 负责装帧、导出与重看。

## 协作

- 开发服务器使用 `fixtures/`，生产资源从本机原生桥读取。入口参数、快照采集、开发直达链接见[开发说明](../../doc-src/dev-core/ANNUAL_REPORT.md)
- 指标含义见[数据契约](1_data_contract.md)，本轮改动见[连续镜头](9_continuous_journey.md)，手测项目见[验证记录](7_verification.md)

[DONE] 连续镜头已接入现有年度报告工程。
