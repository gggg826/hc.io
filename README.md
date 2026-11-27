# HYPER-CORE // 超频核心

这是超频核心的公开网页原型发布仓库。网页源文件位于 `site/`，GitHub Pages 通过 `.github/workflows/prototype-pages.yml` 部署。

## 试玩

到本仓库 **Settings → Pages** 查看发布地址。默认地址形式为 `https://<owner>.github.io/<repository>/`。不需要自定义域名。

- 点击模块仓库，再点击棋盘部署；拖拽可移动，R 旋转，右键回收。
- 空格启动 / 暂停 15 秒反应。鼠标悬停降温，按住左键开启超频场。
- 达标后三选一，盘面保留。结束一局回收暗物质，升级天赋后重新开始。
- 浏览器本地存档，不会上传玩家进度。

## 部署

首次在 **Settings → Pages → Source** 选择 **GitHub Actions**。

本仓库 `main` 的 `site/` 更新会自动触发部署；也可在 **Actions → Deploy HYPER-CORE prototype to GitHub Pages → Run workflow → main** 手动部署。

这些文件由源码库同步生成。请勿直接编辑 `site/` 或部署工作流，后续同步可能覆盖改动。这里只包含公开网页代码，不包含设计文档、私有 Git 历史或同步凭据。
