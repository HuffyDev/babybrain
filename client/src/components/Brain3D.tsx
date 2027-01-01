import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/**
 * Anatomical cortex (public/models/brain.glb, built from the MNI ICBM152 2009c template; see ATTRIBUTION.md).
 * Vertex channel aInfo: r = sulcal depth (0 sulcus … 1 gyral crown), g = lobe id / 8, b = hemisphere.
 *
 * Everything that moves is tied to state:
 *  - week (0–40, from the share of supply locked) → size, folding (smooth until week 23), colour and intensity
 *  - unlock or feeding → a pulse travelling out from a lobe
 *  - unborn → seen as a scan (monochrome, grain); birth → the scan falls away, with a swell and a flash, once
 * Reduced motion: no auto-rotation, no breathing, pulses become a brief glow. Drag-to-orbit always works.
 */

export const MODEL_URL = "/models/brain.glb";

export interface BrainPulse {
  at: number; // Date.now() when it happened
  region: number;
}

export interface Brain3DProps {
  /** week of gestation, 0–total. Drives size, folding, colour and intensity. */
  week: number;
  total: number;
  /** false = still in the womb: shown as a scan (monochrome, grainy). */
  born: boolean;
  /** Date.now() of a birth seen live (null = no transition to play) */
  birthAt: number | null;
  pulse: BrainPulse | null;
  reduced: boolean;
  /** fixed pose, no idle motion (used to render the week thumbnails) */
  frozen?: boolean;
  onReady: () => void;
  onFail: (why: string) => void;
}

/** How a given week looks. The cortex is smooth until the first fold (week 23) and fully folded by week 38. */
export function weekLook(week: number, total: number) {
  const f = Math.max(0, Math.min(1, week / total));
  const t = Math.max(0, Math.min(1, (week - 22) / 16));
  return {
    level: f,
    fold: t * t * (3 - 2 * t),
    scale: week <= 0 ? 0.22 : 0.3 + 0.7 * Math.pow(f, 0.8),
    // plate → groove → tube: long and thin at first, rounding out as the vesicles swell
    early: 1 - Math.max(0, Math.min(1, (week - 3) / 10)),
  };
}

const COLORS = {
  deep: new THREE.Color("#163a9c"),
  blue: new THREE.Color("#3d7bff"),
  cyan: new THREE.Color("#63e2ff"),
  newborn: new THREE.Color("#5b6f9e"),
};

const vert = /* glsl */ `
  attribute vec4 aInfo;
  attribute vec3 aSmooth;
  attribute vec3 aSmoothN;
  uniform vec3 uCenter;
  uniform float uRadius;
  uniform float uFold;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  varying float vDepth;
  void main() {
    vDepth = aInfo.r;
    vec3 pos = mix(aSmooth, position, uFold);
    vec3 nrm = normalize(mix(aSmoothN, normal, uFold));
    vP = (pos - uCenter) / uRadius;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vN = normalize(normalMatrix * nrm);
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const frag = /* glsl */ `
  uniform float uTime;
  uniform float uLevel;
  uniform float uGest;
  uniform float uFlash;
  uniform float uPulseT;
  uniform float uReduced;
  uniform float uFold;
  uniform float uScan;
  uniform vec3 uPulseC;
  uniform vec3 uDeep;
  uniform vec3 uBlue;
  uniform vec3 uCyan;
  uniform vec3 uNewborn;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  varying float vDepth;

  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    // marching-cubes winding is not guaranteed outward: face the normal toward the viewer
    if (dot(N, V) < 0.0) N = -N;
    vec3 L1 = normalize(vec3(0.25, 0.6, 0.85));
    vec3 L2 = normalize(vec3(-0.8, 0.05, 0.35));
    float diff = max(dot(N, L1), 0.0);
    float fill = max(dot(N, L2), 0.0) * 0.4;
    float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 36.0);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4);

    // folds: sulci stay dark, gyral crowns catch the light (colours are linear; converted to sRGB at the end)
    float crown = mix(1.0, smoothstep(0.3, 0.95, vDepth), uFold);
    float lv = clamp(uLevel, 0.0, 1.0);
    vec3 tint = mix(uNewborn, uBlue, smoothstep(0.05, 0.6, lv));
    vec3 gyrus = mix(tint, vec3(0.3, 0.5, 1.0), 0.18 + 0.1 * lv) * (0.55 + 0.4 * lv);
    vec3 albedo = mix(uDeep * 0.16, gyrus, crown);
    float ao = mix(0.35, 1.0, crown);
    vec3 col = albedo * (0.14 + diff * 1.05 + fill) * ao;
    col += vec3(0.55, 0.7, 1.0) * spec * (0.08 + 0.22 * lv) * crown;
    col += mix(uBlue, uCyan, 0.25 + 0.35 * lv) * fres * (0.08 + 0.32 * lv);

    // neural activity: slow, sparse, grows with development
    float a = sin(vP.x * 13.0 + uTime * 0.55) * sin(vP.y * 11.0 - uTime * 0.43) * sin(vP.z * 9.0 + uTime * 0.37);
    float act = smoothstep(0.6, 0.95, a) * crown * lv * (1.0 - uReduced * 0.6);
    col += mix(uBlue, uCyan, 0.4) * act * 0.18;

    // capability unlock: a wave out from the lobe it belongs to (or a brief glow with reduced motion)
    if (uPulseT >= 0.0 && uPulseT < 3.2) {
      float d = distance(vP, uPulseC);
      float fade = 1.0 - uPulseT / 3.2;
      float wave = uReduced > 0.5 ? exp(-d * d * 6.0) * fade * 0.8 : exp(-pow((d - uPulseT * 0.75) * 6.5, 2.0)) * fade;
      col += (uCyan * 0.75 + uBlue * 0.55) * wave * (0.45 + crown * 0.55);
    }

    // birth: a flash through the whole cortex
    col += mix(uBlue, uCyan, 0.5) * uFlash * (0.35 + fres);

    // gestation: a faint outline of what it will become
    float alpha = mix(1.0, 0.16 + fres * 0.55, uGest);
    col = mix(col, uBlue * (0.12 + fres * 0.9), uGest * 0.9);
    // unborn: seen through a scan. Monochrome, a little grain, brighter at the edges.
    if (uScan > 0.001) {
      float lum = dot(col, vec3(0.3, 0.5, 0.2));
      float grain = fract(sin(dot(gl_FragCoord.xy + floor(uTime * 12.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      vec3 scan = vec3(0.62, 0.78, 1.0) * (lum * 1.9 + 0.035 + fres * 0.1) * (1.0 + grain * 0.22);
      col = mix(col, scan, uScan);
    }
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

interface Loaded {
  scene: THREE.Group;
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  radius: number;
  regions: THREE.Vector3[]; // normalised centroids per lobe
  /** bounds of the whole scene in its own space (includes gltfpack's dequantisation transform) */
  fit: { center: THREE.Vector3; radius: number };
}

/**
 * The unfolded brain: the same mesh relaxed until the folds are gone (as the cortex is before week 23).
 * Stored per vertex so the shader can blend smooth → folded as the weeks pass.
 */
function addSmoothCopy(g: THREE.BufferGeometry) {
  const pos = g.getAttribute("position");
  const idx = g.getIndex();
  const n = pos.count;
  let cur = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cur[i * 3] = pos.getX(i);
    cur[i * 3 + 1] = pos.getY(i);
    cur[i * 3 + 2] = pos.getZ(i);
  }
  if (idx) {
    // neighbour lists (CSR) from the triangle index
    const deg = new Uint32Array(n + 1);
    const tri = idx.array;
    for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) deg[tri[i + k] + 1] += 2;
    for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
    const fill = deg.slice(0, n);
    const nb = new Uint32Array(deg[n]);
    for (let i = 0; i < tri.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = tri[i + k];
        nb[fill[a]++] = tri[i + ((k + 1) % 3)];
        nb[fill[a]++] = tri[i + ((k + 2) % 3)];
      }
    let next = new Float32Array(n * 3);
    for (let it = 0; it < 70; it++) {
      for (let v = 0; v < n; v++) {
        const a = deg[v];
        const b = deg[v + 1];
        if (b === a) {
          next[v * 3] = cur[v * 3];
          next[v * 3 + 1] = cur[v * 3 + 1];
          next[v * 3 + 2] = cur[v * 3 + 2];
          continue;
        }
        let x = 0;
        let y = 0;
        let z = 0;
        for (let j = a; j < b; j++) {
          const o = nb[j] * 3;
          x += cur[o];
          y += cur[o + 1];
          z += cur[o + 2];
        }
        const w = 1 / (b - a);
        next[v * 3] = cur[v * 3] * 0.45 + x * w * 0.55;
        next[v * 3 + 1] = cur[v * 3 + 1] * 0.45 + y * w * 0.55;
        next[v * 3 + 2] = cur[v * 3 + 2] * 0.45 + z * w * 0.55;
      }
      [cur, next] = [next, cur];
    }
  }
  const smooth = new THREE.BufferGeometry();
  smooth.setAttribute("position", new THREE.BufferAttribute(cur, 3));
  if (idx) smooth.setIndex(idx);
  smooth.computeVertexNormals();
  g.setAttribute("aSmooth", smooth.getAttribute("position"));
  g.setAttribute("aSmoothN", smooth.getAttribute("normal"));
}

let loading: Promise<Loaded> | null = null;
function loadBrain(): Promise<Loaded> {
  loading ??= new Promise<Loaded>((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      MODEL_URL,
      (gltf) => {
        let mesh: THREE.Mesh | null = null;
        gltf.scene.traverse((o) => {
          if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
        });
        if (!mesh) return reject(new Error("no mesh in brain.glb"));
        const m = mesh as THREE.Mesh;
        const g = m.geometry;
        const info = g.getAttribute("color");
        if (!info) return reject(new Error("brain.glb has no info channel"));
        g.setAttribute("aInfo", info);
        // the compressed model ships positions only; smooth normals are rebuilt here (≈45k vertices, a few ms)
        if (!g.getAttribute("normal")) g.computeVertexNormals();
        addSmoothCopy(g);
        g.computeBoundingSphere();
        const center = g.boundingSphere!.center.clone();
        const radius = g.boundingSphere!.radius;
        // lobe centroids (object space → normalised like vP in the shader)
        const pos = g.getAttribute("position");
        const sums = Array.from({ length: 5 }, () => ({ v: new THREE.Vector3(), n: 0 }));
        const p = new THREE.Vector3();
        for (let i = 0; i < pos.count; i += 3) {
          const r = Math.min(4, Math.round(info.getY(i) * 8));
          p.fromBufferAttribute(pos, i);
          sums[r].v.add(p);
          sums[r].n++;
        }
        const regions = sums.map((s) => (s.n ? s.v.divideScalar(s.n).sub(center).divideScalar(radius) : new THREE.Vector3()));
        const sphere = new THREE.Box3().setFromObject(gltf.scene).getBoundingSphere(new THREE.Sphere());
        resolve({ scene: gltf.scene, mesh: m, center, radius, regions, fit: { center: sphere.center, radius: sphere.radius } });
      },
      undefined,
      (e) => reject(e instanceof Error ? e : new Error(String(e))),
    );
  });
  return loading;
}

const easeOutBack = (x: number) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);

function Brain({ data, week, total, born, birthAt, pulse, reduced, frozen, onFps }: { data: Loaded } & Omit<Brain3DProps, "onReady" | "onFail"> & { onFps: (fps: number) => void }) {
  const group = useRef<THREE.Group>(null);
  const { camera, gl } = useThree();
  const frames = useRef({ n: 0, t0: performance.now(), reported: false });

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uLevel: { value: weekLook(week, total).level },
          uGest: { value: week <= 0 ? 1 : 0 },
          uFold: { value: weekLook(week, total).fold },
          uScan: { value: born ? 0 : 1 },
          uFlash: { value: 0 },
          uPulseT: { value: -1 },
          uReduced: { value: reduced ? 1 : 0 },
          uPulseC: { value: new THREE.Vector3() },
          uCenter: { value: data.center },
          uRadius: { value: data.radius },
          uDeep: { value: COLORS.deep },
          uBlue: { value: COLORS.blue },
          uCyan: { value: COLORS.cyan },
          uNewborn: { value: COLORS.newborn },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  );

  useEffect(() => {
    data.mesh.material = material;
  }, [data, material]);

  // drag to orbit (no zoom/pan: the page keeps scrolling)
  const controls = useMemo(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableZoom = false;
    c.enablePan = false;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.rotateSpeed = 0.6;
    c.minPolarAngle = 0.9;
    c.maxPolarAngle = 2.1;
    gl.domElement.style.touchAction = "pan-y";
    return c;
  }, [camera, gl]);
  useEffect(() => {
    controls.autoRotate = !reduced && !frozen;
    controls.autoRotateSpeed = 0.45;
  }, [controls, reduced, frozen]);
  const size = useRef(weekLook(week, total).scale);
  useEffect(() => () => controls.dispose(), [controls]);

  useFrame((state, dt) => {
    const u = material.uniforms;
    const t = state.clock.elapsedTime;
    u.uTime.value = reduced || frozen ? 0 : t;
    u.uReduced.value = reduced ? 1 : 0;
    const look = weekLook(week, total);
    const still = reduced || !!frozen;
    const ease = (k: number) => (frozen ? 1 : Math.min(1, dt * k));
    // colour, intensity and folding follow the weeks gradually (they also ease back when a week is lost)
    u.uLevel.value += (look.level - u.uLevel.value) * ease(0.8);
    u.uFold.value += (look.fold - u.uFold.value) * ease(0.6);
    const sinceBirth = birthAt ? (Date.now() - birthAt) / 1000 : Infinity;
    u.uGest.value += ((week <= 0 ? 1 : 0) - u.uGest.value) * ease(3);
    // birth: the scan falls away and the brain is seen in colour for the first time
    u.uScan.value += ((born ? 0 : 1) - u.uScan.value) * ease(sinceBirth < 6 ? 0.9 : 4);
    u.uFlash.value = sinceBirth < 2.6 ? Math.sin(Math.min(1, sinceBirth / 2.6) * Math.PI) * (reduced ? 0.5 : 1) : 0;
    material.transparent = u.uGest.value > 0.01;
    material.depthWrite = u.uGest.value < 0.5;

    // pulse on unlock / feeding
    if (pulse && Date.now() - pulse.at < 3200) {
      u.uPulseT.value = (Date.now() - pulse.at) / 1000;
      u.uPulseC.value.copy(data.regions[pulse.region] ?? data.regions[0]);
    } else u.uPulseT.value = -1;

    // size follows the weeks; a swell at birth; slow breathing
    const g = group.current;
    if (g) {
      size.current += (look.scale - size.current) * ease(0.7);
      let s = size.current * (still ? 1 : 1 + Math.sin(t * 0.8) * 0.006);
      if (sinceBirth < 2.4 && !reduced) s *= 0.9 + 0.1 * easeOutBack(Math.min(1, sinceBirth / 2.4));
      const e = look.early;
      g.scale.set(s * (1 + 0.55 * e), s * (1 - 0.5 * e), s * (1 - 0.35 * e));
    }
    controls.update();

    // expose orientation for checks / keep FPS honest
    const el = gl.domElement.closest<HTMLElement>("[data-brain]");
    if (el && (frames.current.n & 15) === 0) el.dataset.azimuth = controls.getAzimuthalAngle().toFixed(3);
    const f = frames.current;
    f.n++;
    const elapsed = performance.now() - f.t0;
    if (!f.reported && elapsed > 5000) {
      f.reported = true;
      onFps((f.n * 1000) / elapsed);
    }
  });

  // normalise the model to a unit sphere, rotated to a three-quarter view
  const fit = useMemo(() => {
    const s = 1 / data.fit.radius;
    return { scale: s, position: data.fit.center.clone().multiplyScalar(-s) };
  }, [data]);

  return (
    <group ref={group}>
      <group rotation={[0.08, -0.95, 0]}>
        <primitive object={data.scene} scale={fit.scale} position={fit.position} />
      </group>
    </group>
  );
}

export default function Brain3D(props: Brain3DProps) {
  const [data, setData] = useState<Loaded | null>(null);
  const { onFail, onReady } = props;

  useEffect(() => {
    let alive = true;
    loadBrain()
      .then((d) => alive && setData(d))
      .catch((e) => alive && onFail(`model: ${e instanceof Error ? e.message : String(e)}`));
    return () => {
      alive = false;
    };
  }, [onFail]);

  if (!data) return null;
  return (
    <Canvas
      className="brain-canvas"
      camera={{ position: [0, 0.12, 3.55], fov: 30, near: 0.1, far: 20 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        // a lost context is usually restored by the browser within a moment; fall back to the still only if it isn't
        let restoreTimer = 0;
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          restoreTimer = window.setTimeout(() => onFail("context lost"), 4000);
        });
        gl.domElement.addEventListener("webglcontextrestored", () => window.clearTimeout(restoreTimer));
        requestAnimationFrame(() => requestAnimationFrame(onReady));
      }}
      aria-hidden
    >
      <Brain data={data} {...props} onFps={(fps) => fps < 12 && onFail(`low fps (${fps.toFixed(0)})`)} />
    </Canvas>
  );
}
