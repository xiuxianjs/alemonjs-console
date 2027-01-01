# Console Web 体验核对

局部测试通过仅覆盖表中列出的操作。每页还需检查桌面、手机、键盘、权限、空状态和错误恢复。

| 页面 | 核对任务 | 进度 |
| --- | --- | --- |
| 好友管理 | 翻页、筛选、批选、核对收件人、定时草稿 | delivery-browser.mjs 已验证 31 人跨页、空匹配、375px 长名称、复制消息。已验证连续两次模拟 HTTP 503 后保留 31 人、双气泡、定时设置及同一请求 ID。已测隔离队列定时入队、回执丢失后去重及取消 |
| 群聊管理 | 手机导航进入、切换后清除选择、群发、频道 | 手机进入与清空选择、32 个群聊入队和撤销。channel-delivery-browser.mjs 覆盖频道及同 ID 分流 |
| 最近会话、申请管理 | 返回定位、处理后刷新、权限不足 | request-recovery-browser.mjs 已测申请加载失败恢复。recent-browser.mjs 覆盖过滤后返回。request-recovery-browser.mjs 覆盖审批未确认、刷新和成功后焦点 |
| 推送记录 | 定时取消、失败重试、进度反馈 | browser.mjs 已验证模拟 503 后手动刷新清除旧错误、单目标放弃取消和批量确认取消。浏览器模拟混合回执验证批量跳过未确认对象、核实后单独重试携带目标索引和风险确认。worker.test.mjs 队列子测试通过，群管卡片断言失败 |
| 自定义指令、事件响应 | 跨页面粘贴、保存冲突、草稿 | single-reply-browser.mjs 覆盖单条复用、双窗口冲突与手动恢复 |
| 应用指令、素材库 | 检索、权限变更、上传失败 | operations-browser.mjs 已覆盖检索、翻页和上传失败恢复。content-access-browser.mjs 覆盖只读与撤权 |
| 自动化工作流 | 节点编辑、试运行、离开保护 | operations-browser.mjs 已验证触发器草稿、模拟恢复、归档翻页及离开确认 |
| 群管中心 | 由另一个会话负责 | 按用户要求跳过 |
| 运营概览、数据分析 | 快捷入口、图表替代信息、时间范围 | overview-browser.mjs 已测仅数据分析、仅申请、仅推送记录三种角色的快捷入口与返回。statistics-browser.mjs 已核对逐日文本、四种周期及键盘滚动 |
| 插件配置 | 恢复默认、冲突恢复、存储管理 | plugin-settings-browser.mjs 已核对默认、无效输入及并发冲突 |

## 已采用的依据

- [W3C 重复输入](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) 指引同一流程复用已提供的信息。通讯录选中对象直接进入编辑器。
- [Carbon 数据表](https://carbondesignsystem.com/components/data-table/usage/) 指引列表批量操作。选择时显示总数及当前页外数量，核对名单中的查找仅影响显示。

共享组件目录位于 frontend/src/components/ui。优先核对侧栏、抽屉、弹窗、搜索、分页、复选框、状态反馈及按钮，再逐项检查其余组件与业务弹窗。

- [W3C 状态消息](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) 指引异步反馈使用可被读屏软件识别的状态区域。推送记录手动刷新和操作结果使用 status，后台轮询不重复播报加载。
- [W3C 错误预防](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html) 的核对与确认方式用于检查取消范围、回执未知时的重复风险。

## 共享控件核对依据

| 控件 | 参考资料与核对项 | 当前证据 |
| --- | --- | --- |
| dialog、sheet | [模态窗口](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) 初始焦点、焦点循环、退出返回 | 申请确认框已测 Tab、Shift+Tab、Escape 及焦点返回，web-audit.mjs 已测导航抽屉焦点循环与选页定位 |
| alert-dialog | [确认框](https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/) 标题和描述关联、安全默认操作 | browser.mjs 已测核实后重试默认聚焦取消、Escape 无请求、焦点回到原按钮 |
| tabs | [选项卡](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) 方向键与面板关联 | keyboard-browser.mjs 已测方向键、Home、End 和面板切换 |
| dropdown-menu | [菜单按钮](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) 展开后焦点和返回 | keyboard-browser.mjs 已测键盘展开、字符定位及 Escape 返回 |
| switch、checkbox | [开关](https://www.w3.org/WAI/ARIA/apg/patterns/switch/)、[复选框](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/) 空格切换、可读名称 | keyboard-browser.mjs 已测名称、Tab 和空格切换 |
| slider、tooltip | [滑块](https://www.w3.org/WAI/ARIA/apg/patterns/slider/)、[提示](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/) 键盘调值、焦点显示及退出 | keyboard-browser.mjs 已测键盘调值、焦点提示和 Escape 关闭 |
| button、collapsible | [按钮](https://www.w3.org/WAI/ARIA/apg/patterns/button/)、[展开控件](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) 激活与展开状态 | 已测发送名单 Enter 展开，共享折叠控件已测 Enter、空格、Tab 与关闭焦点 |

后台隔离复测 node --test test/worker.test.mjs 通过 80 项，含群管卡片。此前群管文本回复断言未再复现，原因待确认。

### 键盘复测

- test/browser.mjs 在核实后重试确认框复现第二次 Tab 失焦。DialogSurface 增加首尾循环后，连续两次 Tab 和两次 Shift+Tab 均命中预期按钮，Escape 返回触发按钮。
- test/keyboard-browser.mjs 在隔离组件中验证 Tabs 与 ToggleGroup 左右环绕、Home、End、唯一 Tab 停靠点、选中状态及面板文本。当前页面使用 ToggleGroup，Tabs 仅在组件样例验证。

### 菜单和原生表单控件

test/keyboard-browser.mjs 在 Chrome 隔离样例中验证菜单向下打开首项、向上打开末项、跳过禁用项、同首字母查找下一项、Escape 返回触发器、Tab 移至开关、空格操作开关和复选框。菜单带 checked 的选项按 [W3C 菜单模式](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/) 暴露选中状态。实际业务页面的控件名称和权限仍需逐页验证。

### 14 页入口检查

npm run build-fe 后执行 node test/web-audit.mjs。管理员隔离账号逐一进入 13 个侧栏页面，再从群聊管理选择测试群进入群管中心。320px、1366px 共 28 个页面状态通过根节点宽度、可见按钮及输入控件名称初筛和脚本异常检查。群管中心发送内容选择框原先缺少名称，补充 aria-label 后通过。此检查不覆盖折叠区、弹窗、读屏实际播报和内部滚动容器。

### 提示和滑块

参考 [W3C Tooltip](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/) 和 [Slider](https://www.w3.org/WAI/ARIA/apg/patterns/slider/)。主题切换按钮的提示同时响应鼠标和焦点。原先移走鼠标后键盘焦点仍在按钮上却丢失提示，现已分开记录悬停与焦点。提示与按钮名称相同，移除重复描述。test/keyboard-browser.mjs 实测移出、Escape、焦点保留及滑块 End、Home、向右调值。滑块仅组件级验证。

群管中心由隔离账号模拟在线管理员，6 个主分区逐个打开并展开可见折叠项，双宽度检查通过。成员 ID 和群设置输入已补名称。二级页及真实适配器权限另查。

### 分页与搜索

参考 [GOV.UK 分页](https://design-system.service.gov.uk/components/pagination/) 和 [W3C 搜索区域](https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/examples/search.html)。翻页到末页时下一页按钮禁用，原先键盘焦点丢失。现在等页面更新后优先定位到列表标题，未指定标题时聚焦可用的翻页按钮。最近会话已绑定标题。页码增加读屏文本。test/keyboard-browser.mjs 已测两页键盘往返、Esc 清空搜索和点击清除返回搜索框。test/delivery-browser.mjs 与 test/web-audit.mjs 在新构建通过。

### 页面搜索与列表组件


按 pages 下 TSX 直接导入清点，chart、data-table、table、kbd、progress、separator、slider、tabs 无直接页面导入。间接依赖另核对。共享表格与图表仍需组件样例测试。

### 表格和趋势图

按 [W3C 排序表格示例](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/) 仅当前排序列带 aria-sort。[复杂图像说明](https://www.w3.org/WAI/tutorials/images/complex/) 用于核对数据替代信息。Chart 有 inspect 时增加可键盘操作的采样轴，越界游标回到最新值。Table 仅溢出时提供可聚焦滚动区。test/keyboard-browser.mjs 在隔离样例验证 320px 方向键横滚、1366px 取消额外停靠点、升降序、隐藏排序列恢复原序、采样时间与格式化数值。当前 DataTable 引入 Table，两者和 Chart 均仅组件测试。

### 插件配置并发编辑

test/plugin-settings-browser.mjs 在两个独立浏览器上下文读取同一配置，第二个窗口保存同步间隔后第一个窗口提交遇到 409。实测取消合并保留本地间隔，确认合并保留本地数据库草稿和间隔，撤销回到服务器新间隔。合并仅更新草稿，仍须再次确认保存。同步账号列表按整个字段处理。

插件配置在 320×650 下验证同步间隔为空、59、86401、60.5 均聚焦字段并阻止确认框，修正为 180 后清除错误并完成保存。提示由 aria-describedby 关联，服务端继续校验整数范围。

### 数据分析恢复

test/browser.mjs 隔离拦截统计账号与私聊查询各一次 503，验证重新获取账号、重试当前查询、保留私聊及用户统计选择、恢复图表标题、清除旧错误。指令翻页用浏览器无障碍树检查第 2 页共 2 页。覆盖搜索无匹配及清除、360px 私聊零活跃状态。实际读屏软件待验证。

### 推送记录复用

test/browser.mjs 在无剪贴板 API 的隔离页面展开定时推送，验证手动复制仅含 type、version、blocks 和原始消息正文。test/delivery-browser.mjs 验证推送草稿复制到自定义指令，取消替换后再次复制仍与原两个气泡一致，确认替换后才改动，发送次数为零。

消息编辑器在当前实例收起再打开、复制原消息后重新打开粘贴区，保留待粘贴文本。test/delivery-browser.mjs 延迟 message-preview，期间新增并应用气泡，释放响应后显示重新校验提示，无替换框，粘贴文本仍可用。仅组件挂载期间保留。

### 聊天室键盘发送

test/browser.mjs 使用隔离群 777，Shift+Enter 产生换行，长按 Enter 期间拦截一次发送并返回 503。输入框发送期间只读且保持焦点，失败后恢复可编辑并保留原文，随后通过模拟客户端验证目标群。未向真实群投递。

### 共享组件补充资料与核对项

| 组件 | 资料 | 检查项 |
| --- | --- | --- |
| alert | [设计依据](https://www.w3.org/WAI/ARIA/apg/patterns/alert/) | 紧急反馈的播报时机 |
| avatar | [设计依据](https://www.w3.org/WAI/tutorials/images/decorative/) | 装饰头像隐藏重复文本 |
| badge | [设计依据](https://design-system.service.gov.uk/components/tag/) | 状态标签与动作区分 |
| button-group | [设计依据](https://www.w3.org/WAI/tutorials/forms/grouping/) | 相关控件分组名称 |
| card | [设计依据](https://designsystem.digital.gov/components/card/) | 标题层级及操作入口 |
| empty | [设计依据](https://designsystem.digital.gov/components/alert/) | 无结果说明与恢复动作 |
| field | [设计依据](https://www.w3.org/WAI/tutorials/forms/labels/) | 标签和控件关联 |
| input | [设计依据](https://design-system.service.gov.uk/components/text-input/) | 输入提示与错误 |
| item | [设计依据](https://design-system.service.gov.uk/components/summary-list/) | 键值对应与操作 |
| kbd | [设计依据](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/kbd) | 快捷键标识 |
| select | [设计依据](https://design-system.service.gov.uk/components/select/) | 默认选项及选择范围 |
| progress | [设计依据](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/progress) | 进度值和名称 |
| separator | [设计依据](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/hr) | 内容分隔语义 |
| sidebar | [设计依据](https://www.w3.org/WAI/tutorials/menus/structure/) | 导航区域名称与层次 |
| skeleton | [设计依据](https://carbondesignsystem.com/patterns/loading-pattern/) | 占位内容尺寸与加载反馈 |
| spinner | [设计依据](https://carbondesignsystem.com/components/loading/usage/) | 加载中状态文本 |
| textarea | [设计依据](https://design-system.service.gov.uk/components/textarea/) | 多行输入提示和长度 |
| toast | [设计依据](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html) | 用户操作期间暂停消失计时 |
| toggle | [设计依据](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) | 组合按钮键盘导航 |
| collapsible | [设计依据](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) | 折叠状态及键盘激活 |
| button | [设计依据](https://www.w3.org/WAI/ARIA/apg/patterns/button/) | 键盘激活及可访问名称 |

test/keyboard-browser.mjs 模拟通知关闭按钮获得焦点后鼠标移入再移出，推进 4500 毫秒通知保持，Shift+Tab 离开后再推进 4500 毫秒通知消失。测试使用浏览器虚拟时钟。上表记录对照依据，各页面仍需结合使用情境核验。

### 素材库

test/operations-browser.mjs 验证预览失败重试、图片翻页、无匹配状态、模拟上传 503 保留原查询、同名文件重选成功后定位到素材 ID、重置恢复全部 3 项。上传响应由测试拦截，未写入实际素材库。

### 工作流运行检查

test/operations-browser.mjs 拦截全部归档请求返回 503，核对任务名称保留，点击重新读取后仍在跨工作流归档范围并清除错误，延迟返回的实时记录未覆盖模拟页面。运行检查仅记忆查询参数，编辑或切换任务清除旧重试入口。已测 320px 执行日期、触发器草稿、离开取消、保存锁、图文编辑。

工作流补测已通过。test/operations-browser.mjs 模拟全部归档按运行失败筛选，第二页 503 时保留第一页，重试请求保持 all=true、page=2、status=failed 且无 flowId。模拟运行失败后修改 JSON 清除旧错误，第二次失败后点击重新模拟，请求体与最新样本完全一致，展示恢复步骤。使用浏览器拦截响应。

### 申请管理

test/operations-browser.mjs 隔离模拟对象12拒绝操作返回 503。验证仅提交一次、对应行隐藏审批、状态提示聚焦、切换显示已处理后已同意条目无审批按钮。另覆盖 Escape 放弃决定及刷新保留筛选。网络失败后仍需在平台核对最终结果。

### 应用指令检索

test/operations-browser.mjs 验证 17 条应用路由翻至第二页，切到素材库再返回仍显示 /demo16。以 DEMO 和 /demo0 两个词交叉检索，匹配 1 条，离开后返回保持原查询。无匹配时 Escape 清空并验证焦点和总数。查询仅保存在当前会话组件中，登出清空。

### 指令与事件冲突

test/operations-browser.mjs 注入一次 HTTP 409，验证 320px 新指令弹窗提示完整可见、触发词保留、离页保护有效，手动再保存后可找到原指令。事件响应保存冲突保留气泡顺序及离页保护，重试请求体与首份完全一致。该模拟仅验证客户端草稿保护，未修改隔离实例的服务器版本。

test/single-reply-browser.mjs 两个独立浏览器上下文读取同一版本，分别新增 /窗口甲 和 /窗口乙。乙先保存 200，甲提交 409，验证甲的草稿 JSON 保留触发词和两个气泡，服务端有乙且没有甲。这里测试的是同一指令集合版本冲突。备份仅手动复制，引用已有本地图片时依赖当前服务。

双窗口已有记录复测通过。test/single-reply-browser.mjs 两个上下文分别修改同一指令的别名、同一群成员退出事件的启用和传递设置。先保存 200、过期提交 409，第三个窗口读取服务器值、粘贴冲突备份并明确确认替换，重新请求服务器核验别名和事件完整内容。指令恢复保持原触发词，复用原服务 rules-import 的版本和权限检查。

### 触控命中区域

参考 [WCAG 2.2 目标尺寸](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)。原始测量好友和群选择框 17×17，开关 36×20，群管理勾选标签高度 22px。将列表勾选包裹在 36px 标签中，提高开关与勾选标签最小高度。test/web-audit.mjs 检查 14 页和群管六区 main 下可见启用按钮、非文件输入、选择器及 summary 的自身或关联标签是否达到 24×24，320 和 1366 均通过。test/delivery-browser.mjs 点击标签左上角 3px 处选中，空格取消。尺寸初筛未判断 WCAG 间距例外，未覆盖全部弹窗。

### 业务弹窗实测

test/dialog-audit.mjs 随 single-reply-browser、delivery-browser、operations-browser 在 320×568 和 1366×800 检查新增指令、事件响应、好友定时推送、气泡设计器、工作流图文、群禁言、素材加载失败预览。7 个弹窗各两种尺寸，检查弹窗边界、内部横向溢出、非文件控件和标签尺寸、滚动到指定操作后按钮垂直可见。嵌套对话框按最近的 dialog 分开核对。

### 文件选择和重试

test/operations-browser.mjs 验证事件文件预览 503 后同文件重选恢复，文件选择说明与 32 MiB 限制关联。自定义指令导入框在 320 和 1366 通过尺寸检查，图片上传标签获得焦点，空文件和文本类型在本地提示，控件清空后继续选择。contact-transfer-browser.mjs 已测名单文件重选及损坏文件恢复。

### 名单导入替换

test/contact-transfer-browser.mjs 从联系人 → 群聊进入名单导入导出。隔离导出的群名单预览有效，换空 CSV 和损坏 JSON 分别显示当前文件与错误，并核验旧导入按钮移除。每次重新选择原文件可重新预览，320×568、1366×800 弹窗检查通过，发送记录为零。

### 联系人合并后的路径

依据 [Carbon 行操作与批量操作](https://carbondesignsystem.com/components/data-table/usage/) 和 [W3C 对话框焦点](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)。P1，成员已在好友或群聊详情确认目标后，推送仍要离开联系人、切换到记录页、再次指定机器人和名单。管理器中已勾选的对象也无法带入消息编辑器，存在重复选择和错选风险。

目录资料操作区提供「单独推送」。在好友或群聊列表搜索框旁进入名单推送，复用当前发送账号、搜索、分页和名单快照。管理员也可以先在管理器里逐个勾选，再点击「推送已选」进入核对。超过 100 个对象时要求分批，快照中已失效的对象阻止整次带入。关闭选人界面清空推送勾选并保留搜索。新入口继续使用原有的发送权限、能力限制、定时设置和二次确认。仅可阅读和拥有平台发送权限的账号分别验证入口和实际提交权限。

test/delivery-browser.mjs 在 320px 从好友管理器选中 100 和 104，核验仅对应两位好友勾选且无横向溢出；在桌面从资料打开私信、第二页选择本页唯一好友并返回触发按钮。群聊名单带入搜索词后禁用全量提交，切到 ID 输入并进入群发编辑器。定时、跨页、重试、频率和复制另在同套件沿用共享发送组件核验。所有测试使用隔离账号，未调用实际发送平台。

### 联系人授权边界


### 推送记录返回

test/delivery-browser.mjs 在隔离账号从好友第二页进入推送记录，点击返回好友列表后验证第 2 页共 2 页。群聊输入测试群后进入推送记录并返回，核对群聊分类及搜索值。来源记录仅保存页面编号，读取时复查权限。浏览器返回复用已有历史。

### 联系人名单工具与定时群发

test/delivery-browser.mjs 验证进入名单工具翻至第二页，查看记录返回仍为第二页，群聊筛选返回保留名单工具。复制私信的双气泡到群聊，在隔离服务实际创建 2099 年定时推送，从记录展开核对群 100，确认取消后记录显示已取消，模拟客户端发送计数为 0。此测试覆盖定时任务入队和取消，未向外部平台发送。

### 名单版本冲突

test/delivery-browser.mjs 模拟 createDirectoryPush 的 409 名单变化，断言已明确本次未提交，原群发送编辑器内可直接打开调整范围与排除并重新核对 31 个目标。保留其他网络异常的回执核实提醒。隔离定时推送入队及取消通过。

### 名单变化后的重新核对

test/delivery-browser.mjs 改用隔离存储 sync 给 31 个对象新增第 32 个。旧快照提交由真实 createDirectoryPush 返回 409。打开范围选择器核对 32 个目标，验证重新确认时快照已改变、两个气泡和定时时刻一致。第二次请求由浏览器模拟 503，保留随后单目标实际入队和取消测试，模拟发送为零。

### 队列提交成功但回执中断

补充验证取代上一段的第二次请求拦截方式。test/delivery-browser.mjs 重新确认 32 个目标后先 route.fetch 实际交给隔离服务，收到 200 且 duplicate=false 后给页面模拟 503。再次提交服务端返回 duplicate=true，requestId 及 batchIds 一致，推送记录只有一条 32 目标任务，包含新增的 899，取消后汇总为已取消 32。随后单目标排队与取消继续通过，fixture.sends.length 为 0。

### 频率管理

test/delivery-browser.mjs 模拟读取及保存各一次 503，重读、保留 0.125 秒及每分钟 50 次、重新保存并打开核对。检查负数、越界、精度超限及空值禁用保存，宽度 320 和 1366 检查弹窗。仅修改隔离测试账号。

### 按 ID 发送

原单行输入框会吞掉从表格粘贴的换行并合并相邻编号。改为多行文本框，test/delivery-browser.mjs 检查 101 行禁用提交，混合换行及中英文逗号去重后逐项核对 00123、456、789，保留前导零，关闭核对窗口后无实际发送。

### 聊天室目标辨识

test/channel-delivery-browser.mjs 在隔离服务打开 Discord 文字频道 777，核对确认区所属服务器 19，检查模拟适配器 group、guildId 和 channel。又给同一个 QQ 机器人构造完全相同 ID 的好友、普通群、文字频道、频道私信，逐项验证发送前标签及发送后的 c2c、group、channel、direct 路由。5 次均为本地模拟客户端。

### 独立回归入口

npm run test:web-ux 先执行 build-fe，再串行运行 test/web-ux.mjs 列出的 8 组浏览器用例，任何子进程失败都会让总命令失败。已在隔离测试服务通过。范围覆盖共享键盘、配置、单条配置复制及冲突、批量发送、频道、联系人管理器、名单导入和历史指令响应迁移。群管中心独立开发期间不运行包含其交互的综合套件。本命令仅覆盖上述范围。

### 手机侧栏与跨页导航

统一入口 npm run test:web-ux 的套件列表见 test/web-ux.mjs。web-audit.mjs --skip-moderation 跳过群管页面和其测试夹具，核对 13 个页面状态。320×568 使用 Enter 打开抽屉，当前页获得焦点，Escape 返回导航按钮，逐个点击侧栏入口，核对抽屉关闭、页面标题和根节点横向宽度。首次构建联系人分类定位超时，重新构建后单独运行和完整 9 组均通过，需继续观察分类加载时序。

### 联系人账号加载故障

test/web-audit.mjs --skip-moderation 同时拦截 social 和 contacts 返回 503。首次失败显示读取故障，隐藏未发现机器人空状态。320px 切换群聊分类后恢复接口并点刷新账号，断言机器人选项出现、错误隐藏、群聊仍为当前分类。此次测试不证明历史超时由 503 造成。

### 推送授权变更

test/delivery-browser.mjs 在 31 人定时推送草稿连续两次 503 后模拟 403，核实停用当前编辑器的提交按钮、显示权限核对与草稿备份提示、保留定时时间，复制消息得到相同的两个气泡。关闭后新编辑器可发送。此处使用响应拦截，权限路由另行验证。

test/revocation-browser.mjs 使用隔离框架实际创建成员，粘贴文本后管理员将其角色改为仅 view.friends。原会话发送返回 401，保留草稿、禁用提交、成功复制原文。新浏览器重新登录，等待机器人选项加载后确认好友分类可读、无发送按钮及 ID 输入，模拟发送次数 0。已加入 test:web-ux。

### 推送记录筛选与批量操作

参考 [W3C 错误预防与核对](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html)。搜索仅展示单个目标时，取消剩余推送仍影响整条记录。test/delivery-browser.mjs 隔离队列 32 个目标中筛选 899，确认弹窗提示另有 31 个目标，取消操作后重置筛选焦点归还搜索框，再确认取消全部 32 个。

### 跨批重试

test/delivery-browser.mjs 用 32 个模拟批次分别设两条失败、一条回执不明，其余已确认。搜索 100 后核对隐藏失败 1 个、跳过 1 个，取消时零请求。确认后仅对前两个失败批次调用 retryPush，未接受重复风险。第二批 503 显示已成功提交一批，恢复真实列表后继续取消任务。

### 推送记录失效保护

test/delivery-browser.mjs 在失败目标记录展开时拦截刷新 503，核对过期数据提示、批量重试、取消剩余及单独重试禁用。随后 403 移除旧明细，恢复正常读取后展开并完成取消流程。401 共用权限清理分支，此用例仅模拟 403。

### 确认期间记录失效

test/keyboard-browser.mjs 核对 AbortSignal 撤销后返回 false，随后新确认可正常通过。test/delivery-browser.mjs 在定时推送取消框打开时模拟轮询更新批次 revision，再打开确认框模拟 401。两次旧确认均关闭，取消请求为零。401 移除旧数据，重新读取后重新确认成功。

### 推送记录分页恢复

test/delivery-browser.mjs 用列表响应模拟 11 条变为 2 条，第二页刷新时核实 offset 10 → 0，页面返回有效记录、分页消失、状态提示告知回到第一页。正常翻页将键盘焦点移到推送记录标题，用户主动移开的焦点不抢回。

### 申请读取与过期名单

test/request-recovery-browser.mjs 在 320px 两次模拟 503。首次失败无错误空态，刷新恢复待审按钮，再次失败保留上次记录并隐藏审批操作，刷新成功恢复。切换历史模式验证「暂无申请记录」。5 次请求均为读取。

### 运营概览权限与返回（P1）

依据 [W3C 多种查找方式](https://www.w3.org/WAI/WCAG22/Understanding/multiple-ways.html)，通过侧栏、联系人分类与概览快捷操作导航，在概览为仅有申请管理、统计或其他低频入口权限的成员补齐快捷操作。按权限最多显示五个，联系人共用一个入口。修复快速返回时地址与页面不一致的问题，渲染时同步更新路由监听。隔离成员在 320px、1366px 下分别核对按钮集合、Enter 跳转与浏览器返回。

### 数据分析日期和趋势键盘访问（P2）

参考 [W3C 复杂图形文本说明](https://www.w3.org/WAI/tutorials/images/complex/) 与 [键盘访问](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html)。原先周期选择器没有说明日期分界，长趋势也没有显式键盘焦点。现在选择器关联 UTC 说明，每日趋势使用有名称的滚动区域，保留日期和数值，装饰条对读屏隐藏。切换指标时回到最新日期。

statistics-browser.mjs 在隔离库写入同一用户五条消息，320px 和 1366px 下核对 1、7、30、90 天分别合计 2、3、4、5 条。End 滚到最早日期，切换用户统计后最新一天为 1 人。私聊查询模拟 503，重试后保留 90 天和私聊条件并显示 0 人。

### 最近会话返回与审批焦点（P1）

参考 [W3C 焦点顺序](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html)。当前聊天室在手机上切换会话列表与消息区，桌面上双栏并排。recent-browser.mjs 使用隔离的 24 位联系人，320px 过滤后键盘进入末行、返回当前会话、再次进入，检查会话标题焦点、过滤词和可见范围。1366px 检查进入后的标题焦点和当前行选中状态。刷新会话和行快捷操作命中范围调整至至少 24×24px。

request-recovery-browser.mjs 在 320px 确认同意申请窗口内正反向 Tab 循环、Escape 返回原按钮且零提交。模拟审批 503 后移除未确认的操作，刷新再确认成功后优先定位相邻申请，末项处理后桌面回到可见标题，320px 回到刷新列表。所有审批请求在浏览器拦截。

### 只读素材和应用指令（P2）

素材库空状态只对有上传权限的用户提供上传提示。content-access-browser.mjs 创建隔离只读成员，在 320px 素材库、1366px 应用指令页核验不可上传或配置权限。应用指令使用模拟目录，账号与角色更新使用隔离实例真实接口。撤权后触发窗口重新聚焦，两页均清除原内容并显示会话结束提示。

### 导航抽屉与页面标题（P1）

依据 [W3C 模态对话框键盘交互](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)，取消时回到导航按钮，选页时将焦点交给目标标题。原先选择页面后焦点回到菜单按钮，键盘用户需再次越过导航。打开抽屉后立即切换宽度还可能错过媒体查询变化，导致桌面一直被遮挡。注册监听时立即核对宽度，转到桌面后聚焦当前导航项。

构建后运行 node test/web-audit.mjs --skip-moderation。320×568 验证打开时当前页聚焦、首尾 Tab 和 Shift+Tab、Escape 返回、所有可见侧栏按钮选页后的 H1 焦点。Chrome Accessibility.getFullAXTree 验证模态期间 dialog 可访问且 main 隐藏，退出后 main 恢复。320px 打开时切到 1366px 验证抽屉退出和桌面当前项焦点。13 个页面状态通过两种宽度抽查。无障碍树检查未覆盖实际读屏软件的语音播报。

### 推送名单搜索与批选（P1）

参考 [Carbon 列表批量操作](https://carbondesignsystem.com/components/data-table/usage/) 和 [W3C 复选框键盘操作](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/)。搜索后点击清空可能把结果外的排除项也取消，导致原先排除的对象重新进入推送范围。分组成员、标签成员和排除对象共用选择器。现在显示匹配数、已显示数、结果外已选数，支持仅看已选、取消选中当前结果及单独清空全部已选。读取通讯录失败后可在当前窗口重试。

delivery-browser.mjs 在 320px 拦截名单读取返回 503，重试后从 32 个群聊分别选中 100 和 101，取消 101 时保留 100，空格开启仅看已选并核对 ID，零匹配时明确清空全部。核对人数依次为 32、31、30、31、32。隔离实例继续核对原定时设置及重复提交回执。名单工具回归按可访问按钮名定位。

### 共享组件补测

keyboard-browser.mjs 用表格「显示列」核对 Enter 和空格展开与收起、Tab 进入内容、收起后焦点保留。隔离组件样例核对必填输入框失焦后关联说明与错误、更正后去除错误、加载状态文字只出现一次、头像文字隐藏、进度条名称和上限。统计周期测试改为等待日期行数等于预期天数，防止切换到今天时误读上次七天的第一行。

### 消息与单条配置粘贴（P2）

依据 [W3C 输入错误识别](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html) 和 [W3C 焦点顺序](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html)。消息粘贴区展开后可直接输入，收起或成功填入会返回原按钮。修改文本时清除过期的解析错误。单条配置输入框关联用途提示和当前错误，取消粘贴后可用 Enter 再次打开。每个编辑器使用独立提示编号。

delivery-browser.mjs 检查键盘打开、畸形 JSON、错误关联、修正清除、取消覆盖后保留两气泡和触发词、收起返回和再次校验。single-reply-browser.mjs 检查错误状态、取消返回、键盘重开、多条误粘、指令和事件草稿冲突。模拟剪贴板与隔离数据，未使用个人剪贴板内容。

### 全局页头移除

各路由直接展示业务内容。主区域使用页面名称标注，手机选页后焦点进入 main。全局搜索及快捷键、页头标题和统一刷新按钮已删除，保留业务列表筛选与局部刷新。主题切换位于桌面侧栏底部，窄屏打开导航后位于左下角。test/web-audit.mjs --skip-moderation 检查 320 和 1366 宽度下入口、焦点、主题位置与刷新后偏好，以及 Ctrl+K 不再打开页面搜索。

### 删除全局页头后的联系人流程复核（P1）

- 申请页沿用了名单工具的隐藏样式，失败后提示刷新却没有可操作的刷新按钮。申请区现在单独控制显示，320px 下用 request-recovery-browser.mjs 验证两次读取故障及一次确认超时，最后一条处理完后焦点落到可见的「刷新列表」。新朋友按钮指定名称，避免装饰箭头进入读屏名称。
- 只有直接推送权限的成员没有名单工具入口，原先仍隐藏按 ID 发送。现在没有名单读取权限时直接显示其获授权的操作，revocation-browser.mjs 核验发起、撤权后返回 401、保留草稿和再次登录后的只读状态。
- delivery-browser.mjs 验证返回群聊列表恢复搜索词，清空后允许全量推送。未选对象时等待「选择本页」可见并检查无批量提交按钮，选择后核对可提交人数。recent-browser.mjs 按当前搜索框名称「搜索会话」核验手机和桌面键盘返回。

### 联系人和聊天室弹窗复查

按 [W3C 模态对话框交互](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)、[WCAG 焦点可见](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) 和 [WCAG 最小目标尺寸](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) 复查。

| 优先级 | 实际障碍 | 改动及复测 |
| --- | --- | --- |
| P0 | 名单导入导出位于会被收起的菜单里。浏览器测得 open 为 true，宽度为 0 | 菜单内的共享弹窗在独立节点挂载，保留原组件上下文。contact-transfer-browser.mjs 检查弹窗无隐藏祖先并完成导出、预检和错误文件恢复。 |
| P1 | 联系人浮层继承了工具栏的浅色字，导致菜单白底白字。320px 管理器按钮挤压标题，未选对象时目标分组和移动操作占用多余空间 | 使用主题变量和共享控件，名单工具独立成行，有选择时才显示批量移动。contact-book-browser.mjs 核验分组名称、选择、移动及关闭。 |
| P1 | 聊天浮层背景透明、搜索和设置控件由单独样式压缩，消息筛选器在窄屏不能同时看到全部选项 | 会话资料、消息记录与管理器统一使用 PanelHeader 和主题面板。移动端历史分类分两行，资料抽屉按视口计算高度，搜索和日期控件使用共享 Input。 |

panel-browser.mjs 使用隔离通讯录和聊天记录，在 320×660 和 1366×800 下分别用明暗主题检查 3 个面板共 12 个组合。核验主题、背景、遮罩、共享标题、横向溢出、可用控件及其标签点击区和 Escape 关闭。覆盖当前测试数据的空历史记录、用户会话资料、好友管理器。未使用真实平台账号和消息。
