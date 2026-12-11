import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import JSZip from "jszip";
import opentype from "opentype.js";
import "./index.css";

/* LetterLabs Studio — Fase 2 modul penuh.
   Core dialek dimuat dari /core/*.js (salinan runtime packages/core).
   Preview Three.js mengikuti buildLoops: wall/lip/floor/cap/rib dari engine. */

declare global {
  interface Window {
    LitGcode: any;
    LitDXF: any;
    LitGeom: any;
  }
}

const GC = () => window.LitGcode;
const DXF = () => window.LitDXF;
const GEOM = () => window.LitGeom;

const FONT_FILES: Record<string, string> = {
  Kanit: "/fonts/Kanit-800.ttf",
  Prompt: "/fonts/Prompt-800.ttf",
  Sarabun: "/fonts/Sarabun-800.ttf",
  Mitr: "/fonts/Mitr-700.ttf",
  Chonburi: "/fonts/Chonburi-400.ttf",
  Charmonman: "/fonts/Charmonman-700.ttf",
  "Chakra Petch": "/fonts/ChakraPetch-700.ttf",
  Itim: "/fonts/Itim-400.ttf",
  Srisakdi: "/fonts/Srisakdi-700.ttf",
  Pridi: "/fonts/Pridi-600.ttf",
  "Bebas Neue": "/fonts/BebasNeue-400.ttf",
  Anton: "/fonts/Anton-400.ttf",
  "Be Vietnam Pro": "/fonts/BeVietnamPro-800.ttf",
};

const STYLES = [
  { id: "front-lit", en: "Front-Lit · Hollow Back + Ledge" },
  { id: "full-3d", en: "Full 3D Print · Face+Back Fit" },
  { id: "thin-hollow", en: "Thin Acrylic Edge · Open Back" },
  { id: "thin-plaswood", en: "Thin Acrylic Edge · Plaswood Back" },
  { id: "double-layer", en: "Double Layer (Halo)" },
  { id: "fullcolor", en: "Double Layer Fullcolor" },
  { id: "ledge-both", en: "Front+Back Ledge" },
  { id: "infinity", en: "Infinity Mirror" },
  { id: "mini", en: "3D Mini" },
  { id: "mini-solid", en: "3D Mini · Full Solid" },
  { id: "back-cover", en: "Back Cover Add-on" },
  { id: "neon3d", en: "Neon3D" },
  { id: "classic", en: "3D Classic" },
  { id: "five-d", en: "5D Letter" },
  { id: "face-brow", en: "Face Brow / Trim" },
  { id: "desk-sign", en: "Desk Sign" },
];

function download(name: string, content: string | Blob, type: string) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------- helpers geometri untuk preview ----------
type Pt = [number, number];
type Poly = { outer: Pt[]; holes: Pt[][] };

function shapeFromPoly(poly: Poly): THREE.Shape {
  const shape = new THREE.Shape();
  poly.outer.forEach((pt, i) => (i === 0 ? shape.moveTo(pt[0], pt[1]) : shape.lineTo(pt[0], pt[1])));
  shape.closePath();
  for (const hole of poly.holes || []) {
    const path = new THREE.Path();
    hole.forEach((pt, i) => (i === 0 ? path.moveTo(pt[0], pt[1]) : path.lineTo(pt[0], pt[1])));
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

function ringShape(pts: Pt[]): THREE.Shape {
  const shape = new THREE.Shape();
  pts.forEach((pt, i) => (i === 0 ? shape.moveTo(pt[0], pt[1]) : shape.lineTo(pt[0], pt[1])));
  shape.closePath();
  return shape;
}

function loopsToPolys(loops: any[]): Poly[] {
  return loops
    .filter((l) => l && l.pts && l.pts.length >= 3)
    .map((l) => ({ outer: l.pts, holes: [] as Pt[][] }));
}

function dxfFromPolys(polys: Poly[], layer = "0"): string {
  const L: string[] = [
    "0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1015",
    "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES",
  ];
  const pushRing = (ring: Pt[]) => {
    const pts = ring.slice();
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    L.push("0", "LWPOLYLINE", "100", "AcDbEntity", "8", layer, "100", "AcDbPolyline", "90", String(pts.length), "70", "1");
    for (const p of pts) L.push("10", String(p[0]), "20", String(p[1]));
  };
  for (const p of polys) {
    pushRing(p.outer);
    (p.holes || []).forEach(pushRing);
  }
  L.push("0", "ENDSEC", "0", "EOF");
  return L.join("\r\n") + "\r\n";
}

// ---------- chat setup offline (deterministik) ----------
type ChatAction = { preset?: string; styleId?: string; depth?: number; text?: string; note: string };

function parseChat(intent: string): ChatAction | null {
  const t = intent.toLowerCase();
  const note: string[] = [];
  const act: ChatAction = { note: "" };
  if (/25\s*mm|3\s*dinding|frame/.test(t)) { act.preset = "frame25"; note.push("preset 25 mm / 3 dinding"); }
  if (/15\s*mm|1\s*dinding|fix/.test(t)) { act.preset = "fix15"; note.push("preset 15 mm / 1 dinding"); }
  const styleMap: [RegExp, string][] = [
    [/infinity/i, "infinity"], [/neon/i, "neon3d"], [/mini.*solid|mini.*penuh/i, "mini-solid"],
    [/mini/i, "mini"], [/halo|double|dua lapis/i, "double-layer"],
    [/full\s*3d|fullface|full face|penuh/i, "full-3d"],
    [/klasik|classic/i, "classic"], [/5d/i, "five-d"], [/meja|desk/i, "desk-sign"],
    [/plaswood/i, "thin-plaswood"], [/akrilik tipis|thin/i, "thin-hollow"],
    [/tutup belakang|back cover|penutup/i, "back-cover"], [/brow|alis/i, "face-brow"],
  ];
  for (const [re, id] of styleMap) if (re.test(t)) { act.styleId = id; note.push("style " + id); break; }
  const depthM = t.match(/kedalaman\s*(\d+(?:[.,]\d+)?)|depth\s*(\d+(?:[.,]\d+)?)|tinggi\s*(\d+(?:[.,]\d+)?)\s*mm/);
  if (depthM) {
    const v = parseFloat((depthM[1] || depthM[2] || depthM[3] || "").replace(",", "."));
    if (!isNaN(v) && v >= 5 && v <= 200) { act.depth = v; note.push("kedalaman " + v + " mm"); }
  }
  if (!act.preset && !act.styleId && act.depth == null) return null;
  act.note = note.join(" · ");
  return act;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; groups: Record<string, THREE.Group> } | null>(null);

  const [step, setStep] = useState(2);
  const [text, setText] = useState("Welcome");
  const [fontName, setFontName] = useState("Kanit");
  const [letterH, setLetterH] = useState(200);
  const [preset, setPreset] = useState<"frame25" | "fix15">("fix15");
  const [styleId, setStyleId] = useState("front-lit");
  const [depth, setDepth] = useState(50);
  const [backThick, setBackThick] = useState(2);
  const [acrylicThick, setAcrylicThick] = useState(3);
  const [ledgeH, setLedgeH] = useState(4);
  const [clearance, setClearance] = useState(0.1);
  const [explode, setExplode] = useState(0);
  const [ledOn, setLedOn] = useState(false);
  const [ledColor, setLedColor] = useState("#38e1ff");
  const [dxfPolys, setDxfPolys] = useState<Poly[] | null>(null);
  const [dxfName, setDxfName] = useState("");
  const [status, setStatus] = useState("Siap — impor teks/DXF, pilih style, customize, lalu export.");
  const [chatIn, setChatIn] = useState("");
  const [chatLog, setChatLog] = useState<string[]>(["LetterLabs: tulis misalnya \"preset 15mm style neon kedalaman 40\" — atau pakai slider."]);
  const [stats, setStats] = useState<{ layers: number; fil: number; secs: number } | null>(null);
  const fontCache = useRef<Map<string, any>>(new Map());
  const userFontUrls = useRef<Map<string, string>>(new Map());

  const dxfSize = useMemo(() => {
    if (!dxfPolys || !dxfPolys.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const poly of dxfPolys) {
      for (const [x, y] of poly.outer) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    if (!isFinite(minX)) return null;
    return { w: Math.round((maxX - minX) * 10) / 10, h: Math.round((maxY - minY) * 10) / 10 };
  }, [dxfPolys]);
  const approxW = dxfSize ? dxfSize.w : Math.round((Math.max(1, text.trim().length) * letterH * 0.62) * 10) / 10;
  const approxH = dxfSize ? dxfSize.h : letterH;

  // ---------- engine params dari state UI ----------
  const engineParams = () => {
    const gc = GC();
    const P = gc.cloneParams(gc.PRESETS[preset]);
    P.height = depth;
    return P;
  };

  const demoPolys = (): Poly[] => GEOM().rectPoly(340, 370, 460, 430);

  // ---------- Three init sekali ----------
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xfff0f6);
    const camera = new THREE.PerspectiveCamera(45, 1, 1, 5000);
    camera.position.set(420, -260, 340);
    camera.up.set(0, 0, 1);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const dl = new THREE.DirectionalLight(0xffffff, 1.2);
    dl.position.set(200, -150, 400);
    scene.add(dl);
    const grid = new THREE.GridHelper(800, 16, 0xe8a8c4, 0xf6cfe0);
    grid.rotation.x = Math.PI / 2;
    grid.position.set(400, 400, 0);
    scene.add(grid);
    const groups: Record<string, THREE.Group> = {
      wall: new THREE.Group(),
      back: new THREE.Group(),
      face: new THREE.Group(),
    };
    Object.values(groups).forEach((g) => scene.add(g));
    sceneRef.current = { renderer, scene, camera, groups };
    const resize = () => {
      const w = el.clientWidth || 800, h = el.clientHeight || 520;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    let raf = 0;
    const tick = () => { controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(tick); };
    tick();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); el.innerHTML = ""; };
  }, []);

  // ---------- handoff dari plugin CorelDRAW (LetterLabs Send) ----------
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get("handoff") !== "1" && !query.get("handoffFile")) return;
    const style = query.get("style");
    if (style && STYLES.some((s) => s.id === style)) setStyleId(style);

    let cancelled = false;
    (async () => {
      try {
        if (!window.LitDXF) throw new Error("core DXF belum siap");
        setStatus("Handoff CorelDRAW: mengambil job.dxf…");
        const res = await fetch("/handoff/job.dxf?t=" + Date.now(), { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const text = await res.text();
        const parsed = DXF().parseDXF(text);
        if (!parsed.polys || !parsed.polys.length) {
          throw new Error((parsed.warnings || []).join("; ") || "tidak ada kontur tertutup");
        }
        if (cancelled) return;
        setDxfPolys(parsed.polys as Poly[]);
        setDxfName("CorelDRAW · job.dxf");
        setStep(2);
        setStatus(`Handoff CorelDRAW diterima: ${parsed.polys.length} kontur, ${Math.round(parsed.bbox ? parsed.bbox.maxX - parsed.bbox.minX : 0)} mm. Pilih style lalu lanjut.`);
      } catch (e: any) {
        if (!cancelled) {
          setStatus("Handoff gagal: " + String(e?.message || e) + ". Kirim ulang dari CorelDRAW lewat LetterLabs Send.");
        }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- bangun geometri preview setiap parameter berubah ----------
  useEffect(() => {
    const S = sceneRef.current;
    if (!S || !window.LitGcode) return;
    try {
      const gc = GC();
      const polys = dxfPolys || demoPolys();
      const P = engineParams();
      const loops = gc.buildLoops(polys, P);
      const byFeature: Record<string, any[]> = {};
      for (const l of loops) (byFeature[l.feature] = byFeature[l.feature] || []).push(l);

      const clear = (g: THREE.Group) => {
        while (g.children.length) {
          const c = g.children.pop() as THREE.Mesh;
          c.geometry?.dispose();
        }
      };
      clear(S.groups.wall); clear(S.groups.back); clear(S.groups.face);

      const matWall = new THREE.MeshStandardMaterial({ color: 0xe91e63, roughness: 0.55, metalness: 0.05 });
      const matBack = new THREE.MeshStandardMaterial({ color: 0xd96c27, roughness: 0.7 });
      const matFace = new THREE.MeshStandardMaterial({
        color: ledOn ? new THREE.Color(ledColor) : 0x3a7bff,
        roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.72,
        emissive: ledOn ? new THREE.Color(ledColor) : new THREE.Color(0x000000),
        emissiveIntensity: ledOn ? 1.4 : 0,
      });

      const wallLoops = [...(byFeature.wall || []), ...(byFeature.lip || []), ...(byFeature.toplip || [])];
      for (const l of wallLoops) {
        for (const poly of loopsToPolys([l])) {
          const geo = new THREE.ExtrudeGeometry(ringShape(poly.outer), { depth: Math.max(0.05, P.layerH * 2), bevelEnabled: false });
          geo.translate(0, 0, l.z - P.layerH);
          const m = new THREE.Mesh(geo, matWall);
          m.position.z = explode * 0.3;
          S.groups.wall.add(m);
        }
      }
      const cavity = gc.cavityPolys(polys, P, P.layerH);
      const floorH = Math.max(0.05, backThick);
      for (const poly of cavity as Poly[]) {
        const geo = new THREE.ExtrudeGeometry(shapeFromPoly(poly), { depth: floorH, bevelEnabled: false });
        const m = new THREE.Mesh(geo, matBack);
        S.groups.back.add(m);
      }
      const leanTop = (P.compensate || 0) + gc.slopeOffset(P, P.height);
      const faceOff = leanTop + (P.bead || 1.2) / 2;
      const facePolys = GEOM().offsetPolys(polys, faceOff) as Poly[];
      for (const poly of facePolys) {
        const geo = new THREE.ExtrudeGeometry(shapeFromPoly(poly), { depth: Math.max(0.3, acrylicThick), bevelEnabled: false });
        const m = new THREE.Mesh(geo, matFace);
        m.position.z = explode;
        S.groups.face.add(m);
      }

      const est = gc.estimate(polys, P);
      setStats({ layers: est.layers, fil: Math.round(est.filamentMm), secs: Math.round(est.estSeconds) });
    } catch (e: any) {
      setStatus("Preview gagal: " + String(e?.message || e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, depth, backThick, acrylicThick, ledgeH, explode, ledOn, ledColor, dxfPolys]);

  // ---------- sumber: teks -> kontur via opentype ----------
  const textToPolys = async (): Promise<Poly[] | null> => {
    const url = userFontUrls.current.get(fontName) || FONT_FILES[fontName];
    if (!url) return null;
    let font = fontCache.current.get(url);
    if (!font) {
      const buf = await (await fetch(url)).arrayBuffer();
      font = opentype.parse(buf);
      fontCache.current.set(url, font);
    }
    const size = 100;
    const path = font.getPath(text || " ", 340, 370 + size, size);
    const polys = GEOM().pathsToPolys(path.toPathData(2));
    if (!polys || !polys.length) return null;
    const bb = GEOM().bboxOfPolys(polys);
    const curH = bb.maxY - bb.minY || 1;
    const k = letterH / curH;
    const scaled = polys.map((p: any) => ({
      outer: p.outer.map((pt: Pt) => [340 + (pt[0] - bb.minX) * k, 370 + (pt[1] - bb.minY) * k]),
      holes: (p.holes || []).map((h: Pt[]) => h.map((pt: Pt) => [340 + (pt[0] - bb.minX) * k, 370 + (pt[1] - bb.minY) * k])),
    }));
    return scaled as Poly[];
  };

  const onDxfFile = async (f: File | null) => {
    if (!f) return;
    try {
      const r = DXF().parseDXF(await f.text());
      if (r.polys && r.polys.length) {
        setDxfPolys(r.polys);
        setDxfName(f.name);
        setStatus(`DXF "${f.name}" terimpor: ${r.polys.length} kontur.`);
      } else {
        setStatus(`DXF "${f.name}" tidak membentuk kontur tertutup (${(r.warnings || []).join("; ") || "kosong"}).`);
      }
    } catch (e: any) {
      setStatus("Gagal membaca DXF: " + String(e?.message || e));
    }
  };

  const onFontFile = async (f: File | null) => {
    if (!f) return;
    const name = f.name.replace(/\.(ttf|otf)$/i, "");
    userFontUrls.current.set(name, URL.createObjectURL(f));
    setFontName(name);
    setStatus(`Font user "${name}" aktif untuk preview teks.`);
  };

  const currentPolys = async (): Promise<Poly[]> => {
    if (dxfPolys) return dxfPolys;
    const tp = await textToPolys().catch(() => null);
    return tp && tp.length ? tp : demoPolys();
  };

  // ---------- export ----------
  const exportGcode = async () => {
    try {
      const polys = await currentPolys();
      const P = engineParams();
      const { gcode, stats: st } = GC().emitGcode(polys, P);
      download(`letterlabs-${preset}.gcode`, gcode, "text/plain");
      setStatus(`G-code dialek dibuat (${GC().layerZs(P).length} lapis, filamen E ±${Math.round(st.filamentMm)} mm).`);
    } catch (e: any) {
      setStatus("Export G-code gagal: " + String(e?.message || e));
    }
  };

  const exportFitDxf = async () => {
    try {
      const polys = await currentPolys();
      const off = (engineParams().bead || 1.2) / 2 + clearance;
      const fitted = GEOM().offsetPolys(polys, off) as Poly[];
      download(`letterlabs-face-fit-${preset}.dxf`, dxfFromPolys(fitted, "FACE"), "text/plain");
      setStatus(`DXF fit dibuat (offset ${off.toFixed(2)} mm) — pas muka akrilik dari dinding letter.`);
    } catch (e: any) {
      setStatus("Export DXF fit gagal: " + String(e?.message || e));
    }
  };

  const exportPreviewPng = () => {
    const c = document.createElement("canvas");
    c.width = 1400; c.height = 900;
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff0f6"; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = "#f3c6da";
    for (let gx = 0; gx <= c.width; gx += 70) { x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, c.height); x.stroke(); }
    for (let gy = 0; gy <= c.height; gy += 70) { x.beginPath(); x.moveTo(0, gy); x.lineTo(c.width, gy); x.stroke(); }
    x.font = `800 160px "${fontName}", sans-serif`;
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillStyle = "#d6336c";
    x.fillText(text || "LetterLabs", c.width / 2, c.height / 2 - 30);
    x.fillStyle = "#5c2438"; x.font = "600 34px Prompt, sans-serif";
    const bw = Math.min(1000, 180 + (text.length || 1) * 95);
    const bx = (c.width - bw) / 2, by = c.height / 2 + 130;
    x.strokeStyle = "#d6336c"; x.lineWidth = 3;
    x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + bw, by); x.stroke();
    x.beginPath(); x.moveTo(bx, by - 12); x.lineTo(bx, by + 12); x.stroke();
    x.beginPath(); x.moveTo(bx + bw, by - 12); x.lineTo(bx + bw, by + 12); x.stroke();
    x.fillText(`W ${approxW} mm`, c.width / 2, by + 48);
    x.fillText(`H ${approxH} mm   ·   D ${depth} mm   ·   ${preset === "frame25" ? "25 mm / 3 dinding" : "15 mm / 1 dinding"}`, c.width / 2, by + 96);
    x.font = "700 30px Prompt, sans-serif"; x.fillStyle = "#8a4060";
    x.fillText("LetterLabs Studio — dimensional preview", c.width / 2, 52);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = "letterlabs-preview-dimensi.png";
    a.click();
    setStatus("Preview PNG + dimensi diunduh.");
  };

  const exportZip = async () => {
    try {
      const polys = await currentPolys();
      const P = engineParams();
      const { gcode } = GC().emitGcode(polys, P);
      const zip = new JSZip();
      zip.file(`letterlabs-${preset}.gcode`, gcode);
      zip.file("GcodePara.ini", GC().emitINI(P, dxfName || text || "letterlabs"));
      const fitOff = (P.bead || 1.2) / 2 + clearance;
      zip.file("face-fit.dxf", dxfFromPolys(GEOM().offsetPolys(polys, fitOff) as Poly[], "FACE"));
      zip.file("README.txt",
        `LetterLabs Studio — paket produksi\nPreset: ${preset} | Style: ${styleId}\nKedalaman: ${depth} mm | Back: ${backThick} mm | Akrilik: ${acrylicThick} mm | Bibi: ${ledgeH} mm\nClearance DXF: ${clearance} mm\nLayout bed: 800x800 (Iguana 800)\n\nG-code ini dialek LitCAD/ZCCAD (header ZhenCai, E dari rumus bead) — siap cetak di Iguana tanpa dongle.\n`);
      const blob = await zip.generateAsync({ type: "blob" });
      download(`letterlabs-production-${preset}.zip`, blob, "application/zip");
      setStatus("ZIP produksi dibuat (G-code + INI + DXF fit + README).");
    } catch (e: any) {
      setStatus("Export ZIP gagal: " + String(e?.message || e));
    }
  };

  const sendChat = () => {
    const msg = chatIn.trim();
    if (!msg) return;
    const act = parseChat(msg);
    const reply = act
      ? `Siap: ${act.note}. Silakan export.`
      : "Maaf, saya belum paham. Coba: \"preset 15mm style neon kedalaman 40\".";
    setChatLog((l) => [...l, "Kamu: " + msg, "LetterLabs: " + reply].slice(-8));
    if (act) {
      if (act.preset) setPreset(act.preset as any);
      if (act.styleId) setStyleId(act.styleId);
      if (act.depth != null) setDepth(act.depth);
    }
    setChatIn("");
  };

  const styleName = STYLES.find((s) => s.id === styleId)?.en || styleId;

  return (
    <div className="app">
      <header>
        <div className="logo">LetterLabs <span>Studio</span></div>
        <div className="tagline">3D letter maker untuk Iguana 800</div>
        <div className="spacer" />
        <div className="badge">Marlin · 250000 · 800×800</div>
        <div className="preset-toggle" role="group" aria-label="Preset">
          <button className={preset === "frame25" ? "on" : ""} onClick={() => setPreset("frame25")}>25 mm · 3 dinding</button>
          <button className={preset === "fix15" ? "on" : ""} onClick={() => setPreset("fix15")}>15 mm · 1 dinding</button>
        </div>
      </header>

      <main>
        <section className="preview-card">
          <div className="dim-card">
            <b>3D model size</b>
            <div><span className="dot r" />W (X): {approxW} mm</div>
            <div><span className="dot g" />H (Y): {approxH} mm</div>
            <div><span className="dot b" />D (Z): {depth} mm</div>
            {stats && <div className="mini">{stats.layers} lapis · filamen ±{stats.fil} mm · ±{Math.round(stats.secs / 60)} mnt</div>}
          </div>
          <div className="preview-toolbar">
            <span>On-site preview</span>
            <label>Explode
              <input type="range" min={0} max={80} value={explode} onChange={(e) => setExplode(Number(e.target.value))} />
              <span>{explode} mm</span>
            </label>
            <label className="led-toggle">
              <input type="checkbox" checked={ledOn} onChange={(e) => setLedOn(e.target.checked)} /> LED nyala
            </label>
            <input type="color" value={ledColor} onChange={(e) => setLedColor(e.target.value)} aria-label="Warna LED" />
          </div>
          <div ref={mountRef} className="viewport3d" />
          <p className="hint">Drag = rotate · wheel = zoom · right-drag = pan</p>
        </section>

        <aside className="side">
          <nav className="steps" aria-label="Langkah">
            {[["1", "Import file"], ["2", "Choose style"], ["3", "Customize"], ["4", "Export files"]].map(([n, label], i) => (
              <button key={n} className={step === i + 1 ? "step on" : "step"} onClick={() => setStep(i + 1)}>
                <b>{n}</b> {label}
              </button>
            ))}
          </nav>

          {step === 1 && (
            <section className="panel">
              <h3>Impor</h3>
              <label>Teks<input value={text} maxLength={30} onChange={(e) => { setText(e.target.value); setDxfPolys(null); }} placeholder="Nama toko…" /></label>
              <label>Font
                <select value={fontName} onChange={(e) => setFontName(e.target.value)}>
                  {Object.keys(FONT_FILES).map((f) => <option key={f} value={f}>{f}</option>)}
                  {[...userFontUrls.current.keys()].map((f) => <option key={f} value={f}>{f} (user)</option>)}
                </select>
              </label>
              <label className="file-btn">Upload font sendiri (.ttf/.otf)
                <input type="file" accept=".ttf,.otf" hidden onChange={(e) => onFontFile(e.target.files?.[0] || null)} />
              </label>
              <label>Tinggi huruf: {letterH} mm
                <input type="range" min={20} max={600} step={5} value={letterH} onChange={(e) => setLetterH(Number(e.target.value))} />
              </label>
              <label className="file-btn">Impor DXF huruf
                <input type="file" accept=".dxf" hidden onChange={(e) => onDxfFile(e.target.files?.[0] || null)} />
              </label>
              {dxfName && <p className="mini">Aktif: {dxfName}</p>}
              <button className="primary" onClick={() => setStep(2)}>Lanjut: Choose style →</button>
            </section>
          )}

          {step === 2 && (
            <section className="panel">
              <h3>Choose style — {styleName}</h3>
              <div className="style-grid">
                {STYLES.map((s) => (
                  <button key={s.id} className={s.id === styleId ? "style-card on" : "style-card"} onClick={() => setStyleId(s.id)}>
                    <span className="style-thumb" />{s.en}
                  </button>
                ))}
              </div>
              <button className="primary" onClick={() => setStep(3)}>Lanjut: Customize →</button>
            </section>
          )}

          {step === 3 && (
            <section className="panel">
              <h3>Customize — {styleName}</h3>
              <label>Kedalaman huruf (D): {depth} mm
                <input type="range" min={10} max={120} step={1} value={depth} onChange={(e) => setDepth(Number(e.target.value))} />
              </label>
              <label>Tebal alas belakang: {backThick} mm
                <input type="range" min={0} max={8} step={0.5} value={backThick} onChange={(e) => setBackThick(Number(e.target.value))} />
              </label>
              <label>Tebal akrilik depan: {acrylicThick} mm
                <input type="range" min={1} max={10} step={0.5} value={acrylicThick} onChange={(e) => setAcrylicThick(Number(e.target.value))} />
              </label>
              <label>Tinggi bibi akrilik: {ledgeH} mm
                <input type="range" min={0} max={12} step={0.5} value={ledgeH} onChange={(e) => setLedgeH(Number(e.target.value))} />
              </label>
              <label>Fitting clearance (DXF): {clearance} mm
                <input type="range" min={0} max={1} step={0.05} value={clearance} onChange={(e) => setClearance(Number(e.target.value))} />
              </label>
              <button className="primary" onClick={() => setStep(4)}>Lanjut: Export files →</button>
            </section>
          )}

          {step === 4 && (
            <section className="panel">
              <h3>Export files — produksi</h3>
              <button className="primary big" onClick={exportGcode}>⬇ G-code dialek LitCAD (.gcode)</button>
              <button className="big" onClick={exportPreviewPng}>⬇ Preview 3D + dimensi (.png)</button>
              <button className="big" onClick={exportFitDxf}>⬇ DXF fit channel letter (.dxf)</button>
              <button className="big" onClick={exportZip}>⬇ Paket ZIP produksi (.zip)</button>
              <p className="mini">ZIP berisi G-code + GcodePara.ini + DXF fit + README. Fokus wall: frame channel + pangkon akrilik/PVC; full face bila style memilihnya.</p>
            </section>
          )}

          <p className="status" role="status">{status}</p>

          <section className="panel chat">
            <h3>Chat setup</h3>
            <div className="chat-log">
              {chatLog.map((l, i) => <div key={i} className="chat-line">{l}</div>)}
            </div>
            <div className="chat-row">
              <input value={chatIn} onChange={(e) => setChatIn(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") sendChat(); }}
                placeholder='cth: preset 15mm style neon kedalaman 40' />
              <button className="primary" onClick={sendChat}>Kirim</button>
            </div>
          </section>
        </aside>
      </main>
    </div>
  );
}
