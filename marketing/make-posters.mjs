// Draws every Instagram image: `node marketing/make-posters.mjs` (needs a Mac with Chrome).
// Posts are 1080x1350, stories 1080x1920. Change NAME to rename them all, except "hello",
// whose drawing spells the name with the owl's eyes.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const NAME = "Hoothesis";
const FINE = "Free AI research coach for high schoolers. Ages 13+. Under 18? Ask a parent first.";
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "instagram");

const INK = "#14123a", SKY = "#7dd3fc", PERI = "#818cf8", GREEN = "#86efac", AMBER = "#fbbf24", PALE = "#e0f2fe";

let made = 0;
/** The app's owl. look = where the pupils point, lid = 0 (open) to 1 (shut). */
function owl({ look = [0.9, -0.9], lid = 0, top = SKY, bottom = PERI, box = "13 9 38 45", pupil = 1.5, style = "" } = {}) {
  const id = `g${++made}`;
  const eye = (x) => `<circle cx="${x}" cy="27.5" r="7" fill="#0f172a"/><circle cx="${x}" cy="27.5" r="4.6" fill="${PALE}"/>
    <circle cx="${x + look[0] * 1.7}" cy="${27.5 + look[1] * 1.7}" r="${pupil}" fill="#0f172a"/>
    ${lid ? `<clipPath id="${id}${Math.floor(x)}"><circle cx="${x}" cy="27.5" r="7.1"/></clipPath><rect x="${x - 8}" y="19.5" width="16" height="${16 * lid}" fill="${PERI}" clip-path="url(#${id}${Math.floor(x)})"/>` : ""}`;
  return `<svg viewBox="${box}" style="${style}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>
    <path d="M17 11 L25 17 Q32 14.5 39 17 L47 11 L46.5 28 C49 42 41.5 52 32 52 C22.5 52 15 42 17.5 28 Z" fill="url(#${id})"/>
    <path d="M26 41 l3 2.5 l3 -2.5 l3 2.5 l3 -2.5 M28 46 l2 2 l2 -2 l2 2 l2 -2" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>
    ${eye(25.5)}${eye(38.5)}<path d="M32 31.5 L34.6 35 L32 39 L29.4 35 Z" fill="${AMBER}"/></svg>`;
}

const brand = (color, extra = "") => `<div class="brand" style="color:${color};${extra}">${owl({ style: "width:62px" })}<b>${NAME}</b></div>`;

function hello(h) {
  const eye = (cx) => `<circle cx="${cx}" cy="0" r="150" fill="${PALE}"/><circle cx="${cx + 26}" cy="-26" r="72" fill="${INK}"/><circle cx="${cx + 52}" cy="-54" r="21" fill="#fff"/>`;
  const y = h > 1500 ? h / 2 - 230 : 372;
  return `<body style="background:${AMBER}"><svg viewBox="0 0 1080 ${h}" style="inset:0;width:1080px;height:${h}px">
    <path d="M150 ${y - 330} L350 ${y - 190} Q540 ${y - 240} 730 ${y - 190} L930 ${y - 330} L950 ${y + 40} C1010 ${y + 420} 860 ${y + 640} 540 ${y + 640} C220 ${y + 640} 70 ${y + 420} 130 ${y + 40} Z" fill="${INK}"/>
    <g transform="translate(0 ${y})">${eye(385)}${eye(695)}<path d="M540 90 L600 165 L540 250 L480 165 Z" fill="${AMBER}"/>
      <text x="115" y="112" text-anchor="middle" class="d" font-size="330" fill="${INK}" stroke="${AMBER}" stroke-width="26" paint-order="stroke">H</text>
      <text x="965" y="112" text-anchor="middle" class="d" font-size="330" fill="${INK}" stroke="${AMBER}" stroke-width="26" paint-order="stroke">T</text>
      <text x="540" y="495" text-anchor="middle" class="d" font-size="270" fill="${AMBER}">HESIS</text></g></svg>
    <div style="left:70px;right:70px;top:${y + 675}px;text-align:center"><h1 style="font-size:92px;color:${INK}">Give a hoot.<br>Start your research.</h1></div>
    <p class="fine" style="top:${y + 865}px;bottom:auto;color:${INK}"><b>${NAME}.</b> ${FINE}</p></body>`;
}

function night(h) {
  const top = h > 1500 ? 260 : 80;
  return `<body style="background:${INK}">
    ${[[1000, 300], [900, 400], [1030, 580], [560, 90], [800, 690], [980, 760]].map(([x, y], i) => `<i style="left:${x}px;top:${y + top - 80}px;width:${8 + (i % 3) * 5}px;height:${8 + (i % 3) * 5}px;border-radius:50%;background:${AMBER}"></i>`).join("")}
    <div style="left:70px;right:60px;top:${top}px"><p style="font:700 44px Avenir Next;color:${AMBER};margin-bottom:26px">2:07 a.m.</p>
      <h1 style="font-size:158px;color:${PALE}">That random<br>thought?<br><span style="color:${AMBER}">Research it.</span></h1></div>
    ${owl({ look: [0, -1], pupil: 1.9, style: `width:900px;left:90px;top:${h - (h > 1500 ? 800 : 630)}px` })}
    ${brand(PALE, `top:${top - 6}px;right:60px`)}</body>`;
}

function why(h) {
  const top = h > 1500 ? 250 : 64;
  return `<body style="background:${SKY}">${brand(INK, `top:${top}px;left:64px`)}
    <h1 style="left:56px;top:${top + 120}px;font-size:400px;line-height:.86;color:${INK}">Wait<br>why?</h1>
    <p style="left:64px;top:${top + 850}px;width:500px;font:700 50px/1.2 Avenir Next;color:${INK}">Published research starts with a question. Come find yours.</p>
    ${owl({ look: [-1, -0.8], top: PERI, bottom: "#4f46e5", style: `width:620px;right:-120px;top:${h - 560 - (h > 1500 ? 230 : 0)}px;transform:rotate(-14deg)` })}
    <p class="fine" style="right:auto;width:470px;text-align:left;bottom:${h > 1500 ? 290 : 56}px;color:${INK}">${FINE}</p></body>`;
}

const bubble = (text, mine) => `<span style="align-self:${mine ? "flex-end" : "flex-start"};background:${mine ? INK : "#fff"};color:${mine ? "#fff" : INK}">${text}</span>`;
const chat = () => `<body style="background:${GREEN}">
    <h1 style="left:64px;right:40px;top:64px;font-size:160px;color:${INK}">&ldquo;idk what to research&rdquo;</h1>
    <div class="chat">${bubble("i want to do research", true)}${bubble("on what?", false)}${bubble("&hellip;idk. i just like music", true)}${bubble("ok. what have you always wondered about it?", false)}${bubble("why do sad songs feel GOOD", true)}</div>
    ${owl({ look: [1, -0.9], style: "width:440px;left:-20px;top:1000px;transform:rotate(6deg)" })}
    <h1 style="left:470px;right:40px;top:1032px;font-size:104px;color:${INK}">Now that&rsquo;s a start.</h1>
    ${brand(INK, "left:470px;top:1246px")}</body>`;

const eyes = () => `<body style="background:${PERI}">
    ${owl({ look: [0, 0.35], lid: 0.42, pupil: 1.9, top: PERI, bottom: PERI, box: "17.2 18.5 29.6 21.5", style: "width:1080px;left:0;top:-170px" })}
    <div style="left:64px;right:40px;top:640px"><h1 style="font-size:176px;color:${INK}">I won&rsquo;t<br>write it<br>for you.</h1>
    <p style="font:700 48px/1.25 Avenir Next;color:${INK};margin-top:22px">I&rsquo;ll ask better questions until you can.</p></div>
    ${brand(INK, "left:64px;bottom:44px")}</body>`;

const STEPS = ["Pick a topic", "Learn the basics", "Write question ideas", "Take the quiz", "Read real papers", "Choose your question", "Get your plan"];
function route() {
  const y = (i) => 400 + i * 120, x = (i) => 250 + Math.sin(i * 1.05) * 130;
  const line = STEPS.map((_, i) => i ? `C ${x(i - 1)} ${y(i - 1) + 61} ${x(i)} ${y(i) - 61} ${x(i)} ${y(i)}` : `M ${x(0)} ${y(0)}`).join(" ");
  return `<body style="background:${INK}"><h1 style="left:64px;top:64px;font-size:128px;color:${PALE}">From &ldquo;idk&rdquo; to a<br><span style="color:${AMBER}">research plan.</span></h1>
    <svg viewBox="0 0 1080 1350" style="inset:0;width:1080px;height:1350px"><path d="${line}" fill="none" stroke="${PERI}" stroke-width="26" stroke-linecap="round"/>
    ${STEPS.map((s, i) => `<circle cx="${x(i)}" cy="${y(i)}" r="46" fill="${i === 6 ? AMBER : SKY}"/><text x="${x(i)}" y="${y(i) + 20}" text-anchor="middle" class="d" font-size="60" fill="${INK}">${i + 1}</text><text x="${x(i) + 74}" y="${y(i) + 17}" style="font:700 48px Avenir Next" fill="${PALE}">${s}</text>`).join("")}</svg>
    ${owl({ look: [-1, 0.5], style: "width:290px;right:50px;top:985px" })}${brand(PALE, "left:64px;bottom:40px")}</body>`;
}

function schools() {
  const looks = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
  const coats = [[SKY, PERI], [GREEN, "#34d399"], [AMBER, "#f59e0b"], [PERI, "#4f46e5"], [PALE, SKY]];
  const all = Array.from({ length: 30 }, (_, i) => { const [top, bottom] = coats[(i * 2 + Math.floor(i / 6)) % 5]; return owl({ look: looks[(i * 3) % 8], top, bottom, style: "position:static;width:112px" }); });
  return `<body style="background:${INK}"><div style="left:64px;right:64px;top:64px;display:grid;grid-template-columns:repeat(6,1fr);gap:10px 0;justify-items:center">${all.join("")}</div>
    <div style="left:64px;right:40px;top:786px"><h1 style="font-size:114px;color:${PALE}">30 students.<br><span style="color:${AMBER}">30 different questions.</span></h1>
    <p style="font:600 36px/1.3 Avenir Next;color:${PALE};margin-top:18px">Teachers: a free AI coach that asks questions instead of writing the project.</p></div>
    ${brand(PALE, "left:64px;bottom:34px")}</body>`;
}

// Profile pictures: everything that matters sits inside the circle Instagram cuts.
const face = (bg, opts) => () => `<body style="background:${bg}">${owl({ look: [0.7, -0.8], pupil: 1.9, style: "width:880px;left:100px;top:105px", ...opts })}</body>`;

// Teasers, for before the launch. No name on the first one, on purpose.
const dark = () => `<body style="background:#07061c">
    <svg viewBox="0 0 1080 1350" style="inset:0;width:1080px;height:1350px">${[330, 750].map((x) => `<circle cx="${x}" cy="520" r="185" fill="${PALE}"/><circle cx="${x}" cy="580" r="92" fill="#07061c"/><circle cx="${x + 34}" cy="545" r="26" fill="#fff"/>`).join("")}<path d="M540 640 L598 716 L540 806 L482 716 Z" fill="${AMBER}"/></svg>
    <h1 style="left:0;right:0;top:960px;text-align:center;font-size:150px;color:${PALE}">So&hellip; what do<br>you wonder?</h1></body>`;

const peek = () => `<body style="background:${GREEN}">
    <h1 style="left:64px;right:40px;top:70px;font-size:178px;color:${INK}">Someone is about to ask you a lot of questions.</h1>
    ${owl({ look: [0, -1], pupil: 1.9, style: "width:860px;left:110px;top:860px" })}</body>`;

const soon = () => `<body style="background:${AMBER}">
    ${owl({ look: [0, 1], pupil: 1.9, style: "width:520px;left:280px;top:60px" })}
    <div style="left:0;right:0;top:720px;text-align:center"><h1 style="font-size:300px;color:${INK}">Soon.</h1>
    <p style="font:700 50px/1.25 Avenir Next;color:${INK};margin-top:20px">Your question. Real research.<br>One very nosy owl.</p></div>
    ${brand(INK, "left:0;right:0;justify-content:center;bottom:56px")}</body>`;

// Stories with an empty middle, where Instagram's own question or poll sticker goes.
const askStory = () => `<body style="background:${PERI}">
    <h1 style="left:70px;right:50px;top:270px;font-size:170px;color:${INK}">Ask the owl your weirdest &ldquo;why&rdquo;</h1>
    ${owl({ look: [0, -1], pupil: 1.9, top: SKY, bottom: PALE, style: "width:760px;left:160px;top:1270px" })}</body>`;
const pollStory = () => `<body style="background:${INK}">
    <h1 style="left:70px;right:50px;top:270px;font-size:150px;color:${PALE}">Which one would you research?</h1>
    <p style="left:70px;right:70px;top:720px;font:700 56px/1.25 Avenir Next;color:${AMBER}">A: Why songs get stuck in your head<br>B: Why mornings feel impossible</p>
    ${owl({ look: [0, -1], pupil: 1.9, style: "width:700px;left:190px;top:1320px" })}</body>`;

const POSTERS = [
  ["profile-yellow", face(AMBER), 1080], ["profile-night", face(INK), 1080],
  ["profile-green", face(GREEN, { top: PERI, bottom: "#4f46e5" }), 1080],
  ["teaser-1-eyes", dark, 1350], ["teaser-2-questions", peek, 1350], ["teaser-3-soon", soon, 1350],
  ["story-ask-the-owl", askStory, 1920], ["story-poll", pollStory, 1920],
  ["1-hello", hello, 1350], ["2-wait-why", why, 1350], ["3-idk", chat, 1350], ["4-2am", night, 1350],
  ["5-wont-write-it", eyes, 1350], ["6-seven-steps", route, 1350], ["7-teachers", schools, 1350],
  ["story-hello", hello, 1920], ["story-wait-why", why, 1920], ["story-2am", night, 1920],
];
const CSS = `@font-face{font-family:D;src:local("Futura-CondensedExtraBold")}*{margin:0;box-sizing:border-box}body{position:relative;width:1080px;overflow:hidden}
body>*{position:absolute}svg{display:block}h1,.d{font-family:D;font-weight:400;line-height:.92;letter-spacing:-.01em}.brand{display:flex;align-items:center;gap:14px;font:800 46px Avenir Next}.brand b{font-weight:800}
.fine{left:64px;right:64px;bottom:40px;text-align:center;font:600 27px/1.35 Avenir Next}
.chat{left:64px;right:64px;top:392px;display:flex;flex-direction:column;gap:16px}.chat span{font:600 42px/1.2 Avenir Next;padding:20px 34px;border-radius:38px;max-width:760px}`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "posters-"));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=9334", `--user-data-dir=${dir}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
try {
  let tabs;
  for (let i = 0; i < 40 && !tabs; i++) { await sleep(250); tabs = await fetch("http://127.0.0.1:9334/json").then((r) => r.json()).catch(() => null); }
  const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((done) => (ws.onopen = done));
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result ?? d.error); };
  const send = (method, params = {}) => new Promise((done) => { wait.set(++id, done); ws.send(JSON.stringify({ id, method, params })); });
  const { frameTree } = await send("Page.getFrameTree");
  fs.mkdirSync(out, { recursive: true });
  for (const [name, draw, height] of POSTERS) {
    await send("Emulation.setDeviceMetricsOverride", { width: 1080, height, deviceScaleFactor: 1, mobile: false });
    await send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: `<!doctype html><meta charset=utf-8><style>${CSS}body{height:${height}px}</style>${draw(height)}` });
    await sleep(250);
    const off = await send("Runtime.evaluate", { returnByValue: true, expression: `[...document.querySelectorAll('h1,p,.brand,.chat span,text')].filter(e=>{const r=document.createRange();r.selectNodeContents(e);const b=e.tagName==='text'?e.getBoundingClientRect():r.getBoundingClientRect();return b.right>1080||b.left<0||b.bottom>${height}||b.top<0}).map(e=>e.textContent.slice(0,30))` });
    const shot = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(shot.data, "base64"));
    console.log(name, off.result.value.length ? `CUT OFF: ${off.result.value}` : "ok");
  }
} finally {
  const closed = new Promise((done) => chrome.once("exit", done));
  chrome.kill();
  await closed;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
