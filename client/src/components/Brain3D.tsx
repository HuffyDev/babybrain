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
 *  - level (0–1, from the development clock) → colour, intensity, rim light and neural activity
 *  - unlock pulse → a wave travelling out from the lobe that capability lives in
 *  - gestating → small, translucent, dim; birth → a distinct swell and flash, once
 * Reduced motion: no auto-rotation, no breathing, pulses become a brief glow. Drag-to-orbit always works.
 */

export const MODEL_URL = "/models/brain.glb";

export interface BrainPulse {
  at: number; // Date.now() when it happened
  region: number;
}

export interface Brain3DProps {
  level: number;
  gestating: boolean;
  /** Date.now() of a birth seen live (null = no transition to play) */
  birthAt: number | null;
  pulse: BrainPulse | null;
  reduced: boolean;
  onReady: () => void;
  onFail: (why: string) => void;
}

const COLORS = {
  deep: new THREE.Color("#163a9c"),
  blue: new THREE.Color("#3d7bff"),
  cyan: new THREE.Color("#63e2ff"),
  newborn: new THREE.Color("#5b6f9e"),
};

const vert = /* glsl */ `
  attribute vec4 aInfo;
  uniform vec3 uCenter;
  uniform float uRadius;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  varying float vDepth;
  void main() {
    vDepth = aInfo.r;
    vP = (position - uCenter) / uRadius;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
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
    float crown = smoothstep(0.3, 0.95, vDepth);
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

function Brain({ data, level, gestating, birthAt, pulse, reduced, onFps }: { data: Loaded } & Omit<Brain3DProps, "onReady" | "onFail"> & { onFps: (fps: number) => void }) {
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
          uLevel: { value: gestating ? 0 : level },
          uGest: { value: gestating ? 1 : 0 },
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
    controls.autoRotate = !reduced;
    controls.autoRotateSpeed = 0.45;
  }, [controls, reduced]);
  useEffect(() => () => controls.dispose(), [controls]);

  useFrame((state, dt) => {
    const u = material.uniforms;
    const t = state.clock.elapsedTime;
    u.uTime.value = reduced ? 0 : t;
    u.uReduced.value = reduced ? 1 : 0;
    // colour and intensity follow development gradually
    const target = gestating ? 0 : level;
    u.uLevel.value += (target - u.uLevel.value) * Math.min(1, dt * 0.8);
    // gestation fades away at birth
    const sinceBirth = birthAt ? (Date.now() - birthAt) / 1000 : Infinity;
    const gestTarget = gestating ? 1 : 0;
    u.uGest.value += (gestTarget - u.uGest.value) * Math.min(1, dt * (sinceBirth < 4 ? 2.5 : 6));
    u.uFlash.value = sinceBirth < 2.6 ? Math.sin(Math.min(1, sinceBirth / 2.6) * Math.PI) * (reduced ? 0.5 : 1) : 0;
    material.transparent = u.uGest.value > 0.01;
    material.depthWrite = u.uGest.value < 0.5;

    // pulse on unlock
    if (pulse && Date.now() - pulse.at < 3200) {
      u.uPulseT.value = (Date.now() - pulse.at) / 1000;
      u.uPulseC.value.copy(data.regions[pulse.region] ?? data.regions[0]);
    } else u.uPulseT.value = -1;

    // scale: small while gestating, a swell at birth, slow breathing after
    const g = group.current;
    if (g) {
      let s = 1;
      if (gestating) s = 0.74 + (reduced ? 0 : Math.sin(t * 1.6) * 0.008);
      else if (sinceBirth < 2.4 && !reduced) s = 0.74 + 0.26 * easeOutBack(Math.min(1, sinceBirth / 2.4));
      else s = 1 + (reduced ? 0 : Math.sin(t * 0.8) * 0.006);
      g.scale.setScalar(s);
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
