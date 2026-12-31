# Console Web 体验核对

局部测试通过仅覆盖表中列出的操作。每页还需检查桌面、手机、键盘、权限、空状态和错误恢复。

| 页面 | 核对任务 | 进度 |
| --- | --- | --- |
| 好友管理 | 翻页、筛选、批选、核对收件人、定时草稿 | delivery-browser.mjs 已验证 31 人跨页、空匹配、375px 长名称、复制消息。已验证连续两次模拟 HTTP 503 后保留 31 人、双气泡、定时设置及同一请求 ID。待测真实队列回执 |
| 群聊管理 | 手机导航进入、切换后清除选择、群发、频道 | 已验证手机进入与清空选择，待测频道 |
| 最近会话、申请管理 | 返回定位、处理后刷新、权限不足 | 待查 |
| 推送记录 | 定时取消、失败重试、进度反馈 | browser.mjs 已验证模拟 503 后手动刷新清除旧错误、单目标放弃取消和批量确认取消。浏览器模拟混合回执验证批量跳过未确认对象、核实后单独重试携带目标索引和风险确认。worker.test.mjs 队列子测试通过，群管卡片断言失败 |
| 自定义指令、事件响应 | 跨页面粘贴、保存冲突、草稿 | 已验证消息粘贴，待查冲突 |
| 应用指令、素材库 | 检索、权限变更、上传失败 | 待查 |
| 自动化工作流 | 节点编辑、试运行、离开保护 | 待查 |
| 群管中心 | 群切换、敏感操作确认、返回 | 待查 |
| 运营概览、数据分析 | 快捷入口、图表替代信息、时间范围 | 待查 |
| 插件配置 | 恢复默认、冲突恢复、授权 | 待复核 |

## 已采用的依据

- [W3C 重复输入](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) 指引同一流程复用已提供的信息。通讯录选中对象直接进入编辑器。
- [Carbon 数据表](https://carbondesignsystem.com/components/data-table/usage/) 指引列表批量操作。选择时显示总数及当前页外数量，核对名单中的查找仅影响显示。

共享组件目录位于 frontend/src/components/ui。优先核对侧栏、抽屉、弹窗、搜索、分页、复选框、状态反馈及按钮，再逐项检查其余组件与业务弹窗。

- [W3C 状态消息](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) 指引异步反馈使用可被读屏软件识别的状态区域。推送记录手动刷新和操作结果使用 status，后台轮询不重复播报加载。
- [W3C 错误预防](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html) 的核对与确认方式用于检查取消范围、回执未知时的重复风险。

## 共享控件核对依据

| 控件 | 参考资料与核对项 | 当前证据 |
| --- | --- | --- |
| dialog、sheet | [模态窗口](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) 初始焦点、焦点循环、退出返回 | DialogSurface 使用 showModal，待测 Tab 循环 |
| alert-dialog | [确认框](https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/) 标题和描述关联、安全默认操作 | browser.mjs 已测核实后重试默认聚焦取消、Escape 无请求、焦点回到原按钮 |
| tabs | [选项卡](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) 方向键与面板关联 | 源码有方向键和 aria-controls，待测 |
| dropdown-menu | [菜单按钮](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) 展开后焦点和返回 | 源码有返回焦点逻辑，待测 |
| switch、checkbox | [开关](https://www.w3.org/WAI/ARIA/apg/patterns/switch/)、[复选框](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/) 空格切换、可读名称 | 待测 |
| slider、tooltip | [滑块](https://www.w3.org/WAI/ARIA/apg/patterns/slider/)、[提示](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/) 键盘调值、焦点显示及退出 | 待测 |
| button、collapsible | [按钮](https://www.w3.org/WAI/ARIA/apg/patterns/button/)、[展开控件](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) 激活与展开状态 | 已测发送名单 Enter 展开，待查共享折叠控件 |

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

[W3C 组合框](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) 指引输入焦点与候选项导航。test/web-audit.mjs 在 320 和 1366 像素宽度验证 Ctrl+K 初始焦点、无结果清除活动项、End 滚动到插件配置、Escape 退出、重新查找好友管理按 Enter 跳转。空结果合并为一个状态播报，避免同时报告零项和无匹配。

按 pages 下 TSX 直接导入清点，chart、data-table、table、kbd、progress、separator、slider、tabs 无直接页面导入。间接依赖另核对。共享表格与图表仍需组件样例测试。

### 表格和趋势图

按 [W3C 排序表格示例](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/) 仅当前排序列带 aria-sort。[复杂图像说明](https://www.w3.org/WAI/tutorials/images/complex/) 用于核对数据替代信息。Chart 有 inspect 时增加可键盘操作的采样轴，越界游标回到最新值。Table 仅溢出时提供可聚焦滚动区。test/keyboard-browser.mjs 在隔离样例验证 320px 方向键横滚、1366px 取消额外停靠点、升降序、隐藏排序列恢复原序、采样时间与格式化数值。当前 DataTable 引入 Table，两者和 Chart 均仅组件测试。

### 插件配置并发编辑

test/plugin-settings-browser.mjs 在两个独立浏览器上下文读取同一配置，第二个窗口保存同步间隔后第一个窗口提交遇到 409。实测取消合并保留本地间隔，确认合并保留本地数据库草稿和间隔，撤销回到服务器新间隔。合并仅更新草稿，仍须再次确认保存。账号列表和授权按整个字段处理。

插件配置在 320×650 下验证同步间隔为空、59、86401、60.5 均聚焦字段并阻止确认框，修正为 180 后清除错误并完成保存。提示由 aria-describedby 关联，服务端继续校验整数范围。
