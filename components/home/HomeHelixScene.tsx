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

type FloatingGlyph = {
  kind: "sphere" | "ring" | "gem";
  radius: number;
  angle: number;
  z: number;
  size: number;
  speed: number;
  bob: number;
  phase: number;
  color: string;
  opacity: number;
};

const FLOATING_GLYPHS: FloatingGlyph[] = [
  { kind: "sphere", radius: 1.08, angle: 0.12, z: 0.38, size: 0.045, speed: 0.22, bob: 0.06, phase: 0.2, color: "#f5c9b6", opacity: 0.76 },
  { kind: "ring", radius: 1.28, angle: 0.82, z: -0.1, size: 0.062, speed: -0.16, bob: 0.04, phase: 1.1, color: "#e7a391", opacity: 0.46 },
  { kind: "sphere", radius: 1.62, angle: 1.46, z: 0.2, size: 0.03, speed: 0.14, bob: 0.08, phase: 2.3, color: "#c98778", opacity: 0.58 },
  { kind: "gem", radius: 1.42, angle: 2.08, z: -0.34, size: 0.052, speed: -0.18, bob: 0.05, phase: 0.8, color: "#f0b6a6", opacity: 0.48 },
  { kind: "sphere", radius: 1.9, angle: 2.78, z: 0.06, size: 0.026, speed: 0.12, bob: 0.07, phase: 2.8, color: "#f5c9b6", opacity: 0.52 },
  { kind: "sphere", radius: 1.2, angle: 3.36, z: 0.46, size: 0.038, speed: -0.2, bob: 0.05, phase: 1.7, color: "#bd7a70", opacity: 0.55 },
  { kind: "ring", radius: 1.74, angle: 3.92, z: -0.18, size: 0.072, speed: 0.11, bob: 0.05, phase: 3.1, color: "#f5c9b6", opacity: 0.34 },
  { kind: "sphere", radius: 1.5, angle: 4.62, z: 0.3, size: 0.033, speed: -0.14, bob: 0.09, phase: 0.5, color: "#e7a391", opacity: 0.62 },
  { kind: "gem", radius: 1.05, angle: 5.18, z: -0.42, size: 0.044, speed: 0.24, bob: 0.04, phase: 2.0, color: "#c98778", opacity: 0.42 },
  { kind: "sphere", radius: 2.06, angle: 5.7, z: 0.14, size: 0.024, speed: -0.1, bob: 0.07, phase: 1.4, color: "#f0b6a6", opacity: 0.5 },
  { kind: "sphere", radius: 1.36, angle: 5.98, z: 0.56, size: 0.028, speed: 0.17, bob: 0.06, phase: 2.6, color: "#f5c9b6", opacity: 0.48 },
  { kind: "ring", radius: 1.98, angle: 1.92, z: -0.52, size: 0.052, speed: 0.09, bob: 0.03, phase: 0.1, color: "#bd7a70", opacity: 0.28 },
];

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
    shell.current.rotation.z += delta * 0.045;
    shell.current.rotation.y += delta * 0.035;
  });

  return (
    <group ref={shell} rotation={[0.05, -0.12, 0.16]}>
      <mesh rotation={[Math.PI / 2.42, 0.04, -0.12]} scale={[1.03, 0.86, 1]}>
        <torusGeometry args={[1.95, 0.006, 12, 140]} />
        <meshBasicMaterial color="#e7a391" transparent opacity={0.2} />
      </mesh>
      <mesh rotation={[Math.PI / 2.1, 0.12, Math.PI / 3.4]} scale={[0.92, 1.1, 1]}>
        <torusGeometry args={[1.55, 0.005, 12, 140]} />
        <meshBasicMaterial color="#f5c9b6" transparent opacity={0.14} />
      </mesh>
      <mesh rotation={[Math.PI / 2.75, -0.08, -Math.PI / 4.6]} scale={[1.08, 0.92, 1]}>
        <torusGeometry args={[2.26, 0.004, 12, 140]} />
        <meshBasicMaterial color="#bd7a70" transparent opacity={0.11} />
      </mesh>
    </group>
  );
}

function FloatingGlyphField() {
  const group = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!group.current) return;
    const t = clock.getElapsedTime();
    group.current.rotation.y = Math.sin(t * 0.12) * 0.08;
    group.current.rotation.z = t * 0.025;

    group.current.children.forEach((child, index) => {
      const glyph = FLOATING_GLYPHS[index];
      if (!glyph) return;
      const a = glyph.angle + t * glyph.speed;
      child.position.set(
        Math.cos(a) * glyph.radius,
        Math.sin(a * 0.86) * glyph.radius * 0.54 + Math.sin(t * 0.78 + glyph.phase) * glyph.bob,
        glyph.z + Math.sin(a + glyph.phase) * 0.1,
      );
      child.rotation.x = t * (0.12 + index * 0.006) + glyph.phase;
      child.rotation.y = t * (0.18 - index * 0.004) + glyph.angle;
    });
  });

  return (
    <group ref={group}>
      {FLOATING_GLYPHS.map((glyph, index) => {
        const position: [number, number, number] = [
          Math.cos(glyph.angle) * glyph.radius,
          Math.sin(glyph.angle * 0.86) * glyph.radius * 0.54,
          glyph.z,
        ];

        return (
          <mesh key={`${glyph.kind}-${index}`} position={position}>
            {glyph.kind === "ring" ? (
              <torusGeometry args={[glyph.size, glyph.size * 0.12, 8, 24]} />
            ) : glyph.kind === "gem" ? (
              <icosahedronGeometry args={[glyph.size, 0]} />
            ) : (
              <sphereGeometry args={[glyph.size, 12, 12]} />
            )}
            <meshBasicMaterial color={glyph.color} transparent opacity={glyph.opacity} />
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
      <FloatingGlyphField />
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
      <span aria-hidden className="absolute left-1/2 top-1/2 h-[42%] w-[42%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent-3/15 bg-bg/30 shadow-[inset_0_0_24px_rgba(255,255,255,0.05)] backdrop-blur-[1px]" />
      {FLOATING_GLYPHS.slice(0, 9).map((glyph, index) => (
        <span
          key={`fallback-glyph-${index}`}
          aria-hidden
          className="absolute rounded-full shadow-[0_0_16px_currentColor]"
          style={{
            color: glyph.color,
            height: `${Math.max(4, glyph.size * 110)}px`,
            left: `${50 + Math.cos(glyph.angle) * glyph.radius * 17}%`,
            opacity: glyph.opacity * 0.58,
            top: `${50 + Math.sin(glyph.angle * 0.86) * glyph.radius * 10}%`,
            width: `${Math.max(4, glyph.size * 110)}px`,
            background: "currentColor",
          }}
        />
      ))}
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
        const freeRadiusX = i % 2 === 0 ? 37 : 33;
        const freeRadiusY = i % 3 === 0 ? 43 : 47;
        const x = 50 + freeRadiusX * Math.sin(rad + (i % 2 ? 0.08 : -0.04));
        const y = 50 - freeRadiusY * Math.cos(rad + (i % 3 ? -0.05 : 0.06));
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
