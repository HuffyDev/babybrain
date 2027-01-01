import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/**
 * The specimen: a cluster of cells that grows into the shape of a brain.
 * Cell positions are sampled from an anatomical cortex surface (public/models/brain.glb, MNI ICBM152; see
 * ATTRIBUTION.md), ordered so that each new cell attaches to one already there. The week decides how many exist:
 * one cell at week 1, the whole brain at week 40. Drawn at a third of the screen resolution with ordered
 * dithering, so it reads as pixel art rather than a render.
 */

export interface BrainPulse {
  at: number;
  region: number;
}

export interface Specimen3DProps {
  week: number;
  total: number;
  born: boolean;
  birthAt: number | null;
  pulse: BrainPulse | null;
  reduced: boolean;
  /** fixed pose, no motion (used to render the week thumbnails) */
  frozen?: boolean;
  onReady: () => void;
  onFail: (why: string) => void;
}

const STEM = 5;
const SURFACE = 200;
const CELLS = SURFACE + STEM;
/** How many cells exist at a week. */
export function cellsAt(week: number, total: number) {
  if (week <= 0) return 0;
  if (week <= 4) return week;
  return Math.round(4 + (CELLS - 4) * Math.pow((week - 4) / (total - 4), 1.4));
}

// one colour per lobe: frontal, parietal, temporal, occipital, cerebellum
const LOBE = ["#2450e0", "#5b8cff", "#12b5d8", "#1a2f8f", "#8e9cc4", "#8e9cc4"].map((c) => new THREE.Color(c));

interface Cells {
  pos: Float32Array; // CELLS × 3, unit-sphere space
  lobe: Uint8Array;
  parent: Int16Array; // the cell each one attached to
  link: Int16Array; // a second, nearby earlier cell
  r: number;
  /** turn about the vertical axis that shows the brain from the side */
  yaw: number;
}

const MODEL_URL = "/models/brain.glb";
let loading: Promise<Cells> | null = null;
function loadCells(): Promise<Cells> {
  loading ??= new Promise<Cells>((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      MODEL_URL,
      (gltf) => {
        let mesh: THREE.Mesh | null = null;
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
        });
        if (!mesh) return reject(new Error("no mesh in brain.glb"));
        const m = mesh as THREE.Mesh;
        const pos = m.geometry.getAttribute("position");
        const info = m.geometry.getAttribute("color");
        const sphere = new THREE.Box3().setFromObject(gltf.scene).getBoundingSphere(new THREE.Sphere());
        // candidates: every 6th vertex, in world space, normalised to a unit sphere
        const cand: number[] = [];
        const lobes: number[] = [];
        const v = new THREE.Vector3();
        const hemi = [new THREE.Vector3(), new THREE.Vector3()];
        const hn = [0, 0];
        const front = new THREE.Vector3();
        const all = new THREE.Vector3();
        let fn = 0;
        let ymin = Infinity;
        for (let i = 0; i < pos.count; i += 6) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).sub(sphere.center).divideScalar(sphere.radius);
          cand.push(v.x, v.y, v.z);
          const lobe = info ? Math.min(4, Math.round(info.getY(i) * 8)) : 0;
          lobes.push(lobe);
          const h = info && info.getZ(i) > 0.5 ? 1 : 0;
          hemi[h].add(v);
          hn[h]++;
          all.add(v);
          if (lobe === 0) {
            front.add(v);
            fn++;
          }
          ymin = Math.min(ymin, v.y);
        }
        all.divideScalar(cand.length / 3);
        // left–right axis from the two hemispheres; front from the frontal lobe
        const lr = hemi[1].divideScalar(Math.max(1, hn[1])).sub(hemi[0].divideScalar(Math.max(1, hn[0])));
        lr.y = 0;
        if (lr.lengthSq() < 1e-6) lr.set(1, 0, 0);
        lr.normalize();
        const fwd = front.divideScalar(Math.max(1, fn)).sub(all);
        fwd.y = 0;
        fwd.addScaledVector(lr, -fwd.dot(lr)).normalize();
        // the brainstem: a short column under the middle, a little to the back. Growth starts at its foot.
        const stemTop = all.clone().addScaledVector(fwd, -0.12);
        stemTop.y = ymin + 0.12;
        for (let k = 0; k < STEM; k++) {
          cand.push(stemTop.x + fwd.x * 0.03 * k, stemTop.y - 0.11 * k, stemTop.z + fwd.z * 0.03 * k);
          lobes.push(5);
        }
        const n = cand.length / 3;
        const stem0 = n - STEM;
        // farthest-point sampling gives evenly spread cells over the surface
        const picked: number[] = [];
        const dist = new Float32Array(n).fill(Infinity);
        for (let k = STEM - 1; k >= 0; k--) picked.push(stem0 + k); // foot of the stem first
        let cur = stem0;
        for (let k = 0; k < SURFACE; k++) {
          if (k > 0) picked.push(cur);
          let best = -1;
          let bd = -1;
          for (let i = 0; i < stem0; i++) {
            const dx = cand[i * 3] - cand[cur * 3];
            const dy = cand[i * 3 + 1] - cand[cur * 3 + 1];
            const dz = cand[i * 3 + 2] - cand[cur * 3 + 2];
            const d = dx * dx + dy * dy + dz * dz;
            if (d < dist[i]) dist[i] = d;
            if (dist[i] > bd) {
              bd = dist[i];
              best = i;
            }
          }
          cur = best;
        }
        picked.push(cur);
        picked.length = CELLS;
        // growth order: always add the cell nearest to the ones already there (so it grows as one body)
        const P = (i: number, a: number) => cand[picked[i] * 3 + a];
        const d2 = (a: number, b: number) => (P(a, 0) - P(b, 0)) ** 2 + (P(a, 1) - P(b, 1)) ** 2 + (P(a, 2) - P(b, 2)) ** 2;
        const order = [0];
        const par = [-1];
        const near = new Float32Array(CELLS).fill(Infinity);
        const nearOf = new Int16Array(CELLS).fill(0);
        const used = new Uint8Array(CELLS);
        used[0] = 1;
        let last = 0;
        for (let k = 1; k < CELLS; k++) {
          let best = -1;
          for (let i = 0; i < CELLS; i++) {
            if (used[i]) continue;
            const d = d2(i, last);
            if (d < near[i]) {
              near[i] = d;
              nearOf[i] = last;
            }
            if (best < 0 || near[i] < near[best]) best = i;
          }
          used[best] = 1;
          order.push(best);
          par.push(order.indexOf(nearOf[best]));
          last = best;
        }
        const out: Cells = { pos: new Float32Array(CELLS * 3), lobe: new Uint8Array(CELLS), parent: new Int16Array(CELLS), link: new Int16Array(CELLS), r: 0.1, yaw: Math.atan2(lr.x, lr.z) + 0.3 };
        let sum = 0;
        order.forEach((src, i) => {
          out.pos.set([P(src, 0), P(src, 1), P(src, 2)], i * 3);
          out.lobe[i] = lobes[picked[src]];
          out.parent[i] = par[i];
          // second link: nearest earlier cell other than the parent
          let b = -1;
          let bd = Infinity;
          for (let j = 0; j < i; j++) {
            if (j === par[i]) continue;
            const d = d2(src, order[j]);
            if (d < bd) {
              bd = d;
              b = j;
            }
          }
          out.link[i] = bd < 0.09 ? b : -1;
          if (i > 0) sum += Math.sqrt(d2(src, order[par[i]]));
        });
        out.r = (sum / (CELLS - 1)) * 0.47;
        resolve(out);
      },
      undefined,
      (e) => reject(e instanceof Error ? e : new Error(String(e))),
    );
  });
  return loading;
}

const vert = /* glsl */ `
  varying vec3 vN;
  varying vec3 vC;
  void main() {
    vC = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    gl_Position = projectionMatrix * mv;
  }
`;
const frag = /* glsl */ `
  uniform float uFlash;
  varying vec3 vN;
  varying vec3 vC;
  float bayer(vec2 p) {
    vec2 a = floor(mod(p, 4.0));
    float i = a.x + a.y * 4.0;
    float m = 0.0;
    if (i < 0.5) m = 0.0; else if (i < 1.5) m = 8.0; else if (i < 2.5) m = 2.0; else if (i < 3.5) m = 10.0;
    else if (i < 4.5) m = 12.0; else if (i < 5.5) m = 4.0; else if (i < 6.5) m = 14.0; else if (i < 7.5) m = 6.0;
    else if (i < 8.5) m = 3.0; else if (i < 9.5) m = 11.0; else if (i < 10.5) m = 1.0; else if (i < 11.5) m = 9.0;
    else if (i < 12.5) m = 15.0; else if (i < 13.5) m = 7.0; else if (i < 14.5) m = 13.0; else m = 5.0;
    return (m + 0.5) / 16.0;
  }
  void main() {
    vec3 n = normalize(vN);
    float l = clamp(dot(n, normalize(vec3(-0.55, 0.7, 0.6))) * 0.5 + 0.5, 0.0, 1.0);
    l = l * l;
    // three tones, dithered where they meet
    float q = floor(l * 3.0 + bayer(gl_FragCoord.xy)) / 3.0;
    vec3 dark = vC * 0.3;
    vec3 lite = mix(vC, vec3(1.0), 0.3);
    vec3 col = q < 0.5 ? mix(dark, vC, q * 2.0) : mix(vC, lite, (q - 0.5) * 2.0);
    // a hard highlight
    float h = dot(n, normalize(vec3(-0.45, 0.62, 0.75)));
    if (h > 0.955) col = vec3(1.0);
    col = mix(col, vec3(1.0), uFlash * 0.6);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function Specimen({ data, week, total, born, birthAt, pulse, reduced, frozen, onFps }: { data: Cells } & Omit<Specimen3DProps, "onReady" | "onFail"> & { onFps: (fps: number) => void }) {
  const { camera, gl } = useThree();
  const inst = useRef<THREE.InstancedMesh>(null);
  const group = useRef<THREE.Group>(null);
  const frames = useRef({ n: 0, t0: performance.now(), reported: false });
  const grown = useRef(new Float32Array(CELLS)); // 0…1 per cell
  const fit = useRef({ c: new THREE.Vector3(), s: 1, init: false });

  const material = useMemo(() => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { uFlash: { value: 0 } } }), []);
  const sphere = useMemo(() => new THREE.SphereGeometry(1, 14, 10), []);
  const lines = useMemo(() => {
    const make = (to: Int16Array) => {
      const a = new Float32Array(CELLS * 6);
      for (let i = 0; i < CELLS; i++) {
        const j = to[i] < 0 ? i : to[i];
        a.set([data.pos[i * 3], data.pos[i * 3 + 1], data.pos[i * 3 + 2], data.pos[j * 3], data.pos[j * 3 + 1], data.pos[j * 3 + 2]], i * 6);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(a, 3));
      return g;
    };
    return { a: make(data.parent), b: make(data.link), mat: new THREE.LineBasicMaterial({ color: "#15297a" }) };
  }, [data]);
  useEffect(() => () => {
    material.dispose();
    sphere.dispose();
    lines.a.dispose();
    lines.b.dispose();
    lines.mat.dispose();
  }, [material, sphere, lines]);

  useEffect(() => {
    const m = inst.current;
    if (!m) return;
    for (let i = 0; i < CELLS; i++) m.setColorAt(i, LOBE[data.lobe[i]]);
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [data]);

  const controls = useMemo(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableZoom = false;
    c.enablePan = false;
    c.enableDamping = true;
    c.minPolarAngle = Math.PI * 0.25;
    c.maxPolarAngle = Math.PI * 0.75;
    return c;
  }, [camera, gl]);
  useEffect(() => {
    controls.autoRotate = !reduced && !frozen;
    controls.autoRotateSpeed = born ? 1.6 : 1.1;
  }, [controls, reduced, frozen, born]);
  useEffect(() => () => controls.dispose(), [controls]);

  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), c: new THREE.Vector3() }), []);

  useFrame((state, dt) => {
    const m = inst.current;
    const g = group.current;
    if (!m || !g) return;
    const want = cellsAt(week, total);
    const t = state.clock.elapsedTime;
    const k = frozen ? 1 : Math.min(1, dt * 5);
    // cells pop in (and shrink away when a week is lost)
    let count = 0;
    tmp.c.set(0, 0, 0);
    let wsum = 0;
    for (let i = 0; i < CELLS; i++) {
      const target = i < want ? 1 : 0;
      const gi = (grown.current[i] += (target - grown.current[i]) * k);
      if (gi > 0.02) count = i + 1;
      const wobble = reduced || frozen ? 1 : 1 + Math.sin(t * 1.7 + i * 1.3) * 0.03;
      tmp.p.set(data.pos[i * 3], data.pos[i * 3 + 1], data.pos[i * 3 + 2]);
      tmp.s.setScalar(Math.max(0.0001, data.r * gi * wobble));
      m.setMatrixAt(i, tmp.m.compose(tmp.p, tmp.q, tmp.s));
      tmp.c.addScaledVector(tmp.p, target);
      wsum += target;
    }
    m.instanceMatrix.needsUpdate = true;
    lines.a.setDrawRange(2, Math.max(0, (Math.min(count, want) - 1) * 2));
    lines.b.setDrawRange(0, Math.max(0, Math.min(count, want) * 2));

    // keep what exists centred and filling the chamber: one cell is shown large, the whole brain fits
    if (wsum > 0) tmp.c.divideScalar(wsum);
    let rad = 0;
    for (let i = 0; i < want; i++) rad = Math.max(rad, Math.hypot(data.pos[i * 3] - tmp.c.x, data.pos[i * 3 + 1] - tmp.c.y, data.pos[i * 3 + 2] - tmp.c.z));
    const s = Math.min(2.8, 0.98 / (rad + data.r));
    const f = fit.current;
    const kf = frozen || !f.init ? 1 : Math.min(1, dt * 1.5);
    f.init = true;
    f.c.lerp(tmp.c, kf);
    f.s += (s - f.s) * kf;
    g.scale.setScalar(f.s);
    g.position.copy(f.c).multiplyScalar(-f.s);

    // a feeding or a new sense: a short flash. Birth: a longer one.
    const sincePulse = pulse ? (Date.now() - pulse.at) / 1000 : Infinity;
    const sinceBirth = birthAt ? (Date.now() - birthAt) / 1000 : Infinity;
    material.uniforms.uFlash.value = Math.max(sincePulse < 0.5 ? 1 - sincePulse / 0.5 : 0, sinceBirth < 2.5 ? Math.abs(Math.sin(sinceBirth * 5)) * (1 - sinceBirth / 2.5) : 0) * (reduced ? 0.4 : 1);
    lines.mat.color.set(born ? "#2450e0" : "#15297a");

    controls.update();
    const el = gl.domElement.closest<HTMLElement>("[data-brain]");
    if (el && (frames.current.n & 15) === 0) {
      el.dataset.azimuth = controls.getAzimuthalAngle().toFixed(3);
      el.dataset.cells = String(want);
    }
    const fr = frames.current;
    fr.n++;
    const elapsed = performance.now() - fr.t0;
    if (!fr.reported && elapsed > 5000) {
      fr.reported = true;
      onFps((fr.n * 1000) / elapsed);
    }
  });

  return (
    <group rotation={[0.06, -data.yaw, 0]}>
      <group ref={group}>
        <instancedMesh ref={inst} args={[sphere, material, CELLS]} frustumCulled={false} />
        <lineSegments geometry={lines.a} material={lines.mat} frustumCulled={false} />
        <lineSegments geometry={lines.b} material={lines.mat} frustumCulled={false} />
      </group>
    </group>
  );
}

export default function Specimen3D(props: Specimen3DProps) {
  const [data, setData] = useState<Cells | null>(null);
  const { onFail, onReady } = props;

  useEffect(() => {
    let alive = true;
    loadCells()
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
      style={{ imageRendering: "pixelated" }}
      camera={{ position: [0, 0.1, 4.6], fov: 30, near: 0.1, far: 20 }}
      // a third of the CSS resolution, scaled up without smoothing: each drawn pixel is a 3×3 block
      dpr={1 / 3}
      gl={{ antialias: false, alpha: true, powerPreference: "low-power" }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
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
      <Specimen data={data} {...props} onFps={(fps) => fps < 8 && onFail(`low fps (${fps.toFixed(0)})`)} />
    </Canvas>
  );
}
