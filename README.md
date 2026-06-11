# 个人日程计划与统计

这是一个支持本地使用、PWA 安装和 Supabase 云端同步的个人日程工具。

## 本地使用

直接打开 `index.html` 可以使用基础日程录入和统计功能。此模式下数据保存在当前设备浏览器的 `localStorage` 中。

## 多设备同步

1. 创建一个 Supabase 项目。
2. 在 Supabase SQL Editor 运行 `supabase-schema.sql`。
3. 将本项目部署到 HTTPS 静态站点，例如 Netlify、Vercel、Cloudflare Pages、GitHub Pages。可以直接上传 `schedule-pwa-deploy.zip`，也可以上传整个项目目录。
4. 在电脑和手机打开同一个网址。
5. 在页面的“多设备录入”区域填入 Supabase URL、Anon Key 和同一个同步空间名称。
6. 点击“保存配置”或“立即同步”。

同一个同步空间会共享一份日程数据。请把同步空间当作轻量口令使用，不要设置得太容易猜。

## PWA 安装

部署到 HTTPS 后，支持在手机浏览器中添加到主屏幕。离线时仍可录入，恢复网络后点击“立即同步”即可上传。

## 测试

如果本机安装了 Node.js，可以运行：

```bash
npm test
```

## 部署配置

项目已包含 `vercel.json`、`netlify.toml` 和 `_headers`，用于确保 `sw.js` 不被长期缓存、`manifest.webmanifest` 使用正确内容类型。
