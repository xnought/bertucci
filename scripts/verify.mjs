// Open site pages in real Chromium, print console logs, fail on errors, and save screenshots.
import { createReadStream, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";

const ROOT = resolve(import.meta.dirname, "..");
const TYPES = {
	".html": "text/html; charset=utf-8",
	".css": "text/css",
	".js": "text/javascript",
	".mjs": "text/javascript",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".gif": "image/gif",
	".pdf": "application/pdf",
	".ico": "image/x-icon",
	".json": "application/json",
	".txt": "text/plain"
};

const { values: opts } = parseArgs({
	options: {
		url: { type: "string" },
		page: { type: "string", multiple: true, default: [""] },
		viewport: { type: "string", multiple: true, default: ["1200x900"] },
		dark: { type: "boolean", default: false },
		screenshot: { type: "string" },
		click: { type: "string", multiple: true, default: [] },
		press: { type: "string", multiple: true, default: [] },
		frames: { type: "string", default: "0" },
		every: { type: "string", default: "80" },
		"reduced-motion": { type: "boolean", default: false },
		clock: { type: "boolean", default: false },
		"wait-ms": { type: "string", default: "0" },
		"settle-ms": { type: "string", default: "0" },
		timeout: { type: "string", default: "15000" },
		"check-links": { type: "boolean", default: false },
		headed: { type: "boolean", default: false },
		serve: { type: "boolean", default: false },
		port: { type: "string", default: "0" }
	}
});

const server = opts.url ? undefined : await serve(Number(opts.port));
const base = opts.url ?? `http://localhost:${server.address().port}`;

if (opts.serve) {
	console.error(`Serving ${ROOT} at ${base} (Ctrl+C to stop)`);
} else {
	process.exitCode = await verify(base);
	server?.close();
}

async function verify(base) {
	const browser = await chromium.launch({ headless: !opts.headed });
	const errors = [];
	try {
		for (const path of opts.page) {
			for (const vp of opts.viewport) {
				const [width, height] = vp.split("x").map(Number);
				const label = `${path} @ ${vp}${opts.dark ? " dark" : ""}`;
				const pageErrors = await verifyPage(browser, new URL(path, base).href, { width, height }, label);
				errors.push(...pageErrors.map((e) => `${label}: ${e}`));
			}
		}
	} finally {
		await browser.close();
	}
	if (errors.length) {
		console.error("\nFAILED:");
		for (const e of errors) console.error(`  - ${e}`);
		return 1;
	}
	console.error("\nPASSED");
	return 0;
}

async function verifyPage(browser, url, viewport, label) {
	const context = await browser.newContext({
		viewport,
		colorScheme: opts.dark ? "dark" : "light",
		reducedMotion: opts["reduced-motion"] ? "reduce" : "no-preference"
	});
	const page = await context.newPage();
	if (opts.clock) await page.clock.install();
	const logs = [];
	const errors = [];
	page.on("console", (msg) => {
		logs.push(`[${msg.type()}] ${msg.text()}`);
		if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
	});
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText})`));
	page.on("response", (res) => {
		if (res.status() >= 400) errors.push(`http ${res.status()}: ${res.url()}`);
	});

	console.error(`\n=== ${label}`);
	const timeout = Number(opts.timeout);
	await page.goto(url, { waitUntil: "load", timeout });
	// A paused fake clock only moves when we say so; screenshots would otherwise advance it.
	if (opts.clock) await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 10);
	const settleMs = Number(opts["settle-ms"]);
	if (settleMs > 0) await (opts.clock ? page.clock.runFor(settleMs) : page.waitForTimeout(settleMs));
	for (const selector of opts.click) {
		console.error(`click ${selector}`);
		await page.click(selector, { timeout });
	}
	for (const key of opts.press) {
		console.error(`press ${key}`);
		await page.keyboard.press(key);
	}
	const waitMs = Number(opts["wait-ms"]);
	if (waitMs > 0) await (opts.clock ? page.clock.runFor(waitMs) : page.waitForTimeout(waitMs));
	if (Number(opts.frames) > 0) await captureFrames(page, label);

	const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
	if (overflow > 0) errors.push(`horizontal scroll: page is ${overflow}px wider than the viewport`);

	if (opts.screenshot) {
		const out = screenshotPath(opts.screenshot, label);
		mkdirSync(dirname(out), { recursive: true });
		await page.screenshot({ path: out, fullPage: true });
		console.error(`screenshot ${out}`);
	}
	if (opts["check-links"]) errors.push(...(await checkLinks(page)));

	for (const l of logs) console.error(l);
	console.error(errors.length ? `${errors.length} error(s)` : "ok");
	await context.close();
	return errors;
}

// Viewport screenshots at a fixed interval, for judging motion and transitions frame by frame.
async function captureFrames(page, label) {
	const template = opts.screenshot ?? "screenshots/frame.png";
	const base = screenshotPath(template, label).replace(/\.png$/, "");
	mkdirSync(dirname(base), { recursive: true });
	for (let i = 0; i < Number(opts.frames); i++) {
		const t0 = Date.now();
		await page.screenshot({ path: `${base}-f${String(i).padStart(2, "0")}.png` });
		if (opts.clock) await page.clock.runFor(Number(opts.every));
		else await page.waitForTimeout(Math.max(0, Number(opts.every) - (Date.now() - t0)));
	}
	console.error(`frames ${base}-f00.png .. f${String(Number(opts.frames) - 1).padStart(2, "0")}`);

	const imgs = [];
	for (let i = 0; i < Number(opts.frames); i++) {
		const data = readFileSync(`${base}-f${String(i).padStart(2, "0")}.png`).toString("base64");
		imgs.push(`<figure><img src="data:image/png;base64,${data}"><figcaption>${i * Number(opts.every)}ms</figcaption></figure>`);
	}
	const sheet = await page.context().newPage();
	await sheet.setViewportSize({ width: 1600, height: 900 });
	await sheet.setContent(`<body style="margin:0;background:#777;font:12px monospace;color:#fff;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:6px">
		<style>figure{margin:0}img{width:100%;display:block}</style>${imgs.join("")}</body>`);
	await sheet.screenshot({ path: `${base}-sheet.png`, fullPage: true });
	await sheet.close();
	console.error(`contact sheet ${base}-sheet.png`);
}

async function checkLinks(page) {
	const hrefs = await page.$$eval("a[href]", (as) => [...new Set(as.map((a) => a.href))]);
	const results = await Promise.all(
		hrefs.filter((h) => h.startsWith("http")).map(async (href) => {
			try {
				const res = await fetch(href, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(10000) });
				return res.status >= 400 && res.status !== 999 ? `broken link ${res.status}: ${href}` : null;
			} catch (err) {
				return `broken link (${err.cause?.code ?? err.name}): ${href}`;
			}
		})
	);
	console.error(`checked ${hrefs.length} link(s)`);
	return results.filter(Boolean);
}

function screenshotPath(template, label) {
	const runs = opts.page.length * opts.viewport.length;
	if (runs === 1) return template;
	const slug = label.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "root";
	const ext = extname(template) || ".png";
	return `${template.slice(0, template.length - extname(template).length)}-${slug}${ext}`;
}

function serve(port) {
	const srv = createServer((req, res) => {
		const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
		let file = normalize(join(ROOT, path));
		if (!file.startsWith(ROOT)) return void res.writeHead(403).end();
		try {
			if (statSync(file).isDirectory()) file = join(file, "index.html");
			statSync(file);
		} catch {
			return void res.writeHead(404).end("not found");
		}
		res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
		createReadStream(file).pipe(res);
	});
	return new Promise((ok) => srv.listen(port, "127.0.0.1", () => ok(srv)));
}
