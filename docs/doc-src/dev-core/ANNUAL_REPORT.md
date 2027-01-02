# 年度报告开发说明

《Operit 年度总结报告》以纸船和机械信使贯穿项目篇和个人篇，短片副题为「一封没有署名的信」。项目篇讲 Operit 这一年，个人篇讲用户自己的这一年。页面是打包进 APK 的本地 HTML，场景与题字由代码绘制。信使立绘和短片音轨随前端资源一起打包。入口是侧边栏头部品牌名右侧的手绘徽章，到解锁时刻才会出现，在那之前从关于页的开发测试入口进入。

数据口径和计划见 [年度报告计划](../../TODO/annual_report_20261105/index.md)，字段以 [数据契约](../../TODO/annual_report_20261105/1_data_contract.md) 为准。

## 目录

```text
annual-report/
	collector/
	data/
	fixtures/
	scripts/
	src/
		data/
		film/
		interact/
		sketch/
		story/
		styles/
		world/
app/src/main/java/com/ai/assistance/operit/
	data/annualreport/
	ui/features/annualreport/
		entry/
```

- `annual-report/collector/`：项目数据采集脚本，输出年度快照
- `annual-report/data/`：提交进仓库的年度快照，构建时打包
- `annual-report/fixtures/`：只给开发服务器用的模拟用户数据和模拟原生桥，不进入构建产物
- `annual-report/scripts/`：同步构建产物到 assets、生成入口徽章
- `annual-report/src/world/` 用 Three.js、WebGL 2 和着色器构造地形、摄像机、纸船、城市、星系、沙漏和记忆树。二维题字、航图和信纸由本地 Canvas 绘制，作为三维场景里的纹理
- `annual-report/src/story/` 编排滚动节奏、叙事文字、木刻、与场景对应的读数、详情与海报
- `annual-report/src/sketch/` 保留入口徽章所需字形、随机种子、图标轮廓与 SVG 元素工具
- `annual-report/src/data/` 加载、校验和格式化快照与个人记录
- `data/annualreport/`：在本机只读聚合用户数据
- `ui/features/annualreport/`：全屏宿主 Activity、WebView 配置和原生桥；`entry/` 是侧边栏的入口徽章和关于页的开发测试入口

## 本地预览

```bash
npm --prefix annual-report install
npm --prefix annual-report run dev
```

开发服务器默认监听 `http://127.0.0.1:5180/`。页面地址必须带上 `theme` 和 `year`，App 内由宿主 Activity 传入：

```text
http://127.0.0.1:5180/?theme=light&year=2026
```

主题由宿主传入，`theme=dark` 可查看深色界面。以下参数只用于开发服务器。

- `fixture=empty` 没有对话与用量，个人篇会缩短，海报展示项目数值
- `fixture=guest` 未登录 GitHub，个人篇仍可展示本机记录与同日发布
- `fixture=unmetered` 只有调用记录，调用月历按每月调用数作图。用量和价格分别标注为未记录和缺少定价
- `fixture=single` 只有一条独立记忆。`fixture=sparse` 是七条记忆、四对关联，`fixture=journal` 使用同一天创建的七个长短标题
- `fixture=dense` 显示 160 条记忆和 320 对关联。`fixture=limited` 还有 40 条图外记录，第一条记忆有一条图外关联
- `fixture=creator` 有角色卡、工作流，记忆数量为零
- `fixture=year-end` 在 2026 年 1 月 1 日安装，报告窗口到次年元旦零点，相伴天数应为 365
- `fixture=error` 本机数据读取失败，查看星系之后的提示与重试
- `market=error` 个人插件市场请求失败。须主动点开公开作品查询
- `delay=3000` 延迟 3 秒返回个人数据
- `scene=stars` 直接定位到有名字的段落。当前记录不包含指定段落时显示原因
- `at=4.6` 定位到从 0 到 18 之间的连续镜头坐标，便于调整转场中间帧

### 直达与手动检查

从[开场航图](http://127.0.0.1:5180/?theme=light&year=2026)开始，连续向上滑动，或在桌面滚动鼠标滚轮。拖动鼠标也可推进，反向滚动可以原路返回。点击右上角「航线」定位到任一已载入的段落。上下方向键、空格、PageUp 和 PageDown 在相邻停留点之间移动。详情可以独立滚动，收起后仍在原来的镜头位置。

- [代码之城](http://127.0.0.1:5180/?theme=light&year=2026&scene=commits) 可查阅月度提交与星期、小时分布
- [檐下水面](http://127.0.0.1:5180/?theme=light&year=2026&at=1.28) 看窗格和拱门的倒影。[集市灯会](http://127.0.0.1:5180/?theme=dark&year=2026&at=4) 能同时看到灯笼、瓦顶和四类作品的灯流
- [穿过表心](http://127.0.0.1:5180/?theme=light&year=2026&at=12.49) 与[掠过镶嵌顶盖](http://127.0.0.1:5180/?theme=light&year=2026&at=15.348) 适合检查最近的曲面、轮廓与线头
- [机芯](http://127.0.0.1:5180/?theme=dark&year=2026&at=14) 向前滚到[沙漏](http://127.0.0.1:5180/?theme=dark&year=2026&at=15)，注意齿侧、轮轴、后柱的折射和上下两仓的砂面。反向滚动观察砂堆高度
- [回程](http://127.0.0.1:5180/?theme=light&year=2026&at=17) 观察纸船从年轮回到纸面。手动回滚到树根，确认星点和关联线跟着树冠旋转
- [升空](http://127.0.0.1:5180/?theme=light&year=2026&at=4.6) 查看沿岸集市的灯流和纸船进入星空的过程
- [项目星河](http://127.0.0.1:5180/?theme=dark&year=2026&scene=stars) 横向旋转，拖动月份，点峰值日和整万颗星的纪念点
- [二维木刻](http://127.0.0.1:5180/?theme=light&year=2026&scene=meet) 向前滚动，观察日轮、远山和飞鸟如何接上第一封信
- [用量手账](http://127.0.0.1:5180/?theme=light&year=2026&scene=tokens) 点「逐月解析用量」，划过月份并切换用量、调用与花费
- [行星](http://127.0.0.1:5180/?theme=light&year=2026&scene=models) 与[钟面](http://127.0.0.1:5180/?theme=dark&year=2026&scene=clock) 可直接点选。点钟面中心定位高峰时段
- [日历](http://127.0.0.1:5180/?theme=light&year=2026&scene=calendar) 可回看单日消息与最长停顿。[对话回声](http://127.0.0.1:5180/?theme=light&year=2026&scene=conversation) 可查阅文字统计、重复短句和对话摘要
- [七条记忆](http://127.0.0.1:5180/?theme=dark&year=2026&scene=memory-sky&fixture=sparse) 支持横向拖动，点星点或用箭头按日期切换，点下方标题读摘录。打开记忆簿可按标题搜索、按日期或关联数排序、展开创建日期相隔最久的一对
- [同日长标题](http://127.0.0.1:5180/?theme=dark&year=2026&scene=memory-sky&fixture=journal) 可检查序号、标签避让与标题换行。[超出星图范围](http://127.0.0.1:5180/?theme=light&year=2026&scene=memory-sky&fixture=limited) 可查看图外数量说明
- [同一天](http://127.0.0.1:5180/?theme=dark&year=2026&scene=crossings) 点金线、日期两侧的箭头或详情中的日期，核对版本、日期和消息数。详情还列有 GitHub 星标身份和需主动发起的公开作品查询
- [纪念海报](http://127.0.0.1:5180/?theme=light&year=2026&scene=poster) 点「装帧」切换曲线与名称开关。开发桥只模拟成功回调，真实保存与系统分享需在 App 内检查

开发演示中的个人记录为模拟值。真实对话、用量和记忆在设备上生成，口径见[数据契约](../../TODO/annual_report_20261105/1_data_contract.md)。

### 年度短片与自由滚动

封面上的「播放年度短片」打开 2 分 46 秒的纯配乐短片。点击画面收起或调出控制栏。暂停、拖动、静音与退出均在本机完成。页面进入后台后暂停，回到前台需手动继续。退出时回到对应的滚动镜头，结尾直接进入海报。普通滑动不会启动声音。

- `film/score.ts` 用配乐时间和原有相机位置做双向映射。`story/pace.ts` 在接信、飞越河城、拆信、设备接续和投递处延长手动滚动距离。两种观看方式共用相机轨迹与 5 个插叙点
- `film/theater.ts` 在同一 WebGL 上下文中绘制立绘、信封和设备，`film/titles.ts` 负责中文文字层。`film/logbook.ts` 记录四个 2026 年开发节点及其提交号。时间按代码提交月份标注，正式发布使用项目快照的标签日期。Operit2 是约 6 秒的预览方向介绍
- `film/player.ts` 在用户点播后解码唯一的本地器乐音轨 `score.mp3`，用 Web Audio 时钟同步镜头和中文叙事文字。个人数据只进入本地画面与字幕。缺少记录时省去相应文字，配乐保持连续。首条消息、短句和记忆标题可能在播放中可见，海报仍沿用独立的分享边界
- `pilot.webp`、`sky.webp`、`fold.webp`、`gift.webp` 为原创透明立绘，与音轨均由 Vite 的静态导入收集。`AnnualReportWebSupport.kt` 中的资源类型映射需与实际扩展名一致。更换音轨时同时调整时间表、字幕和时长
- 预览可用 `scene=post`、`scene=hands`、`scene=open`、`scene=beyond`、`scene=reply` 检查插叙，也可以在放映中定位到第 8、42、62、145、155 秒。项目数据刷新后再检查数字和长标题的排布

### 详情阅读与交互

`story/reading.ts` 管理一个原生对话框与阅读历史。手机竖屏上封面和正文纵向滚动，横屏与宽屏将封面留在左侧、正文放在右侧。返回上一层保留已选月份、目录筛选、焦点和滚动位置。`story/plate.ts` 根据章节和数值在 Canvas 上绘制插图。

- `story/project.ts` 负责提交热力图、版本时间线、贡献者检索、作品排行与星标档案
- `story/archive.ts` 编排个人详情，`story/charts.ts` 管理柱图、日历与时段的选择。`story/ledger.ts` 展示月份、调用、用量、价格与统计完整性。相邻两个月都有对应的完整记录才比较增减。未定价调用不参与已知花费求和
- 模型页按原生返回的最多三个模型展示。切换「按调用」只重排这组模型。份额分母分别为已知 Token 总量和全体调用次数
- `story/script.ts` 根据相机投影排布记忆标签。星点位置随日期次序变化，星点大小与关联数有关。记忆簿的相隔天数使用星图内相连记忆的创建日期。关联是读取当时的状态，无法据此推断建立关联的时间
- `story/observatory.ts` 负责星球、表盘与年轮的选取。`story/vignettes.ts` 绘制只有调用、只有创作记录时的图形。海报编辑使用 `story/ending.ts`，名称开关的预览和终幕使用同一份海报数据

### 画面生命周期

整个旅程使用一个 WebGL 2 上下文、一台透视相机和一个滚动容器。屏幕上的二维木刻、标注与三维物件共用同一个位置参数。编辑 `world/path.ts` 时要一起检查俯仰、焦距、近裁面和两侧留白。`story/pace.ts` 根据实际记录压缩空白区的距离，项目篇的坐标保持固定。

`story/flow.ts` 负责可见性、动画帧、交互与尺寸变化。手记打开时停止背景逐帧绘制，窗口变化时重绘，关闭后恢复。开启减少动态效果后只响应输入和尺寸变化。画布最高两倍像素密度，绘制缓冲区限制在约 172 万物理像素。WebView 需要提供 WebGL 2，初始化失败时在页面显示错误。建议优先在 320 × 568 和 390 × 844 下检查，还应检查横屏。

终点收拢成纸张后，`story/ending.ts` 冻结镜头并隐藏所有界面，等待两帧，再将纸张角点投影到视口，交给原生 `PixelCopy`。名称与标题默认隐藏。记忆标题、短句和第一句话不进入海报。

### 近景与数据映射

- `world/surface.ts` 批量生成曲面、旋转体和沿轨迹延伸的管线。连续曲面共享顶点法线，材质交界单独分面。金属与玻璃的反射光都在 `world/metal.ts` 定义
- `world/waterfront.ts` 组合屋面、柱、窗格与纸灯。沿河主楼每排六扇侧窗和四扇正窗，按月度提交数逐格点亮。路灯和摊位灯只用于照明。月门按正式版发布日期沿河放置，每个贡献者有一盏空中灯，市场的四股灯流按四类新增作品数生成
- `world/reflections.ts` 在河城段与记忆树的湖面用同一台相机的镜像矩阵绘制倒影，离屏纹理上限约 21.5 万像素。临水物件用 `reflectInWater` 加入倒影层。纸面、水面与天空不进该层。调整河道时一起检查岸线、桩头和倒影
- `world/current.ts` 的光带和粒子共用一组用量占比。缓存读取只从输入中拆出，已知用量的模型按份额平方根确定行星半径。星环与环影在 `world/planet.ts` 里共用平面
- `world/ranges.ts` 每月一条山脊。五日窗口以当天为中心，权重从前至后为 1、2、3、2、1，窗口边缘只使用报告期内日期并按实际权重归一化。灯的大小取自单日消息数，零消息不点灯。日历详情仍列原始日值。表盘的亮条按小时消息数从同一半径向外延伸
- `world/clockwork.ts` 把调用次数最多的工具放在主轴，其余工具的齿数随相对调用量变化，转速取决于啮合齿数。`world/hourglass.ts` 用内壁截面积积分计算上下两仓的装砂高度，靠滚动位置推进。外壁绘制前根据投影包围盒与色散范围，从当前帧拷贝所需矩形，模拟对后柱、砂面和星空的折射
- `world/grove.ts` 绘制树干、枝叶、花冠和水面，花色按记忆创建月份分组。`world/tree.ts` 读取 `memoryMap`，所有星点按原始索引连线，点击与标注共用相机投影。单条记忆呈现为一株花，少量记录错层分枝，大量记录分布在立体树冠上。原生只传入最多 160 条记忆标题，每条最多 48 个字符，关联对数来自全图
- `world/rings.ts` 的青色刻度对应每日发出的消息量，金线标出同日有消息与正式发布的日期。年轮与纸船在 `world/path.ts` 共享回程坐标，选取日期后沿短弧转到指示位置

`world/preparation.ts` 通过 `requestIdleCallback` 分批生成离屏模型。航线跳转直接准备所需对象，已经生成的对象继续接收位置更新。改变可见时间时，一起更新 `world/world.ts` 里的准备区间和对应模块的可见区间。纸面平整时只用四角绘制，卷入山谷后沿用同一份顶点和纹理坐标，切换为完整地形索引。绘制海报、切换方向和退出页面时尤其要留意纹理尺寸及释放时机。

## 更新项目快照

2026 年快照已于北京时间 2027 年 1 月 1 日 01:30:50 封存。全年统计到 12 月 31 日，次年元旦零点不计入。提交统计取自 GitHub `main` 的 `5311d673a`。分支差异、市场列表日期与各项数字见[封存记录](../../TODO/annual_report_20261105/13_snapshot_2026.md)。

### 核对已封存的数据

项目统计、星标名单和同目录下的 `2026.sha256` 一起保留。清单按文件字节计算，Git 在各平台按 LF 检出。可以从仓库根目录运行以下命令核对。

```bash
(cd annual-report/data && sha256sum -c 2026.sha256)
```

Windows PowerShell 可逐个比对清单中的文件。

```powershell
Get-Content -LiteralPath annual-report/data/2026.sha256 | ForEach-Object {
    $expected, $file = $_ -split '  ', 2
    $sum = Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path annual-report/data $file)
    if ($sum.Hash -ne $expected) { throw "摘要不符 $file" }
    Write-Output "$file OK"
}
```

### 另行采集

项目数据取自 GitHub API 与插件市场的静态接口。采集脚本固定本次请求的主分支提交号，结束时复核分支未变化。星标只包括报告期结束前点星、采集时仍保留的账号。市场下载量是公开列表的累计值。即使指定相同的日期，日后采集的结果也可能不同。

默认输出到 `annual-report/data/`。输出目录存在当年的 `<year>.sha256` 时，脚本拒绝覆盖。复核 2026 年请使用独立目录，以下示例将结果存到临时目录。

```bash
review=$(mktemp -d)
GH_TOKEN=$(gh auth token) npm --prefix annual-report run collect:project -- --year 2026 --snapshot "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --output-dir "$review"
```

使用 PowerShell 时，以下命令通过 GitHub CLI 当前登录账号采集。

```powershell
$previousToken = $env:GH_TOKEN
try {
    $env:GH_TOKEN = gh auth token --hostname github.com
    $snapshot = Get-Date -Format "yyyy-MM-ddTHH:mm:sszzz"
    $review = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
    npm --prefix annual-report run collect:project -- --year 2026 --snapshot $snapshot --output-dir $review
} finally {
    $env:GH_TOKEN = $previousToken
    Remove-Variable previousToken
}
```

产物是 `project-2026.json` 和 `stargazers-2026.json`。脚本会列出窗口内没有关联 GitHub 账号的提交作者。这些提交仍计入总数，未关联的身份不计入贡献者人数。

脚本只对传输层错误重试同一个请求，HTTP 错误、分页不完整或数据校验失败都会直接退出，不写出不完整的文件。

两份文件需要一起更新。浏览器首次使用名单时会核对仓库、账号唯一性、日期范围与顺序、年初星数、逐月累计和总数。星河、留言簿和个人缘分页共用校验后的名单。

## 入口徽章

徽章由脚本绘制。Rough.js 画纸片、胶带和涂鸦，手写字形使用 `src/sketch/glyphPath.ts`。同一张图用三组随机种子各画一遍，App 里低帧率轮换，形成线条微微颤动的手绘动画。

```bash
npm --prefix annual-report run generate:badge -- --year 2026
```

产物是 `ui/features/annualreport/entry/AnnualReportBadgeArt.kt`，不要手改。加上 `-- --preview <html 路径>` 可以同时输出一份预览页面。徽章只在侧边栏打开时播放动画。

## 上线时间与开发测试入口

侧边栏的徽章在 `AnnualReportEdition.UNLOCK_AT` 之前不出现，当前是 2027-01-03 00:00 UTC，此前抽屉头部的版面和没有年度报告时一致。

- 取 UTC 的绝对时刻，各地用户同一时刻解锁，此时最晚进入新年的 UTC-12 也已是 1 月 2 日中午，用户侧统计的是完整的上一年
- 判断只用设备的系统时钟，不联网，所以只拦得住普通用户，改系统时间可以提前看到入口
- 每次抽屉开合重新判断一次，应用常驻着跨过解锁时刻时，下一次打开抽屉入口就会出现
- 判断逻辑是 `AnnualReportEdition.isUnlocked`，使用处是 `DrawerContent.kt` 的 `SidebarInfoCard`

解锁之前用开发测试入口验收：在关于页连续点击顶部的 Operit 图标 10 次，第 10 次有一次长按触感，随后全屏打开报告。

- 相邻两次点击间隔超过 1 秒就从头计数
- 不受解锁时刻限制，所有构建都带，解锁之后依然可用
- 没有提示和水波纹，也不产生点击语义，读屏软件不会把图标读成可点击控件
- 实现在 `entry/AnnualReportDevEntry.kt`，关于页只挂了一个修饰符
- 解锁之前打开的报告里，用户数据的窗口到当前时刻为止，项目数据是随包的快照

## 数据如何进入页面

- 页面通过 `https://appassets.androidplatform.net/annual-report/index.html` 加载，只开放 `assets/annual-report/` 目录
- `/report-data/user.json` 返回 `AnnualReportCollector` 生成的用户数据；Activity 创建时就开始采集，页面读到个人篇时通常已经完成
- `/report-data/market.json` 返回登录用户在插件市场的作品，需要联网，只在用户点开公开作品查询时请求
- 其他任何请求都会被拦截并返回 403，页面没有联网能力
- 原生桥 `OperitAnnualReport` 只有三个方法：关闭、触感反馈、截取海报

开发服务器里，这些路径由 `vite.config.ts` 的中间件和 `fixtures/dev-bridge.ts` 模拟，页面代码只有一条调用路径。

数据契约在三处保持一致：`annual-report/src/data/types.ts`、`data/annualreport/AnnualReportModels.kt` 和契约文档。页面加载数据时会逐字段校验，字段漂移会直接报错并显示在错误页上。

## 题字与入口徽章

航图的「年度总结报告」在 `src/world/lettering.ts` 定义笔画轮廓，`src/world/atlas.ts` 在本地画布上绘制。动态文本使用系统字体。入口徽章仍使用 `src/sketch/glyphs.ts` 和 `glyphPath.ts` 描绘数字及手写字。

## 新增一年

1. 将采集命令中的年份换成目标年份，去掉 `--output-dir` 以写入 `annual-report/data/`。年末核对后在该目录执行 `sha256sum project-<year>.json stargazers-<year>.json > <year>.sha256`，把命令中的 `<year>` 换成实际年份。两份数据与清单一起提交
2. 在 `src/data/load.ts` 的两个加载表里加上新的年份
3. 把 `AnnualReportEdition.YEAR` 改成新的年份，`AnnualReportEdition.UNLOCK_AT` 改成新一年计划的解锁时刻
4. 更新当年开发节点、脚本和配乐时间表，再重新生成入口徽章并确认年份
5. 检查各段文案里与年份相关的描述

## 1 月上线接手清单

2027 年 1 月上线时按这个顺序做，细节见上文对应章节。

1. 使用已封存的 2026 年两份数据和摘要清单，核对发行分支里的内容与清单一致
2. 核对项目统计截止日为 12 月 31 日，星标留存 10,497 颗，连续 365 天。个人篇以设备时区为准
3. 运行 `npm --prefix annual-report run typecheck`，GitHub 的 PR 检查也会运行该步骤；类型检查与生产构建分别执行
4. 在真机上用开发测试入口走一遍，重点看相识天数，日历是否满 365 格，以及版本之路和星空上的数字
5. 发版，让带着最终快照的安装包在 `UNLOCK_AT` 之前到达用户手里。已经装了含入口的旧版而没有更新的用户，到点同样会解锁，看到的是旧版自带的快照
6. 到点之后入口自动出现，不需要再发版或改配置

### 报告期与日期

统计窗口左闭右开。`src/data/dates.ts` 的 `lastDate` 把午夜右端点换算成前一个日历日。完整的 2026 年报告应截止于 12 月 31 日，相识天数不含次年元旦。报告结束之后才安装的设备显示实际安装日期，不显示负天数。

项目篇按上海时区定位正式发布日。个人篇的「同一天」只比较实际落在用户统计窗口内的正式发布与用户消息，发布时间按设备时区换算。项目快照与本机采集时间各自标注。
