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
  team: "light" | "dark";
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
  blur: boolean;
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
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
    };
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const skaters: Skater[] = [
      { x: width * 0.36, y: height * 0.56, vx: 0.7, vy: 0.22, team: "light", facing: 1, phase: 0 },
      { x: width * 0.45, y: height * 0.42, vx: -0.6, vy: 0.3, team: "light", facing: -1, phase: 1.4 },
      { x: width * 0.56, y: height * 0.62, vx: 0.65, vy: -0.28, team: "dark", facing: 1, phase: 2.2 },
      { x: width * 0.65, y: height * 0.46, vx: -0.75, vy: -0.2, team: "dark", facing: -1, phase: 0.7 },
    ];

    const puck = { x: width * 0.5, y: height * 0.54, vx: 1.35, vy: 0.65, goalFlash: 0 };
    const trails: Trail[] = [];
    const snows: Snow[] = Array.from({ length: 30 }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: idx % 3 === 0 ? 3.2 : 1.4 + Math.random() * 1.2,
      vy: 0.18 + Math.random() * 0.38,
      vx: -0.15 + Math.random() * 0.3,
      alpha: 0.2 + Math.random() * 0.55,
      blur: idx % 3 === 0,
    }));

    const drawIsometricGoal = (gx: number, gy: number, isRight: boolean) => {
      const dir = isRight ? -1 : 1;
      ctx.save();

      // Bayangan gawang di es
      ctx.fillStyle = "rgba(4, 12, 24, 0.38)";
      ctx.beginPath();
      ctx.ellipse(gx - dir * 5, gy + 10, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Jaring belakang 3D lembut
      const netGrad = ctx.createLinearGradient(gx - dir * 13, gy - 12, gx + dir * 2, gy + 9);
      netGrad.addColorStop(0, "rgba(226, 232, 240, 0.14)");
      netGrad.addColorStop(1, "rgba(248, 250, 252, 0.34)");
      ctx.fillStyle = netGrad;
      ctx.beginPath();
      ctx.moveTo(gx, gy - 13);
      ctx.lineTo(gx - dir * 12, gy - 9);
      ctx.lineTo(gx - dir * 11, gy + 9);
      ctx.lineTo(gx + dir * 2, gy + 10);
      ctx.closePath();
      ctx.fill();

      // Garis jaring diagonal halus
      ctx.strokeStyle = "rgba(241, 245, 249, 0.28)";
      ctx.lineWidth = 0.8;
      for (let i = -8; i <= 6; i += 4) {
        ctx.beginPath();
        ctx.moveTo(gx - dir * 11, gy + i);
        ctx.lineTo(gx + dir * 1, gy + i + 2);
        ctx.stroke();
      }

      // Frame tiang gawang merah-putih halus
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gx - dir * 10, gy + 8);
      ctx.lineTo(gx - dir * 10, gy - 9);
      ctx.lineTo(gx + dir * 2, gy - 12);
      ctx.lineTo(gx + dir * 2, gy + 9);
      ctx.stroke();

      // Aksen putih di tiang depan
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(gx + dir * 2, gy - 11);
      ctx.lineTo(gx + dir * 2, gy + 8);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    };

    const drawSmoothSkater = (
      x: number,
      y: number,
      team: "light" | "dark",
      facing: 1 | -1,
      phase: number,
      isGoalie = false
    ) => {
      const bob = Math.sin(phase) * 1.1;
      const lean = facing * 0.08;
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.rotate(lean);

      // Bayangan lembut di es
      ctx.fillStyle = "rgba(4, 10, 22, 0.45)";
      ctx.beginPath();
      ctx.ellipse(0, 9 - bob, 7.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sepatu seluncur (halus & rounded)
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-4, 8);
      ctx.lineTo(-1, 8);
      ctx.moveTo(1, 8);
      ctx.lineTo(4, 8);
      ctx.stroke();

      // Kaki / celana
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.roundRect(-4.5, 2.5, 9, 5, 2);
      ctx.fill();

      // Torso / Jersey 3D-shaded
      const bodyGrad = ctx.createLinearGradient(-5, -5, 5, 4);
      if (team === "light") {
        bodyGrad.addColorStop(0, "#f8fafc");
        bodyGrad.addColorStop(1, "#cbd5e1");
      } else {
        bodyGrad.addColorStop(0, "#38bdf8");
        bodyGrad.addColorStop(1, "#1e3a5f");
      }
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.roundRect(-5.5, -5, 11, 8.5, 3.5);
      ctx.fill();

      // Strip jersey
      ctx.fillStyle = team === "light" ? "#ef4444" : "#f97316";
      ctx.fillRect(-5, -0.5, 10, 2);

      // Tongkat hoki miring + blade
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(facing * 3.5, -1);
      ctx.lineTo(facing * 6.5, 7.5);
      ctx.stroke();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(facing * 6.5, 7.5);
      ctx.lineTo(facing * 10.5, 7.8);
      ctx.stroke();

      // Kepala chibi lembut
      const headGrad = ctx.createRadialGradient(-1, -9, 1, 0, -8.5, 5.5);
      headGrad.addColorStop(0, "#ffedd5");
      headGrad.addColorStop(1, "#fdba74");
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(0, -8.5, 4.3, 0, Math.PI * 2);
      ctx.fill();

      // Helm 3D rounded
      ctx.fillStyle = isGoalie ? "#f8fafc" : team === "light" ? "#dc2626" : "#0f172a";
      ctx.beginPath();
      ctx.arc(0, -9.8, 4.6, Math.PI, Math.PI * 2);
      ctx.lineTo(4.6, -8.8);
      ctx.lineTo(-4.6, -8.8);
      ctx.closePath();
      ctx.fill();

      // Visor / mata
      ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
      ctx.beginPath();
      ctx.roundRect(facing > 0 ? 0.4 : -3.4, -9.2, 3, 1.5, 0.7);
      ctx.fill();

      ctx.restore();
    };

    const drawFrostEdges = () => {
      // Vignette dingin di sekeliling bingkai
      const vig = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.25,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.72
      );
      vig.addColorStop(0, "rgba(186, 230, 253, 0.0)");
      vig.addColorStop(0.75, "rgba(186, 230, 253, 0.08)");
      vig.addColorStop(1, "rgba(224, 242, 254, 0.30)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      // Cabang kristal es halus di 4 sudut
      ctx.save();
      ctx.strokeStyle = "rgba(224, 242, 254, 0.42)";
      ctx.lineCap = "round";
      const corners: [number, number, number, number][] = [
        [0, 0, 1, 1],
        [width, 0, -1, 1],
        [0, height, 1, -1],
        [width, height, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(cx, cy + dy * 18);
        ctx.quadraticCurveTo(cx + dx * 16, cy + dy * 12, cx + dx * 38, cy + dy * 18);
        ctx.moveTo(cx + dx * 14, cy);
        ctx.quadraticCurveTo(cx + dx * 18, cy + dy * 16, cx + dx * 28, cy + dy * 30);
        ctx.moveTo(cx + dx * 24, cy + dy * 14);
        ctx.lineTo(cx + dx * 34, cy + dy * 5);
        ctx.stroke();
      }
      ctx.restore();
    };

    let t = 0;
    const render = () => {
      t += 0.075;
      ctx.clearRect(0, 0, width, height);

      // Latar biru es kaca transparan
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, "rgba(12, 26, 46, 0.88)");
      bgGrad.addColorStop(0.5, "rgba(16, 36, 62, 0.84)");
      bgGrad.addColorStop(1, "rgba(10, 22, 38, 0.90)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Garis lapangan rink halus
      ctx.strokeStyle = "rgba(186, 230, 253, 0.12)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(width / 2, 10);
      ctx.lineTo(width / 2, height - 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(width / 2, height * 0.54, 28, 15, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Jejak goresan es halus
      ctx.lineCap = "round";
      for (let i = trails.length - 1; i >= 0; i--) {
        const tr = trails[i];
        tr.alpha -= 0.006;
        if (tr.alpha <= 0) {
          trails.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(224, 242, 254, ${tr.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tr.x1, tr.y1);
        ctx.lineTo(tr.x2, tr.y2);
        ctx.stroke();
      }

      const minX = 54;
      const maxX = Math.max(minX + 60, width - 54);
      const minY = 26;
      const maxY = Math.max(minY + 30, height - 20);

      for (const s of skaters) {
        const prevX = s.x;
        const prevY = s.y;
        const targetVx = Math.sign(puck.x - s.x) * 0.95;
        const targetVy = Math.sign(puck.y - s.y) * 0.45;
        s.vx += (targetVx - s.vx) * 0.03;
        s.vy += (targetVy - s.vy) * 0.03;

        const speed = Math.hypot(s.vx, s.vy);
        if (speed > 1.15) {
          s.vx = (s.vx / speed) * 1.15;
          s.vy = (s.vy / speed) * 1.15;
        }

        s.x += s.vx;
        s.y += s.vy;
        s.phase += 0.18;
        if (Math.abs(s.vx) > 0.04) s.facing = s.vx >= 0 ? 1 : -1;

        if (s.x < minX || s.x > maxX) {
          s.vx *= -1;
          s.x = Math.max(minX, Math.min(maxX, s.x));
        }
        if (s.y < minY || s.y > maxY) {
          s.vy *= -1;
          s.y = Math.max(minY, Math.min(maxY, s.y));
        }
        if (Math.random() < 0.4) {
          trails.push({ x1: prevX, y1: prevY + 8, x2: s.x, y2: s.y + 8, alpha: 0.28 });
        }
        if (Math.hypot(puck.x - s.x, puck.y - s.y) < 14) {
          const aimX = s.team === "light" ? maxX : minX;
          puck.vx = (aimX > puck.x ? 1 : -1) * (1.7 + Math.random() * 0.7);
          puck.vy = (Math.random() - 0.5) * 1.4;
        }
      }

      puck.x += puck.vx;
      puck.y += puck.vy;
      puck.vx *= 0.992;
      puck.vy *= 0.992;
      if (Math.hypot(puck.vx, puck.vy) < 0.35) {
        puck.vx += (Math.random() - 0.5) * 0.5;
        puck.vy += (Math.random() - 0.5) * 0.4;
      }
      if (puck.y < minY || puck.y > maxY) {
        puck.vy *= -1;
        puck.y = Math.max(minY, Math.min(maxY, puck.y));
      }

      const goalY = height * 0.54;
      if (puck.x < 40 || puck.x > width - 40) {
        if (Math.abs(puck.y - goalY) < 13) {
          puck.goalFlash = 24;
          puck.x = width / 2;
          puck.y = height * 0.54;
          puck.vx = (Math.random() > 0.5 ? 1 : -1) * 1.3;
          puck.vy = (Math.random() - 0.5) * 1.0;
        } else {
          puck.vx *= -1;
          puck.x = Math.max(42, Math.min(width - 42, puck.x));
        }
      }

      // Gawang & kiper kiri-kanan
      drawIsometricGoal(28, goalY, false);
      drawIsometricGoal(width - 28, goalY, true);
      drawSmoothSkater(39, goalY + Math.sin(t * 0.85) * 4.5, "light", 1, t, true);
      drawSmoothSkater(width - 39, goalY + Math.cos(t * 0.85) * 4.5, "dark", -1, t + 1, true);

      // Pemain diurutkan berdasarkan posisi Y untuk kedalaman 3D
      [...skaters]
        .sort((a, b) => a.y - b.y)
        .forEach((s) => drawSmoothSkater(s.x, s.y, s.team, s.facing, s.phase));

      // Puck halus
      ctx.fillStyle = "#020617";
      ctx.beginPath();
      ctx.ellipse(puck.x, puck.y + 1, 3.2, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.ellipse(puck.x, puck.y, 3, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();

      if (puck.goalFlash > 0) {
        puck.goalFlash--;
        ctx.fillStyle = `rgba(125, 211, 252, ${(puck.goalFlash / 24) * 0.22})`;
        ctx.fillRect(0, 0, width, height);
      }

      // Partikel salju + bokeh halus
      for (const fl of snows) {
        fl.y += fl.vy;
        fl.x += fl.vx;
        if (fl.y > height + 4) {
          fl.y = -4;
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

      drawFrostEdges();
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
            ? "border-[#c8f53b] bg-slate-900/95 shadow-[0_0_24px_rgba(200,245,59,0.2)]"
            : "border-sky-300/35 bg-slate-900/80 shadow-[0_0_20px_rgba(125,211,252,0.16)]"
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
            <canvas ref={canvasRef} className="h-full w-full" />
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
