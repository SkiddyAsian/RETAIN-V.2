import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePrefs } from "./prefs";

/** True when motion is allowed: user toggle on and the OS does not ask for reduced motion. */
export function useMotion(): boolean {
  const { animated } = usePrefs();
  return animated;
}

export function CountUp({ value, format, className, duration = 1100, replayKey }: { value: number; format: (value: number) => string; className?: string; duration?: number; replayKey?: string | number }) {
  const motion = useMotion();
  const [shown, setShown] = useState(motion ? 0 : value);
  useEffect(() => {
    if (!motion) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setShown(value * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, motion, duration, replayKey]);
  return <span className={className}>{format(shown)}</span>;
}

/** Rolling digits. Each digit column slides to its number; other characters stay put. Re-rolls from zero when `replayKey` changes. */
export function Odometer({ text, className, replayKey }: { text: string; className?: string; replayKey?: string | number }) {
  const motion = useMotion();
  const [armed, setArmed] = useState(!motion);
  useEffect(() => {
    if (!motion) {
      setArmed(true);
      return;
    }
    setArmed(false);
    const timer = window.setTimeout(() => setArmed(true), 60);
    return () => window.clearTimeout(timer);
  }, [text, motion, replayKey]);
  return (
    <span className={className} aria-label={text} role="text" style={{ display: "inline-flex", whiteSpace: "pre" }}>
      {[...text].map((char, index) => {
        if (!/[0-9]/.test(char)) return <span key={index} aria-hidden>{char}</span>;
        const digit = armed ? Number(char) : 0;
        return (
          <span key={index} className="v2-odo" aria-hidden>
            <span className="v2-odo-col" style={{ transform: `translateY(-${digit * 1.08}em)`, transitionDelay: `${index * 55}ms` }}>
              {Array.from({ length: 10 }, (_, d) => <span key={d}>{d}</span>)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** Soft floating light motes behind the hero. Pauses off screen, in a hidden tab, or with animations off. */
export function Particles({ className, count = 36 }: { className?: string; count?: number }) {
  const motion = useMotion();
  const ref = useRef<HTMLCanvasElement>(null);
  const { prefs } = usePrefs();
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !motion) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--g3").trim() || "#c9b6ff";
    let width = 0;
    let height = 0;
    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = box.width;
      height = box.height;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    const motes = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.9, vy: 0.012 + Math.random() * 0.03, vx: (Math.random() - 0.5) * 0.01, p: Math.random() * 6.28 }));
    let frame = 0;
    let visible = true;
    const observer = new IntersectionObserver((entries) => { visible = entries[0]?.isIntersecting ?? true; });
    observer.observe(canvas);
    let last = performance.now();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (!visible || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = color;
      for (const mote of motes) {
        mote.y -= mote.vy * dt * 3;
        mote.x += mote.vx * dt * 3 + Math.sin(now / 1800 + mote.p) * 0.0004;
        if (mote.y < -0.02) { mote.y = 1.02; mote.x = Math.random(); }
        ctx.globalAlpha = 0.18 + 0.32 * (0.5 + 0.5 * Math.sin(now / 900 + mote.p));
        ctx.beginPath();
        ctx.arc(mote.x * width, mote.y * height, mote.r, 0, 6.283);
        ctx.fill();
      }
    };
    frame = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [motion, count, prefs.theme, prefs.accent]);
  return <canvas ref={ref} className={className} aria-hidden style={{ pointerEvents: "none" }} />;
}

/** 3D tilt that follows the pointer. Does nothing for touch or when motion is off. */
export function Tilt({ children, className, style, max = 7 }: { children: ReactNode; className?: string; style?: CSSProperties; max?: number }) {
  const motion = useMotion();
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className={className}
      style={{ ...style, transformStyle: "preserve-3d", willChange: motion ? "transform" : undefined }}
      onPointerMove={(event) => {
        if (!motion || event.pointerType === "touch" || !ref.current) return;
        const box = ref.current.getBoundingClientRect();
        const px = (event.clientX - box.left) / box.width - 0.5;
        const py = (event.clientY - box.top) / box.height - 0.5;
        ref.current.style.transform = `perspective(700px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg) translateZ(0)`;
      }}
      onPointerLeave={() => {
        if (ref.current) ref.current.style.transform = "";
      }}
    >
      {children}
    </div>
  );
}

/** Staggered rise-in for charts and cards. */
export function stagger(index: number, step = 70): CSSProperties {
  return { animationDelay: `${index * step}ms` };
}

const SEEN = new Set<string>();
/** Returns true the first time a key is seen in this session (survives page switches, not a reload). */
export function firstTimeThisSession(key: string): boolean {
  try {
    const name = `retain-celebrated:${key}`;
    if (SEEN.has(name) || sessionStorage.getItem(name)) return false;
    SEEN.add(name);
    sessionStorage.setItem(name, "1");
    return true;
  } catch {
    if (SEEN.has(key)) return false;
    SEEN.add(key);
    return true;
  }
}

export function useDebounced<T>(value: T, ms = 200): T {
  const [out, setOut] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setOut(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return out;
}

export function useStable<T>(value: T): T {
  return useMemo(() => value, [JSON.stringify(value)]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Counts a formatted value up from zero, keeping its prefix, suffix, commas and decimals
 * ("$1,226.25", "50%", "3"). Text without a number is shown as is.
 */
export function CountText({ text, className, duration = 900 }: { text: string; className?: string; duration?: number }) {
  const match = /^([^0-9-]*)(-?[0-9][0-9,]*(?:\.[0-9]+)?)(.*)$/.exec(text);
  const value = match ? Number(match[2]!.replace(/,/g, "")) : NaN;
  const decimals = match && match[2]!.includes(".") ? match[2]!.split(".")[1]!.length : 0;
  const commas = Boolean(match && match[2]!.includes(","));
  const format = useMemo(
    () => (n: number) => {
      if (!match) return text;
      const body = commas || Math.abs(value) >= 1000
        ? n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
        : n.toFixed(decimals);
      return `${match[1]}${body}${match[3]}`;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text],
  );
  if (!match || !Number.isFinite(value)) return <span className={className}>{text}</span>;
  return <span aria-label={text}><CountUp value={value} format={format} className={className} duration={duration} replayKey={text} /></span>;
}
