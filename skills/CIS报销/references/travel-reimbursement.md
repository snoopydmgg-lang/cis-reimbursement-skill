# CIS 出差报销工作流与高德里程截图指南

适用于 CISWebPro 的 `Travel Reimbursement`（出差报销）流程。如用户直接提供零散未分类票据，先按 [原始发票按申请单整理归类指南](invoice-triage.md) 对照 `V_FI_GetTAApply` 与 `BT_PUR_TA_DTL` 完成归类对账并经用户确认；如有 `未入票夹` 电子票需先行入票夹，走 [未入票夹发票投递入票夹接口规范](invoice-wallet-ingest.md)（优先 Outlook 插件），再进入下方逐单活表单注入闭环。全程只将核对完整的数据注入当前活表单供用户人工确认与提交，**严禁调用 `Method: "Post"` 或点击「提交」按钮**。

## 1. 活表单逐单闭环（绕开前端草稿缺陷）

CISWebPro 当前版本的出差报销草稿打开路由存在前端缺陷：`noLoadDraftTemplate()` 误调 `q({TID: this.tid})` 而非按草稿 ID 拉取数据，直接打开草稿会弹出「程序异常：未正确加载初始化数据」；同时旧版 `/YZSoft/Forms/Post.aspx?did=...` 的基础脚本可能返回 SPA HTML 导致 `YZManifest is not defined`。

因此采用以下稳定闭环：

1. **可选备份草稿**：批量处理多张出差单时，可先将整理好的单据存为后端备份草稿（记录每单 `DraftID`），防止中途丢失。
2. **逐单注入全新活表单**：每次均从首页 `#/` 点击「我要发起 → 出差报销」进入全新表单页（避免刚登录后直跳深链导致 `noLoadApply()` 未初始化）。
3. **人工核对与提交**：完整注入主表、明细与附件后交由用户检查，用户自行点击「提交」并回复「下一单」。
4. **核验后单条清理**：确认该出差申请已从待报销列表消失后，仅删除该单对应的备份草稿，再进入下一单。

> 若后续 CIS 修复了出差报销草稿打开功能，可恢复为直接打开草稿核对。

## 2. Vue 3 活表单注入清单

1. **等待初始化就绪**：遍历 `#app.__vue_app__._instance`（按 `inst.uid` 去重），定位 `inst.type?.name === 'Travel Reimbursement'` 且 `inst.proxy` 含 `BT_TA_Reim` 的组件实例 `vm`；循环等待（建议不超过 5 秒）直到 `vm.ExpenseTypeList?.length > 0 && vm.processInfo && vm.BT_TA_Reim?.Emp_No`。
2. **保留会话上下文**：写入 `vm.BT_TA_Reim` 时保留页面自动初始化的 `vm.processInfo` 与 `vm.userInfo`，切勿整体覆盖。
3. **双写供应商号**：同时设置 `Vendor_No` 与 `VendorNo`（前端 `validateForm()` 校验 `VendorNo`）。
4. **明细数组与类型对齐**：
   - 明细数组属性名为 `vm.BT_TA_Reim_Dtl`；
   - `ExpenseTypeID` 须与 `typeof vm.ExpenseTypeList[0].value` 类型一致（通常为字符串）；
   - `Invoice_Date` 截取 `YYYY-MM-DD`；`PaidAmount`、`PExchange`、`Exchange`、`FFACT`、`PaidToCNYExchange` 转为数值；`RelationRowGuid` 连续编号（`1..N`），`RowPrimaryKeys` 置 `null`。
5. **同步附件列表与票数**：
   - 更新 `vm.BT_TA_Reim.Invoice_Qty` 为明细总行数字符串；
   - 将所有明细 `Attachment` 中的 `fileid` 去重后一次性调用 `Assist.ashx?method=GetFileInfoFromFileIDs` 校验并构建 `{ name, fileid }` 映射，同步写入 `vm.fileTAReimAttachmentList` 与 `vm.fileTAReimDtlAttachmentList`；
   - 若行内存在日历组件（如 `uni-datetime-picker`）仅显示缓存占位文本，核验底层 `Invoice_Date` 值即可。
6. **写后表单校验**：`await vm.$nextTick()` 后检查 `VendorNo`、`Company_Name`、`CostCenter`、`CCOwner`、`InternalOrder`、`Summary` 均非空；每行 `IsUseCreditCardText`、`ExpenseTypeID`、`Invoice_No`、`Invoice_Date`、`Invoice_Des`、`InvAmount`、`PaidAmount` 非空且信用卡条件字段完整；并调用 `take_snapshot` 确认无「程序异常」弹窗。

## 3. 票夹优先与填报口径

1. **票夹优先去重**：载入每一单前均查询 `V_FI_GetUnUsedInvoice`（按当前员工 `USE_WCHAT` 过滤，卖方字段为 `SSFMC`）：
   - 已在票夹中的发票：直接绑定 `InvoiceID`、`Invoice_Img`、`FPLB`、`Invoice_Type`，**不重复上传**本地发票副本；
   - 先前未入票夹、但临载入前已异步同步入票夹的发票：切换为票夹绑定，并移除原重复挂上的本地发票扫描件附件；
   - 确实未入票夹的票据（如高速通行费电子发票 PDF、酒店水单/证明）：通过 `os.tmpdir()` 上传至 `Upload.ashx` 并把 `fileid` 写入对应明细 `Attachment`。
2. **税率默认值**：如无相反口径，统一填 `Tax: "0%"`、`TaxCode: "J0"`、`TaxAmount: "0"`、`NoTaxAmount = String(InvAmount)`。
3. **信用卡字段**：
   - 一对一匹配流水：选「是」（`IsUseCreditCardCode: "1"`），填精确 `TranSeqNum` 与 `TranAmount`；
   - 未达限额（`< 300`）：选「否」（`IsUseCreditCardCode: "0"`），填 `UnuseCreditCardReasonCode: "6"` 与 `UnuseCreditCardReasonText: "未达到制度规定的使用限额（>=RMB 300）"`；
   - 多笔合并刷卡（如餐费与配送费合并支付）：按用户确认口径将交易流水挂在主发票行，其余行标未达限额，并在汇报中提示用户复核。
4. **描述与备注规范**（用户未另行指定时）：
   - **餐费（`ExpenseTypeID: "6"`）**：仅写早、中、晚。单日单张发票时，小额写 `MM月DD日早餐`，大额写 `MM月DD日早、中、晚餐`；同日出现两张餐票时，金额较小者写 `MM月DD日早餐`，金额较大者写 `MM月DD日中餐和晚餐`。表单内不留 `(待核)` 等占位字样，有存疑项改为在汇报表格中单独提示。
   - **加油费（`ExpenseTypeID: "8"`）**：统一写 `出差加油费`。
   - **高速通行费（`ExpenseTypeID: "9"`）**：可写 `高速通行费` 并附电子发票 PDF。
   - **超预算处理**：总额达到或超过 `TA_CNYBudget` 时，先与用户确认说明口径，再同时写入 `vm.BT_TA_Reim.Over_Reason` 与 `vm.BT_TA_Reim.Memo`（例如说明超预算原因及可核减项），不得擅自删减明细。

## 4. 私车公用高德高速里程截图

存在加油费明细（`ExpenseTypeID: "8"`）时执行：

1. **读取行程段**：调用 `GetFormReadData`（传原出差申请 `TA_TaskID`）读取 `BT_PUR_TA_DTL`，确定每段出行顺序。首次处理批次时向用户确认常驻出发/返回地（如单位综合楼），同一批次内复用。
2. **核验精确 POI（防同名跨城误选）**：高德地图中输入机构名称时，若出现多院区或跨城市同名地点，必须结合原申请单中的目标城市、街道地址及 URL 经纬度（`lat`/`lon`）交叉核对，确认落在该行程目标城市后再选取。
3. **选用高速优先最长里程方案**：
   - 已知起终点坐标/POI ID 后，直接打开 `https://ditu.amap.com/ssr/dir?type=0&fname=...&flat=...&flon=...&fid=...&fpoitype=...&dname=...&dlat=...&dlon=...&did=...&dpoitype=...&policy=19`（`policy=19` 为「高速优先」），避免在输入框中重复键入导致文本追加；
   - 在方案列表中比较全部高速路线，**点击选中走高速且公里数最长**的方案，等待地图高亮刷新后再截图。
4. **落盘 `os.tmpdir()` 并目视核验**：
   - 先运行 `node scripts/stage_for_devtools_upload.mjs mkdir amap` 获取 `os.tmpdir()` 下的短路径 `stageDir`；
   - 调用 `take_screenshot` 直接保存到 `<stageDir>/<序号>_<简明起止>.png`；
   - **每张截图均须调用 `read_file` 目视核验**：起止地清晰、「高速优先」可见、已选中蓝框为最长公里数方案、地图完整无弹窗或遮挡。
5. **反爬门禁**：若高德页面弹出验证码、滑块或登录拦截，**立即停止并交由用户处理，严禁尝试求解或绕过**。
6. **复用与清理**：多张差旅单涉及同一行程段时，直接复用已上传的服务器 `fileid`，不必重复截图；将该单全部行程截图 `fileid` 以英文分号 `;` 拼接写入该单**每一行**加油费明细的 `Attachment`；上传并经 `Assist.ashx` 校验后，立即执行 `stage_for_devtools_upload.mjs cleanup <stageDir>` 并关闭地图临时标签页。

## 5. 断线无损恢复与跨流程草稿防误删

### 5.1 浏览器标签页关闭或登录态失效恢复
- 发现原标签页已关闭或跳至微软登录页时，请用户在 Chrome 重新登录（若停在 `#/code=...` 白屏页按主入口规则先跳 `#/`）；
- 登录后先查 `V_FI_GetTAApply` 确认目标 `SerialNum` 是否仍待报销；
- 若仍待报销，从 `#/` 点击进入全新活表单，调用 `Assist.ashx?method=GetFileInfoFromFileIDs` 校验此前已上传的 `fileid`（水单、高德截图、通行费 PDF）是否全部在线有效，有效则直接复用，免去重复截图与上传。

### 5.2 提交核验与单条备份草稿清理
用户反馈「下一单」或「提交完成」后，严格按以下顺序执行：

1. 调用 `V_FI_GetTAApply`（以当前员工号过滤 `OwnerAccount`），确认上一单 `SerialNum` 已不在待报销列表中；若仍在列表，暂停并提示用户确认是否已完成提交，**不得删除其备份草稿**。
2. 调用 `GetDrafts` 记录删除前草稿总数、各类别计数，以及**全部非目标流程**（如 `Entertainment Reimbursement`、`Travel Application`）的排序 `DraftID` 集合 `protectedBefore`，并确认目标 `DraftID` 存在且 `ProcessName === "Travel Reimbursement"`。
3. 调用 `DeleteDrafts`，`items` 数组中**仅传入该单单个 `DraftID`**。
4. 再次调用 `GetDrafts`，断言总草稿数恰好减 1，且删除后的 `protectedAfter` 与 `protectedBefore` **100% 逐项全等**；一旦出现差异立即停止并汇报。
