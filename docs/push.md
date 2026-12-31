# 主动消息推送

[30 个适配器的推送格式与能力查询 API](push-formats.md)

在消息推送页选择机器人，勾选目标或输入多个逗号分隔的 ID。选择好友、群或可写频道后编辑文字、图片、图文和按钮。可立即发送，也可以按浏览器本地时间预约。推送记录显示每个目标的状态、已确认气泡数、尝试次数和最近的状态变化。适配器的内容支持和平台权限会影响实际展示。

## 名单导入导出

「好友管理」「群聊管理」「消息推送」均提供「名单导入导出」。先选择机器人和目录，再分别导出好友与群聊两个文件，可选 JSON、Excel（.xlsx）或 CSV。每个文件上限 16 MiB，包含完整本地名单，搜索条件和分页不影响范围。文件含账号和联系人信息，请妥善保管。文件不包含会话、群成员明细、凭据、推送任务或发送权限。

导入时在目标账号选择相同目录，打开文件核对来源、预计新增、已有、备注冲突和分组关联。跨账号或跨平台时请自行确认 ID 的含义，工具不会转换 OpenID，也不会探测群关系。频道服务器只能迁移至相同平台，不能用于普通群全选推送。遇到不兼容目标时整份拒绝，修正后重新预览。

- 联系人按原始字符串 ID 合并。默认保留目标已有的名称和备注，缺失时补齐。勾选「优先使用文件里的名称和备注」会采用文件值。导入到人工名单的字段独立保存，重新同步后仍可见。移除人工记录后恢复显示平台记录。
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
- 排队、处理中或已暂停的任务可取消。目录、分组和导入记录在同一 SQL 事务中提交，取消成功不会写入部分名单。若提交已经完成，可从「导入记录」撤销。等待期间目标名单发生变化时，任务会失败，需要重新预览。完成或取消时清除任务中的原始载荷。失败时保留重试所需的映射后名单，点击「清除重试数据」可释放该内容，保留失败记录和明细。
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
  getContactFailures, previewContactCorrections, importContactCorrections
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
  const index = issues.findIndex(x => x.line > 0 && !x.resolvedBy)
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

「导入记录」按时间倒序显示来源、文件名、模板、条数、状态及操作者来源。JSON、Excel、CSV 导入会生成记录，批量 ID 成功导入按好友和群聊各记一条。默认表格校验发现错误时整批不写入名单，可以在当前界面导出 CSV，也可以在记录里分页查看并导出全部 CSV 或 XLSX。失败明细包含行号、ID、原因和可用的已映射字段，文件级问题没有行号。JSON 对象的序号从 1 开始。失败记录包含联系人标识，请妥善管理数据库和导出的文件。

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

在「消息推送」「好友管理」或「群聊管理」选择机器人，打开「批量识别 ID」。粘贴纯 ID，支持换行、空白、逗号、顿号和分号。每次最多 5000 项，文本最多 20 万字符，单个 ID 最长 256 字符。保留大小写、长数字与前导零。需要 contacts.import、view.friends 和 view.groups，拥有 view.recent 时也会参考最近会话。

识别按当前平台与机器人隔离。优先匹配同步快照和人工名单。仅有最近会话或框架只允许一种目标时，界面标为推测，可统一跳过。重号和无法识别的 ID 默认跳过，可以逐项选择或将未识别项统一归类。框架不支持的目标不可导入。同步快照可能过期，推测结果和人工记录都不能证明仍是好友或群成员。不会试发消息。

确认导入后，记录独立保存到 SQL。同一类别的同一 ID 只保留一条，可再次导入修改备注名。listFriends 和 listGroups 返回合并名单，普通 ID 导入与平台记录重合时同步记录优先，名单文件导入会保留导入时选定的名称和备注，人工补充行带 manual 标记。后续平台同步不会清空人工记录。人工记录会参与分组、标签和后续全量推送。若某个 ID 已失效，请在「管理人工名单」移除。移除不会修改平台关系、已有推送任务或同步记录。QQ 官方机器人的群全选仅使用人工普通群 OpenID，频道服务器不能用作普通群。

插件读取需 pushers 授权，写入还需 moderators。ids 可用纯文本或字符串数组。previewContactIds 返回去重行 rows、重复数 duplicates 和校验值 digest。每行的 matched 表示识别结果，kind 表示可导入的建议分类，allowed 限定可选类型，source 说明依据。预览过期后重新识别并核对。

```ts
import { previewContactIds, importContactIds, listManualContacts, removeManualContacts,
  type ContactChoice } from 'alemonjs-console/client'

const bot = { platform: 'telegram', botId: '42' }
const batch = { ...bot, ids: ['001', '123456789012345678', '-9876'], recent: true }
const preview = await previewContactIds(batch)
const book = await listManualContacts(bot)

// 仅在用户核对后传入选中的行，每条含 id、kind 和可选 name
const save = (choices: ContactChoice[]) =>
  importContactIds({ ...batch, digest: preview.digest, choices, confirm: true })

// 删除前重新读取最新 revision，并确认目标
const remove = (ids: string[]) =>
  removeManualContacts({ ...bot, kind: 'groups', ids, revision: book.revision, confirm: true })
```

## 推送给全部好友或群聊

进入「消息推送」，选择机器人和好友或群聊，先同步列表或导入 ID，再清空搜索。点击「推送给全部好友」或「推送给全部群聊」，展开核对对象，编辑内容和发送时间，最后核对数量并确认。需要创建推送、全量推送和相应通讯录的查看权限。此操作覆盖该账号合并后的本地名单，跨越所有分页。平台只提供部分数据时，按钮会标注「本地」，其中可能包含人工或历史条目。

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

「好友管理」「群聊管理」和「消息推送」均可新建、编辑、改名和删除名单。先在推送页勾选对象再新建名单可带入当前选择。全量推送在编辑器内选择「调整范围与排除」即可排除指定对象。成员关联保存在独立 SQL 表中，自动同步不重置分组。离开目录的 ID 不参与发送，以后同一 ID 回到目录时恢复匹配。部分同步的目录可能包含历史对象，务必核对最终名单。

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

## 账号推送频率

在消息推送页选择账号，打开「推送频率」。面板修改需「管理账号推送频率」权限。intervalMs 为 0 至 3600000 毫秒，perMinute 为 0 至 6000 次，默认均为 0，表示关闭该项额外限制。后台队列仍每秒轮询一次，实际间隔可能更长。两个限制同时满足才继续。调整后已进入等待的气泡到下次执行时重新检查。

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
- SQL 保存队列和进度，默认本地 SQLite。使用单个调度实例，宿主运行时每秒轮询，不依赖浏览器。停机期间到期的任务在启动后补跑。未结束的任务会保留消息内容及素材引用，请确保素材在执行时有效。全部目标确认或取消后清除正文，保留状态和目标。旧版编号仍可用 getPushReceipt 查询。
- 仅需即时发送时，框架 useSocial({ Platform, BotId })[0] 提供 prepare、send、sendBlocks。持久化、定时和重试由控制台提供。
