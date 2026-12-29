# CIS 接口与表单字段说明

本文档记录 CIS（基于易正 YZSoft BPM + uni-app Hash 路由）招待费报销流程的已验证接口、表结构与边界限制。所有账号、工号、成本中心与业务数据均应在运行时从当前登录会话动态读取，切勿硬编码。

## 1. 登录态与 Hash 路由白屏恢复

- **现象**：微软 Entra ID（MSAL）SSO 登录回调到 `https://<cis-host>/#/code=...&state=...` 后页面空白，刷新依然白屏。
- **原因**：uni-app Hash 路由将回调参数 `#code=...` 解析为路由路径 `/code=...`，路由表无匹配项且无 `onPageNotFound` 兜底。
- **检查与处理**：
  1. 先检查 `sessionStorage` 是否已存在未过期的 MSAL token，`localStorage` 是否已存在 `user`、`employeeId` 及易正授权令牌（只判断是否存在与是否过期，不打印或回显具体值）；
  2. 若登录态已存在，直接导航至 `https://<cis-host>/#/` 即可恢复正常首页；
  3. 若登录态不存在或已过期，暂停并请用户在 Chrome 中重新登录。

## 2. 只读取证接口（均使用 `credentials: 'include'`）

### 2.1 草稿列表 `GetDrafts`
- `GET /YZSoft.Services.REST/BPM/TaskList.ashx?_dc=<ts>&method=GetDrafts&page=1&start=0&limit=50`
- 响应中可能包含 `new Date(...)` 字面量，JSON 解析前需先用正则替换为 ISO 字符串。
- 招待费报销的 `ProcessName` 为 `"Entertainment Reimbursement"`。

### 2.2 单张草稿完整表数据 `GetDraftData`
- `POST /YZSoft.Services.REST/BPM/FormDataProvider.ashx`
- `Content-Type: application/json`
- Body：`[{"Method":"GetDraftData","DraftID":"<draft-guid>"}]`
- 返回 `Tables` 数组，包含主表、明细表及子表的列名（`Columns`）与数据行（`Rows`）。

### 2.3 当前发起岗位信息 `GetPostInfo`
- `GET /YZSoft.Services.REST/BPM/Form.ashx?_dc=<ts>&pn=Entertainment%20Reimbursement&method=GetPostInfo&Permisions=`
- 从返回结果中取 `selectPosition` 作为 `SaveDraft` 的 `OwnerMemberFullName`（不可写死他人岗位路径）。

### 2.4 通用视图查询 `DataBrowser.ashx`
- `POST /YZSoft/Forms/Field/Dialogs/DataBrowser.ashx?method=GetData`
- `Content-Type: application/x-www-form-urlencoded`
- 参数：`ds`、`filters`、`params` 均为 UTF-8 字符串的 Base64 编码 JSON。常用视图：
  - `V_GT_EMPLOYEE`：员工信息（`params`: `[{ op: "like", value: "<员工号>", name: "HRID" }]`）
  - `V_GT_IO`：付款 IO（`filters`: `{ KOSTV: { value: "<成本中心代码>", op: "=" } }`，选择 `KTEXT === "T&E"` 的记录）
  - `V_MeituanOrder`：未核销美团订单（`filters`: `{ OwnerAccount: { value: "<员工号>", op: "=" }, VerificationStatus: { value: "0", op: "=" } }`）

### 2.5 外部招待人员查询 `getParticipant`
- `POST /sam/JsonDateSource/SAM_OpenWindow_DataSource_Handler.ashx?method=getParticipant`
- `Content-Type: application/x-www-form-urlencoded`
- 参数：`DoctorName`、`Hospital`、`DoctorType`、`page`、`limit`。
- 按「姓名 + 医院」查询；若返回 0 条，去掉 `Hospital` 过滤复查一次，确认是医院简称差异还是档案缺失；若返回多条，暂停请用户确认具体医生。

### 2.6 信用卡消费记录 `BusiTranList`
- `POST /Demo/CustomDataBrowserButton/Services.ashx?method=BusiTranList&_dc=<ts>`
- `Content-Type: application/x-www-form-urlencoded`
- 参数：`filters` 为 Base64 JSON `{ EmpNo: { value: "<员工号>", op: "=" } }`，`searchType: "AdvancedSearch"`，`params` 为 Base64 `"[]"`，`page`、`start`、`limit`。
- **对账提示**：通过美团等第三方平台支付的信用卡流水常见 **T+1 次日入账**，且商户名可能显示为通用平台名称，需结合金额与「消费日/次日」综合核对并在汇报中提示用户复核。

### 2.7 附件元数据查询 `Assist.ashx`
- `GET /YZSoft.Services.REST/Attachment/Assist.ashx?method=GetFileInfoFromFileIDs&fileids=<id1;id2>`
- 用于核验已上传 `fileid` 对应的真实文件名与字节大小。

### 2.8 待报销出差申请单 `V_FI_GetTAApply`
- 通过 `DataBrowser.ashx?method=GetData` 查询 `ds: { TableName: "V_FI_GetTAApply" }`，**务必传入** `filters: { OwnerAccount: { value: "<员工号>", op: "=" } }`（未过滤可能返回全公司数万条记录）。
- 关键返回字段：`SerialNum`（出差申请单号，如 `TA...`；勿误按 `TA_No` 匹配）、`TaskID`、`TRNum`、`Description`、`ToCNYTotal`、`CostCenter`、`IOCode`、`CompanyCode`。
- 用户提交对应出差报销后，该申请单会从本视图消失，可用于可靠核验是否已提交。

### 2.9 未报销发票票夹 `V_FI_GetUnUsedInvoice`
- 通过 `DataBrowser.ashx?method=GetData` 查询 `ds: { TableName: "V_FI_GetUnUsedInvoice" }`，`filters: { USE_WCHAT: { value: "<员工号>", op: "=" } }`。
- 关键返回字段：`FPHM`（发票号码）、`FPDM`（发票代码）、`InvID`（绑定明细 `InvoiceID`）、`FPRQ`（开票日期）、`FPZJE`（价税合计）、`FPLB`（发票类别代码）、`Invoice_Type`、`imagename`（绑定明细 `Invoice_Img`）、**`SSFMC`**（销方名称，注意不是 `XSFMC`）。

### 2.10 历史申请单只读明细 `GetFormReadData`
- `POST /YZSoft.Services.REST/BPM/FormDataProvider.ashx`
- `Content-Type: application/json`
- Body：`[{"Method":"GetFormReadData","TaskID":<TA_TaskID整数>}]`
- 返回 `Tables` 中的 `BT_PUR_TA_DTL` 可用于读取原出差申请的行程城市与目的说明，作为高德里程规划依据。

## 3. 核心写接口（严禁调用提交接口）

### 3.1 上传附件 `Upload.ashx`
- `POST /YZSoft.Services.REST/Attachment/Upload.ashx`
- Body：`FormData`，字段名固定为 `fileToUpload`。
- 返回响应中可能含 `new Date(...)`，解析前做字符串化处理。成功时返回 `success: true`、`fileid` 与 `attachment.Name`。

### 3.2 原地保存草稿 `SaveDraft`
- `POST /YZSoft.Services.REST/BPM/Post.ashx?method=Post&uid=`
- `Content-Type: application/xml`
- Header 中必须同时设置 `Method: "SaveDraft"` 与原草稿 `DraftGuid: "<draft-guid>"`：
  - `Method: "SaveDraft"` + `DraftGuid` = 原地覆盖现有草稿（返回 `PostResult: "Saved"`，草稿总数不变）。
  - `Method: "SaveAsDraft"`（网页端「存为草稿」按钮默认调用）= **新建一张重复草稿**，批量修改时切勿误用。
  - `Method: "Post"` = **正式提交流程**，本 Skill 严禁调用。
- XML 序列化须对 `&`、`<`、`>`、`"`、`'` 做实体转义，并保留原表全部列名（`null` 转空串）。`FormData` 包含以下 6 张表：
  - `BT_ENT_Reim`（对象）
  - `BT_ENT_Reim_Dtl`（数组）
  - `BT_ENT_Reim_InternalEntertainment`（数组）
  - `BT_ENT_Reim_ExternalEntertainment`（数组）
  - `BT_ENT_Reim_OtherEntertainment`（数组）
  - `BT_ENT_Reim_MeituanOrders`（数组）

### 3.3 删除重复草稿 `DeleteDrafts`
- `POST /YZSoft.Services.REST/BPM/TaskOpt.ashx?method=DeleteDrafts`
- `Content-Type: application/json`
- Body：`{"items":["<duplicate-draft-guid>"]}`
- 仅在 100% 确认为同一笔费用的重复草稿后调用。

## 4. 关键字段、约束与常见提示

- **`BT_ENT_Reim.DocumentHeader`（招待申请描述）**：数据库列长 500 字符，但前端 `<textarea>` 限制 `maxlength="100"`；且默认可视高度仅 1 行，视觉上容易误以为后半截被截断，核验时需读取元素真实 `value` 或调用 `GetDraftData`。
- **`BT_ENT_Reim_Dtl.Invoice_Des`（发票描述）**：数据库列长 50 字符，精简填写饭店名称、消费金额与实际用餐人数即可。
- **`BT_ENT_Reim_Dtl.Attachment`**：报销明细「支持附件」，多个 `fileid` 用英文分号 `;` 分隔；与 `MeituanAttachment` 分开存储。
- **`BT_ENT_Reim.GuestNumber`**：页面按「内部人数 + 外部医生数 + 其他招待人数」自动计算，更新名单后需同步更新该字段。
- **信用卡字段（`BT_ENT_Reim_Dtl`）**：
  - 使用信用卡：`IsUseCreditCardText: "是"`、`IsUseCreditCardCode: "1"`、`TranSeqNum`、`TranAmount`，清空未使用原因；
  - 未使用信用卡：`IsUseCreditCardText: "否"`、`IsUseCreditCardCode: "0"`、`UnuseCreditCardReasonCode: "6"`、`UnuseCreditCardReasonText: "未达到制度规定的使用限额（>=RMB 300）"`，清空 `TranSeqNum` 与 `TranAmount`。
- **提交前校验缺项**：前端 `validateForm` 会校验 `Vendor_No`、`GuestNumber`、`CC`、`InternalOrder`、`TA_TaskID`（招待费申请单号 EA）、`CityId` 以及明细必填项。若草稿未关联 EA，应在最终汇报中明确提示用户补充后再手动提交。
- **UI 翻译干扰**：若用户开启了 Chrome 自动翻译，页面英文/缩写（如 `CIS`、`T&E`）与标签文字可能被翻偏，建议核验时以接口原始字段为准，或提醒用户关闭站点自动翻译。

## 5. 出差报销（`Travel Reimbursement`）专属字段与前端缺陷

- **表结构**：主表 `BT_TA_Reim`、明细表 `BT_TA_Reim_Dtl`（活表单 Vue 组件上的数组名同为 `BT_TA_Reim_Dtl`）。
- **双字段供应商号**：`BT_TA_Reim` 需同时写入 `Vendor_No` 与 `VendorNo`（前端 `validateForm()` 检查 `VendorNo`）。
- **超预算字段**：`TA_CNYBudget`（预算金额）、`Over_Reason`（超预算理由）、`Memo`（备注）、`Invoice_Qty`（发票数量）。
- **常见 `ExpenseTypeID`**（运行时仍以 `vm.ExpenseTypeList` 为准，并对齐其 `value` 的 JS 类型）：
  - `"1"`：住宿费（酒店）
  - `"3"`：交通费-火车票
  - `"6"`：餐费 Meals
  - `"8"`：加油费
  - `"9"`：高速通行费 / 其他差旅杂费
- **已知前端缺陷（草稿无法打开）**：`Travel Reimbursement` 页面在打开草稿时调用 `noLoadDraftTemplate()` 误传 `{TID: this.tid}`，弹出「程序异常：未正确加载初始化数据」；旧版 `/YZSoft/Forms/Post.aspx?did=...` 可能因 `/bootstrap.js`、`/manifest.js` 返回 SPA HTML 而报 `YZManifest is not defined`。现行可靠路径为通过首页 `#/` 点击「我要发起 → 出差报销」进入全新活表单并注入数据，完整步骤见 [出差报销工作流与高德里程截图指南](travel-reimbursement.md)。
- **深链初始化提醒**：刚完成 MSAL 登录后直接跳转表单深链可能导致 `noLoadApply()` 未执行（`processInfo` 与 `Emp_No` 为空）；需先访问 `#/` 确认用户信息已渲染，再点击入口进入表单页。
