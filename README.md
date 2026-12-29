# CIS报销（Antigravity 插件 / Agent Skill）

CIS 招待费报销与出差报销工作流。支持将零散发票/小票/通行费 PDF 按公司 CIS 申请单整理归类、调用用户自装的 Outlook/邮箱插件投递入票夹、招待费原地保存、差旅活表单逐单注入、私车高德最长高速里程截图与 `os.tmpdir()` 跨机免配置上传；**绝不自动提交**。

## 安装方式

### 方式 1：Antigravity 原生插件（推荐，支持 `@CIS报销` 直接呼出）

- **Windows PowerShell**：
  ```powershell
  git clone https://github.com/snoopydmgg-lang/cis-reimbursement-skill.git "$env:USERPROFILE\.gemini\config\plugins\cis-reimbursement"
  ```
- **macOS / Linux**：
  ```bash
  git clone https://github.com/snoopydmgg-lang/cis-reimbursement-skill.git "$HOME/.gemini/config/plugins/cis-reimbursement"
  ```

安装后在对话框输入 `@CIS报销`（或 `@cis-reimbursement`）即可直接呼出；若未立即出现在 `@` 菜单中，刷新界面或重启一次 Antigravity。

### 方式 2：通用 Agent Skills（适用于 Claude Code / Codex / Cursor 等）

```bash
npx -y skills add snoopydmgg-lang/cis-reimbursement-skill -g --all
```

## 使用示例

> @CIS报销 把这堆零散发票按我 CIS 里的申请单整理归类，先给我看《发票归类对账单》，我确认后再逐单填入报销表单并上传附件，保持全部单据未提交。

## 运行依赖

- Antigravity（插件模式）或支持 Agent Skills 的客户端
- 工具依赖：`chrome-devtools` MCP
- Node.js 18+（用于运行 `skills/CIS报销/scripts/stage_for_devtools_upload.mjs` 跨机免配置上传脚本）
- 可选：用户自行部署的 Outlook 插件（用于调用「入票夹」接口；无插件时可回退至 Outlook 网页版草稿）

## 隐私与安全

本仓库仅包含运行插件与 Skill 所需文件，不包含任何个人邮箱、公司域名、工号、本地收票配置、评测样本或运行记录。
