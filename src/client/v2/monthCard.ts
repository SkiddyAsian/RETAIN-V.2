import { mixHex } from "../../domain/prefs";
import type { DailyPoint } from "../../domain/production";
import { money } from "./ui";

export type CardDesign = 1 | 2 | 3 | 4 | 5 | 6;
export type CardFormat = "post" | "story";

export const CARD_DESIGNS: { id: CardDesign; name: string; blurb: string }[] = [
  { id: 6, name: "Violet Suite", blurb: "Dashboard card with a glowing chart" },
  { id: 1, name: "Gold Luxe", blurb: "Minimal gold on black" },
  { id: 2, name: "Neon Scoreboard", blurb: "Glowing scoreboard digits" },
  { id: 3, name: "Trading Card", blurb: "Sports card with foil and a rating" },
  { id: 4, name: "Stat Poster", blurb: "Giant number, hard edges" },
  { id: 5, name: "Marble Championship", blurb: "Dark marble and gold rings" },
];

export type MonthCardInput = {
  design: CardDesign;
  format: CardFormat;
  agentName: string;
  team?: string;
  agencyLabel: string;
  appName: string;
  monthLabel: string;
  totalAp: number;
  deals: number;
  bestDay: DailyPoint | null;
  level: number;
  rank: string;
  streak: number;
  accent: string;
  goalPct?: number | null;
  demo?: boolean;
};

const W = 1080;
const SANS = "Outfit, Arial, sans-serif";
const FONT_NEEDS: Record<CardDesign, string[]> = {
  1: ["600 40px Fraunces", "500 20px Outfit"],
  2: ["700 40px 'Space Grotesk'", "500 20px 'Space Grotesk'"],
  3: ["700 40px Oswald", "500 20px Oswald", "500 20px Outfit"],
  4: ["400 40px Anton", "500 20px Outfit"],
  5: ["700 40px Cinzel", "600 20px Cinzel", "500 20px Outfit"],
  6: ["600 40px Inter", "500 20px Inter"],
};

type Ctx = CanvasRenderingContext2D;

export function cardFileName(agentName: string, label: string, design?: number, format?: CardFormat): string {
  const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "agent";
  return `palace-month-card-${slug(agentName)}-${slug(label)}${design ? `-design-${design}` : ""}${format === "story" ? "-story" : ""}.png`;
}

function shortDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

function setLs(ctx: Ctx, px: number) {
  (ctx as unknown as { letterSpacing: string }).letterSpacing = `${px}px`;
}

function text(ctx: Ctx, value: string, x: number, y: number, o: { font: string; color: string | CanvasGradient; align?: CanvasTextAlign; ls?: number; max?: number; glow?: string }) {
  ctx.save();
  ctx.font = o.font;
  ctx.fillStyle = o.color;
  ctx.textAlign = o.align ?? "left";
  ctx.textBaseline = "alphabetic";
  setLs(ctx, o.ls ?? 0);
  if (o.max) {
    let size = Number(/(\d+)px/.exec(o.font)?.[1] ?? 40);
    while (size > 14 && ctx.measureText(value).width > o.max) {
      size -= 2;
      ctx.font = o.font.replace(/\d+px/, `${size}px`);
    }
  }
  if (o.glow) {
    ctx.shadowColor = o.glow;
    ctx.shadowBlur = 28;
  }
  ctx.fillText(value, x, y);
  ctx.restore();
}

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Replaces the old daily graph: the month's goal progress when a goal is set, otherwise the
 * submitted AP and deal count in one line. No per-day data is drawn on any card.
 */
function glance(ctx: Ctx, I: MonthCardInput, x: number, y: number, w: number, h: number, o: { font: string; label: string; value: string; track: string; ink: string; sub: string; ls?: number }) {
  const mid = y + h / 2;
  if (I.goalPct != null) {
    const frac = Math.max(0, Math.min(1, I.goalPct));
    text(ctx, o.label, x, mid - 34, { font: `600 20px ${o.font}`, color: o.sub, ls: o.ls ?? 4 });
    text(ctx, `${Math.round(I.goalPct * 100)}%`, x + w, mid - 22, { font: `700 64px ${o.font}`, color: o.ink, align: "right" });
    rr(ctx, x, mid + 4, w, 22, 11);
    ctx.fillStyle = o.track;
    ctx.fill();
    rr(ctx, x, mid + 4, Math.max(22, w * frac), 22, 11);
    ctx.fillStyle = I.accent;
    ctx.fill();
    text(ctx, `${money(I.totalAp)} submitted AP on ${I.deals} ${I.deals === 1 ? "deal" : "deals"}`, x, mid + 70, { font: `500 22px ${o.font}`, color: o.sub, max: w });
  } else {
    text(ctx, o.label.replace(/GOAL.*/, "SUBMITTED"), x, mid - 34, { font: `600 20px ${o.font}`, color: o.sub, ls: o.ls ?? 4 });
    text(ctx, `${I.deals} ${I.deals === 1 ? "deal" : "deals"}`, x, mid + 40, { font: `700 64px ${o.font}`, color: o.ink, max: w });
    text(ctx, `${money(I.totalAp)} total submitted AP`, x + w, mid + 40, { font: `600 30px ${o.font}`, color: I.accent, align: "right", max: w * 0.55 });
  }
}

function stats(I: MonthCardInput) {
  return {
    ap: money(I.totalAp),
    deals: String(I.deals),
    month: I.monthLabel,
    best: I.bestDay ? `${money(I.bestDay.premium)}` : "$0",
    bestWhen: I.bestDay ? shortDay(I.bestDay.day) : "No deals yet",
  };
}

function demoTag(ctx: Ctx, I: MonthCardInput, oy: number, color: string) {
  if (!I.demo) return;
  text(ctx, "DEMO DATA", W - 60, 1350 + oy - 30, { font: `600 16px ${SANS}`, color, align: "right", ls: 4 });
}

// ---------- 6: Violet Suite ----------
function violet(ctx: Ctx, I: MonthCardInput, H: number, oy: number) {
  const a = I.accent;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#14102d");
  bg.addColorStop(1, "#0a0818");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W - 80, 120 + oy, 20, W - 80, 120 + oy, 620);
  glow.addColorStop(0, `${a}55`);
  glow.addColorStop(1, `${a}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(0, oy);
  const s = stats(I);
  const F = "Inter, Arial, sans-serif";
  // brand pill
  rr(ctx, 60, 60, 74, 74, 20);
  const bgGrad = ctx.createLinearGradient(60, 60, 134, 134);
  bgGrad.addColorStop(0, mixHex(a, "#ffffff", 0.3));
  bgGrad.addColorStop(1, mixHex(a, "#000000", 0.25));
  ctx.fillStyle = bgGrad;
  ctx.fill();
  text(ctx, I.agencyLabel.slice(0, 1).toUpperCase(), 97, 112, { font: `700 40px ${F}`, color: "#fff", align: "center" });
  text(ctx, I.agencyLabel, 156, 92, { font: `600 28px ${F}`, color: "#ecebff", max: 560 });
  text(ctx, `${I.appName}  ·  Month card`, 156, 124, { font: `500 20px ${F}`, color: "#8f8bb7" });
  rr(ctx, W - 300, 70, 240, 54, 27);
  ctx.fillStyle = `${a}2e`;
  ctx.fill();
  ctx.strokeStyle = `${a}88`;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, I.monthLabel, W - 180, 106, { font: `600 22px ${F}`, color: "#ecebff", align: "center", max: 210 });
  // hero card
  rr(ctx, 60, 190, W - 120, 380, 32);
  ctx.fillStyle = "rgba(255,255,255,0.045)";
  ctx.fill();
  ctx.strokeStyle = "rgba(160,150,255,0.22)";
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, "TOTAL AP", 100, 252, { font: `600 22px ${F}`, color: "#8f8bb7", ls: 5 });
  text(ctx, s.ap, 96, 400, { font: `600 150px ${F}`, color: "#ffffff", max: W - 200, glow: `${a}aa` });
  text(ctx, `${I.agentName}${I.team ? `  ·  ${I.team}` : ""}`, 100, 470, { font: `500 28px ${F}`, color: "#cfcaff", max: W - 200 });
  if (I.goalPct != null) {
    const stripeY = 516;
    const frac = Math.max(0, Math.min(1, I.goalPct));
    text(ctx, `${Math.round(I.goalPct * 100)}% of monthly AP goal`, W - 100, 498, { font: `500 20px ${F}`, color: "#cfcaff", align: "right" });
    rr(ctx, 100, stripeY, W - 200, 14, 7);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fill();
    ctx.save();
    rr(ctx, 100, stripeY, Math.max(14, (W - 200) * frac), 14, 7);
    ctx.clip();
    ctx.fillStyle = a;
    ctx.fillRect(100, stripeY, W, 14);
    ctx.strokeStyle = mixHex(a, "#000000", 0.38);
    ctx.lineWidth = 5;
    for (let x = 90; x < W; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, stripeY + 16);
      ctx.lineTo(x + 12, stripeY - 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  // stat cards
  const cards: [string, string, string][] = [["TOTAL SUBMITTED AP", s.ap, s.month], ["DEALS SUBMITTED", s.deals, "this month"], ["BEST DAY", s.best, s.bestWhen]];
  const cw = (W - 120 - 40) / 3;
  cards.forEach(([label, value, sub], i) => {
    const x = 60 + i * (cw + 20);
    rr(ctx, x, 600, cw, 190, 26);
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.fill();
    ctx.strokeStyle = "rgba(160,150,255,0.18)";
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, label, x + 26, 646, { font: `600 15px ${F}`, color: "#8f8bb7", ls: 2.5, max: cw - 40 });
    text(ctx, value, x + 26, 724, { font: `600 56px ${F}`, color: "#ffffff", max: cw - 50 });
    text(ctx, sub, x + 26, 764, { font: `500 20px ${F}`, color: a, max: cw - 50 });
  });
  // chart
  rr(ctx, 60, 820, W - 120, 330, 30);
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  ctx.fill();
  ctx.strokeStyle = "rgba(160,150,255,0.18)";
  ctx.stroke();
  glance(ctx, I, 96, 840, W - 192, 290, { font: F, label: "MONTHLY GOAL", value: "", track: "rgba(255,255,255,0.1)", ink: "#ffffff", sub: "#8f8bb7" });
  // badge row
  rr(ctx, 60, 1180, W - 120, 96, 48);
  ctx.fillStyle = `${a}22`;
  ctx.fill();
  ctx.strokeStyle = `${a}77`;
  ctx.stroke();
  text(ctx, `Level ${I.level}  ·  ${I.rank}`, 100, 1240, { font: `600 32px ${F}`, color: "#ffffff", max: 560 });
  text(ctx, `${I.streak} day streak`, W - 100, 1240, { font: `600 28px ${F}`, color: mixHex(a, "#ffffff", 0.45), align: "right" });
  demoTag(ctx, I, 0, "#8f8bb7");
  ctx.restore();
}

// ---------- 1: Gold Luxe minimal ----------
function goldLuxe(ctx: Ctx, I: MonthCardInput, H: number, oy: number) {
  const a = I.accent;
  const soft = mixHex(a, "#ffffff", 0.55);
  ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 260 + oy, 20, W / 2, 260 + oy, 700);
  glow.addColorStop(0, `${a}38`);
  glow.addColorStop(1, `${a}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = a;
  ctx.lineWidth = 2;
  ctx.strokeRect(44, 44, W - 88, H - 88);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1;
  ctx.strokeRect(58, 58, W - 116, H - 116);
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(0, oy);
  const s = stats(I);
  const SERIF = "Fraunces, Georgia, serif";
  text(ctx, I.agencyLabel.toUpperCase(), W / 2, 150, { font: `600 24px ${SANS}`, color: a, align: "center", ls: 10 });
  text(ctx, I.appName, W / 2, 190, { font: `500 20px ${SANS}`, color: "#b5b5b5", align: "center", ls: 3 });
  text(ctx, "MONTH IN REVIEW", W / 2, 330, { font: `600 22px ${SANS}`, color: soft, align: "center", ls: 8 });
  text(ctx, I.monthLabel, W / 2, 392, { font: `500 38px ${SERIF}`, color: "#f5f5f5", align: "center" });
  const g = ctx.createLinearGradient(0, 430, 0, 600);
  g.addColorStop(0, soft);
  g.addColorStop(0.55, a);
  g.addColorStop(1, mixHex(a, "#000000", 0.4));
  text(ctx, s.ap, W / 2, 570, { font: `600 170px ${SERIF}`, color: g, align: "center", max: W - 200 });
  text(ctx, "TOTAL AP", W / 2, 626, { font: `500 22px ${SANS}`, color: "#b5b5b5", align: "center", ls: 8 });
  ctx.strokeStyle = `${a}88`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(140, 690);
  ctx.lineTo(W - 140, 690);
  ctx.stroke();
  const cols: [string, string][] = [["TOTAL SUBMITTED AP", s.ap], ["DEALS SUBMITTED", s.deals], ["BEST DAY", `${s.best}`]];
  cols.forEach(([label, value], i) => {
    const cx = 140 + ((W - 280) / 3) * (i + 0.5);
    text(ctx, value, cx, 770, { font: `600 54px ${SERIF}`, color: "#f5f5f5", align: "center", max: 280 });
    text(ctx, label, cx, 812, { font: `500 15px ${SANS}`, color: a, align: "center", ls: 3, max: 280 });
  });
  text(ctx, I.bestDay ? `Best day ${s.bestWhen}` : "", W / 2, 860, { font: `400 20px ${SANS}`, color: "#8d8d8d", align: "center", ls: 2 });
  ctx.beginPath();
  ctx.moveTo(140, 905);
  ctx.lineTo(W - 140, 905);
  ctx.stroke();
  glance(ctx, I, 150, 915, W - 300, 200, { font: SANS, label: "MONTHLY GOAL", value: "", track: "rgba(255,255,255,0.1)", ink: "#f5f5f5", sub: "#b5b5b5" });
  text(ctx, `${I.agentName.toUpperCase()}`, W / 2, 1180, { font: `600 38px ${SERIF}`, color: "#f5f5f5", align: "center", ls: 4, max: W - 220 });
  text(ctx, `Level ${I.level}  ·  ${I.rank}  ·  ${I.streak} day streak`, W / 2, 1226, { font: `500 22px ${SANS}`, color: soft, align: "center", ls: 2, max: W - 200 });
  demoTag(ctx, I, 0, "#8d8d8d");
  ctx.restore();
}

// ---------- 2: Neon scoreboard ----------
function neon(ctx: Ctx, I: MonthCardInput, H: number, oy: number) {
  const a = I.accent;
  const F = "'Space Grotesk', Arial, sans-serif";
  ctx.fillStyle = "#05060d";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = `${a}14`;
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.save();
  ctx.shadowColor = a;
  ctx.shadowBlur = 30;
  ctx.strokeStyle = a;
  ctx.lineWidth = 4;
  ctx.strokeRect(40, 40, W - 80, H - 80);
  ctx.restore();
  ctx.save();
  ctx.translate(0, oy);
  const s = stats(I);
  rr(ctx, 70, 96, 100, 46, 8);
  ctx.fillStyle = a;
  ctx.fill();
  text(ctx, "LIVE", 120, 128, { font: `700 22px ${F}`, color: "#05060d", align: "center", ls: 4 });
  text(ctx, `${I.agencyLabel.toUpperCase()}  ·  SCOREBOARD`, 195, 128, { font: `700 24px ${F}`, color: "#f2f6ff", ls: 5, max: 560 });
  text(ctx, I.monthLabel.toUpperCase(), W - 70, 128, { font: `700 24px ${F}`, color: a, align: "right", ls: 5 });
  text(ctx, I.agentName.toUpperCase(), 80, 260, { font: `700 66px ${F}`, color: "#f2f6ff", ls: 2, max: W - 160, glow: `${a}99` });
  text(ctx, "TOTAL AP", 80, 360, { font: `700 24px ${F}`, color: "#8c97b8", ls: 8 });
  // scoreboard digits
  const chars = [...s.ap];
  const box = Math.min(96, (W - 160) / chars.length);
  chars.forEach((ch, i) => {
    const x = 80 + i * box;
    const digit = /[0-9]/.test(ch);
    if (digit) {
      rr(ctx, x + 3, 390, box - 6, 150, 10);
      ctx.fillStyle = "#0b1020";
      ctx.fill();
      ctx.strokeStyle = `${a}66`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    text(ctx, ch, x + box / 2, 512, { font: `700 ${Math.round(box * 1.35)}px ${F}`, color: a, align: "center", glow: a });
  });
  const tiles: [string, string][] = [["SUBMITTED AP", s.ap], ["DEALS SUBMITTED", s.deals], ["BEST DAY", s.best]];
  const tw = (W - 160 - 40) / 3;
  tiles.forEach(([label, value], i) => {
    const x = 80 + i * (tw + 20);
    ctx.save();
    ctx.shadowColor = a;
    ctx.shadowBlur = 16;
    rr(ctx, x, 590, tw, 170, 14);
    ctx.strokeStyle = `${a}aa`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    text(ctx, label, x + 24, 636, { font: `700 18px ${F}`, color: "#8c97b8", ls: 4 });
    text(ctx, value, x + 24, 715, { font: `700 56px ${F}`, color: "#f2f6ff", max: tw - 44 });
  });
  glance(ctx, I, 80, 820, W - 160, 290, { font: F, label: "MONTHLY GOAL", value: "", track: "rgba(255,255,255,0.1)", ink: "#f2f6ff", sub: "#8c97b8", ls: 6 });
  rr(ctx, 80, 1150, W - 160, 100, 14);
  ctx.fillStyle = `${a}1c`;
  ctx.fill();
  ctx.strokeStyle = `${a}88`;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, `LVL ${I.level}  ${I.rank.toUpperCase()}`, 112, 1214, { font: `700 36px ${F}`, color: "#f2f6ff", ls: 3, max: 560 });
  text(ctx, `${I.streak} DAY STREAK`, W - 112, 1214, { font: `700 30px ${F}`, color: a, align: "right", ls: 3, glow: `${a}aa` });
  demoTag(ctx, I, 0, "#8c97b8");
  ctx.restore();
}

// ---------- 3: Sports trading card ----------
function trading(ctx: Ctx, I: MonthCardInput, H: number, oy: number) {
  const a = I.accent;
  const O = "Oswald, Impact, Arial, sans-serif";
  ctx.fillStyle = "#0d0a05";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = `${a}10`;
  ctx.lineWidth = 4;
  for (let x = -H; x < W + H; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H * 0.6, H); ctx.stroke(); }
  ctx.save();
  ctx.translate(0, oy);
  const s = stats(I);
  const cx = 90;
  const cy = 70;
  const cw = W - 180;
  const ch = 1210;
  // foil frame
  rr(ctx, cx, cy, cw, ch, 36);
  const foil = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  foil.addColorStop(0, mixHex(a, "#ffffff", 0.6));
  foil.addColorStop(0.3, a);
  foil.addColorStop(0.55, mixHex(a, "#ffffff", 0.35));
  foil.addColorStop(0.8, mixHex(a, "#000000", 0.35));
  foil.addColorStop(1, mixHex(a, "#ffffff", 0.5));
  ctx.fillStyle = foil;
  ctx.fill();
  rr(ctx, cx + 18, cy + 18, cw - 36, ch - 36, 24);
  ctx.fillStyle = "#14100a";
  ctx.fill();
  // rating circle
  ctx.beginPath();
  ctx.arc(cx + 100, cy + 110, 66, 0, 6.283);
  ctx.fillStyle = foil;
  ctx.fill();
  text(ctx, String(I.level), cx + 100, cy + 138, { font: `700 84px ${O}`, color: "#0d0a05", align: "center" });
  text(ctx, "LEVEL", cx + 100, cy + 205, { font: `500 18px ${O}`, color: a, align: "center", ls: 4 });
  text(ctx, I.agencyLabel.toUpperCase(), cx + cw - 50, cy + 84, { font: `500 22px ${O}`, color: a, align: "right", ls: 6, max: 560 });
  text(ctx, `${I.monthLabel.toUpperCase()}  ·  MONTH CARD`, cx + cw - 50, cy + 124, { font: `500 20px ${O}`, color: "#c2b48a", align: "right", ls: 4 });
  // portrait window with sparkline
  const px = cx + 50;
  const py = cy + 235;
  const pw = cw - 100;
  const ph = 400;
  rr(ctx, px, py, pw, ph, 18);
  const pg = ctx.createLinearGradient(px, py, px, py + ph);
  pg.addColorStop(0, "#241b0c");
  pg.addColorStop(1, "#0d0a05");
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.strokeStyle = a;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  rr(ctx, px, py, pw, ph, 18);
  ctx.clip();
  text(ctx, (I.agentName.split(" ").map((p) => p[0]).join("").slice(0, 2) || "A").toUpperCase(), px + pw / 2, py + 330, { font: `700 330px ${O}`, color: `${a}1c`, align: "center" });
  ctx.restore();
  text(ctx, "TOTAL AP", px + 36, py + 56, { font: `500 22px ${O}`, color: "#c2b48a", ls: 6 });
  text(ctx, s.ap, px + 36, py + 150, { font: `700 92px ${O}`, color: "#fff7e0", max: pw - 72 });
  // name ribbon
  rr(ctx, cx + 30, py + ph + 24, cw - 60, 96, 10);
  ctx.fillStyle = foil;
  ctx.fill();
  text(ctx, I.agentName.toUpperCase(), cx + cw / 2, py + ph + 92, { font: `700 56px ${O}`, color: "#0d0a05", align: "center", ls: 3, max: cw - 120 });
  // stat rows
  const rows: [string, string, number][] = [["DEALS SUBMITTED", s.deals, Math.min(1, I.deals / 20)], ["TOTAL SUBMITTED AP", s.ap, I.goalPct != null ? Math.min(1, I.goalPct) : Math.min(1, I.totalAp / 20000)], ["BEST DAY", `${s.best}  ${I.bestDay ? shortDay(I.bestDay.day) : ""}`, I.totalAp ? Math.min(1, (I.bestDay?.premium ?? 0) / I.totalAp) : 0], ["STREAK", `${I.streak} DAYS`, Math.min(1, I.streak / 14)]];
  rows.forEach(([label, value, frac], i) => {
    const y = py + ph + 190 + i * 74;
    text(ctx, label, cx + 56, y, { font: `500 22px ${O}`, color: "#c2b48a", ls: 3 });
    text(ctx, value, cx + cw - 56, y, { font: `700 34px ${O}`, color: "#fff7e0", align: "right", max: 420 });
    rr(ctx, cx + 56, y + 14, cw - 112, 8, 4);
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    ctx.fill();
    rr(ctx, cx + 56, y + 14, Math.max(8, (cw - 112) * frac), 8, 4);
    ctx.fillStyle = a;
    ctx.fill();
  });
  text(ctx, I.rank.toUpperCase(), cx + cw / 2, cy + ch - 34, { font: `500 22px ${O}`, color: a, align: "center", ls: 8 });
  demoTag(ctx, I, 0, "#c2b48a");
  ctx.restore();
}

// ---------- 4: Bold stat poster ----------
function poster(ctx: Ctx, I: MonthCardInput, H: number, oy: number) {
  const a = I.accent;
  const A = "Anton, Impact, Arial, sans-serif";
  ctx.fillStyle = "#070707";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, W, 26);
  ctx.fillRect(0, H - 26, W, 26);
  ctx.save();
  ctx.translate(0, oy);
  const s = stats(I);
  // vertical month
  ctx.save();
  ctx.translate(82, 1180);
  ctx.rotate(-Math.PI / 2);
  text(ctx, I.monthLabel.toUpperCase(), 0, 0, { font: `400 62px ${A}`, color: `${a}`, ls: 6, max: 1050 });
  ctx.restore();
  text(ctx, `${I.agencyLabel.toUpperCase()}  /  ${I.appName.toUpperCase()}`, 150, 110, { font: `600 22px ${SANS}`, color: "#a8a8a8", ls: 8, max: 800 });
  text(ctx, "TOTAL AP", 150, 240, { font: `400 64px ${A}`, color: "#fafafa", ls: 4 });
  text(ctx, s.ap, 140, 520, { font: `400 300px ${A}`, color: "#fafafa", max: W - 190 });
  ctx.fillStyle = a;
  ctx.fillRect(150, 560, W - 220, 12);
  const items: [string, string][] = [["DEALS SUBMITTED", s.deals], ["TOTAL SUBMITTED AP", s.ap], ["BEST DAY", s.best]];
  items.forEach(([label, value], i) => {
    const x = 150 + i * ((W - 220) / 3);
    text(ctx, value, x, 680, { font: `400 80px ${A}`, color: i === 0 ? a : "#fafafa", max: (W - 220) / 3 - 20 });
    text(ctx, label, x, 722, { font: `600 19px ${SANS}`, color: "#a8a8a8", ls: 2, max: (W - 220) / 3 - 16 });
  });
  glance(ctx, I, 150, 770, W - 220, 300, { font: SANS, label: "MONTHLY GOAL", value: "", track: "rgba(255,255,255,0.12)", ink: "#fafafa", sub: "#a8a8a8", ls: 6 });
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(150, 1050, W - 220, 2);
  text(ctx, I.bestDay ? `PEAK ${shortDay(I.bestDay.day).toUpperCase()}` : "NO DEALS YET", 150, 1092, { font: `600 20px ${SANS}`, color: "#a8a8a8", ls: 6 });
  rr(ctx, 150, 1130, W - 220, 100, 0);
  ctx.fillStyle = a;
  ctx.fill();
  text(ctx, I.agentName.toUpperCase(), 180, 1196, { font: `400 54px ${A}`, color: "#070707", ls: 2, max: 520 });
  text(ctx, `LVL ${I.level}  ${I.rank.toUpperCase()}`, W - 100, 1196, { font: `400 40px ${A}`, color: "#070707", align: "right", ls: 2, max: 360 });
  demoTag(ctx, I, 0, "#a8a8a8");
  ctx.restore();
}

// ---------- 5: Dark marble championship ----------
function marble(ctx: Ctx, I: MonthCardInput, H: number, oy: number) {
  const a = I.accent;
  const C = "Cinzel, Georgia, serif";
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1a1713");
  bg.addColorStop(0.5, "#0e0c0a");
  bg.addColorStop(1, "#1b1812");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const rnd = seeded(7 + I.level);
  ctx.lineCap = "round";
  for (let v = 0; v < 22; v += 1) {
    let x = rnd() * W;
    let y = rnd() * H;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let seg = 0; seg < 8; seg += 1) {
      x += (rnd() - 0.45) * 220;
      y += rnd() * 190;
      ctx.quadraticCurveTo(x + (rnd() - 0.5) * 120, y - 80, x, y);
    }
    ctx.strokeStyle = v % 4 === 0 ? `${a}30` : "rgba(255,255,255,0.07)";
    ctx.lineWidth = v % 4 === 0 ? 2.5 : 1.3;
    ctx.stroke();
  }
  ctx.strokeStyle = a;
  ctx.lineWidth = 3;
  ctx.strokeRect(46, 46, W - 92, H - 92);
  ctx.lineWidth = 1;
  ctx.strokeRect(62, 62, W - 124, H - 124);
  ctx.save();
  ctx.translate(0, oy);
  const s = stats(I);
  const soft = mixHex(a, "#ffffff", 0.5);
  text(ctx, I.agencyLabel.toUpperCase(), W / 2, 150, { font: `700 28px ${C}`, color: a, align: "center", ls: 10, max: 800 });
  text(ctx, "CHAMPIONSHIP  ·  MONTHLY RESULTS", W / 2, 192, { font: `600 18px ${C}`, color: "#b9ad96", align: "center", ls: 6 });
  // medallion
  const mx = W / 2;
  const my = 360;
  for (const [r, w, alpha] of [[128, 5, 1], [112, 2, 0.6], [96, 1.5, 0.4]] as const) {
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, 6.283);
    ctx.strokeStyle = a;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(mx, my, 90, 0, 6.283);
  const mg = ctx.createRadialGradient(mx - 20, my - 30, 10, mx, my, 100);
  mg.addColorStop(0, soft);
  mg.addColorStop(1, mixHex(a, "#000000", 0.45));
  ctx.fillStyle = mg;
  ctx.fill();
  text(ctx, String(I.level), mx, my + 24, { font: `700 84px ${C}`, color: "#0e0c0a", align: "center" });
  text(ctx, "LEVEL", mx, my - 50, { font: `700 18px ${C}`, color: "#0e0c0a", align: "center", ls: 5 });
  text(ctx, I.rank.toUpperCase(), mx, 540, { font: `700 30px ${C}`, color: soft, align: "center", ls: 8, max: 800 });
  text(ctx, I.agentName, mx, 610, { font: `700 56px ${C}`, color: "#f6f0e4", align: "center", ls: 3, max: W - 200 });
  text(ctx, I.monthLabel.toUpperCase(), mx, 654, { font: `600 22px ${C}`, color: "#b9ad96", align: "center", ls: 8 });
  const g = ctx.createLinearGradient(0, 700, 0, 840);
  g.addColorStop(0, soft);
  g.addColorStop(1, mixHex(a, "#000000", 0.2));
  text(ctx, s.ap, mx, 810, { font: `700 130px ${C}`, color: g, align: "center", max: W - 200 });
  text(ctx, "TOTAL AP", mx, 856, { font: `600 20px ${C}`, color: "#b9ad96", align: "center", ls: 8 });
  const cols: [string, string][] = [["TOTAL SUBMITTED AP", s.ap], ["DEALS SUBMITTED", s.deals], ["BEST DAY", `${s.best}`]];
  cols.forEach(([label, value], i) => {
    const x = 120 + ((W - 240) / 3) * (i + 0.5);
    text(ctx, value, x, 952, { font: `700 44px ${C}`, color: "#f6f0e4", align: "center", max: 290 });
    text(ctx, label, x, 990, { font: `600 15px ${C}`, color: a, align: "center", ls: 4 });
    if (i) {
      ctx.strokeStyle = `${a}66`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(120 + ((W - 240) / 3) * i, 910);
      ctx.lineTo(120 + ((W - 240) / 3) * i, 1000);
      ctx.stroke();
    }
  });
  glance(ctx, I, 150, 1040, W - 300, 150, { font: C, label: "MONTHLY GOAL", value: "", track: "rgba(255,255,255,0.12)", ink: "#f6f0e4", sub: "#b9ad96", ls: 5 });
  text(ctx, `${I.streak} DAY STREAK${I.bestDay ? `  ·  BEST DAY ${shortDay(I.bestDay.day).toUpperCase()}` : ""}`, mx, 1236, { font: `600 20px ${C}`, color: soft, align: "center", ls: 5, max: W - 200 });
  demoTag(ctx, I, 0, "#b9ad96");
  ctx.restore();
}

const DRAW: Record<CardDesign, (ctx: Ctx, I: MonthCardInput, H: number, oy: number) => void> = { 1: goldLuxe, 2: neon, 3: trading, 4: poster, 5: marble, 6: violet };

export async function drawMonthCard(input: MonthCardInput, canvas?: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const H = input.format === "story" ? 1920 : 1350;
  const node = canvas ?? document.createElement("canvas");
  node.width = W;
  node.height = H;
  const ctx = node.getContext("2d");
  if (!ctx) throw new Error("Could not draw the month card.");
  if (document.fonts?.load) await Promise.all(FONT_NEEDS[input.design].map((font) => document.fonts.load(font).catch(() => undefined)));
  if (document.fonts?.ready) await document.fonts.ready.catch(() => undefined);
  DRAW[input.design](ctx, input, H, (H - 1350) / 2);
  return node;
}

export async function monthCardBlob(input: MonthCardInput): Promise<Blob> {
  const canvas = await drawMonthCard(input);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), "image/png"));
  if (!blob) throw new Error("Could not build the month card.");
  return blob;
}
