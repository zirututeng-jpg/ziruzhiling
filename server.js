import express from "express";
import { chromium } from "playwright";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
import { createWorker } from "tesseract.js";

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 12 * 1024 * 1024,
    files: 8
  }
});

app.use(express.json({ limit: "20mb" }));
app.use(express.static(path.join(__dirname, "public")));

function normalizeWhitespace(text = "") {
  return String(text || "")
    .replace(/\r/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cleanText(text = "") {
  return normalizeWhitespace(text)
    .split("\n")
    .map((line) => normalizeWhitespace(line))
    .filter((line) => line.length > 1)
    .filter((line, index, arr) => arr.indexOf(line) === index)
    .filter((line) => !/^(home|about us|contact us|privacy policy|terms|all rights reserved|copyright|login|sign in|join free)$/i.test(line))
    .join("\n")
    .slice(0, 18000);
}

function isCaptchaText(text = "") {
  return /Captcha Interception|unusual traffic|detected unusual traffic|验证码|访问异常|安全验证/i.test(text);
}

async function scrapeUrl(url) {
  let browser;
  const normalizedUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"]
    });

    const page = await browser.newPage({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      viewport: { width: 1440, height: 1200 }
    });

    await page.goto(normalizedUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(5000);

    const data = await page.evaluate(() => {
      const text = (node) => (node?.innerText || node?.textContent || "").trim();
      const title = document.title || "";
      const description =
        document.querySelector('meta[name="description"]')?.getAttribute("content") ||
        document.querySelector('meta[property="og:description"]')?.getAttribute("content") ||
        "";
      const keywords = document.querySelector('meta[name="keywords"]')?.getAttribute("content") || "";
      const headings = Array.from(document.querySelectorAll("h1,h2,h3"))
        .map(text)
        .filter(Boolean)
        .slice(0, 40);
      const body = document.body?.innerText || "";
      const images = Array.from(document.images)
        .map((img) => ({ src: img.src || "", alt: img.alt || "" }))
        .filter((img) => img.src)
        .slice(0, 30);
      return { title, description, keywords, headings, body, images };
    });

    await browser.close();

    const fullText = cleanText([
      `来源：${normalizedUrl}`,
      data.title ? `页面标题：${data.title}` : "",
      data.description ? `页面描述：${data.description}` : "",
      data.keywords ? `页面关键词：${data.keywords}` : "",
      data.headings.length ? `页面标题层级：${data.headings.join(" / ")}` : "",
      data.images.length ? `图片摘要：${data.images.map((img) => img.alt).filter(Boolean).slice(0, 20).join(" / ")}` : "",
      "正文：",
      data.body || ""
    ].filter(Boolean).join("\n"));

    return {
      url: normalizedUrl,
      ok: true,
      source: "Render Playwright 全页抓取",
      captcha: isCaptchaText(`${data.title}\n${data.body}`),
      text: fullText
    };
  } catch (error) {
    if (browser) {
      try { await browser.close(); } catch {}
    }
    return { url: normalizedUrl, ok: false, source: "", message: error.message, text: `抓取失败：${error.message}` };
  }
}

async function recognizeImage(file) {
  let worker;
  try {
    worker = await createWorker("eng+chi_sim");
    const result = await worker.recognize(file.buffer);
    await worker.terminate();
    return {
      ok: true,
      filename: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      text: cleanText(result?.data?.text || "")
    };
  } catch (error) {
    if (worker) {
      try { await worker.terminate(); } catch {}
    }
    return {
      ok: false,
      filename: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      message: error.message,
      text: ""
    };
  }
}

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "intl-prompt-generator", mode: "original-ui-playwright-scrape-ocr", time: new Date().toISOString() });
});

app.post("/api/research-urls", async (req, res) => {
  const urls = Array.isArray(req.body?.urls) ? req.body.urls : [];
  if (!urls.length) return res.status(400).json({ ok: false, message: "缺少 urls" });
  const results = [];
  for (const url of urls) results.push(await scrapeUrl(url));
  res.json({ ok: true, results });
});

app.post("/api/ocr-images", upload.array("images", 8), async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ ok: false, message: "缺少图片文件" });

  const results = [];
  for (const file of files) {
    results.push(await recognizeImage(file));
  }

  res.json({ ok: true, count: results.length, results });
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`INTL PROMPT GENERATOR RUNNING ON ${PORT}`));
