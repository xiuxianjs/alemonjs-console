# 主动消息推送

点击「新增气泡」打开设计器，编辑完成后点「应用气泡」回到草稿。点击气泡正文或该行的「编辑气泡」可再次修改。单条气泡也支持复制、收藏和移除。从第二条开始可拖动或使用上下移动按钮调整发送顺序。移除最后一条会清空正文，保留收件人和发送设置。

「消息推送」按运营任务管理草稿、计划和已结束的发送。左栏支持按名称、消息正文或账号搜索。新建任务时，点选一个联系人或群，或通过「多选」跨页勾选、按标签筛选或选择全量名单。在气泡工具栏选择模板、复用历史正文或粘贴配置。任务详情的「复用正文新建任务」会清空收件人、发送时间和重试设置。

点击「保存草稿」把当前内容、目标和发送计划保存到 Console 的 SQL 存储。管理员使用该实例的管理员草稿，受限账号按面板会话隔离。每个范围最多保存 100 份、合计 8 MB。保存采用版本校验，已打开的旧页面无法覆盖新版本。发送后从草稿列表移除。

输入区时钟可设置首次发送时间、重复周期与发送前失败重试次数。首次时间按浏览器本地时间解释，每天和每周分别相隔 24 和 168 小时，包含首次共 2 至 52 次。提交后固定名单并预先入队，最长 1000 个批次，写入前按 64 MB 估算限制。网页关闭不影响队列，机器人进程必须运行才能投递，重启后继续处理到期任务。

在任务详情切换各期回执。停止周期计划会取消所有尚在等待的投递，已发送和正在发送的消息保持原状态。仅重试失败目标，回执不明时先核验平台结果再决定是否单独重试。

好友和普通群分别显示关系状态、主动消息权限和最近一次推送结果。QQ 只有明确的权限事件或群权限查询结果才会标为允许或禁止。推送成功不改变权限标记，允许也不保证当前额度充足。

全选预览会合并平台、人工名单和事件发现的目标，排除已删除好友、已退群和禁止主动消息的对象。仅历史记录和已从平台完整列表消失且没有人工保留的对象不自动加入。未知权限仍可尝试。手填 ID、预约和重试也会在实际发送前复核，权限变化时停止后续气泡。

[30 个适配器的推送格式与能力查询 API](push-formats.md)

在「好友管理」或「群聊管理」选择机器人，勾选目标或输入多个逗号分隔的 ID。选择好友、群或可写频道后编辑文字、图片、图文和按钮。可立即发送，也可以按浏览器本地时间预约。推送记录显示每个目标的状态、已确认气泡数、尝试次数和最近的状态变化。适配器的内容支持和平台权限会影响实际展示。

其他插件需要 `pushers` 授权，管理名单、频率等操作还需 `moderators`。请求排队和读取期间撤销相应权限会阻止返回结果。撤权不会撤回已经提交到平台的消息。恢复授权后先按原 requestId 查询记录，避免重复创建。批量重试会跳过回执不明的目标，需核实后指定单个 index 并显式传入 acceptDuplicateRisk。

## 名单导入导出

「好友管理」和「群聊管理」均提供「名单导入导出」。先选择机器人和目录，再分别导出好友与群聊两个文件，可选 JSON、Excel（.xlsx）或 CSV。每个文件上限 16 MiB，包含平台同步和人工维护的名单，不含仅通过事件或历史会话发现的目标，搜索条件和分页不影响范围。文件含账号和联系人信息，请妥善保管。文件不包含会话、群成员明细、凭据、推送任务或发送权限。

导入时在目标账号选择相同目录，打开文件核对来源、预计新增、已有、备注冲突和分组关联。跨账号或跨平台时请自行确认 ID 的含义，工具不会转换 OpenID，也不会探测群关系。频道服务器只能迁移至相同平台，不能用于普通群全选推送。遇到不兼容目标时整份拒绝，修正后重新预览。

- 联系人按原始字符串 ID 合并。默认保留目标已有的名称和备注，缺失时补齐。勾选优先使用文件值后，可替换平台字段和旧导入值，仍保留手动设置。空备注与用 ID 代替的名称不会覆盖已有资料。移除人工记录后恢复显示平台记录。
- 分组和标签按类型与名称合并，已有分组保留目标端编号，新增分组使用新编号。关联取并集，空分组也会保留。文件中暂时不在通讯录里的成员 ID 只保留关联，在名单重新出现时恢复匹配。
- 导入会影响后续推送的本地范围。已有任务和未包含在文件里的对象保持不变。导入本身不会发送消息、添加好友或加入群聊。
- 面板需具备对应目录的 view.friends 或 view.groups。导出还需 contacts.export，导入还需 contacts.import 和 push.manageLists。插件调用需 pushers 授权，确认导入还需 moderators 授权。

### 从 Excel 和 CSV 迁移

1. 从源系统导出 .xlsx、.xls 或 .csv。请在源系统中把 ID 设为文本，特别是含前导零、负号或超过 15 位的号码。已经被 Excel 舍入的数字无法恢复。ID 列中遇到公式、可疑科学计数法或精度不可靠的数值时会提示行号。
2. 选择文件后确认工作表和表头行，表头行从 1 开始计数，修改后点「重新读取表头」。CSV 可选 UTF-8 或 GBK / GB18030，分列支持逗号、分号、制表符和竖线。
3. 核对字段映射和首行示例。ID 必填，名称、备注、分组、标签、目标类型都可以忽略。每个字段只能选择一个不同的源列。目标类型可填好友、群聊、普通群、服务器或 user、group、server。普通表格不填时按所选目录处理，QQ 频道服务器须明确标为服务器。
4. 分组与标签默认按中英文逗号、分号、顿号、竖线和换行拆分，可指定自定义分隔符，也可传 JSON 字符串数组。重复 ID 且资料一致时合并关联，资料冲突时会提示行号。点击「预览映射结果」，核对后确认。重新映射会使旧预览失效。
5. 导出表格可改六个业务列的表头。保留 ALemon目录、ALemon平台、ALemon机器人三列与目标类型，以便回读来源、空分组和暂未匹配的关联。修改表头后重新导入时请核对映射。Excel 导出将 ID 写为文本。CSV 使用带 BOM 的 UTF-8，对公式前缀、长数字和前导零加单引号，控制台读取自身导出的 CSV 时自动还原。

原表在浏览器本地解析，只上传映射后的名单。单张表支持 10 万行数据、512 列，Excel 读取范围另限 300 万个单元格。文件和转换出的名单各限 16 MiB，超限时请拆分。导出旧版 .xls 请先导出 .xlsx，再通过电子表格应用另存。

### 跳过错误行与后台导入

- 默认整批校验。打开「跳过错误行」再预览，可只导入校验通过的联系人。名称、备注、分组和标签随整行一起校验。错误行不产生新的成员关联。文件格式、目录或映射错误仍会阻止整批提交。全部联系人都无效时不会创建空导入。
- 预览确认前核对新增、已有、跳过数量。可在预览或「导入记录」导出错误行。部分成功的记录可撤销，撤销只影响已写入的部分。新版本生成的 CSV 和 XLSX 失败明细除行号、原因、ID 外还保留可用的名称、备注、分组、标签和目标类型。使用「自动识别列名」，修正后只导入这份明细即可。重新导入会生成独立记录。旧记录或文件级错误缺失的字段需从原文件补齐。
- 选择「后台执行」提交到 SQL 队列。送入预览的联系人达到 1,000 条时默认开启，可手动切换。文件读取、字段映射和预览仍在提交前完成，成功入队后可关闭页面。控制台提交后预留 5 秒取消时间。插件 API 直接排队。
- 在「后台任务」可查看排队、处理中、已暂停、已完成、已取消或失败。进度只计算送入后台的联系人，按 500 条更新校验进度，解析阶段已排除的错误行另计入跳过数。单个任务最多 10 万名联系人，请求含明细最多 17 MiB，名单数据最多 16 MiB。
- 排队、处理中或已暂停的任务可取消。目录、分组和导入记录在同一 SQL 事务中提交，取消成功不会写入部分名单。若提交已经完成，可从「导入记录」撤销。等待期间目标名单发生变化时，任务会失败，需要重新预览。完成或取消时清除任务中的原始载荷。可重试的失败任务保留映射后名单，点击「清除重试数据」可释放该内容，保留失败记录和明细。
- 使用单个调度实例。服务重启后从已保存的进度恢复被中断的运行任务，已暂停的任务保持暂停。插件提交、查询和取消需要 pushers 与 moderators 权限，任务按插件和目标目录隔离。控制台按目录管理任务，需要对应的查看、导入及名单管理权限。

插件示例沿用下文的 scope、table 和 mapping。先取预览，再由操作者确认是否提交。若直接使用 JSON 名单，跳过 inspectContactTable，传 bundle 和 skipInvalid 即可。

```ts
import {
  inspectContactTable, inspectContactImport, reportContactFailures, createContactImportJob,
  getContactImportJob, listContactImportJobs, cancelContactImportJob, exportContactFailures
} from 'alemonjs-console/client'

const mapped = inspectContactTable(table, { kind: scope.kind, mapping, skipInvalid: true })
if (!mapped.bundle) {
  await reportContactFailures({ ...scope, fileName, issues: mapped.issues })
} else {
  const input = {
    ...scope, bundle: mapped.bundle, skipInvalid: true,
    lines: mapped.lines, rowIssues: mapped.issues
  }
  const result = await inspectContactImport(input)
  if (!result.preview) {
    await reportContactFailures({ ...scope, fileName, issues: result.issues })
  } else {
    const digest = result.preview.digest
    // 为每次确认分配唯一请求编号。网络重试时复用相同编号和参数。
    const submit = (requestId: string) => createContactImportJob({
      ...input, fileName, format: 'csv', digest, requestId, confirm: true
    })
  }
}
const jobs = await listContactImportJobs({ ...scope, offset: 0, limit: 20 })
const progress = (id: string) => getContactImportJob({ ...scope, id })
const cancel = (id: string) => cancelContactImportJob({ ...scope, id, confirm: true })
const failures = (importId: string) => exportContactFailures({ ...scope, id: importId }, 'xlsx')
```

inspectContactTable 的 lines 用于将平台校验错误换算为原始行号，rowIssues 携带表格解析失败的行。二者应随预览和实际提交一起传递。同步 importContactBundle 也支持相同参数。任务返回 id、state、processed、total，完成后有 accepted、skipped 和 importId。state 可取 queued、running、paused、completed、failed、cancelled。任务编号用于查询和取消，导入记录编号 importId 用于导出失败明细和撤销导入。

### 暂停、继续、重试和在线修正

- 「后台任务」中的排队和运行任务可暂停。已校验的进度每 500 条持久化一次。继续后任务重新排队，从最近一次保存的位置继续，并复核之前校验失败的行。已暂停任务不占用执行位置。若事务已经提交，请在导入记录中撤销。
- 「重试任务」只对保留了原始载荷的失败任务开放。按当前目录重新计算新增、合并与跳过数量，核对后确认。重试沿用任务编号，增加 retries 次数，从头校验，保留原来的失败记录。旧版本已清除的载荷无法恢复。如需停止保留失败数据，选择「清除重试数据」，插件调用 cancelContactImportJob。重试前若权限失效或校验仍未通过，请先处理对应问题。
- 对于部分成功的任务，点击「修正失败行」，或从「导入记录 → 查看失败明细」进入。勾选要修正的行，可跨页选择，编辑 ID、名称、备注、分组、标签和目标类型。多个分组或标签可用分号分隔。默认保留已有名称和备注，可切换为优先使用修正值。先校验并核对数量，再确认。文件级失败没有可编辑行，需要重新选择文件。
- 修正操作只写入所选行，并在原记录标记已修正，生成独立的新记录。已经修正的行不能重复提交。撤销产生实际更改的修正记录时，原失败行会重新开放编辑。失败明细中的原始内容保留用于核对。
- 控制台权限与名单导入一致。插件需要同时配置 pushers 和 moderators。任务编号与导入记录编号不同，整批重试使用任务 id，在线修正使用导入记录 importId。

```ts
import {
  pauseContactImportJob, resumeContactImportJob, previewContactJobRetry, retryContactImportJob,
  getContactFailures, previewContactCorrections, importContactCorrections, contactCorrectionDraft
} from 'alemonjs-console/client'

// scope 为 { platform, botId, kind }。按任务状态调用相应操作。
const job = { ...scope, id: jobId }
const pause = () => pauseContactImportJob(job)
const resume = () => resumeContactImportJob(job)

async function prepareRetry() {
  const preview = await previewContactJobRetry(job)
  return {
    preview,
    confirm: () => retryContactImportJob({ ...job, digest: preview.digest, confirm: true })
  }
}

async function prepareCorrection(importId: string, newId: string) {
  const record = { ...scope, id: importId }
  const issues = await getContactFailures(record)
  const index = issues.findIndex((_, i) => contactCorrectionDraft(issues, i) !== undefined)
  if (index < 0) return
  const input = { ...record, changes: [{ index, id: newId, note: '已核对' }], overwrite: false }
  const preview = await previewContactCorrections(input)
  return {
    preview,
    confirm: () => importContactCorrections({ ...input, digest: preview.digest, confirm: true })
  }
}
```

changes 使用 getContactFailures 原始数组的零基 index，不能用原表行号代替。id 必填。name、note、groups、tags、target 省略时沿用原行的映射值。resolvedBy 为完成修正的导入编号。预览摘要绑定原记录、修正内容和目标名单，变更后需重新预览。只在操作者确认后调用示例里的 confirm。

### 模板、记录与撤销

在「名单导入导出」中，选择表格完成字段映射，输入名称后点「保存模板」。下次先选模板再选文件，或打开文件后选择模板。模板按平台、机器人和好友或群聊目录分别保存在 SQL 中。保存的内容包括工作表、表头行、CSV 编码和分隔符、分组与标签分隔符、字段与列名的对应关系。模板不保存源文件或联系人内容。列顺序变化不影响按名称匹配，缺列或重名时需重新核对。选择原模板可更新，改填新名称可另存，删除模板保留历史记录。

「导入记录」按时间倒序显示来源、文件名、模板、条数、状态及操作者来源。JSON、Excel、CSV 导入会生成记录，批量 ID 成功导入按好友和群聊各记一条。默认表格校验发现错误时整批不写入名单，可以在当前界面导出 CSV，也可以在记录里分页查看并导出待处理 CSV 或 XLSX。失败明细包含行号、ID、原因和可用的已映射字段，文件级问题没有行号。JSON 对象的序号从 1 开始。失败记录包含联系人标识，请妥善管理数据库和导出的文件。

撤销适用于升级后生成且有实际变更的成功记录。撤销会恢复本次修改前的人工联系人、分组和标签，删除本次新建的记录，保留其他变更。若相关条目已被再次修改，或新增联系人已用于其他分组标签，系统拒绝整次撤销。可以先核对较新的记录，按相反顺序逐次撤销。已撤销的记录不能重复撤销。平台关系、后台同步快照、已发送消息和已有推送任务不受影响。旧版本没有保存撤销数据，无法追溯撤销。

控制台需要相应目录查看权限、contacts.import 和 push.manageLists。插件使用模板管理、历史与撤销需同时配置 pushers 和 moderators。以下示例用 alemonjs-console/client 导出的函数，scope 指包含 platform、botId 和 kind 的目标目录。表格 API 的 table、mapping 和 options 分别为读取结果、字段对应关系和读取参数。

```ts
import {
  createMappingPreset, applyMappingPreset, listContactTemplates, changeContactTemplate,
  readContactTable, inspectContactTable, inspectContactImport, reportContactFailures,
  importContactBundle, listContactImports, getContactFailures, exportContactFailures,
  undoContactImport
} from 'alemonjs-console/client'

const book = await listContactTemplates(scope)
const preset = createMappingPreset(table, options, mapping, '/')
const saved = await changeContactTemplate({
  ...scope, action: 'save', name: '客户名单', revision: book.revision, preset
})
const template = saved.items.find(x => x.name === '客户名单')!
// 更新传入 id 和最新 revision。删除传 action 为 delete、id、revision 和 confirm 为 true。
const next = await readContactTable(bytes, template.options)
const result = inspectContactTable(next, {
  kind: scope.kind, mapping: applyMappingPreset(next, template), separator: template.separator,
  source: { platform: scope.platform, botId: '外部表格' }
})
const info = { fileName, format: template.options.format, templateName: template.name }
if (!result.bundle) {
  await reportContactFailures({ ...scope, ...info, issues: result.issues })
} else {
  const input = { ...scope, bundle: result.bundle, overwrite: false }
  const check = await inspectContactImport(input)
  if (!check.preview) {
    const issues = check.issues.map(x => ({ ...x, line: result.lines[x.line - 1] ?? 0 }))
    await reportContactFailures({ ...scope, ...info, issues })
  } else {
    const digest = check.preview.digest
    // 展示预览并得到确认后才调用 commit，返回值含 importId
    const commit = () => importContactBundle({ ...input, ...info, digest, confirm: true })
  }
}
const history = await listContactImports({ ...scope, offset: 0, limit: 20 })
const details = (id: string) => getContactFailures({ ...scope, id })
const download = (id: string) => exportContactFailures({ ...scope, id }, 'xlsx')
const undo = (id: string) => undoContactImport({ ...scope, id, confirm: true })
```

本地解析函数不会自动写库。插件可通过 reportContactFailures 保存校验失败明细，或直接用 writeContactFailures(issues, 'csv') 生成字节。成功导入、已确认提交的失败和撤销由服务端记账。导入与撤销分别在同一 SQL 事务中更新人工名单、分组和导入记录。

### 插件表格 API

```ts
import { readFile, writeFile } from 'node:fs/promises'
import {
  exportContactTable, readContactTable, mapContactTable, previewContactImport, importContactBundle
} from 'alemonjs-console/client'

const target = { platform: 'onebot', botId: '42', kind: 'friends' as const }
const bytes = await exportContactTable(target, { format: 'xlsx', headers: { id: '客户号' } })
await writeFile('friends.xlsx', bytes)

const table = await readContactTable(await readFile('contacts.csv'), { format: 'csv', encoding: 'utf-8' })
const bundle = mapContactTable(table, {
  kind: target.kind,
  mapping: { id: '客户号', name: '姓名', note: '说明', groups: '地区', tags: '兴趣', target: null },
  separator: '/'
})
const input = { ...target, bundle, overwrite: false }
const preview = await previewContactImport(input)
// 操作者确认后再调用 commit()
const commit = () => importContactBundle({ ...input, confirm: true, digest: preview.digest })
```

readContactTable 接收 Uint8Array 或 Node Buffer。Excel 可传 sheet 工作表名与 headerRow，CSV 可传 delimiter、encoding 和 headerRow。返回值包含 sheets、headers、rows、mapping，便于自建映射界面。mapContactTable 支持按原始列名或从 0 开始的列号映射，null 表示忽略，省略则用识别结果。已有 ContactBundle 时可直接使用 writeContactTable(bundle, { format: 'csv' })。本地转换无需存储权限，读取实际名单和写入仍按上文授权。

### JSON 格式与插件 API

文件格式为 alemonjs-console.contacts 第 1 版。source 记录 platform 和 botId，kind 为 friends 或 groups。contacts 每行包含 id、name、note，频道服务器保留 server 标志。lists 每项包含 type（group 或 tag）、name 和成员 ID 数组 members。请将 ID 保存为字符串。

```ts
import { exportContactBundle, previewContactImport, importContactBundle } from 'alemonjs-console/client'

const bundle = await exportContactBundle({ platform: 'onebot', botId: '42', kind: 'friends' })
const input = { platform: 'onebot', botId: '43', kind: bundle.kind, bundle, overwrite: false }
const preview = await previewContactImport(input)

// 将预览交给操作者，确认后再调用 commit()
const commit = () => importContactBundle({ ...input, digest: preview.digest, confirm: true })
```

预览结果中的 added、existing、conflicts 分别为新增、已有和名称或备注不同的条数。created 为新建分组与标签总数，links 为新增关联数，dormant 为其中尚未匹配到联系人的数量。digest 绑定目标账号、目录、文件、覆盖策略和已有数据。若预览失效，重新预览并确认。人工记录与分组标签在同一 SQL 事务中提交。

## 批量识别与人工名单

在「好友管理」或「群聊管理」选择机器人，打开「批量识别 ID」。粘贴纯 ID，支持换行、空白、逗号、顿号和分号。每次最多 5000 项，文本最多 20 万字符，单个 ID 最长 256 字符。保留大小写、长数字与前导零。需要 contacts.import、view.friends 和 view.groups，拥有 view.recent 时也会参考最近会话。

识别按当前平台与机器人隔离。优先匹配同步快照和人工名单。仅有最近会话或框架只允许一种目标时，界面标为推测，可统一跳过。重号和无法识别的 ID 默认跳过，可以逐项选择或将未识别项统一归类。框架不支持的目标不可导入。同步快照可能过期，推测结果和人工记录都不能证明仍是好友或群成员。不会试发消息。

确认导入后，记录独立保存到 SQL。同一类别的同一 ID 只保留一条，可再次导入修改备注名。listFriends 和 listGroups 返回合并名单，每个字段按手动设置、采用的文件值、平台值确定来源，人工补充行带 manual 标记。后续平台同步不会清空人工记录。明确录入的 ID 会参与分组、标签和后续全量推送。若某个 ID 已失效，请在「管理人工名单」移除。移除不会修改平台关系、已有推送任务或同步记录。QQ 官方机器人的群全选仅使用人工普通群 OpenID，频道服务器不能用作普通群。

插件读取需 pushers 授权，写入还需 moderators。ids 可用纯文本或字符串数组。previewContactIds 返回去重行 rows、重复数 duplicates 和校验值 digest。每行的 matched 表示识别结果，kind 表示可导入的建议分类，allowed 限定可选类型，source 说明依据。预览过期后重新识别并核对。

```ts
import { previewContactIds, importContactIds, listManualContacts, removeManualContacts,
  type ContactChoice } from 'alemonjs-console/client'

const bot = { platform: 'telegram', botId: '42' }
const batch = { ...bot, ids: ['001', '123456789012345678', '-9876'], recent: true }
const preview = await previewContactIds(batch)
const book = await listManualContacts(bot)

// 仅在用户核对后传入选中的行，每条含 id、kind 和可选 name、note
const save = (choices: ContactChoice[]) =>
  importContactIds({ ...batch, digest: preview.digest, choices, confirm: true })

// 删除前重新读取最新 revision，并确认目标
const remove = (ids: string[]) =>
  removeManualContacts({ ...bot, kind: 'groups', ids, revision: book.revision, confirm: true })
```

## 推送给全部好友或群聊

进入「好友管理」或「群聊管理」，选择机器人，先同步列表或导入 ID，再清空搜索。点击「推送给全部好友」或「推送给全部群聊」，展开核对对象，编辑内容和发送时间，最后核对数量并确认。需要创建推送、全量推送和相应通讯录的查看权限。此操作覆盖该账号合并后的本地名单，跨越所有分页。平台只提供部分数据时，按钮会标注「本地」，其中可能包含人工或历史条目。

每批最多 100 个目标。所有批次在一次 SQL 事务中建立，后台逐个发送。推送记录按批展示，重试、取消也按批操作。提交前若名单变化，需要重新选择。定时任务不会自动包含提交后新增的好友和群。仅返回服务器或频道集合的平台需要明确选择文字频道，不能向每个服务器自动选择频道。QQ 官方机器人不能从频道列表推导普通群 OpenID。

授权的插件可以先调用 previewDirectoryPush 展示名单，再在用户确认后调用 createDirectoryPush。kind 取 friends 或 groups。以下示例仅预览，提交函数需在确认后调用。

```ts
import { previewDirectoryPush, createDirectoryPush } from 'alemonjs-console/client'

const directory = { platform: 'onebot', botId: '42', kind: 'groups' } as const
const { snapshot, count, partial, items } = await previewDirectoryPush(directory)
async function afterConfirmation(requestId: string) {
  return createDirectoryPush({
    ...directory, snapshot, count, requestId, confirm: true,
    blocks: [{ type: 'text', text: '群通知' }]
  })
}
```

收据包含 count、batchIds 和 duplicate。重复提交相同请求编号和内容只返回原批次编号。用每个 batchIds 中的编号调用 getPush 查看对应进度。

## 分组、标签与排除

好友和群聊分别维护名单，每个机器人账号独立保存。分组和标签都允许多选，多个分组取并集，标签默认匹配任意一个，切换为 all 时需包含所有所选标签。有分组和标签时取两者的交集，最后扣除 excludeIds。结果按目标 ID 去重。均不指定时使用合并后的本地通讯录。

「好友管理」和「群聊管理」均可新建、编辑、改名和删除名单。先在列表勾选对象再新建名单可带入当前选择。全量推送在编辑器内选择「调整范围与排除」即可排除指定对象。成员关联保存在独立 SQL 表中，自动同步不重置分组。离开目录的 ID 不参与发送，以后同一 ID 回到目录时恢复匹配。部分同步的目录可能包含历史对象，务必核对最终名单。

面板成员需要对应通讯录查看权限和「管理推送分组和标签」权限才能编辑。定向推送还需创建推送和全量推送权限。插件读写使用 pushers 授权，修改分组或频率还须加入 moderators。配置是账号共享的，推送历史仍按调用方隔离。

```ts
import { listContactLists, changeContactList, previewDirectoryPush,
  createDirectoryPush, getPushRate, setPushRate } from 'alemonjs-console/client'

const account = { platform: 'onebot', botId: '42' }
const scope = { ...account, kind: 'friends' } as const
const book = await listContactLists(scope)
// 新建时不传 id，编辑时传原 id 和完整成员列表。删除传 action 为 delete、id、revision 和 confirm。
const next = await changeContactList({
  ...scope, action: 'save', revision: book.revision, confirm: true,
  type: 'tag', name: '订阅通知', members: ['101', '102', '103']
})
const tag = next.lists.find(x => x.type === 'tag' && x.name === '订阅通知')!
const preview = await previewDirectoryPush({
  ...scope, tagIds: [tag.id], tagMode: 'any', excludeIds: ['102']
})
// 展示 preview.items 和 partial，确认后调用。提交时应带上同一份 filter。
async function sendSelected(requestId: string) {
  return createDirectoryPush({
    ...scope, ...preview.filter, count: preview.count, snapshot: preview.snapshot,
    requestId, confirm: true, blocks: [{ type: 'text', text: '通知' }]
  })
}
```

## 暂停与恢复

在「消息推送」打开控制台创建的任务，点击「暂停推送」或「暂停计划」。操作覆盖同一任务的所有批次和周期。已提交给平台的气泡仍会等待回执，后续气泡暂停。暂停状态保存在 SQL 中，重启后仍需手动继续。暂停需要查看记录和取消推送权限，继续需要查看记录和重试推送权限。

- 继续后按原计划时间处理，已到期的各期会依次进入发送队列。若不希望补发，请在继续前取消不再需要的目标或停止计划。
- 控制台任务遇到机器人离线或连接查询失败时，约每 15 秒检查一次，不消耗失败重试次数。账号长期不再使用时请取消任务。多账号路由冲突仍按发送前失败处理。插件调用和系统通知保留原有重试及备用账号逻辑。
- 单实例使用原数据库重启或热更新后，未暂停的队列自动继续。已确认的气泡不会重发。提交前中断的气泡可以续发。已经进入提交流程但缺少回执的目标、旧版本中断且没有提交标记的目标，均标为「回执不明」，请查看回执并核实后单独重试。

## 账号推送频率

各平台的官方限额、账号与单会话区别、推荐起步值见[消息推送的限额与调度建议](push-rate-limits.md)。参考方案由用户自主选择，仅在点击「填入参数」时带入两个数值，保存后才生效。平台名称只作场景提示。

在「消息推送 → 新建推送」选择账号，打开「推送频率」。面板修改需「管理账号推送频率」权限。intervalMs 为 0 至 3600000 毫秒，perMinute 为 0 至 6000 次，默认均为 0，表示关闭该项额外限制。后台队列仍每秒轮询一次，实际间隔可能更长。两个限制同时满足才继续。调整后已进入等待的气泡到下次执行时重新检查。

```ts
const policy = await getPushRate(account)
await setPushRate({ ...account, revision: policy.revision, confirm: true,
  intervalMs: 2000, perMinute: 20 })
```

同一账号的控制台和插件推送、分批、定时及重试共用最近 60 秒的发送额度。每次向框架提交一个气泡前占用一次额度，平台内部拆分请求不单独计数。限速等待不会扣减自动重试次数。配置和已占用的额度在重启后保留。服务按单实例调度，其他插件直接调用框架发送接口的消息不经过此队列。

## 插件接入

在 alemonjs-console 配置的 pushers 数组中授权调用插件的注册名。调用方身份由 Expose 提供。不同插件即使使用相同的请求编号也不能相互查询或修改。控制台管理会话可以管理全部来源的任务。

```ts
import { createPush, getPush, listPushes, retryPush, cancelPush } from 'alemonjs-console/client'

const bot = { platform: 'telegram', botId: '42' }
const key = { ...bot, requestId: 'notice-20261231-01' }
const task = await createPush({
  ...key,
  confirm: true,
  targets: [{ scope: 'group', id: '-123' }, { scope: 'user', id: '456' }],
  blocks: [
    { type: 'image', image: 'https://example.org/notice.jpg' },
    { type: 'text', text: '通知发往 {{target.id}}' },
    { type: 'buttons', items: [{ label: '详情', kind: 'link', value: 'https://example.org/help' }] }
  ],
  scheduleAt: Date.parse('2030-01-01T09:00:00+08:00'),
  maxRetries: 2
})
const current = await getPush(key)
const page = await listPushes({ ...bot, limit: 15, offset: 0 })
```

- 示例中的机器人、目标、素材和时间需替换为实际值。scheduleAt 是毫秒时间戳，省略或已到期会立即进入队列。单目标即时任务会等待首次执行。每次请求限同一机器人 1 到 100 个目标，按完整目标去重。频道使用 scope 为 channel 的目标并按平台传入 guildId，Zulip 可指定 topic。
- 每个业务请求保存唯一 requestId。重复提交需保持目标顺序、内容、时间和重试配置不变。网络超时先用 getPush 查询。消息支持 newBubble 分段和 {{target.id}}、{{bot.id}}、{{platform}} 变量。含私信的批次不能提及用户。
- failed 表示提交前失败，可用 retryPush({ ...key, revision: current.revision, confirm: true }) 重排失败目标。可加从零开始的 index 单独处理。maxRetries 默认为 0，最多 5，提交前失败按 30、60、120、240、480 秒退避。权限撤销后停止自动重试。
- unconfirmed 表示发送被中断或平台没有完整确认。先查实际会话，确需补发时调用 retryPush，同时传 index 和 acceptDuplicateRisk: true。已确认的气泡会跳过，未确认部分仍可能重复。confirmed 只表示平台确认提交。
- cancelPush({ ...key, revision: current.revision, confirm: true }) 取消剩余等待、失败和回执不明的目标。可加 index。已提交的消息不会撤回。版本冲突后先刷新记录，再决定是否继续。
- SQL 保存队列和进度，默认本地 SQLite。使用单个调度实例，宿主运行时每秒轮询，不依赖浏览器。停机期间到期的任务在启动后补跑。未结束的任务会保留消息内容及素材引用，请确保素材在执行时有效。控制台的推送记录按提交编号合并批次，保留一份消息正文、素材引用和目标回执。推送记录查看权限包含正文读取权限。已清除正文的旧记录显示消息类型。单独重试会沿用原目标的发送进度。旧版编号仍可用 getPushReceipt 查询。
- 仅需即时发送时，框架 useSocial({ Platform, BotId })[0] 提供 prepare、send、sendBlocks。持久化、定时和重试由控制台提供。

### 失败行处理与审计

插件需要同时获得 `pushers` 和 `moderators` 授权。任务、记录、失败行、修正和撤销按调用插件、目标平台、机器人和目录隔离。控制台管理者可按目录统一处理。升级时会在 SQL 表 `ac_contact_imports` 增加 caller 字段并按原操作人回填，外部数据库需要允许新增列。公共名单本身仍由同一机器人下的授权插件共享。

```ts
import {
  getContactFailures, contactIssueCode, contactCorrectionDraft,
  exportContactFailures, writeContactFailures
} from 'alemonjs-console/client'

const record = { ...scope, id: importId }
const issues = await getContactFailures(record)
const rows = issues.map((item, index) => ({
  line: item.line, source: item.source, kind: item.kind,
  code: contactIssueCode(item), draft: contactCorrectionDraft(issues, index)
}))
const pending = await exportContactFailures(record, 'xlsx')
const audit = await exportContactFailures(record, 'xlsx', 'audit')
const csv = await writeContactFailures(issues, 'csv', 'pending')
```

- `getContactFailures` 保留全部行及原索引。已解决、来源不匹配或文件级错误没有修正草稿。传给修正 API 前请填写草稿的 ID，然后预览并确认。撤销修正后原行恢复待处理状态。
- `unsafe_id` 表示 ID 不可靠。草稿和待修正文件中的 ID 留空，需从原始数据获取文本 ID。失真参考值不能直接重提交。`source_mismatch` 需要重新选择原始来源和匹配的目录。旧记录无法证明服务器来源时，请重新上传原文件。`invalid_row` 可按 reason 修改。
- 默认导出 `pending` 仅包含未解决项。`audit` 保留原值、状态与关联修正编号，不能用作导入文件。离线修正后重新上传会生成独立记录，只有在线修正 API 会关联原失败行。
- 每次提交都重新校验。任务的 `retryable` 为真时可重新预览并重试。数据校验失败时清除原任务载荷，通过 `importId` 查询失败记录，`failedRows` 表示失败行数。整批失败后若只提交修正行，其他行仍需重新导入。

## 本地资料和同步差异

同一平台、机器人、目录和字符串 ID 对应一条有效记录。好友与群聊即使 ID 相同，资料和成员关系也独立。默认同步只更新平台快照。自动同步可按策略处理字段差异。部分同步保留本次未返回的对象，完整同步才移除缺失的平台记录。读取名单、搜索、导出和推送按合并后的目录处理。

| 操作 | 名称与备注 | 分组、标签和后续推送 |
| --- | --- | --- |
| 平台自动同步或手动刷新 | 默认只更新未固定的字段 | 不改动本地分组和标签 |
| 编辑平台已有联系人的本地资料 | 可分别固定或恢复，手动清空备注也会保留 | 单独编辑不会让联系人永久留在推送名单。完整同步移除后不再推送，重新出现时恢复设置 |
| 批量录入 ID | 提供的名称和备注作为手动值，未填写字段跟随平台 | 显式保留 ID，即使平台后续移除仍参与推送，需手动移除失效记录 |
| 导入文件或修正失败行 | 默认只补缺，overwrite 允许采用不同的有效文件值，始终保护手动字段 | 同类型同名分组、标签合并成员。新联系人独立保留，已在平台名单的联系人只保存采用的差异 |
| 撤销文件导入 | 回退该次实际写入的本地字段，平台资料使用当前快照 | 检查后续修改，发生冲突时拒绝撤销 |

旧版文件记录缺少逐字段来源，升级后沿用原先固定的两项值。旧版 ID 录入的非 ID 名称视为手动别名，系统生成的「手动导入」不视为备注。可在「同步差异」逐项恢复。导出的文件包含有效值，跨账号迁移后采用的值按文件来源记录。

插件需要同时具有 pushers 和 moderators 授权。面板需要目录查看权、contacts.import 和 push.manageLists。以下接口只读写控制台本地 SQL 数据，不会修改平台好友资料或发送消息。

```ts
import { getContactProfile, updateContactProfile, listContactConflicts } from 'alemonjs-console/client'

const scope = { platform: 'onebot', botId: '42', kind: 'friends' as const }
const query = { ...scope, id: '000123' }
const page = await listContactConflicts({ ...scope, offset: 0, limit: 20 })
const profile = await getContactProfile(query)

// 先展示 profile 与 profile.synced 的差异，由用户确认后执行
const save = () => updateContactProfile({
  ...query, digest: profile.digest, confirm: true,
  note: '重点联系', name: null
})
```

- `profile.fields` 按字段标记 manual 或 import，未固定的键省略。`synced` 是平台原值，`conflicts` 是本地值与当前平台不同的字段。`lists` 返回当前目录的分组和标签及 selected 状态。
- 更新省略的字段保持原样。传 null 解除固定，未同步时名称回到 ID、备注回到空值。空字符串备注表示固定为空。groupIds 和 tagIds 各自独立，传完整的选中编号数组，空数组清除该类关联。其他成员不会被修改。
- 保存会校验平台、本地字段和名单版本，过期时重新读取并核对。字段和关联在同一事务提交。`listContactConflicts` 只列出有对应平台记录且存在差异的联系人，每页最多 100 条。
- 导入预览返回 `protectedFields` 和 `conflictSamples`。后者最多展示 20 个差异字段，每个值截取前 200 字，decision 为 manual（保护手动值）、keep（保留现值）或 file（采用文件）。

## 批量核对与同步记录

在好友管理或群聊管理打开「同步差异」。逐项选择支持跨页保留，也可以用「全部名称」「全部备注」对所有页操作。切换为全部会清除逐项选择。确认前检查字段数量，未选择的字段、分组、标签和已创建的推送任务都不变。

| 选择 | 当前结果 | 下次同步 |
| --- | --- | --- |
| 暂不处理 | 保留待核对项 | 继续比较 |
| 保留本地 | 保留手动或文件字段，记录已核对的两个值 | 相同差异不再提示，平台值变化后重新比较 |
| 恢复平台 | 去掉该字段的本地固定值 | 跟随平台更新 |

插件使用 `alemonjs-console/client`。需要 pushers 和 moderators 权限。查询与提交必须使用同一平台、机器人和目录。单页最多 100 条，逐项提交最多 5000 个 ID。逐项 changes 和全部 all 二选一。多页选择时比较每页的 digest，若不一致，应重新读取并让用户再次确认。

```ts
import {
  listContactConflicts, resolveContactConflicts, listContactSyncRecords,
  getContactSyncDetails, undoContactSync, type FieldDecisions
} from 'alemonjs-console/client'

const scope = { platform: 'onebot', botId: '42', kind: 'groups' as const }
const page = await listContactConflicts({ ...scope, limit: 50 })
// 使用 page.names 和 page.notes 核对全部页的名称和备注差异数量
const applyAll = (all: FieldDecisions) =>
  resolveContactConflicts({ ...scope, all, digest: page.digest, confirm: true })

// 只传入该行 conflicts 里列出的字段。确认后调用其中一种操作。
const applyOne = (id: string) => resolveContactConflicts({
  ...scope, digest: page.digest, confirm: true,
  changes: [{ id, name: 'platform', note: 'keep' }]
})
const history = await listContactSyncRecords({ ...scope, limit: 20 })
const details = (id: string, offset = 0) => getContactSyncDetails({ ...scope, id, offset, limit: 50 })
const undoBatch = (id: string) => undoContactSync({ ...scope, id, confirm: true })
const undoSnapshot = (id: string) => undoContactSync({ ...scope, id, confirm: true, snapshot: true })
```

同步记录从升级后开始积累。自动同步、面板刷新、插件同步和批量核对分别标记为 auto、panel、plugin、resolve。系统按人员或群聊记录新增、移除、修改及前后值，核对详情还包含平台原值和逐字段选择。连续无变化的自动同步或连续失败会合并计数。失败仅记录概括性错误，原名单保持不变。文件导入另见导入记录。

- 新生成的快照变更记录在撤销前校验原始名单内容和顺序。若同步同时增删、改名及重新排序，撤销会恢复原顺序。顺序数据损坏时拒绝写入。纯排序不计为字段变更。旧记录缺少原始顺序时只能按既有明细恢复。
- 插件可查询自动同步和本插件的记录，只能撤销自身操作。面板需要目录查看、contacts.import 和 push.manageLists 权限，撤销平台快照还需要 contacts.sync。
- 批量撤销会恢复操作前的本地字段和核对状态。如果涉及的联系人已被编辑、移除或平台值变化，整批拒绝撤销。已撤销、失败或无变更记录不可再次撤销。
- 平台记录必须显式确认 snapshot。仅回退本地好友或群聊快照，当前快照与记录不一致会拒绝。可能改变后续推送范围，不会操作远端好友或群聊，也不恢复已清理的群成员缓存、发言数据。下次平台同步可再次更新。
- 记录和明细存储在 SQL 表 ac_sync_records、ac_sync_details 中，包含联系人名称、备注等信息，请按本地数据保护要求管理数据库及备份。

## 自动同步策略与异常提醒

在好友或群聊名单打开「自动同步策略」，先选择平台、机器人和目录，再选择要修改的范围。后台通过框架 Hook 同步，无需打开控制台。平台必须支持对应列表，机器人也要在线才能实际拉取。

QQ 官方机器人（`qq-bot`）的普通群与频道分开同步。普通群根据已知群 ID 更新资料，默认每天一次。群管理可手动刷新成员，已缓存的名单在成员变动时按需刷新。失败保留缓存，单群退避从 1 分钟开始，账号连续失败 3 次后也会暂停自动刷新，最长 1 小时。手动刷新可跳过冷却。

在平台目录或机器人目录选择「频道列表同步」。默认自动模式仅在收到频道事件或有成功查询记录后定期同步。没有频道活动时保留历史错误，可手动试查。持续失败会逐步延长间隔，最长 24 小时。单独关闭频道同步不影响普通群资料和成员刷新。

每个字段独立继承。优先级从低到高为全局 `global` → 全局好友或群聊 `kind` → 平台 `platform` → 平台目录 `platformKind` → 机器人 `bot` → 机器人目录 `botKind`。例如平台设置 15 分钟，某机器人只修改群聊的备注策略，该机器人的群聊仍每 15 分钟同步。

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| enabled | true | 暂停该目录的自动拉取。暂停群聊也暂停后台遍历群成员 |
| intervalSeconds | 沿用 syncSeconds，缺省 1800 | 正常间隔 60–86400 秒 |
| name、note | review | 名称和备注分别处理。review 留待核对，keep 保留本地并确认当前差异，platform 解除本地固定并采用平台值 |
| retentionDays | 0 | 0 长期保留，1–3650 天按记录创建时间清理 |
| retries | 3 | 每轮额外重试 0–10 次，用尽后回到正常间隔 |
| retrySeconds | 30 | 首次等待 5–3600 秒，随后翻倍，最长 3600 秒 |
| alertAfter | 3 | 连续失败 1–100 次后提醒，0 关闭 |

自动决策只处理本次收到的对象，分组、标签保持本地值。自动处理可在同步记录里撤销，原策略在后续自动同步时仍然生效。后台启动及之后每小时清理过期同步记录、变更明细和撤销数据。缩短保留期会影响已有历史，清理后无法撤销对应记录，名单本身保留。

自动拉取失败保留上次名单，重试计划和确认状态写入 SQL，重启后继续。默认依次等待 30、60、120 秒。达到阈值时控制台显示异常并记录日志，默认不外发。可另行开启[主动消息提醒](#同步异常主动通知)。确认只消除本轮提醒，重试仍会继续。同步成功后清零，下次连续失败可再次提醒。手动刷新失败只写记录。

### 插件调用

`getContactSyncPolicy` 返回默认值、各层配置和最终生效值。保存时替换指定层，未提供的字段恢复继承，传空对象可重置整层。版本冲突时重新读取并核对差异。

```ts
import {
  getContactSyncPolicy, setContactSyncPolicy, getContactSyncStatus,
  retryContactSync, acknowledgeContactSyncAlert, listContactSyncAlerts
} from 'alemonjs-console/client'

const scope = { platform: 'onebot', botId: '42', kind: 'friends' as const }
const policy = await getContactSyncPolicy(scope)
const previous = policy.overrides.find(item => item.layer === 'botKind')?.values
const save = () => setContactSyncPolicy({
  ...scope, layer: 'botKind', revision: policy.revision, confirm: true,
  values: { ...previous, intervalSeconds: 900, name: 'review', note: 'keep' }
})

const status = await getContactSyncStatus(scope)
const alerts = await listContactSyncAlerts()
if (status.failures && status.lastAttemptAt) {
  const request = { ...scope, lastAttemptAt: status.lastAttemptAt, confirm: true }
  const retry = () => retryContactSync(request)
  const acknowledge = () => acknowledgeContactSyncAlert(request)
  // 将操作绑定到对应按钮，确认后调用。仅在 status.alert 时提供确认按钮。
}
```

重试接口只提交请求，实际结果通过状态接口查询。操作需带最新尝试时间，状态变化后重新读取。控制台要求对应目录查看权限以及 contacts.sync、contacts.import、push.manageLists 权限。跨目录配置和全部异常列表要求同时可查看好友和群聊。

## 同步异常主动通知

从好友或群聊的「同步策略」展开「主动消息提醒」。通知独立保存，仅作用于当前平台、机器人和目录，默认使用该机器人发送，可以为每个提醒对象[指定其他平台的主备发送账号](#跨平台发送与备用账号)。启用前请核对收件人和 ID，当前已有且尚未确认的异常也可能触发推送。默认关闭，不需要保持页面打开。

- 达到生效策略的 `alertAfter` 阈值后，后台每 5 秒检查待发送提醒。暂停同步或将阈值设为 0 后停止异常提醒。手动确认异常会停止本轮重复提醒，后台同步重试继续。
- 每个目录可指定 1–50 个不同目标。使用框架 Hook 校验目标，发送能力受平台和账号状态限制。消息包含平台、机器人 ID、目录、连续失败次数和错误类别，不包含原始平台错误和名单内容。
- `suppressDuplicates` 默认开启。每轮异常按收件人分别去重，成功后不再重复。关闭后按 `intervalSeconds` 持续提醒，默认 1800 秒，可填 60–86400 秒。
- `notifyRecovery` 默认开启。恢复后仅向本轮有成功发送回执且仍在配置中的对象通知一次，已确认异常也可收到恢复消息。平台确认发送不代表对方已读。删除对象或停用外发会清除相应的通知状态。
- 复用推送限频和推送记录。重启后从 SQL 继续处理。明确失败时按顺序切换备用账号，全部失败后按提醒间隔重试。回执不确定时停止自动重发。所有机器人离线时请同时关注控制台告警。
- 控制台在原同步策略权限上额外要求 `push.createPush`。插件需同时配置 `pushers` 和 `moderators`，撤销授权会阻止该插件配置的后续发送。

### 通知 API

读取接口返回 `settings` 和 `capabilities`。保存时完整替换该目录的通知配置，携带读取到的版本号并显式确认。版本冲突后请重新读取。可从 `alemonjs-console/client` 导入 `SyncNotifications`、`NotificationChange`、`AlertTarget` 类型。

```ts
import { getContactSyncNotifications, setContactSyncNotifications } from 'alemonjs-console/client'

const source = { platform: 'onebot', botId: '42', kind: 'friends' as const }
const { settings, capabilities } = await getContactSyncNotifications(source)

// 核对实际收件人后再调用此函数
async function enableNotifications(friendId: string, groupId: string) {
  if (!capabilities.user || !capabilities.group) throw Error('当前平台不支持这两类目标')
  return setContactSyncNotifications({
    ...source, ...settings, enabled: true, confirm: true,
    targets: [{ scope: 'user', id: friendId }, { scope: 'group', id: groupId }],
    intervalSeconds: 900, suppressDuplicates: false, notifyRecovery: true
  })
}
```

QQ 官方机器人的提醒和定时报表均可使用 `{ scope: 'direct', id: '频道私信会话 ID' }`。从 listRecent 的 destination 获取会话 ID。频道私信与同号好友是两个目标，主备账号分别填写各自的 ID。查询 listContactSyncSenders 返回的 capabilities.direct 可判断是否展示。回执不明时不会切换备用账号。

支持文字频道的平台可使用 `{ scope: 'channel', id: '频道 ID' }`，小黑盒需附带 `guildId`。Zulip 可指定 `topic`。停用时重新读取设置，保留其余字段并传入 `enabled: false` 和 `confirm: true`。

### 跨平台发送与备用账号

在「主动消息提醒」中为每个对象选择主发送平台，选择或输入机器人 ID，再填写该平台上的好友、群聊或文字频道 ID。「添加备用账号」可设置最多 5 个备用机器人，按显示顺序尝试。「上移」可调整优先级。切换平台会清空账号和收件人，避免误发。请核对各平台的收件人均可接收这份告警。

例如，监控 ICQQ 机器人的好友同步，用 OneBot 私聊通知管理员，必要时切换到 Telegram 管理群。下例会替换该目录原有提醒对象，需在用户核对后调用。

```ts
import {
  listContactSyncSenders, getContactSyncNotifications,
  setContactSyncNotifications, type AlertTarget
} from 'alemonjs-console/client'

const source = { platform: 'icqq', botId: '10001', kind: 'friends' as const }
const senders = await listContactSyncSenders(source)
const { settings } = await getContactSyncNotifications(source)
const target: AlertTarget = {
  sender: { platform: 'onebot', botId: '20002' },
  scope: 'user', id: '30003',
  backups: [
    { platform: 'telegram', botId: '40004', scope: 'group', id: '-100123456' }
  ]
}

async function saveAfterReview() {
  return setContactSyncNotifications({
    ...source, ...settings, enabled: true, targets: [target], confirm: true
  })
}
```

- `listContactSyncSenders(source)` 按平台返回目标能力 `capabilities` 和框架发现的账号 `bots`，包含 `botId`、`state`。发送时重新检查在线状态。未填 `sender` 的旧配置继续使用被监控的机器人。
- `AlertTarget.backups` 是有序的 `AlertBackup[]`。每条备用配置都必须提供发送账号和目标。一个对象内的账号不能重复。同一平台上的不同账号可为同一个目标互为备用。
- 来源平台、机器人和目录始终写入消息正文。离线、无法唯一定位、消息准备失败或明确未发送时，立即尝试下一账号。限频排队会继续等待。已发送部分内容、回执不确定或任务取消时停止切换，避免重复发送。各次投递可在对应发送账号的推送记录中查看。
- 每轮异常提醒从主账号开始。任一账号成功后，同一对象的其他备用账号不再发送，重复抑制和间隔按整个对象计算。恢复优先使用最后成功的账号，失败后再按配置尝试剩余账号。新增独立提醒对象可让多位管理员分别收到通知。

### 通知测试、记录与重试

在「同步策略 → 主动消息提醒」中先保存配置，再展开「测试与通知记录」。测试按所选对象的主备顺序真实发送，即使自动提醒未启用也会发送。消息带有「同步通知测试」标记，测试不增加失败次数，也不会改变真实提醒的去重、恢复和重试计划。

每条记录对应一个提醒对象的一轮投递。按来源平台、机器人和好友或群聊目录查询，可按结果筛选。展开记录区后每 10 秒刷新一次。每次尝试列出实际选择的机器人、平台、目标、时间、结果和失败原因。主账号离线或无法准备消息时，可接着查看切换到的备用账号。平台确认发送成功不代表收件人已读。

- 仅明确失败的记录允许重试。确认后会创建关联的新记录，保留原失败明细。原通知已恢复、已确认、目标变化、已有后续重试或回执不确定时，不会重复发送失效的告警。
- 新版记录从升级后开始写入独立的 SQL 表 `ac_sync_notifications`。旧版单次投递仍在「推送记录」中。同步记录的保留期不清理通知历史。
- 控制台测试沿用通知设置权限。查看历史、查看详情及重试还需要 `push.history`。插件需要同时具备 `pushers` 和 `moderators` 授权。
- `listContactSyncNotifications` 接收 `offset`、`limit` 和可选 `state`。每页 1–100 条，默认 20 条。结果包括 `pending`、`confirmed`、`failed`、`unconfirmed`、`cancelled`。
- `getContactSyncNotification` 返回单条通知和有序的 `attempts`。每项的 `role` 为 0 表示主账号，1 至 5 表示备用账号序号。`requestId` 可关联推送任务。`retryOf` 与 `retriedBy` 用于追溯前后记录。
- `testContactSyncNotification` 的 `targetIndex` 从 0 开始，使用已保存的对象。相同调用方对同一目录重发同一次请求时复用 `requestId`，新的测试使用新的编号。测试和重试都需要当前配置版本和显式确认，排队中可通过详情接口继续查询。

```ts
import { randomUUID } from 'node:crypto'
import {
  getContactSyncNotifications, testContactSyncNotification,
  listContactSyncNotifications, getContactSyncNotification,
  retryContactSyncNotification
} from 'alemonjs-console/client'

const source = { platform: 'icqq', botId: '10001', kind: 'friends' as const }
const { settings } = await getContactSyncNotifications(source)
const page = await listContactSyncNotifications({ ...source, state: 'failed', limit: 10 })
const detail = (id: string) => getContactSyncNotification({ ...source, id })

// 核对目标后调用。网络重试时沿用同一个 requestId。
const requestId = randomUUID()
const testFirst = () => testContactSyncNotification({
  ...source, revision: settings.revision, targetIndex: 0, requestId, confirm: true
})

const retryAfterReview = (id: string) => retryContactSyncNotification({
  ...source, revision: settings.revision, id, confirm: true
})
```

### 通知记录筛选与维护

从「同步策略 → 主动消息提醒 → 通知记录」进入。默认查看当前机器人的当前目录。勾选「查询所有平台」后可按来源平台和机器人查询同类目录，好友与群聊始终分开。发送平台与发送机器人用于匹配同一次发送尝试。时间范围按通知创建时间筛选，控制台使用本地时间，包含起点、不含终点。

例如主账号离线，备用账号成功时，最终结果为一条成功通知，产生两次尝试和一次切换。只筛主账号时仍可查看整条通知，发送统计和 CSV 仅包含主账号匹配的尝试。重试作为新通知计数。成功率按成功数除以成功与失败数之和计算，分母为零时返回 `null`。

- 支持跨页勾选最多 50 条明确失败的记录，修改筛选条件后清空选择。批量重试会真实发送，包括测试通知。后台逐条校验目录、版本、权限和状态，跳过失效或已重试记录，返回每条记录对应的新编号或跳过原因。入队不代表发送成功。
- 导出使用带 UTF-8 BOM 的 CSV，每次尝试一行，时间为 UTC，包含主备角色、目标、实际发送机器人、结果、失败原因和重试关联编号。导出全部匹配页，运行期间的状态更新可能反映在后续页。控制台导出需要通知记录权限和 `contacts.export`。
- 「自动清理」仅针对打开面板时的来源机器人与目录，即使正在查询所有平台也不扩大范围。默认 0 长期保留，可设 1–3650 天。后台启动时和此后每小时按最后更新时间清理到期的成功、失败和取消记录。在途、回执不确定及仍需处理的本轮告警记录保留。清理无法撤销，不影响普通推送记录、联系人、同步策略和通知配置。清理后重试关联编号可能指向已删除的历史记录。

#### 插件接口

`listContactSyncNotifications` 返回 `items`、`total` 和整个筛选范围的 `statistics`。只查统计可使用 `getContactSyncNotificationStats`。过滤字段包括 `allSources`、`sourcePlatform`、`sourceBotId`、`senderPlatform`、`senderBotId`、`type`、`state`、`from` 和 `until`。时间使用毫秒时间戳，类型为 `alert`、`recovery` 或 `test`。发送统计按 `statistics.senders` 分组。

```ts
import {
  listContactSyncNotifications, getContactSyncNotificationStats,
  exportContactSyncNotifications, retryContactSyncNotifications,
  getContactSyncNotificationRetention, setContactSyncNotificationRetention,
  type NotificationExport, type NotificationRecord
} from 'alemonjs-console/client'

const source = { platform: 'icqq', botId: '10001', kind: 'friends' as const }
const until = Date.now()
const query = {
  ...source, allSources: true, senderPlatform: 'telegram',
  type: 'alert' as const, from: until - 86400000, until
}
const totals = await getContactSyncNotificationStats(query)
const failed = await listContactSyncNotifications({ ...query, state: 'failed', limit: 50 })

// 核对后传入用户选中的记录。后台按每条记录的来源复核。
const retrySelected = (selected: NotificationRecord[]) => retryContactSyncNotifications({
  ...source, confirm: true,
  items: selected.map(({ source, id, revision }) => ({ ...source, id, revision }))
})

// 按返回顺序拼接或写入文件，只有第一页含表头。
async function* csvPages() {
  let cursor: NotificationExport['cursor']
  do {
    const part = await exportContactSyncNotifications({ ...query, cursor })
    yield part.content
    cursor = part.next
  } while (cursor)
}

const policy = await getContactSyncNotificationRetention(source)
const keepThirtyDays = () => setContactSyncNotificationRetention({
  ...source, revision: policy.revision, days: 30, confirm: true
})
```

### 发送趋势与统计报表

从「同步策略 → 主动消息提醒 → 通知记录」选择统计周期。图表与报表沿用当前目录和筛选条件，覆盖全部匹配记录。导出报表时会重新查询，若后台正在投递，结果可能比页面最新一次刷新更晚。

- **发送趋势**按通知创建时间归入自然日、周或月，同一通知的主备尝试归入同一周期。每周从周一开始。控制台使用浏览器时区。选择柱形可查看该周期的尝试结果、成功率、切换次数和重试数。每次显示至多 12 个周期，可前后翻页。
- **失败原因**只统计明确失败的发送尝试，占比为该原因出现次数除以失败尝试总数。即使备用账号最终成功，主账号此前的明确失败仍计入分布。
- **发送成功率**按实际发送平台及机器人统计，机器人由平台和账号 ID 共同确定。成功率为成功次数除以成功和失败次数之和。回执不确定、等待、发送中及已取消不进入分母。没有明确结果时返回 `null`。
- **主备切换**按相邻两次尝试记录原账号和切入账号。首次由备用账号发送恢复通知不计为切换。按发送账号筛选时，切换次数归到切入账号。例子中，主账号失败后切到备用账号并成功，对应 1 条成功通知、2 次尝试、1 次切换和 50% 的发送成功率。
- **报表**可选择 Excel 或 CSV。Excel 包含统计概览、发送趋势、失败原因、发送平台、发送机器人、主备账号和切换路径七张工作表。CSV 使用 UTF-8 BOM，以「报表」列区分汇总数据，比例值为 0 至 1 的小数。原有「导出 CSV」仍导出每次尝试的明细。

#### 插件统计接口

`listContactSyncNotifications` 的 `statistics` 和 `getContactSyncNotificationStats` 返回相同的统计结构。传入 `period` 可选 `day`、`week`、`month`，默认 `day`。传入 IANA 时区名 `timeZone`，默认 `UTC`。毫秒时间戳 `from` 包含起点，`until` 不包含终点。未指定的边界取匹配记录的首末周期。空周期补零，如果需要补齐超过 3660 个空周期，则仅返回有记录的周期并标记 `sparse: true`。

| 字段 | 含义 |
| --- | --- |
| total、successRate | 匹配通知数及最终成功率 |
| delivery、trend | 发送尝试汇总、按时间升序的周期明细，start 是所选时区的周期起始日期 |
| failureReasons | 失败原因、次数 count 和占比 share |
| platforms、senders | 平台、机器人尝试数与成功率，含主备次数和切入次数 |
| primary、backup | 按主账号与备用账号汇总的尝试结果 |
| switches、switchedNotifications、rescued | 切换次数、发生切换的通知数、切换后成功的通知数 |
| routes | 每条切换路径的来源 from、去向 to 和切入后的发送结果 |

`exportContactSyncNotificationReport` 接受相同筛选条件，另需 `format` 为 `xlsx` 或 `csv`，返回 `Uint8Array`。插件需同时具备 `pushers` 和 `moderators` 授权。控制台沿用通知历史查看权限，导出另需 `contacts.export`。

```ts
import { writeFile } from 'node:fs/promises'
import {
  getContactSyncNotificationStats, exportContactSyncNotificationReport,
  type NotificationFilter
} from 'alemonjs-console/client'

const until = Date.now()
const query: NotificationFilter = {
  platform: 'icqq', botId: '10001', kind: 'friends',
  period: 'week', timeZone: 'Asia/Shanghai',
  from: until - 90 * 86400000, until, type: 'alert'
}
const stats = await getContactSyncNotificationStats(query)
console.table(stats.trend)
console.table(stats.routes)
const bytes = await exportContactSyncNotificationReport({ ...query, format: 'xlsx' })
await writeFile('同步通知周报.xlsx', bytes, { flag: 'wx' })
```

### 定时报表与发送记录

在好友或群聊的「同步策略 → 定时报表与发送记录」选择日报、周报或月报。每个平台、机器人和目录可分别保存这三份计划。计划独立于即时提醒，关闭控制台后仍由插件后台执行。

| 设置 | 行为 |
| --- | --- |
| 周期 | 日报统计昨天，周报统计上周一到周日，月报统计上一个自然月。均按计划时区取完整周期 |
| 发送时间 | 默认 Asia/Shanghai 09:00。周报可选周一到周日，月报可选 1–31 号，遇到短月取当月最后一天 |
| 统计范围 | 默认当前机器人和目录。勾选汇总后覆盖所有平台的同类目录，包含测试通知。定时报表投递本身不计入通知统计 |
| 内容 | 可选择通知概览、每日发送趋势、失败原因、平台成功率、机器人成功率、主备统计与切换路径 |
| 接收对象 | 启用时选择 1–50 个对象。每个对象独立设置主账号与最多 5 个备用账号，可跨平台。复制提醒对象后双方独立保存 |
| 自动重试 | 默认额外 2 轮，间隔 300 秒。可设置 0–5 轮和 30–86400 秒。每轮从主账号开始，只有明确失败才切换或重试 |

报表作为文字消息经现有推送队列发送，排行和失败原因最多展示前五项。完整选中内容在生成时写入 SQL，可在对应记录下载 Excel 或 CSV。消息不附带公开下载链接。生成后数据固定，后续重试沿用同一期正文。若通知历史已清理，报表只能统计仍在库内的数据，建议保留期覆盖统计周期及发送延迟。

后台每 5 秒检查到期任务，实际送达时间还受账号限频和排队影响。保存计划后从下一个发送时间开始。夏令时跳过指定分钟时顺延到第一个有效分钟，重复分钟只取第一次。停机错过多期时只补最近到期的一期。同期已有报表时不会再次生成。报表快照与下一次排期在同一 SQL 事务提交。

每条记录显示计划时间、生成时间、正文以及每个目标的账号、结果、错误和重试时间。已成功、回执不确定或取消的对象不会自动补发。自动重试耗尽后可在记录中单独重试失败对象。保存新计划或停用会取消旧计划尚未发送的任务，已提交的平台请求无法撤回。报表记录单独保存在 `ac_sync_report_runs`，不随通知历史自动清理。

报表与同步通知复用推送队列。恢复时同时核对请求编号、来源目录、接收对象和所属任务。其他推送的回执不能作为成功凭据。后台在每个气泡发送前重新检查账号状态，已部分送达或回执不确定时停止自动切换，请先核实平台记录。

#### 定时报表插件 API

控制台沿用通知记录权限并要求 `contacts.export`。其他插件须同时具备 `pushers` 和 `moderators` 授权，后台发送前会再次核对插件授权和当前计划版本。

| 方法 | 用途 |
| --- | --- |
| getContactSyncReportSchedule | 读取指定目录和周期的计划、版本和下次发送时间 |
| setContactSyncReportSchedule | 完整保存或停用指定计划，要求最新 revision 和 confirm |
| listContactSyncReports | 按目录分页读取发送记录，可选 period，limit 为 1–50 |
| getContactSyncReport | 按来源目录和记录 id 获取原始报表正文、表格快照和各次投递结果 |
| retryContactSyncReport | 按记录 revision 重试失败对象。targetIndex 从 0 开始，省略时重试该记录全部明确失败的对象 |

```ts
import {
  getContactSyncReportSchedule, setContactSyncReportSchedule,
  listContactSyncReports, getContactSyncReport, retryContactSyncReport
} from 'alemonjs-console/client'

const source = { platform: 'icqq', botId: '10001', kind: 'friends' as const }
const query = { ...source, period: 'week' as const }
const plan = await getContactSyncReportSchedule(query)

// 核实实际账号与收件人后再调用
const enable = () => setContactSyncReportSchedule({
  ...plan, enabled: true, confirm: true,
  timeZone: 'Asia/Shanghai', weekday: 1, time: '09:30',
  sections: ['overview', 'trend', 'failures', 'platforms', 'bots', 'switches'],
  retries: 2, retrySeconds: 300,
  targets: [{
    sender: { platform: 'onebot', botId: '20002' },
    scope: 'user', id: '30003',
    backups: [{ platform: 'telegram', botId: '40004', scope: 'group', id: '-100123456' }]
  }]
})

const records = await listContactSyncReports({ ...query, limit: 10 })
const detail = (id: string) => getContactSyncReport({ ...source, id })
const retry = (id: string, revision: number, targetIndex: number) =>
  retryContactSyncReport({ ...source, id, revision, targetIndex, confirm: true })
```

### 报表归档与清理

在「同步策略 → 定时报表与发送记录」选择日报、周报或月报，展开「归档与清理」。每个来源平台、机器人、好友或群聊目录、报表周期独立设置。默认 0 天永久保存，1–3650 天启用自动清理。只有保存过非零保留期才能立即清理，删除不可撤销。保留期变更不影响计划版本和待发队列。

每个开启的计划每年通常增加 365 或 366 份日报、52 或 53 份周报、12 份月报。每份包含正文、表格和发送尝试，实际大小取决于统计维度和接收对象。自动任务每小时检查，按生成时间及投递尝试时间保留。只删除已过期且每个对象均成功或取消的旧记录，最新一期、待发送、失败、回执不确定的记录始终保留。插件配置的清理策略在该插件失去双重授权后暂停自动执行。

JSON 归档包含报表快照和投递记录，可能含账号、目标 ID 和错误原因。请在清理前下载并妥善保管。归档用于查阅，不会自动重放推送。单份表格可继续下载 Excel 或 CSV。通知明细保留期独立设置，过早清理会导致以后生成的报表缺少历史数据。建议按最长统计周期加发送延迟、停机时间预留，跨平台时逐一检查各来源。已有快照不受通知清理影响。

#### 归档 API

从 `alemonjs-console/client` 导入以下方法，权限与定时报表相同。查询范围包括 platform、botId、kind、period。写操作需最新保留期 revision 和 confirm 为 true。

| 方法 | 参数和返回 |
| --- | --- |
| getContactSyncReportRetention | 读取 days 和 revision |
| setContactSyncReportRetention | 额外传入 days，返回新策略 |
| exportContactSyncReportArchive | limit 为 1–25，默认 10。将返回的 next 作为下页 cursor，直到 next 缺失。items 包含正文、投递记录及 tables |
| cleanContactSyncReports | 按已保存策略分批删除，返回 deleted 数量。不会修改计划、原通知和普通推送记录 |

```ts
import { exportContactSyncReportArchive, type ReportArchive } from 'alemonjs-console/client'

const source = { platform: 'icqq', botId: '42', kind: 'friends', period: 'month' } as const
let cursor: ReportArchive['next']
do {
  const page = await exportContactSyncReportArchive({ ...source, cursor })
  // 由调用方将 page.items 写入受保护的存储
  cursor = page.next
} while (cursor)
```
