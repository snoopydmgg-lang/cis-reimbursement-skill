# Chrome DevTools MCP 跨机文件上传指南

## 1. 为什么 `upload_file` 会报错 `is not within any of the configured workspace roots`

`chrome-devtools-mcp` 在执行本地文件读写工具（如 `upload_file`、`take_screenshot`）时会调用路径校验逻辑 `validatePath`：

- 当客户端未协商 MCP `roots` 能力，且服务端启动参数未配置 `--workspace`（或 `--filesystemRoot`）时，允许访问的根目录默认**仅包含 `os.tmpdir()`（操作系统临时目录）**；
- 传入工作区、桌面、下载目录或其他任意路径都会直接拒绝。

## 2. Windows 8.3 短路径陷阱

在 Windows 上，`os.tmpdir()` 与 `fs.realpathSync(os.tmpdir())` 可能返回 8.3 短路径（例如将较长用户名折叠为 `XXXXXX~1` 形式），而 `chrome-devtools-mcp` 内部按规范化字符串前缀进行比对。

因此，**不要手工拼接长路径用户名**；必须直接使用 `os.tmpdir()` 原样返回值作为上传暂存前缀。

## 3. 推荐：免配置跨电脑 / 跨 AI 通用流程

无需修改他人电脑的 MCP 配置文件，在 Windows / macOS / Linux 及各类支持 `chrome-devtools-mcp` 的 AI 客户端上均可直接复用。

### 第 0 步（可选）：为截图直接创建 `os.tmpdir()` 短路径目录

当待上传文件需要由浏览器工具直接生成（例如高德地图路线截图 `take_screenshot`）时，先创建临时目录并直接把 `filePath` 指向该目录：

```bash
node scripts/stage_for_devtools_upload.mjs mkdir [tag]
```

脚本会在 `os.tmpdir()` 下创建 `<os.tmpdir()>/devtools-upload-[tag-]<timestamp>-<rand>`（原样保留 Windows 8.3 短路径）并返回 `{ tmpRoot, stageDir }`；截图保存与目视核验完成后，按下方第 2～3 步选入上传并清理 `stageDir`。

### 第 1 步：暂存已有待上传文件到 `os.tmpdir()`

```bash
node scripts/stage_for_devtools_upload.mjs stage "<文件1>" "<文件2>"
```

脚本会校验源文件存在，创建唯一的 `<os.tmpdir()>/devtools-upload-<timestamp>-<rand>` 目录，复制文件并输出 JSON：

```json
{
  "tmpRoot": "...",
  "stageDir": "...",
  "files": [
    { "source": "...", "name": "...", "stagedPath": "...", "size": 12345 }
  ]
}
```

### 第 2 步：调用 `upload_file` 选入同源临时控件

1. 在目标站点页面中通过 `evaluate_script` 临时创建 `<input id="__tmp_upload" type="file" multiple aria-label="tmp_upload">`；
2. `take_snapshot` 获取该 `<input>` 的 `uid`；
3. 调用 `upload_file`，将上一步返回的精确 `stagedPath` 数组传入 `filePaths`；
4. 在同源页面内读取 `document.getElementById('__tmp_upload').files`，构造 `FormData` 调用目标站点上传接口，完成后移除临时 `<input>`。

### 第 3 步：清理暂存目录

```bash
node scripts/stage_for_devtools_upload.mjs cleanup "<stageDir>"
```

该命令内置路径护栏，仅允许删除位于 `os.tmpdir()` 下且以 `devtools-upload-` 开头的目录。

## 4. 可选：长期直连常用目录（`mcp_config.json`）

如果希望本机直接从业务目录调用 `upload_file` 而免去暂存步骤，可在 MCP 配置文件中为 `chrome-devtools-mcp` 追加一个或多个 `--workspace` 参数（修改后需重启客户端或重载 MCP 服务）：

```json
{
  "mcpServers": {
    "chrome-devtools": {
      "command": "npx",
      "args": [
        "-y",
        "chrome-devtools-mcp@latest",
        "--autoConnect",
        "--workspace=<your-work-dir>"
      ]
    }
  }
}
```

提示：即使配置了 `--workspace`，在把 Skill 分享给别人时仍建议保留上述 `stage_for_devtools_upload.mjs` 流程作为默认上传路径，避免因对方机器未改配置而中断。
