# 我们的小星球

一个可安装到手机桌面的 3D 球形照片墙。照片默认只保存在当前设备的 IndexedDB 中，不会上传到服务器。

## 本地运行

```bash
npm run dev
```

然后打开 `http://localhost:8080`。

## 已实现

- Three.js / CSS3DRenderer 真正的三维球面照片墙
- 单指或鼠标拖动旋转、惯性、双指或滚轮缩放
- 手机相册多选导入、图片压缩、IndexedDB 本地持久保存
- 点击放大、删除单张照片
- ZIP 备份与恢复（恢复时跳过已有照片）
- PWA  manifest、Service Worker、离线应用外壳、桌面图标
- 自定义星球名称、自动旋转开关、存储用量提示

## 部署

这是纯静态站点，将整个目录部署到任意 HTTPS 静态托管即可。不要只上传 `index.html`，需要同时保留 `app.js`、`db.js`、`styles.css`、`vendor`、`assets`、`manifest.webmanifest` 和 `sw.js`。

PWA 安装与离线缓存要求 HTTPS；`localhost` 仅用于电脑测试。手机直接通过局域网 HTTP 可以试用，但正式使用建议部署 HTTPS。

## 数据说明

照片存储在当前浏览器中。清除网站数据、使用隐私浏览模式或更换设备都可能导致照片不可用，请定期在设置中导出 ZIP 备份。

## 正式网址

https://twt113322.github.io/our-little-universe/

手机也可以扫描 `assets/phone-qr.png` 中的二维码打开。
