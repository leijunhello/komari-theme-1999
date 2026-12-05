# Komari 1999 简体中文版

复古桌面风格的 Komari 主题。支持实时卡片和表格、节点性能与延迟历史、近一小时延迟与丢包分格，以及可配置的流量额度和月重置显示。左上角入口使用 Komari 自带的登录流程。

![使用模拟数据的界面预览](preview.png)

## 安装

本版以 Komari 1.6.2 为兼容基准。下载 Release 中的 `Komari1999-0.3.0.zip`，从 Komari 后台的主题列表上传，选择 `Komari1999` 并应用。安装包的根目录包含 `komari-theme.json` 和 `dist/`。 [Komari 主题包规范](https://komari-document.pages.dev/en/dev/theme#theme-structure)

## 本地演示

使用 Node.js 22 或更新版本运行以下命令。演示在 `http://127.0.0.1:5206/` 提供模拟节点和历史数据，运行时只访问本机。实际 Komari 登录入口在安装后可用。

```sh
npm test
npm run build
npm run preview
```

## 设置流量重置规则

在主题设置中找到「节点流量重置与校准（JSON）」。可按节点 UUID 或完整显示名配置，UUID 优先。主题读取探针累计量；下一次周期切换由账单设置和探针配置决定，主题规则用来对齐显示。

最简示例为每月 15 日 UTC 零点重置。`offsetMinutes` 是固定 UTC 偏移分钟数，例如 `480` 对应 UTC+08:00。短月缺少该日时使用当月最后一天。

```json
{
  "示例·海港": { "resetDay": 15, "offsetMinutes": 480, "precision": 1 }
}
```

如需校准账单用量，可在同一条规则填写 `sampleAt`、`probeBytes` 和 `billedBytes`。`sampleAt` 用自带时区的 ISO 8601 时间，两项容量单位为字节，分别对应该时刻的探针累计值和商家读数。规则按当前周期使用基准，跨周期后使用探针的实际累计量。`estimated: true` 给估算的校准值加上约数标记。

主题设置通过 Komari 的公开主题接口读取。请只填写愿意公开的显示数据。自动查询公开汇率默认关闭，可在主题设置中启用。

## 打包

先运行 `npm run build`。Windows 可运行 `pwsh -File scripts/package.ps1`，输出 ZIP 和 SHA-256 校验文件。其他系统可用 ZIP 工具在仓库根目录打包同样的文件。存档的根目录包含 `komari-theme.json`、`dist/`、`preview.png`、`LICENSE`、`THIRD-PARTY.md` 和 `licenses/`。

## 许可与致谢

本移植基于 akanotanin 的 Monitor 1999 2.1.0，原主题与本移植使用 MIT 许可。字体和地区旗帜的许可见 [第三方资源](THIRD-PARTY.md)。 [主题上游](https://github.com/akanotanin/monitor-theme-1999/releases/tag/2.1.0)
