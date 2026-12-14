# 技术栈与项目架构

TwiGrabber 使用 Tauri 2，应用标识为 `io.github.aug5th117.twigrabber`。源码来源见 [README](../README.md#源码来源)，开发和验收进度见[开发计划](development-plan.md)。

| 部分 | 首版选型与职责 |
| --- | --- |
| 界面 | React、TypeScript、Vite、Ant Design、Zustand。负责显示登录状态、扫描统计、筛选、下载进度和历史。 |
| 桌面层 | Tauri 2、Rust、WebView2。通过 Rust 提供 X 会话及系统代理查询，并通过主窗口权限配置提供目录选择、文件操作、通知和 aria2 子进程。 |
| X 模块 | 集中复用 X 请求和响应解析。统一返回作者、帖子、媒体和可用版本，保留分页状态和扫描停止原因。 |
| 下载模块 | 复用 aria2 执行下载。根据扫描结果和用户选择生成文件任务，计算路径、选择媒体版本并汇报进度。 |
| 转换模块 | Rust 按应用内路径调用与 Windows 安装包一起分发的 FFmpeg sidecar。成功后保存 GIF，失败时保存已下载的原 MP4 并返回原因。 |
| 存储 | SQLite 存作者下载任务和逐文件结果，JSON 存目录与模板等设置，Windows DPAPI 加密 Cookie。扫描结果和筛选预览在本次运行期间保存在内存。 |

## 数据流

```mermaid
flowchart LR
    UI[界面] --> Scan[登录验证与扫描]
    Scan --> Results[媒体清单和年月统计]
    Results --> UI
    UI --> |确认筛选与路径| Task[作者下载任务]
    Task --> Download[aria2]
    Download --> |普通媒体或保留 MP4| Files[本地文件]
    Download --> |转换 GIF| FFmpeg
    FFmpeg --> Files
    Files --> |实际结果| History[SQLite 历史]
    History --> UI
```

## 实现边界

- `src/` 沿用界面、状态、媒体解析与命名模板模块。`src-tauri/` 放网络请求、凭据、本地文件操作、程序调用和持久化。界面获取进度和结果，系统操作通过明确的命令执行。
- `src-tauri/src/x/` 验证并持有 Cookie。用户主动导入后，凭据通过当前 Windows 用户的 DPAPI 加密，存为当前便携目录内的 `data/x-session.dpapi`。应用仅恢复当前目录的会话，读取本目录的设置前会清除旧版 `app-state.json` 内的明文 Cookie 字段。
- X 网页接口沿用上游公开源码里的共享网页客户端授权值。账号会话由用户导入的 Cookie 验证，请求中的授权和 Cookie 头均标记为敏感。
- 界面提交时清空 Cookie 输入，只接收账号和状态。Rust 只对固定的 X HTTPS 接口附带凭据，并禁止重定向。作者查询核对受保护作者的查看权限，四种扫描来源复用同一会话。请求日志仅保留请求编号、方法、耗时、状态等信息。
- 登录优先使用 X 的账号验证接口。接口不可用或响应格式不兼容时，使用同一代理模式核对 X 首页中与当前会话绑定的账号资料。明确的凭据失效、限流和网络错误会直接反馈给界面。
- 首页的四个来源共用分页、停止和媒体去重逻辑。作者扫描按指定作者及原帖附件筛选，Media 和 Posts 分别在连续 3 页或 10 页无新媒体时停止。Bookmarks 和 Likes 保留列表中原帖的作者信息，连续 10 页无新帖子或媒体时提示覆盖限制。Rust 将 Likes 请求绑定到已验证的账号 ID。Bookmarks 和 Likes 只在点击扫描后读取，结果留在本次运行的内存中。登录失效、限流和网络错误会保留已读结果并显示原因。覆盖日期依据原帖发布时间计算。
- 扫描结束后，`src/twitter/media-filter.ts` 按发帖年月整理可下载媒体，日期未知的媒体单独归组。类型计数基于所选年月，预览和下载队列共用按年月及类型筛出的同一批媒体。原帖附件顺序用于文件命名，下载队列复用 aria2 入队。
- 设置页和首页预览与文件任务共用命名规则。文件夹模板生成一级子目录。图片优先使用原图，普通视频优先使用码率最高的直链 MP4，下载不改动媒体字节。版本明确不可用时按顺序尝试下一可用地址。
- aria2 将文件下载为同目录的临时文件。Rust 检查模板目录位于所选根目录下，下载完成后发布新文件。出现重名时保留已有文件，并为新文件添加序号。历史详情据此显示实际文件名、大小及状态。
- aria2 和 FFmpeg 通过 Tauri `bundle.externalBin` 随应用打包。开发和发布构建分别校验固定的 Windows x64 发行版及许可，运行时按应用内路径定位可执行文件。
- 下载任务在入队时记录动图的目标格式。Rust 串行转换动图，先在下载目录写入临时 GIF，发布成功后清理源 MP4。转换失败时按 MP4 的模板名称发布源文件。历史详情使用最终文件名、大小及回退提示。
- 一条历史对应一次下载操作。任务和文件结果分别记录，历史汇总成功落盘的文件数量与大小，并显示失败或回退情况。
- Rust 将下载历史保存在 TwiGrabber 目录的 `data/download-history.sqlite3`。开发版以项目根目录为准，打包版以可执行文件所在目录为准。首次在新目录打开历史时创建空数据库。SQLite 随程序编译。
- Rust 统一定位便携目录。Tauri 的 `AppData` 路径在启动时重定向到当前目录内的 `data`，前端文件权限只覆盖其中的 `settings.json` 和 `app-state.json`。登录凭据和 SQLite 历史由 Rust 存储在同一目录。历史中的相对路径解析到当前 `downloads`，恢复与定位文件均检查目录边界。旧记录指向其他目录时只保留任务信息。
- Tauri 将 WebView2 用户数据、便携版磁盘缓存及进程临时文件分别置于 `data/runtime-cache/webview`、`disk` 和 `tmp`。程序以目录锁协调同一目录的实例，正常退出清理缓存，启动时清理异常退出残留。渲染使用 Windows 已安装的 WebView2 Runtime。
- aria2 使用独立的本机端口和当前便携下载目录，启动时禁用用户配置和 `.netrc`。FFmpeg 只读取待转换的媒体文件，启动时过滤 `FFREPORT`，避免继承其他程序配置的外部日志路径。
- Bookmarks 和 Likes 的每次批量提交按原帖发布时间从早到晚进入一个下载任务，日期未知的文件排在最后。命名模板读取各原帖的作者和时间。手动重试时合集来源按来源分组，作者下载按作者分组。逐文件结果与自动切换备用地址共用原记录。
- Rust 保存文件前先记录待发布路径，随后用落盘路径、扩展名和大小确认结果。重开数据库时会检查上次待发布的文件，恢复已落盘的结果，并将尚未完成的项目标为中断。跳过、失败和取消均保留状态与原因。
- 历史记录只包含作者与媒体标识、日期、目录及保存结果。详情保留 X 来源类型和实际文件扩展名，动图回退时实际格式为 MP4。Tauri 内部命令可分页读取作者任务和逐文件结果。
- 「下载历史」从 SQLite 分页读取任务汇总，打开详情时再读取逐文件结果。任务以开始时间倒序显示。所有来源的日期范围都取成功保存且发帖日期已知的项目，日期未知的项目单列计数。SQLite 在事务内升级旧库，缺少原帖日期的历史可正常读取。类型计数取实际保存的格式，回退得到的 MP4 计入视频，逐文件详情仍标明它来自 X 动图及回退原因。
- 删除所选历史时，Rust 在同一个 SQLite 事务内删除任务和逐文件结果。选中项若包含仍在下载或发布的任务，SQLite 会回滚整批删除。该操作仅访问数据库。

## 参考资料

- [Tauri Windows 构建环境](https://v2.tauri.app/start/prerequisites/)
- [Tauri 1 到 2 迁移指南](https://v2.tauri.app/start/migrate/from-tauri-1/)
- [Tauri 外部程序打包指南](https://v2.tauri.app/develop/sidecar/)
- [FFmpeg 许可与分发说明](https://ffmpeg.org/legal.html)
- [Tauri 权限配置](https://v2.tauri.app/security/capabilities/)
- [Windows DPAPI](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata)
- [SQLite 单机存储](https://www.sqlite.org/whentouse.html)
- [Bookmarks 和 Likes 的 X 网页请求参数](https://github.com/fa0311/twitter-openapi/blob/8933d0df012a2b73e5eb315e01923d8611f5d6e0/src/config/placeholder.json)
- [X 历史时间线的响应结构参考](https://github.com/raphaelsalaja/pond/blob/main/apps/desktop/src/main/core/refresh/harvest/twitter/api.ts)
