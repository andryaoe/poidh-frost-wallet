import { useEffect, useRef, useState } from "react";

interface FrostedDraftInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  loading?: boolean;
  placeholder?: string;
}

interface Skater {
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: "blue" | "red";
  facing: 1 | -1;
  phase: number;
}

interface Trail {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

interface Snow {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
}

export default function FrostedDraftInput({
  value,
  onChange,
  onSubmit,
  loading = false,
  placeholder = "https://poidh.xyz/d/bafkreibk5...",
}: FrostedDraftInputProps) {
  const [frostActive, setFrostActive] = useState(true);
  const [isFocused, setIsFocused] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const showOverlay = frostActive && !isFocused && value.trim().length === 0;

  useEffect(() => {
    if (!showOverlay) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = container.clientWidth;
    let height = container.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      if (!container || !canvas) return;
      width = container.clientWidth;
      height = container.clientHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const skaters: Skater[] = [
      { x: width * 0.34, y: height * 0.55, vx: 0.75, vy: 0.25, team: "blue", facing: 1, phase: 0 },
      { x: width * 0.46, y: height * 0.42, vx: -0.65, vy: 0.35, team: "blue", facing: -1, phase: 1.5 },
      { x: width * 0.56, y: height * 0.62, vx: 0.7, vy: -0.3, team: "red", facing: 1, phase: 2.3 },
      { x: width * 0.66, y: height * 0.45, vx: -0.8, vy: -0.25, team: "red", facing: -1, phase: 0.8 },
    ];

    const puck = { x: width * 0.5, y: height * 0.54, vx: 1.4, vy: 0.7, goalFlash: 0 };
    const trails: Trail[] = [];
    const snows: Snow[] = Array.from({ length: 26 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() > 0.5 ? 2 : 1.5,
      vy: 0.25 + Math.random() * 0.45,
      vx: -0.15 + Math.random() * 0.3,
      alpha: 0.25 + Math.random() * 0.55,
    }));

    const drawGoal = (gx: number, gy: number, isRight: boolean) => {
      const dir = isRight ? -1 : 1;
      ctx.fillStyle = "rgba(226, 232, 240, 0.22)";
      ctx.fillRect(gx - dir * 10, gy - 10, dir * 10, 18);
      ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
      for (let i = -8; i <= 6; i += 4) {
        ctx.fillRect(gx - dir * 9, gy + i, dir * 8, 1);
      }
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(gx, gy - 12, 3, 20);
      ctx.fillRect(gx - dir * 10, gy - 12, dir * 12, 3);
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(gx, gy - 7, 3, 4);
      ctx.fillRect(gx, gy + 1, 3, 4);
    };

    const drawSkater = (
      x: number,
      y: number,
      team: "blue" | "red",
      facing: 1 | -1,
      phase: number,
      isGoalie = false
    ) => {
      const bob = Math.round(Math.sin(phase) * 1);
      const sx = Math.round(x);
      const sy = Math.round(y) + bob;
      const jersey = team === "blue" ? "#3b82f6" : "#ef4444";
      const trim = team === "blue" ? "#93c5fd" : "#fca5a5";

      ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
      ctx.fillRect(sx - 5, sy + 7 - bob, 10, 3);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(sx - 4, sy + 6, 3, 2);
      ctx.fillRect(sx + 1, sy + 6, 3, 2);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(sx - 4, sy + 3, 8, 3);
      ctx.fillStyle = jersey;
      ctx.fillRect(sx - 5, sy - 3, 10, 6);
      ctx.fillStyle = trim;
      ctx.fillRect(sx - 5, sy + 1, 10, 2);
      ctx.fillStyle = "#fed7aa";
      ctx.fillRect(sx - 3, sy - 8, 6, 5);
      ctx.fillStyle = isGoalie ? "#f8fafc" : jersey;
      ctx.fillRect(sx - 4, sy - 10, 8, 3);
      ctx.fillStyle = "#d97706";
      ctx.fillRect(sx + facing * 4, sy - 1, 2, 7);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(sx + facing * 4, sy + 6, facing * 5, 2);
    };

    const drawCornerFrost = () => {
      const grad = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.25,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, "rgba(148, 197, 255, 0.02)");
      grad.addColorStop(1, "rgba(186, 230, 253, 0.24)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = "rgba(224, 242, 254, 0.36)";
      ctx.lineWidth = 1;
      const corners = [
        [0, 0, 1, 1],
        [width, 0, -1, 1],
        [0, height, 1, -1],
        [width, height, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + dy * 18);
        ctx.lineTo(cx + dx * 22, cy + dy * 10);
        ctx.lineTo(cx + dx * 36, cy + dy * 16);
        ctx.moveTo(cx + dx * 22, cy + dy * 10);
        ctx.lineTo(cx + dx * 28, cy + dy * 2);
        ctx.moveTo(cx + dx * 12, cy);
        ctx.lineTo(cx + dx * 18, cy + dy * 24);
        ctx.stroke();
      }
    };

    let t = 0;
    const render = () => {
      t += 0.08;
      ctx.clearRect(0, 0, width, height);

      ctx.fillStyle = "rgba(13, 27, 48, 0.86)";
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = "rgba(147, 197, 253, 0.14)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(width / 2, 10);
      ctx.lineTo(width / 2, height - 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, Math.min(24, height * 0.24), 0, Math.PI * 2);
      ctx.stroke();

      for (let i = trails.length - 1; i >= 0; i--) {
        const tr = trails[i];
        tr.alpha -= 0.008;
        if (tr.alpha <= 0) {
          trails.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(224, 242, 254, ${tr.alpha.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tr.x1, tr.y1);
        ctx.lineTo(tr.x2, tr.y2);
        ctx.stroke();
      }

      const minX = 46;
      const maxX = Math.max(minX + 60, width - 46);
      const minY = 24;
      const maxY = Math.max(minY + 30, height - 20);

      for (const s of skaters) {
        const prevX = s.x;
        const prevY = s.y;
        s.vx += Math.sign(puck.x - s.x) * 0.025;
        s.vy += Math.sign(puck.y - s.y) * 0.015;
        const speed = Math.hypot(s.vx, s.vy);
        if (speed > 1.25) {
          s.vx = (s.vx / speed) * 1.25;
          s.vy = (s.vy / speed) * 1.25;
        }
        s.x += s.vx;
        s.y += s.vy;
        s.phase += 0.22;
        if (Math.abs(s.vx) > 0.05) s.facing = s.vx >= 0 ? 1 : -1;

        if (s.x < minX || s.x > maxX) {
          s.vx *= -1;
          s.x = Math.max(minX, Math.min(maxX, s.x));
        }
        if (s.y < minY || s.y > maxY) {
          s.vy *= -1;
          s.y = Math.max(minY, Math.min(maxY, s.y));
        }
        if (Math.random() < 0.45) {
          trails.push({ x1: prevX, y1: prevY + 7, x2: s.x, y2: s.y + 7, alpha: 0.32 });
        }
        if (Math.hypot(puck.x - s.x, puck.y - s.y) < 13) {
          const targetX = s.team === "blue" ? maxX : minX;
          puck.vx = (targetX > puck.x ? 1 : -1) * (1.8 + Math.random() * 0.8);
          puck.vy = (Math.random() - 0.5) * 1.8;
        }
      }

      puck.x += puck.vx;
      puck.y += puck.vy;
      puck.vx *= 0.992;
      puck.vy *= 0.992;
      if (Math.hypot(puck.vx, puck.vy) < 0.4) {
        puck.vx += (Math.random() - 0.5) * 0.6;
        puck.vy += (Math.random() - 0.5) * 0.5;
      }
      if (puck.y < minY || puck.y > maxY) {
        puck.vy *= -1;
        puck.y = Math.max(minY, Math.min(maxY, puck.y));
      }

      const goalY = height * 0.52;
      if (puck.x < 34 || puck.x > width - 34) {
        if (Math.abs(puck.y - goalY) < 14) {
          puck.goalFlash = 24;
          puck.x = width / 2;
          puck.y = height / 2;
          puck.vx = (Math.random() > 0.5 ? 1 : -1) * 1.4;
          puck.vy = (Math.random() - 0.5) * 1.2;
        } else {
          puck.vx *= -1;
          puck.x = Math.max(36, Math.min(width - 36, puck.x));
        }
      }

      drawGoal(24, goalY, false);
      drawGoal(width - 24, goalY, true);
      drawSkater(34, goalY + Math.sin(t * 0.9) * 5, "blue", 1, t, true);
      drawSkater(width - 34, goalY + Math.cos(t * 0.9) * 5, "red", -1, t + 1, true);

      [...skaters]
        .sort((a, b) => a.y - b.y)
        .forEach((s) => drawSkater(s.x, s.y, s.team, s.facing, s.phase));

      ctx.fillStyle = "#020617";
      ctx.fillRect(Math.round(puck.x) - 2, Math.round(puck.y) - 1, 4, 2);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(Math.round(puck.x) - 2, Math.round(puck.y) - 2, 4, 1);

      if (puck.goalFlash > 0) {
        puck.goalFlash--;
        ctx.fillStyle = `rgba(96, 165, 250, ${(puck.goalFlash / 24) * 0.25})`;
        ctx.fillRect(0, 0, width, height);
      }

      for (const fl of snows) {
        fl.y += fl.vy;
        fl.x += fl.vx;
        if (fl.y > height) {
          fl.y = -2;
          fl.x = Math.random() * width;
        }
        ctx.fillStyle = `rgba(224, 242, 254, ${fl.alpha})`;
        ctx.fillRect(Math.round(fl.x), Math.round(fl.y), fl.r, fl.r);
      }

      drawCornerFrost();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      observer.disconnect();
    };
  }, [showOverlay]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-sky-200/80">
        <label htmlFor="poidh-draft-input" className="font-medium">
          Paste poidh Bounty Draft URL
        </label>
        <button
          type="button"
          onClick={() => setFrostActive((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-full border border-sky-400/25 bg-sky-950/60 px-2.5 py-0.5 text-[11px] text-sky-200 transition hover:border-sky-300/50"
        >
          <span>❄️</span>
          <span>{frostActive ? "Frost: On" : "Frost: Off"}</span>
        </button>
      </div>

      <div
        ref={containerRef}
        className={`relative h-24 w-full overflow-hidden rounded-2xl border transition-all duration-300 ${
          isFocused
            ? "border-blue-400 bg-slate-900/95 shadow-[0_0_24px_rgba(59,130,246,0.28)]"
            : "border-sky-300/30 bg-slate-900/80 shadow-[0_0_18px_rgba(125,211,252,0.12)]"
        }`}
      >
        <div className="flex h-full items-center gap-2 px-3.5">
          <input
            id="poidh-draft-input"
            ref={inputRef}
            type="url"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && onSubmit) onSubmit();
            }}
            placeholder={placeholder}
            className="w-full bg-transparent font-mono text-xs text-slate-100 placeholder:text-slate-400/60 focus:outline-none sm:text-sm"
          />
          {value && (
            <button
              type="button"
              disabled={loading}
              onClick={() => onSubmit?.()}
              className="shrink-0 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
            >
              {loading ? "Loading..." : "Load Draft"}
            </button>
          )}
        </div>

        {showOverlay && (
          <div
            onClick={() => inputRef.current?.focus()}
            className="absolute inset-0 cursor-text"
          >
            <canvas ref={canvasRef} className="h-full w-full" />
            <div className="pointer-events-none absolute inset-0 flex items-center px-4">
              <span className="select-none text-xs font-medium text-sky-100/50 sm:text-sm">
                Tap &amp; paste poidh.xyz/d/... draft URL
              </span>
            </div>
            <button
              type="button"
              aria-label="Close frost animation"
              onClick={(e) => {
                e.stopPropagation();
                setFrostActive(false);
                inputRef.current?.focus();
              }}
              className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-slate-900/75 text-xs text-slate-200 backdrop-blur transition hover:bg-slate-800"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
