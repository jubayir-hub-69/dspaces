"use client";

import { memo, useEffect, useRef } from "react";

type NodePoint = {
  x: number;
  y: number;
  r: number;
  phase: number;
  peer: boolean;
};

type Edge = [number, number];

type Packet = {
  e: number;
  t: number;
  speed: number;
  dir: 1 | -1;
};

export type SignalMeshProps = {
  isDark?: boolean;
  paused?: boolean;
  density?: "full" | "subtle";
  burstSignal?: number;
  successFlash?: boolean;
  className?: string;
};

export const SignalMesh = memo(function SignalMesh({
  isDark = true,
  paused = false,
  density = "full",
  burstSignal = 0,
  successFlash = false,
  className = "",
}: SignalMeshProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const darkRef = useRef(isDark);
  const pausedRef = useRef(paused);
  const flashUntilRef = useRef(0);
  const spawnBurstRef = useRef<(() => void) | null>(null);

  darkRef.current = isDark;
  pausedRef.current = paused;

  useEffect(() => {
    if (successFlash) {
      flashUntilRef.current = performance.now() + 1100;
    }
  }, [successFlash]);

  useEffect(() => {
    if (burstSignal > 0) {
      spawnBurstRef.current?.();
    }
  }, [burstSignal]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduce = mqReduce.matches;

    let w = 0;
    let h = 0;
    let raf = 0;
    let nodes: NodePoint[] = [];
    let edges: Edge[] = [];
    let packets: Packet[] = [];
    const mouse = { x: -9999, y: -9999 };

    // Pre-rendered radial glow sprites (replaces per-frame shadowBlur)
    const makeSprite = (rgb: string) => {
      const sp = document.createElement("canvas");
      sp.width = 32;
      sp.height = 32;
      const s = sp.getContext("2d")!;
      const g = s.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, `rgba(${rgb}, 1)`);
      g.addColorStop(0.32, `rgba(${rgb}, 0.36)`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      s.fillStyle = g;
      s.fillRect(0, 0, 32, 32);
      return sp;
    };

    const cyanSprite = makeSprite("34, 211, 238");
    const violetSprite = makeSprite("124, 92, 255");
    const emeraldSprite = makeSprite("52, 211, 153");

    const spawnPacket = (fast = false): Packet => ({
      e: edges.length ? (Math.random() * edges.length) | 0 : 0,
      t: Math.random() * 0.18,
      speed: (fast ? 0.011 : 0.0038) + Math.random() * 0.005,
      dir: Math.random() < 0.5 ? 1 : -1,
    });

    const build = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Jittered grid ensures uniform spatial distribution across the entire viewport
      const baseGap = density === "subtle" ? (w < 768 ? 145 : 175) : w < 768 ? 112 : 142;
      nodes = [];
      for (let y = baseGap * 0.45; y < h; y += baseGap) {
        for (let x = baseGap * 0.45; x < w; x += baseGap) {
          nodes.push({
            x: x + (Math.random() - 0.5) * baseGap * 0.68,
            y: y + (Math.random() - 0.5) * baseGap * 0.68,
            r: 1.15 + Math.random() * 1.15,
            phase: Math.random() * Math.PI * 2,
            peer: Math.random() < 0.14,
          });
        }
      }

      edges = [];
      const maxDist = baseGap * 1.44;
      const maxSq = maxDist * maxDist;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          if (dx * dx + dy * dy < maxSq) {
            edges.push([i, j]);
          }
        }
      }

      const packetCount = edges.length
        ? Math.max(4, Math.round(edges.length * (density === "subtle" ? 0.035 : 0.06)))
        : 0;
      packets = Array.from({ length: packetCount }, () => spawnPacket(false));
    };

    spawnBurstRef.current = () => {
      if (!edges.length || reduce || pausedRef.current) return;
      for (let i = 0; i < 12; i++) {
        packets.push(spawnPacket(true));
      }
      if (packets.length > 60) packets.splice(0, packets.length - 60);
    };

    const drawFrame = (time: number) => {
      const dark = darkRef.current;
      const isFlashing = time < flashUntilRef.current;
      ctx.clearRect(0, 0, w, h);

      const baseAlpha = density === "subtle" ? 0.04 : 0.065;
      ctx.lineWidth = 0.65;

      for (let i = 0; i < edges.length; i++) {
        const [a, b] = edges[i];
        const A = nodes[a];
        const B = nodes[b];
        const mx = (A.x + B.x) * 0.5 - mouse.x;
        const my = (A.y + B.y) * 0.5 - mouse.y;
        const near = Math.max(0, 1 - Math.hypot(mx, my) / 230);

        if (isFlashing) {
          ctx.strokeStyle = `rgba(52, 211, 153, ${0.22 + near * 0.35})`;
        } else if (dark) {
          ctx.strokeStyle = `rgba(34, 211, 238, ${baseAlpha + near * 0.32})`;
        } else {
          ctx.strokeStyle = `rgba(124, 92, 255, ${baseAlpha + 0.02 + near * 0.24})`;
        }
        ctx.beginPath();
        ctx.moveTo(A.x, A.y);
        ctx.lineTo(B.x, B.y);
        ctx.stroke();
      }

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const pulse = n.peer ? 0.5 + 0.5 * Math.sin(time * 0.0022 + n.phase) : 0;
        ctx.fillStyle = dark ? "rgba(226, 232, 240, 0.52)" : "rgba(71, 85, 105, 0.45)";
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();

        if (n.peer && dark) {
          const sz = 14 + pulse * 16;
          ctx.globalAlpha = 0.22 + pulse * 0.45;
          ctx.drawImage(isFlashing ? emeraldSprite : violetSprite, n.x - sz / 2, n.y - sz / 2, sz, sz);
          ctx.globalAlpha = 1;
        }
      }

      if (!reduce && !pausedRef.current && edges.length > 0) {
        const targetCount = Math.max(4, Math.round(edges.length * (density === "subtle" ? 0.035 : 0.06)));
        for (let i = packets.length - 1; i >= 0; i--) {
          const p = packets[i];
          p.t += p.speed;
          if (p.t >= 1) {
            if (packets.length > targetCount) {
              packets.splice(i, 1);
            } else {
              packets[i] = spawnPacket(false);
            }
            continue;
          }
          const edge = edges[p.e];
          if (!edge) continue;
          const [a, b] = edge;
          const A = p.dir === 1 ? nodes[a] : nodes[b];
          const B = p.dir === 1 ? nodes[b] : nodes[a];
          const x = A.x + (B.x - A.x) * p.t;
          const y = A.y + (B.y - A.y) * p.t;
          ctx.globalAlpha = Math.sin(p.t * Math.PI) * (dark ? 0.95 : 0.65);
          ctx.drawImage(isFlashing ? emeraldSprite : cyanSprite, x - 8, y - 8, 16, 16);
          ctx.globalAlpha = 1;
        }
      }

      if (!reduce && !pausedRef.current && !document.hidden) {
        raf = requestAnimationFrame(drawFrame);
      }
    };

    const restartLoop = () => {
      cancelAnimationFrame(raf);
      if (document.hidden) return;
      if (reduce || pausedRef.current) {
        drawFrame(0);
      } else {
        raf = requestAnimationFrame(drawFrame);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };

    const onResize = () => {
      build();
      restartLoop();
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      reduce = e.matches;
      restartLoop();
    };

    build();
    restartLoop();

    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", restartLoop);
    mqReduce.addEventListener("change", onMotionChange);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", restartLoop);
      mqReduce.removeEventListener("change", onMotionChange);
    };
  }, [density]);

  // Re-trigger loop or static paint when `paused` toggles
  useEffect(() => {
    const ev = new Event("visibilitychange");
    document.dispatchEvent(ev);
  }, [paused, isDark]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`fixed inset-0 z-0 pointer-events-none ${className}`}
    />
  );
});
