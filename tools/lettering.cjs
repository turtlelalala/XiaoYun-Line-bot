// Offline only. The Worker serves the same small transparent PNGs to everyone.
const { createCanvas, GlobalFonts, loadImage } = require("@napi-rs/canvas");
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const out = join(__dirname, "../static/brief/dawn");
if (!GlobalFonts.registerFromPath(process.argv[2] || join(__dirname, "GenWan.otf"), "GenWan"))
  throw Error("GenWanMin2TW-SB.otf is required");
mkdirSync(out, { recursive: true });

const sky = "#204563",
  plum = "#763F54";
const star = (x, y, r) =>
  `<path transform="translate(${x} ${y}) scale(${r})" fill="#D18A39" d="M0 -1Q.13 -.14 1 0Q.14 .13 0 1Q-.13 .14 -1 0Q-.14 -.13 0 -1"/>`;
const puff = `
  <path fill="#FEFEFF" d="M10 34A7 7 0 0 1 10 20C11 8 27 7 30 19C36 17 43 22 41 29Q40 34 34 34Z"/>
  <path fill="#AFD9F1" d="M4 28Q8 32 16 29C20 32 27 31 31 27Q36 29 41 25Q42 34 34 34H10Q5 34 4 28"/>
  <path d="M10 34A7 7 0 0 1 10 20C11 8 27 7 30 19C36 17 43 22 41 29Q40 34 34 34ZM10 20q3 0 4 2M30 19l-2 1"
    fill="none" stroke="${sky}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>
`;
const cloud = `
  <g stroke="#AD6728" stroke-width="1.35" stroke-linecap="round">
    <path d="M31 1v3M41 4l-2 2.5M46 12l-3 1M21 4l2 3"/>
    <circle cx="31.5" cy="15" r="9" fill="#FFD68B"/>
  </g>
  ${puff}
  ${star(6, 10, 4)}${star(44, 36, 3)}
`;
const shower = `
  <g transform="translate(2 -6)">
    ${puff}
  </g>
  <path d="M15 31l-2.4 4m10-3-3.2 5.8M30 31l-2.4 4" stroke="#3882AD" stroke-width="2.3" stroke-linecap="round"/>
  ${star(6, 10, 4)}${star(38, 6, 5)}${star(45, 12, 2.5)}
`;
const diary = `
  <g stroke="${plum}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
    <rect x="6" y="8" width="33" height="29" rx="5" fill="#ECA6A5"/>
    <rect x="6" y="6" width="33" height="28" rx="4" fill="#FFFBF7"/>
    <path d="M6 14V10Q6 6 10 6H35Q39 6 39 10V14Z" fill="#FFB8AE"/>
    <path d="M14 3v6m17-6v6"/>
  </g>
  <g fill="${plum}" transform="translate(23 23) rotate(-14)">
    <ellipse cx="-6" cy="0" rx="1.45" ry="2" transform="rotate(-20 -6 0)"/>
    <ellipse cx="-2.35" cy="-3.4" rx="1.55" ry="2.1"/>
    <ellipse cx="2.35" cy="-3.4" rx="1.55" ry="2.1"/>
    <ellipse cx="6" cy="0" rx="1.45" ry="2" transform="rotate(20 6 0)"/>
    <path d="M-4 3Q0 -3 4 3Q6 7 2 6Q0 5 -2 6Q-6 7 -4 3"/>
  </g>
  ${star(44, 8, 4)}${star(3.75, 30, 3)}
`;
function canvas(name, width, height, draw) {
  const c = createCanvas(width * 4, height * 4);
  const ctx = c.getContext("2d");
  ctx.scale(4, 4);
  draw(ctx);
  writeFileSync(join(out, name + ".png"), c.toBuffer("image/png"));
}
async function title(name, letters, color, motif) {
  const svg = `<svg width="288" height="240" viewBox="0 0 48 40" xmlns="http://www.w3.org/2000/svg">${motif}</svg>`;
  const art = await loadImage(Buffer.from(svg));
  canvas(name, 160, 40, (ctx) => {
    ctx.drawImage(art, 0, 1, 46, 38);
    ctx.font = "23px GenWan";
    ctx.fillStyle = color;
    [...letters].forEach((letter, i) => ctx.fillText(letter, 52 + i * 28, 28));
  });
}
function number(name, value, color, width, height, size, baseline) {
  canvas(name, width, height, (ctx) => {
    ctx.font = size + "px GenWan";
    ctx.fillStyle = color;
    const m = ctx.measureText(value);
    ctx.fillText(value, (width - m.width) / 2, baseline);
  });
}
async function generate() {
  await title("weather", "小雲天氣", sky, cloud);
  await title("rain", "小雲天氣", sky, shower);
  await title("diary", "小雲日曆", plum, diary);
  for (let i = 0; i <= 31; i++) {
    const n = String(i).padStart(2, "0");
    if (i <= 24) number("hour-" + n, n + ":00", "#153F63", 120, 48, 44, 38);
    if (i > 0) number("day-" + n, n, "#A14E62", 110, 76, 86, 69);
  }
}
generate();
