import { useEffect, useRef, useState } from "react";

interface FrostedDraftInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  loading?: boolean;
  placeholder?: string;
}

type FrostTheme = "ski" | "hockey" | "off";

interface Skier {
  t: number;
  speed: number;
  startX: number;
  endX: number;
  peakY: number;
  baseY: number;
  team: "light" | "red" | "cyan";
}

interface HockeyPlayer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: "light" | "dark";
  facing: 1 | -1;
  phase: number;
}

interface Snow {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  blur: boolean;
}

export default function FrostedDraftInput({
  value,
  onChange,
  onSubmit,
  loading = false,
  placeholder = "https://poidh.xyz/d/bafkreibk5...",
}: FrostedDraftInputProps) {
  const [theme, setTheme] = useState<FrostTheme>("ski");
  const [isFocused, setIsFocused] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const showOverlay = theme !== "off" && !isFocused && value.trim().length === 0;

  useEffect(() => {
    if (!showOverlay) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const PAD_TOP = 34; // ruang ekstra di atas kotak agar karakter bisa lompat keluar!
    let animId = 0;
    let width = container.clientWidth;
    let boxH = container.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      if (!container || !canvas) return;
      width = container.clientWidth;
      boxH = container.clientHeight;
      const totalH = boxH + PAD_TOP;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(totalH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
    };
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const skiers: Skier[] = [
      { t: 0.1, speed: 0.0042, startX: 0.16, endX: 0.42, peakY: 6, baseY: PAD_TOP + boxH * 0.78, team: "red" },
      { t: 0.48, speed: 0.0038, startX: 0.36, endX: 0.64, peakY: 10, baseY: PAD_TOP + boxH * 0.74, team: "light" },
      { t: 0.78, speed: 0.0045, startX: 0.56, endX: 0.84, peakY: 16, baseY: PAD_TOP + boxH * 0.82, team: "cyan" },
    ];

    const hockeyPlayers: HockeyPlayer[] = [
      { x: width * 0.35, y: PAD_TOP + boxH * 0.55, vx: 0.7, vy: 0.2, team: "light", facing: 1, phase: 0 },
      { x: width * 0.45, y: PAD_TOP + boxH * 0.42, vx: -0.6, vy: 0.28, team: "light", facing: -1, phase: 1.4 },
      { x: width * 0.56, y: PAD_TOP + boxH * 0.62, vx: 0.65, vy: -0.25, team: "dark", facing: 1, phase: 2.2 },
      { x: width * 0.66, y: PAD_TOP + boxH * 0.45, vx: -0.75, vy: -0.2, team: "dark", facing: -1, phase: 0.7 },
    ];
    const puck = { x: width * 0.5, y: PAD_TOP + boxH * 0.54, vx: 1.35, vy: 0.65 };

    const snows: Snow[] = Array.from({ length: 32 }, (_, idx) => ({
      x: Math.random() * width,
      y: PAD_TOP + Math.random() * boxH,
      r: idx % 3 === 0 ? 3.2 : 1.3 + Math.random() * 1.2,
      vy: 0.16 + Math.random() * 0.36,
      vx: -0.15 + Math.random() * 0.3,
      alpha: 0.2 + Math.random() * 0.55,
      blur: idx % 3 === 0,
    }));

    const drawFrostBox = () => {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, PAD_TOP, width, boxH, 16);
      ctx.clip();

      // Latar biru es kaca transparan
      const bgGrad = ctx.createLinearGradient(0, PAD_TOP, width, PAD_TOP + boxH);
      bgGrad.addColorStop(0, "rgba(11, 24, 44, 0.88)");
      bgGrad.addColorStop(0.5, "rgba(17, 38, 66, 0.84)");
      bgGrad.addColorStop(1, "rgba(9, 20, 36, 0.90)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, PAD_TOP, width, boxH);

      // Vignette dingin
      const vig = ctx.createRadialGradient(
        width / 2,
        PAD_TOP + boxH / 2,
        Math.min(width, boxH) * 0.25,
        width / 2,
        PAD_TOP + boxH / 2,
        Math.max(width, boxH) * 0.72
      );
      vig.addColorStop(0, "rgba(186, 230, 253, 0)");
      vig.addColorStop(0.75, "rgba(186, 230, 253, 0.08)");
      vig.addColorStop(1, "rgba(224, 242, 254, 0.32)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, PAD_TOP, width, boxH);

      // Salju & bokeh
      for (const fl of snows) {
        fl.y += fl.vy;
        fl.x += fl.vx;
        if (fl.y > PAD_TOP + boxH + 4) {
          fl.y = PAD_TOP - 2;
          fl.x = Math.random() * width;
        }
        if (fl.blur) {
          const g = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fl.r);
          g.addColorStop(0, `rgba(224, 242, 254, ${fl.alpha * 0.55})`);
          g.addColorStop(1, "rgba(224, 242, 254, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(240, 249, 255, ${fl.alpha})`;
          ctx.beginPath();
          ctx.arc(fl.x, fl.y, fl.r * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Retakan kristal es di sudut kotak (seperti sarang es di screenshot)
      ctx.strokeStyle = "rgba(224, 242, 254, 0.42)";
      ctx.lineCap = "round";
      ctx.lineWidth = 1;
      const corners: [number, number, number, number][] = [
        [0, PAD_TOP, 1, 1],
        [width, PAD_TOP, -1, 1],
        [0, PAD_TOP + boxH, 1, -1],
        [width, PAD_TOP + boxH, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + dy * 18);
        ctx.quadraticCurveTo(cx + dx * 18, cy + dy * 12, cx + dx * 42, cy + dy * 22);
        ctx.moveTo(cx + dx * 14, cy);
        ctx.quadraticCurveTo(cx + dx * 20, cy + dy * 18, cx + dx * 32, cy + dy * 34);
        ctx.moveTo(cx + dx * 22, cy + dy * 14);
        ctx.lineTo(cx + dx * 38, cy + dy * 6);
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawChibiFigure = (
      x: number,
      y: number,
      palette: "light" | "red" | "cyan" | "dark",
      facing: 1 | -1,
      withSkis: boolean,
      phase: number
    ) => {
      const bob = Math.sin(phase) * 1;
      ctx.save();
      ctx.translate(x, y + bob);

      // Papan ski / skate
      if (withSkis) {
        ctx.strokeStyle = palette === "red" ? "#ef4444" : "#f8fafc";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-7, 7);
        ctx.lineTo(8 * facing, 10);
        ctx.moveTo(-5, 9);
        ctx.lineTo(9 * facing, 12);
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(4, 10, 22, 0.45)";
        ctx.beginPath();
        ctx.ellipse(0, 9 - bob, 7.5, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-4, 8);
        ctx.lineTo(4, 8);
        ctx.stroke();
      }

      // Celana
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.roundRect(-4.2, 2.5, 8.4, 5, 2);
      ctx.fill();

      // Jaket 3D
      const grad = ctx.createLinearGradient(-5, -5, 5, 4);
      if (palette === "red") {
        grad.addColorStop(0, "#f87171");
        grad.addColorStop(1, "#b91c1c");
      } else if (palette === "cyan") {
        grad.addColorStop(0, "#c8f53b");
        grad.addColorStop(1, "#65a30d");
      } else if (palette === "dark") {
        grad.addColorStop(0, "#38bdf8");
        grad.addColorStop(1, "#1e3a5f");
      } else {
        grad.addColorStop(0, "#f8fafc");
        grad.addColorStop(1, "#cbd5e1");
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(-5.2, -5, 10.4, 8.2, 3.2);
      ctx.fill();

      // Tongkat ski / hoki
      ctx.strokeStyle = withSkis ? "#cbd5e1" : "#b45309";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(facing * 4, -1);
      ctx.lineTo(facing * 7, 8);
      ctx.stroke();

      // Kepala & helm/kupluk
      const headGrad = ctx.createRadialGradient(-1, -9, 1, 0, -8.5, 5.5);
      headGrad.addColorStop(0, "#ffedd5");
      headGrad.addColorStop(1, "#fdba74");
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(0, -8.5, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette === "red" ? "#dc2626" : palette === "cyan" ? "#1e293b" : "#334155";
      ctx.beginPath();
      ctx.arc(0, -9.8, 4.5, Math.PI, Math.PI * 2);
      ctx.lineTo(4.5, -8.6);
      ctx.lineTo(-4.5, -8.6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
      ctx.beginPath();
      ctx.roundRect(facing > 0 ? 0.3 : -3.3, -9.2, 3, 1.5, 0.7);
      ctx.fill();
      ctx.restore();
    };

    let tick = 0;
    const render = () => {
      tick += 0.08;
      ctx.clearRect(0, 0, width, boxH + PAD_TOP);

      drawFrostBox();

      if (theme === "ski") {
        // Garis lintasan melengkung putih menyala & karakter ski melompat keluar kotak!
        for (const sk of skiers) {
          sk.t += sk.speed;
          if (sk.t > 1) sk.t = 0;

          const x0 = width * sk.startX;
          const x2 = width * sk.endX;
          const cx = (x0 + x2) / 2;
          const y0 = sk.baseY;
          const y2 = PAD_TOP + boxH * 0.68;
          const cy = sk.peakY;

          // Gambar kurva lintasan menyala halus (persis screenshot!)
          ctx.save();
          ctx.strokeStyle = "rgba(224, 242, 254, 0.45)";
          ctx.shadowColor = "rgba(125, 211, 252, 0.7)";
          ctx.shadowBlur = 6;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(cx, cy, x2, y2);
          ctx.stroke();
          ctx.restore();

          // Posisi karakter di kurva Bezier kuadratik
          const u = sk.t;
          const px = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * cx + u * u * x2;
          const py = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * cy + u * u * y2;
          drawChibiFigure(px, py, sk.team, 1, true, tick + u * 8);
        }
      } else {
        // Mode Hockey
        const goalY = PAD_TOP + boxH * 0.54;
        const minX = 50;
        const maxX = Math.max(minX + 60, width - 50);
        const minY = PAD_TOP + 22;
        const maxY = PAD_TOP + boxH - 18;

        for (const s of hockeyPlayers) {
          s.vx += (Math.sign(puck.x - s.x) * 0.9 - s.vx) * 0.03;
          s.vy += (Math.sign(puck.y - s.y) * 0.45 - s.vy) * 0.03;
          s.x += s.vx;
          s.y += s.vy;
          s.phase += 0.18;
          if (Math.abs(s.vx) > 0.04) s.facing = s.vx >= 0 ? 1 : -1;
          if (s.x < minX || s.x > maxX) s.vx *= -1;
          if (s.y < minY || s.y > maxY) s.vy *= -1;
          if (Math.hypot(puck.x - s.x, puck.y - s.y) < 14) {
            puck.vx = (s.team === "light" ? 1 : -1) * 1.8;
            puck.vy = (Math.random() - 0.5) * 1.3;
          }
        }
        puck.x += puck.vx;
        puck.y += puck.vy;
        if (puck.y < minY || puck.y > maxY) puck.vy *= -1;
        if (puck.x < 38 || puck.x > width - 38) puck.vx *= -1;

        drawChibiFigure(34, goalY + Math.sin(tick) * 4, "light", 1, false, tick);
        drawChibiFigure(width - 34, goalY + Math.cos(tick) * 4, "dark", -1, false, tick);
        [...hockeyPlayers]
          .sort((a, b) => a.y - b.y)
          .forEach((s) => drawChibiFigure(s.x, s.y, s.team, s.facing, false, s.phase));

        ctx.fillStyle = "#e2e8f0";
        ctx.beginPath();
        ctx.ellipse(puck.x, puck.y, 3, 1.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      observer.disconnect();
    };
  }, [showOverlay, theme]);

  const cycleTheme = () => {
    setTheme((prev) => (prev === "ski" ? "hockey" : prev === "hockey" ? "off" : "ski"));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-sky-200/80">
        <label htmlFor="poidh-draft-input" className="font-medium">
          Paste poidh Bounty Draft URL
        </label>
        <button
          type="button"
          onClick={cycleTheme}
          className="inline-flex items-center gap-1 rounded-full border border-sky-400/25 bg-sky-950/60 px-2.5 py-0.5 text-[11px] text-sky-200 transition hover:border-sky-300/50"
        >
          <span>{theme === "hockey" ? "🏒" : "❄️"}</span>
          <span>
            {theme === "ski" ? "Frost: Ski" : theme === "hockey" ? "Frost: Hockey" : "Frost: Off"}
          </span>
        </button>
      </div>

      {/* Wrapper luar overflow-visible agar karakter ski bisa lompat keluar batas atas! */}
      <div
        ref={containerRef}
        className={`relative h-24 w-full overflow-visible rounded-2xl border transition-all duration-300 ${
          isFocused
            ? "border-[#c8f53b] bg-slate-900/95 shadow-[0_0_24px_rgba(200,245,59,0.2)]"
            : "border-sky-300/35 bg-slate-900/80 shadow-[0_0_20px_rgba(125,211,252,0.16)]"
        }`}
      >
        <div className="flex h-full items-center gap-2 overflow-hidden rounded-2xl px-3.5">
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
              className="shrink-0 rounded-xl bg-[#c8f53b] px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:brightness-105 disabled:opacity-50"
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
            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-x-0 -top-[34px] h-[calc(100%+34px)] w-full"
            />
            <div className="pointer-events-none absolute inset-0 flex items-center px-5">
              <span className="select-none text-xs font-medium text-sky-100/45 sm:text-sm">
                Tap &amp; paste poidh.xyz/d/... draft URL
              </span>
            </div>
            <button
              type="button"
              aria-label="Close frost animation"
              onClick={(e) => {
                e.stopPropagation();
                setTheme("off");
                inputRef.current?.focus();
              }}
              className="absolute right-2.5 top-2.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-slate-900/75 text-xs text-slate-200 backdrop-blur transition hover:bg-slate-800"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
