# Website Localizer · 英文网站中文化

输入一个英文网站网址，让 AI 为该站制作简体中文翻译书签和浏览器扩展。用户仍在原网址操作，原站继续提供数据、计算、登录、判题和进度管理。

[Skill 定义](skills/localize-web-zh/SKILL.md) · [适配与验收](skills/localize-web-zh/references/adapter.md) · [SQLBolt 最小示例](skills/localize-web-zh/assets/example.json)

## 怎样使用

将 [localize-web-zh](skills/localize-web-zh) 整个目录交给支持 `SKILL.md` 的客户端安装。请保留目录里的脚本、资源和参考文件。安装后可以直接发送一个英文网站网址，也可以显式调用。

```text
$localize-web-zh https://sqlbolt.com/lesson/select_queries_with_constraints
```

如果网址后另外写了“总结”“查价格”等要求，会优先按具体任务处理。仅发送 URL 时能否自动触发取决于客户端。在不支持自动选择的客户端，请明确指定这个 Skill。

AI 会核实原站、检查现有中文选项、识别页面文字和交互、按站点建立本地词库，再用同一份词库生成三个文件。内置示例仅含 SQLBolt 第 2 课的六条界面规则。新站需要依据真实网页建立对应规则。

| 交付文件 | 用途 |
| --- | --- |
| `website-zh.html` | 自包含的入口。在电脑浏览器中把蓝色链接拖到书签栏，打开目标页后点书签。换页后按需再点 |
| `website-zh.zip` | Chrome 和 Edge 的自动翻译扩展。解压后在扩展管理页开启开发者模式，加载包含 `manifest.json` 的目录 |
| `website-zh-source.zip` | 本地词库、脚本与入口模板，可修改后再次构建 |

书签版刷新即可恢复原文。扩展版先停用扩展，再刷新原站。入口文件能在本地打开，目标网站仍需正常联网访问。

## 本地运行示例

从项目根目录运行。构建使用 Python 3.10+ 标准库，验证还需要 Node.js 20+。输出目录必须尚未存在。

```sh
cd skills/localize-web-zh
python3 scripts/build.py assets/example.json demo-out
node scripts/check.mjs demo-out
```

Windows PowerShell 可在 Python 命令名为 `python` 时使用以下命令。

```powershell
Set-Location skills/localize-web-zh
$env:PYTHON = "python"
python scripts/build.py assets/example.json demo-out
node scripts/check.mjs demo-out
```

要适配其他网站，把示例复制为单独的 `site.json`。替换所有域名、路径、选择器和词条，给动态控件指定稳定的父容器，再用新路径和新的输出目录运行两条命令。请勿把用户输入、私有页面、令牌、浏览记录或敏感参数放入配置或提交到公开仓库。

## 原理与边界

- 翻译脚本核对来源、页面路径、CSS 选择器和原文。匹配含糊时保留英文。按钮图标、链接与事件节点保持原样。
- 同一套本地翻译逻辑用于压缩书签和 Manifest V3 扩展。脚本不调用外部翻译 API，不接管原站的网络请求或判断逻辑。
- 单页应用可开启 `spa`，井号路由可开启 `hashRoutes`。图片、画布、跨域内嵌页、封闭组件以及依赖查询参数区分的页面可能需要额外适配。
- 自动检查覆盖压缩包完整性、词库一致性、脚本语法、作用域和模拟交互。实际安装、页面覆盖率和关键业务行为需要在目标站另行核对。站点结构或原文变化后应重新验证。

这是非官方本地化工具。只处理获准访问和使用的内容。
