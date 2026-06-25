# 阿里国际站命令词生成器｜原界面保留 + Render Playwright + 图片OCR版

## 说明

本版本保留原始页面界面和流程，只增强两项能力：

1. Render 后端使用 Playwright 抓取网页全文。
2. 增加图片资料识别功能，可上传产品页截图、店铺截图、产品图截图进行 OCR 识别，结果会自动补充到“补充资料”。

## 为什么需要 OCR

阿里国际站页面在云端环境可能触发 Captcha Interception，例如：

- Sorry, we have detected unusual traffic from your network.
- Captcha Interception

这种情况不是工具逻辑错误，而是 Alibaba 对 Render 云端 IP 触发了风控。此时可通过人工打开页面截图，再上传图片给工具识别，继续补充企业资料、产品结构和卖点信息。

## 部署

推荐 Render Docker 部署。

- Environment: Docker
- Health Check Path: /health

## 本地运行

```bash
npm install
npm start
```

打开：

```text
http://localhost:3000
```

## 注意

- API Key 仍然在页面中由用户自己配置，保存在浏览器 localStorage，不放 GitHub，不放 Render 环境变量。
- OCR 使用 tesseract.js，支持英文和简体中文识别，但识别效果取决于截图清晰度。
- 若 Render 构建较慢，通常是首次安装 OCR 依赖所致。
