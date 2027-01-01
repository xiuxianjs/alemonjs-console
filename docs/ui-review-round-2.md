# Console 第二轮交互复盘

按 [验收规范](ui-detail-review.md) 的分组整理 41 个可重放的业务状态。编号用于本次回归，未与原图做像素比对。数据来自隔离测试实例，平台回执、失败、重试和权限由测试夹具模拟。

## 检查范围

- 主导航的 11 个页面分别检查 1366、1160、961、960、390、320 像素宽度，检查控件边界、可见名称、小目标和文字裁切。
- 聊天输入区增加横屏、模拟软键盘和草稿保留断言。宽度不足时检查更多菜单和键盘退出。账号菜单检查长列表滚动及底部操作可达性。
- 下面的计数以采集时可见的原生对话框或页面为范围，重复出现的组件分别计入。横向溢出按 CSS 像素计算。几何检查用于发现风险，不代表完整的无障碍认证或真机键盘验证。

## 复测

在仓库根目录准备好构建产物后运行以下命令。使用新的临时目录，截图按 SHA-256 保存。移除 CONSOLE_SURFACE_IMAGES 可只记录几何读数。脚本名对应 test 目录下同名的 mjs 文件。

```sh
export CONSOLE_SURFACE_REVIEW="$(mktemp -d)"
export CONSOLE_SURFACE_IMAGES=1
for suite in browser directory-browser plugin-settings-browser contact-book-browser inbox-assets-browser push-task-browser
do
  node "test/$suite.mjs" || exit 1
done
```

|编号|场景|视口|主题|控件数|横向溢出|脚本|
|---|---|---|---|---:|---:|---|
|01|运营概览|1366 × 840|light|29|0|browser|
|02|移动会话列表|390 × 790|light|12|0|browser|
|03|移动会话草稿|390 × 790|light|22|0|browser|
|04|粘贴图片预览|1366 × 840|light|45|0|browser|
|05|收藏表情|1366 × 840|light|52|0|browser|
|06|历史查询|1366 × 840|light|10|0|browser|
|07|历史筛选|1366 × 840|light|7|0|browser|
|08|会话资料和置顶|1366 × 840|light|18|0|browser|
|09|本地资料|1366 × 840|light|6|0|browser|
|10|分组与联系人详情|1366 × 840|light|34|0|contact-book-browser|
|11|新群聊空态|1366 × 840|light|24|0|inbox-assets-browser|
|12|群成员|1366 × 840|light|6|0|browser|
|13|群概览|1366 × 840|light|42|0|browser|
|14|入群审批|1366 × 840|light|2|0|browser|
|15|收件人选择|1366 × 840|light|71|0|push-task-browser|
|16|素材预览|1366 × 840|light|1|0|inbox-assets-browser|
|17|周期设置|1366 × 840|light|9|0|push-task-browser|
|18|回执不明重试确认|1366 × 840|light|2|0|browser|
|19|指令范围筛选|1366 × 840|light|31|0|directory-browser|
|20|应用指令|1366 × 840|light|36|0|directory-browser|
|21|编辑事件响应|1366 × 840|light|12|0|directory-browser|
|22|定时工作流|1366 × 840|light|33|0|directory-browser|
|23|执行台账|1366 × 840|light|3|0|directory-browser|
|24|会话与统计配置|1366 × 840|light|28|0|plugin-settings-browser|
|25|统计分类|1366 × 840|light|20|0|directory-browser|
|26|配置冲突确认|320 × 650|light|2|0|plugin-settings-browser|
|27|管理授权与隐含读取|1280 × 800|light|32|0|plugin-settings-browser|
|28|批量编辑包名|1280 × 800|light|5|0|plugin-settings-browser|
|29|账号与应用明细|1366 × 840|light|1|0|browser|
|30|机器人账号菜单|1366 × 840|light|42|0|browser|
|31|气泡编辑器|1366 × 840|light|31|0|browser|
|32|新增指令|1366 × 840|light|15|0|directory-browser|
|33|Webhook 工作流|1366 × 840|light|32|0|directory-browser|
|34|同步差异|1366 × 840|light|9|0|browser|
|35|同步异常处理|1366 × 840|light|4|0|browser|
|36|消息配置追加|390 × 790|light|25|0|browser|
|37|成员操作|1366 × 840|light|6|0|browser|
|38|异常确认后顶栏|1366 × 840|light|29|0|browser|
|39|定位原消息|1366 × 840|light|43|0|browser|
|40|群清理确认|1366 × 840|light|2|0|browser|
|41|群周报预览|1366 × 840|light|66|0|browser|
