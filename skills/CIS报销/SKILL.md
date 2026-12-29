---
name: CIS报销
description: "CIS 招待费报销与出差报销工作流。用户提供零散发票/小票/通行费 PDF 要求按公司申请单整理归类、通过 Outlook/邮箱接口投递入票夹，或通过 Chrome DevTools 核对填写 CIS 报销单时使用；含自动分拣对账、入票夹插件接口、MSAL 白屏自愈、招待费原地保存、差旅活表单注入、高德最长高速里程截图、os.tmpdir() 跨机上传与跨流程草稿保护；绝不自动提交。"
---

# CIS报销

在已登录 CIS（易正 YZSoft BPM + uni-app Hash 路由）的 Chrome 浏览器中，通过 `chrome-devtools-mcp` 完成**原始发票按申请单整理归类（阶段 0）**、**未入票夹发票投递入票夹（阶段 1，可选接口）**、以及**招待费报销 / 出差报销核对填写与附件上传（阶段 2）**。

## 硬红线

1. **绝不自动提交**：严禁调用 `Method: "Post"`、审批接口或点击页面「提交」按钮；最终提交始终由用户人工确认。
2. **跨流程草稿防误删**：仅在 100% 确认目标草稿属于当前任务且可安全移除时才调用 `DeleteDrafts`；每次删除前、后必须断言其他流程（如招待费、出差申请）的 `DraftID` 排序集合 100% 一致，存疑或已提交单据严禁删除。
3. **发件邮箱身份强隔离**：调用任何邮件插件/Outlook 投递入票夹前，必须校验实际发件邮箱等于当前报销员工在发票夹绑定的个人邮箱；严禁混用非本人的本地邮箱插件账号，且默认只建草稿或预览确认后再发送。
4. **缺信息即暂停，不猜不编**：不猜测缺失的人数、单位、事由、金额、交易号、模糊票面、收票邮箱或常驻出发地；表单内不留占位备注。
5. **严禁绕过验证门禁**：登录过期或高德地图等外部站点触发验证码/滑块时，立即停止并交由用户处理。
6. **凭据保密**：不在回复、日志或文件中回显任何 `token`、`idToken`、Cookie、授权码或私人收票地址。

## 模式路由

| 用户任务 | 执行模式 | 按需读取 |
| --- | --- | --- |
| 丢来一堆未分类发票/小票/水单/通行费 ZIP，要求对照公司申请单整理归类、对账分拣 | **阶段 0：原始发票整理归类** | [原始发票按申请单整理归类指南](references/invoice-triage.md)、[CIS 接口与字段说明](references/cis-api-and-fields.md) |
| 将 `未入票夹` 的电子发票自动投递进发票夹（优先 Outlook 插件） | **阶段 1（可选接口）：投递入票夹** | [未入票夹发票投递入票夹接口规范](references/invoice-wallet-ingest.md) |
| 招待费任务单、餐饮小票、外部医生名单、美团订单 | **阶段 2A：招待费报销** | [CIS 接口与字段说明](references/cis-api-and-fields.md) |
| 出差报销发票包、出差申请单关联、加油票/通行费 PDF、高德里程截图 | **阶段 2B：出差报销** | [出差报销工作流与高德里程截图指南](references/travel-reimbursement.md)、[CIS 接口与字段说明](references/cis-api-and-fields.md) |
| 需要将本地文件或截图经 `chrome-devtools-mcp` 上传至 CIS / Outlook 网页版 | 通用上传能力 | [Chrome DevTools 跨机文件上传指南](references/chrome-devtools-upload.md) |

## 必要输入

- **阶段 0（发票整理归类）**：原始发票、小票、水单或通行费压缩包（可零散未分类），以及已登录 CIS 的 Chrome 标签页（读取申请单与票夹锚点）。
- **阶段 1（入票夹接口，可选）**：本机配置 `~/.config/cis-reim/wallet-ingest.local.json`（或当次提供的公有收票邮箱与本人绑定邮箱）；严禁硬编码进公开文件。
- **阶段 2A（招待费）**：招待费任务单（饭店、总人数、外部人员姓名、单位、事由及特殊口径）+ 小票照片/发票。
- **阶段 2B（出差报销）**：已确认的归类对账单或待关联票据清单 + 私车公用常驻出发/返回地（有加油票时首次确认，同批复用）+ 特殊口径（如超预算说明）。
- **共用**：Chrome 中已登录 CIS 的标签页（`chrome-devtools-mcp` 可访问）。

缺少任一关键输入时，先列明缺口询问用户，不盲目填单或发信。

## 通用前置：入口就绪与白屏自愈

调用 `list_pages` 定位 CIS 页面。若停在 `#/code=...` 白屏页且 `sessionStorage`/`localStorage` 登录态有效，直接导航至 `#/` 恢复首页；若跳转至微软登录页或接口返回未登录，暂停请用户手动登录。

- 依据：契约式前置校验，避免在假白屏、未初始化深链或失效会话上操作。

## 阶段 0（前置/独立）：原始发票按申请单整理归类

若用户提供的是一堆未按申请单分好的原始发票/小票/通行费压缩包，先按 [原始发票按申请单整理归类指南](references/invoice-triage.md) 执行：
1. 同步拉取 CIS 待报销申请单（`V_FI_GetTAApply` + `GetFormReadData(TA_TaskID)` → `BT_PUR_TA_DTL`）、电子票夹（`V_FI_GetUnUsedInvoice`）与信用卡流水（`BusiTranList`），并逐一解析本地 PDF/ZIP/图片提取真实消费日、金额、销方与起止站；
2. 按「真实发生日 + 城市/行程段 → 信用卡消费日/合并刷卡配对 → 冲突与悬空熔断进待确认池」三层规则归类，主动捞出票夹漏网发票并标注 `票夹已绑` / `未入票夹` / `超预算` / `缺水单`；
3. 先交付《发票归类对账单》（含待确认池），**经用户确认后再决定是否进入阶段 1（投递入票夹）以及阶段 2A/2B 填报上传**（用户只要归类结果时到此结束）。

- 依据：单一事实来源与人机确认门禁，阻断集中补开/重开票错配与批量返工。

## 阶段 1（可选接口）：未入票夹发票投递入票夹

当阶段 0 识别出 `未入票夹` 的电子发票且用户希望先入票夹时，按 [未入票夹发票投递入票夹接口规范](references/invoice-wallet-ingest.md) 执行可插拔投递：
- 按 **`outlook_plugin`（首选，一劳永逸） → `outlook_web`（Chrome 网页版回退） → `mail_plugin`（仅限本人绑定账号） → `manual_handoff`（人工按批导入兜底）** 顺序择优；
- 发送前强制核验发件邮箱身份一致且仅创建草稿或展示预览待确认；
- 投递后重新查询 `V_FI_GetUnUsedInvoice` 核验同步状态，已入库者自动转为 `票夹已绑` 衔接阶段 2，免去重复上传。

- 依据：端口与适配器架构加发件身份硬闸门，兼顾自动化与账号隔离安全。

---

## 阶段 2A：招待费报销（`Entertainment Reimbursement`）

### A1. 只读全量取证
阅读任务单与全部小票，按 [CIS 接口与字段说明](references/cis-api-and-fields.md) 只读拉取：`GetDrafts` 与全部招待费草稿 `GetDraftData`、`V_GT_EMPLOYEE`、`V_GT_IO`（选 `T&E`）、`getParticipant`（唯一匹配医生档案）、`V_MeituanOrder`、`BusiTranList`。

- 依据：读写分离与单一事实来源，写入前暴露全部异常。

### A2. 差异暂停门禁
命中以下任一情况时不覆盖争议值，保留原值并在汇报中标明待确认：草稿归属不明；疑似重复草稿无法 100% 确认；外部医生同名多条或查无此人；小票与草稿/发票/美团金额、日期或人数冲突；金额 > 300 元找不到对应信用卡流水或美团订单不唯一。

- 依据：Fail-Closed 防错熔断，阻断误删与错填。

### A3. 跨机免配置上传小票
按 [Chrome DevTools 跨机文件上传指南](references/chrome-devtools-upload.md) 运行 `node scripts/stage_for_devtools_upload.mjs stage <文件...>` 暂存至 `os.tmpdir()`（兼容 Windows 8.3 短路径），经同源临时 `<input type="file" multiple>` 调用 `upload_file` 与 `Upload.ashx` 获取 `fileid`，完成后移除临时控件并执行 `cleanup`。

- 依据：适配 `chrome-devtools-mcp` 默认临时目录白名单与资源清理。

### A4. 原地保存与重复单清理
按原 `DraftGuid` 调用 `Method: "SaveDraft"` 原地覆盖（勿点网页端「存为草稿」`SaveAsDraft`，避免新建副本）：
- **付款 IO / 就餐城市**：按成本中心选 `T&E`，按实际城市填省/市代码；
- **招待申请描述（`DocumentHeader`）**：按红字要求写全总人数（含本人及本公司员工）、全部姓名、所属单位与事由（≤ 100 字）；
- **发票描述（`Invoice_Des`）**：仅写饭店、金额、用餐总人数（≤ 50 字）；
- **人员 / 信用卡 / 美团 / 附件**：补齐内外人员同步 `GuestNumber`；≤ 300 选「否」填未达限额原因，> 300 选「是」关联流水（留意 T+1 入账）；绑定美团订单与小票 `fileid`；清空多余 `Memo`。

先单笔 `SaveDraft` 验证总数未增且字段落库，再逐笔更新其余草稿，最后仅对 100% 确认的重复草稿执行 `DeleteDrafts`（前后断言其他流程 `DraftID` 集合不变）。

- 依据：幂等原地更新并先单笔试跑，防止误建副本或覆盖损坏。

### A5. 写后核验与汇报
重查 `GetDrafts`、`GetDraftData` 与 `Assist.ashx` 核对全部字段与附件，并打开至少 1 张草稿抽检 UI 回显（`DocumentHeader` 多行框需读真实 `value`）。汇报已删重复单明细、保留草稿总表、待确认差异及未关联 EA 等提交前缺项，明确全部保持未提交。

---

## 阶段 2B：出差报销（`Travel Reimbursement`）

详尽接口、Vue 3 注入字段、高德 URL 与异常处理见 [出差报销工作流与高德里程截图指南](references/travel-reimbursement.md)。

### B1. 只读对账与票夹优先去重
如尚未完成前置归类，先按 [原始发票按申请单整理归类指南](references/invoice-triage.md) 对照公司申请单完成分拣并获用户确认；有 `未入票夹` 电子票时可先走阶段 1 [未入票夹发票投递入票夹接口规范](references/invoice-wallet-ingest.md)。随后按当前员工号核对 `V_FI_GetTAApply`（`SerialNum`）、`V_FI_GetUnUsedInvoice`（卖方字段 `SSFMC`）、`GetFormReadData(TA_TaskID)`（取 `BT_PUR_TA_DTL` 行程段）、`BusiTranList` 及既有备份草稿：
- 已入票夹发票直接绑定 `InvoiceID`，不重复上传本地副本；临载入前已异步入票夹者自动切换为票夹绑定并移除多余本地附件；
- 未入票夹票据（通行费电子发票 PDF、酒店水单）经 `os.tmpdir()` 上传并挂 `fileid`。

- 依据：单一事实来源与票夹优先去重，避免重复提交凭证。

### B2. 私车公用高德高速最长里程截图
含加油费（`ExpenseTypeID: "8"`）时：按 `BT_PUR_TA_DTL` 确认各行程段（首尾为已确认常驻地）；核对高德 POI 所在城市与经纬度防同名跨城院区误选；用 `policy=19`（高速优先）点选公里数最长的高速路线；通过 `node scripts/stage_for_devtools_upload.mjs mkdir amap` 落盘 `os.tmpdir()` 短路径并经 `read_file` 逐张目视核验；同行程段跨单复用 `fileid`，挂载至该单全部加油行后立即 `cleanup`。

- 依据：坐标与视觉多模态交叉验证，阻断跨城同名误选与无效截图。

### B3. 活表单逐单注入与填报口径
因前端 `noLoadDraftTemplate()` 缺陷导致草稿无法直接打开，统一从 `#/` 点击「我要发起 → 出差报销」进入全新活表单，等待 `vm` 就绪后注入 `BT_TA_Reim`（双写 `Vendor_No` 与 `VendorNo`，保留 `processInfo`/`userInfo`）与 `BT_TA_Reim_Dtl`（对齐 `ExpenseTypeID` 类型，同步 `Invoice_Qty` 与附件列表）：
- 税率默认 `0% / J0 / TaxAmount: "0" / NoTaxAmount = InvAmount`；
- 餐票仅写早/中/晚（单日单张按小/大写早餐或早、中、晚餐；同日两张分别写早餐与中餐和晚餐），表单不留 `(待核)` 占位字样；
- 加油票统一写 `出差加油费`；
- 超预算时按用户口径填写 `Over_Reason` 与 `Memo`，不擅删明细。

`await vm.$nextTick()` 校验无缺失字段并 `take_snapshot` 确认无「程序异常」弹窗后，交由用户人工点击「提交」。

- 依据：容错降级绕开前端已知缺陷，保留人工最终提交闸门。

### B4. 掉线恢复与提交后安全清草稿
原标签页关闭或登录态失效时，请用户重登后从 `#/` 重建活表单，先用 `Assist.ashx` 校验服务器既有 `fileid` 并直接复用。用户回复「下一单」或「提交完成」后，先确认上一单 `SerialNum` 已从 `V_FI_GetTAApply` 消失，再对单条备份草稿执行 `DeleteDrafts` 并前后断言其他流程 `DraftID` 排序集合 100% 全等。

- 依据：前后不变量断言与附件复用，兼顾断线恢复与防误删。
