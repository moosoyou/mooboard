"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { HelixCore } from "./CockpitMotifs";

export type HomeHelixVital = {
  symbol: string;
  label: string;
  value: string;
  change: string;
  color: string;
};

type HomeHelixSceneProps = {
  vitals: HomeHelixVital[];
};

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")),
    );
  } catch {
    return false;
  }
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return reduced;
}

function useSceneActive(rootRef: React.RefObject<HTMLDivElement | null>): boolean {
  const [active, setActive] = useState(true);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    let inViewport = true;
    let tabVisible = document.visibilityState === "visible";

    const sync = () => setActive(inViewport && tabVisible);
    const observer = new IntersectionObserver(
      ([entry]) => {
        inViewport = entry.isIntersecting;
        sync();
      },
      { threshold: 0.1 },
    );

    const onVisibility = () => {
      tabVisible = document.visibilityState === "visible";
      sync();
    };

    observer.observe(el);
    document.addEventListener("visibilitychange", onVisibility);
    sync();

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [rootRef]);

  return active;
}

function HelixGeometry() {
  const group = useRef<THREE.Group>(null);
  const helix = useMemo(() => {
    const points: THREE.Vector3[] = [];
    const turns = 2.4;
    const count = 120;
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      const a = t * Math.PI * 2 * turns;
      points.push(new THREE.Vector3(Math.cos(a) * 0.72, (t - 0.5) * 2.05, Math.sin(a) * 0.42));
    }
    return new THREE.BufferGeometry().setFromPoints(points);
  }, []);

  const helixTwin = useMemo(() => {
    const points: THREE.Vector3[] = [];
    const turns = 2.4;
    const count = 120;
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      const a = t * Math.PI * 2 * turns + Math.PI;
      points.push(new THREE.Vector3(Math.cos(a) * 0.72, (t - 0.5) * 2.05, Math.sin(a) * 0.42));
    }
    return new THREE.BufferGeometry().setFromPoints(points);
  }, []);

  const rungs = useMemo(
    () =>
      Array.from({ length: 12 }).map((_, index) => {
        const y = -0.95 + index * (1.9 / 11);
        const a = index * 0.68;
        const x1 = Math.cos(a) * 0.72;
        const z1 = Math.sin(a) * 0.42;
        const x2 = Math.cos(a + Math.PI) * 0.72;
        const z2 = Math.sin(a + Math.PI) * 0.42;
        return new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(x1, y, z1),
          new THREE.Vector3(x2, y, z2),
        ]);
      }),
    [],
  );

  useFrame((_, delta) => {
    if (!group.current) return;
    group.current.rotation.y += delta * 0.28;
    group.current.rotation.z = Math.sin(Date.now() / 1800) * 0.035;
  });

  return (
    <group ref={group} rotation={[0.38, 0, -0.18]}>
      <LinePrimitive geometry={helix} color="#f0b6a6" opacity={0.92} />
      <LinePrimitive geometry={helixTwin} color="#c98778" opacity={0.62} />
      {rungs.map((rung, index) => (
        <LinePrimitive key={index} geometry={rung} color="#e7a391" opacity={0.28} />
      ))}
    </group>
  );
}

function LinePrimitive({
  geometry,
  color,
  opacity,
}: {
  geometry: THREE.BufferGeometry;
  color: string;
  opacity: number;
}) {
  const line = useMemo(
    () => new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity })),
    [color, geometry, opacity],
  );

  return <primitive object={line} />;
}

function OrbitShell() {
  const shell = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!shell.current) return;
    shell.current.rotation.z += delta * 0.08;
    shell.current.rotation.y += delta * 0.05;
  });

  return (
    <group ref={shell}>
      <mesh rotation={[Math.PI / 2.5, 0, 0]}>
        <torusGeometry args={[1.95, 0.006, 12, 140]} />
        <meshBasicMaterial color="#e7a391" transparent opacity={0.26} />
      </mesh>
      <mesh rotation={[Math.PI / 2.15, 0, Math.PI / 3]}>
        <torusGeometry args={[1.55, 0.005, 12, 140]} />
        <meshBasicMaterial color="#f5c9b6" transparent opacity={0.18} />
      </mesh>
      <mesh rotation={[Math.PI / 2.8, 0, -Math.PI / 4]}>
        <torusGeometry args={[2.26, 0.004, 12, 140]} />
        <meshBasicMaterial color="#bd7a70" transparent opacity={0.14} />
      </mesh>
      {Array.from({ length: 8 }).map((_, index) => {
        const a = (index / 8) * Math.PI * 2;
        return (
          <mesh key={index} position={[Math.cos(a) * 1.9, Math.sin(a) * 1.05, Math.sin(a) * 0.18]}>
            <sphereGeometry args={[0.028, 14, 14]} />
            <meshBasicMaterial color={index % 2 ? "#f5c9b6" : "#e7a391"} transparent opacity={0.78} />
          </mesh>
        );
      })}
    </group>
  );
}

function SceneContent() {
  return (
    <>
      <ambientLight intensity={1.6} />
      <pointLight position={[0, 0, 4]} intensity={18} color="#f0b6a6" />
      <OrbitShell />
      <HelixGeometry />
      <mesh position={[0, 0, -0.22]}>
        <sphereGeometry args={[0.82, 32, 32]} />
        <meshBasicMaterial color="#b66e66" transparent opacity={0.045} />
      </mesh>
    </>
  );
}

export function HomeHelixFallback({ vitals }: HomeHelixSceneProps) {
  return (
    <div className="home-helix-fallback pointer-events-none relative mx-auto aspect-square w-full max-w-[390px] flex-1">
      <span
        aria-hidden
        className="absolute left-1/2 top-1/2 h-[84%] w-[84%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--accent) 16%, transparent), transparent 68%)" }}
      />
      <span aria-hidden className="absolute left-1/2 top-1/2 h-[64%] w-[64%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/15" />
      <span aria-hidden className="absolute left-1/2 top-1/2 h-[42%] w-[42%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent-3/15 bg-bg/30 shadow-[inset_0_0_24px_rgba(0,0,0,0.5)] backdrop-blur-[1px]" />
      <HelixCore className="absolute left-1/2 top-1/2 h-[48%] w-[48%] -translate-x-1/2 -translate-y-1/2" />
      <VitalOrbit vitals={vitals} />
    </div>
  );
}

function VitalOrbit({ vitals }: HomeHelixSceneProps) {
  return (
    <>
      {vitals.map((v, i) => {
        const rad = (i * 45 * Math.PI) / 180;
        const x = 50 + 37 * Math.sin(rad);
        const y = 50 - 46 * Math.cos(rad);
        return (
          <div
            key={v.symbol}
            className="absolute w-[72px] -translate-x-1/2 -translate-y-1/2 text-center"
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <div className="flex items-center justify-center gap-1">
              <span aria-hidden className="size-1 shrink-0 rounded-full" style={{ background: v.color }} />
              <span className="text-[8px] uppercase tracking-wide text-text-faint">{v.label}</span>
            </div>
            <div className="num text-[11px] leading-tight text-text">{v.value}</div>
            <div className="num text-[9px] leading-tight text-text-dim">{v.change}</div>
          </div>
        );
      })}
    </>
  );
}

export default function HomeHelixScene({ vitals }: HomeHelixSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const active = useSceneActive(rootRef);
  const [webgl, setWebgl] = useState<boolean | null>(null);

  useEffect(() => {
    setWebgl(hasWebGL());
  }, []);

  if (reducedMotion || webgl === false) {
    return <HomeHelixFallback vitals={vitals} />;
  }

  return (
    <div ref={rootRef} className="home-helix-scene pointer-events-none relative mx-auto aspect-square w-full max-w-[390px] flex-1 overflow-visible">
      <div aria-hidden className="absolute inset-[4%] rounded-full bg-accent/5 blur-3xl" />
      {webgl && (
        <Canvas
          aria-hidden
          camera={{ position: [0, 0, 4.8], fov: 38 }}
          dpr={[1, 1.5]}
          frameloop={active ? "always" : "demand"}
          gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
          className="absolute inset-0"
        >
          <SceneContent />
        </Canvas>
      )}
      {webgl === null && <HomeHelixFallback vitals={vitals} />}
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[62%] w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/10" />
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[42%] w-[42%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent-3/12 bg-bg/10 backdrop-blur-[0.5px]" />
      <VitalOrbit vitals={vitals} />
    </div>
  );
}
