# Real Plugin 0.3.0

首个公开发布（GitHub）。适配 DSH **0.3.0-rc.1** 桌面端。

## 修掉的问题

- **官方插件 / 会话插件 / 社区插件三个标签页读不出数据**。0.3 起 Client Remote 走 typert
  客户端，调用前按声明校验实参个数；`pluginManager.listBundles` 声明了一个可选的
  `{ names? }` 记录，裸调用 `listBundles()` 会报
  `expected 1 argument(s), got 0`，三个标签页共用这次读取，于是集体变空。现在显式传
  `{}`（等于列出全部），并在离线用例里加了同样的实参校验，防止回退。
- 发布产物缺 `zh-descriptions.js`：Host 半部 `index.js` 会导入它，而 `files` 没列，
  用 tarball 或 git 地址安装会直接 `Cannot find module`。已补进 `files`，并新增
  `scripts/verify-package.mjs`（打包 → 离线安装 → 逐字节比对 → 加载两个半部）。

## 其它变更

- `engines.dsh` 声明 `^0.3.0-rc.1`；低于该版本的 Host 按声明拒绝加载，不会带着半个页面运行。
- 插件版本从 0.2.1 升到 0.3.0，与 DSH 版本对齐；补齐 `repository` / `license` / `keywords`。
- README 增加安装章节（仓库地址与 Release 资产两种地址）与 0.3 的 Remote 实参规则说明。

## 验证

- `real-plugin-dev/host.test.mjs`：170/170 通过。
- `real-plugin-dev/client-smoke.test.mjs`：36 项全部通过。
- `scripts/verify-package.mjs`：离线安装成功、载荷与源码逐字节一致、Host/Client 两个半部均可加载。
- 在运行中的 0.3.0-rc.1 桌面端实测六个标签页（系统 / 官方 / 会话 / 社区 / MCP / 技能）均正常出数据。

未在 0.2.x 上回归：本发布只面向 DSH 0.3.0-rc.1 及以上。
