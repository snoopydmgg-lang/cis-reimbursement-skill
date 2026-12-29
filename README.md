# CIS报销

CIS 招待费报销与出差报销工作流。用户提供零散发票/小票/通行费 PDF 要求按公司申请单整理归类、通过 Outlook/邮箱接口投递入票夹，或通过 Chrome DevTools 核对填写 CIS 报销单时使用；含自动分拣对账、入票夹插件接口、MSAL 白屏自愈、招待费原地保存、差旅活表单注入、高德最长高速里程截图、os.tmpdir() 跨机上传与跨流程草稿保护；绝不自动提交。

## 安装

```bash
npx -y skills add snoopydmgg-lang/cis-reimbursement-skill -g --all
```

## 使用

安装后，可以这样开始：

> 请使用 $CIS报销 对照公司 CIS 申请单整理归类发票，必要时经 Outlook/邮箱接口投递入票夹，再逐单填入招待费或出差报销单并保持未提交。

## 运行依赖

- 支持 Agent Skills 的客户端
- 工具依赖：chrome-devtools
- Node.js 18+（用于运行 scripts/stage_for_devtools_upload.mjs 跨机免配置上传脚本）
- 可选：用户自行部署的 Outlook 插件（用于调用「入票夹」接口，无插件时可回退至 Outlook 网页版草稿）

## 内容

本仓库只发布运行这个 Skill 所需的文件。本地评测样本、预期答案、个人收票配置和运行记录不包含在公开包中。
