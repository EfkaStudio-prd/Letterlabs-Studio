import { useMemo, useState } from "react";
import "./index.css";

/* LetterLabs Studio — shell awal (Fase 2 jalan).
   Alur 4 langkah mengikuti Aksorn3D: Import → Choose style →
   Customize → Export. Output terkunci: G-code dialek LitCAD,
   preview PNG + dimensi, DXF fit channel letter. */

type Core = any;
const GC = (): Core => (window as any).LitGcode;
const DXF = (): Core => (window as any).LitDXF;
const GEOM = (): Core => (window as any).LitGeom;

const FONTS = [
  "Kanit", "Prompt", "Sarabun", "Mitr", "Chonburi", "Charmonman",
  "Chakra Petch", "Itim", "Srisakdi", "Pridi", "Bebas Neue", "Anton",
];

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

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function dxfFromRings(rings: number[][][], clearance: number): string {
  const L: string[] = [
    "0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1015",
    "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES",
  ];
  for (const ring of rings) {
    const pts = ring && ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
      ? ring.slice(0, -1) : ring;
    L.push("0", "LWPOLYLINE", "100", "AcDbEntity", "100", "AcDbPolyline", "90", String(pts.length), "70", "1");
    for (const p of pts) L.push("10", String(p[0]), "20", String(p[1]));
  }
  L.push("0", "ENDSEC", "0", "EOF");
  void clearance;
  return L.join("\r\n") + "\r\n";
}

export default function App() {
  const [step, setStep] = useState(2);
  const [text, setText] = useState("Welcome");
  const [font, setFont] = useState("Kanit");
  const [letterH, setLetterH] = useState(200);
  const [spacing, setSpacing] = useState(6);
  const [preset, setPreset] = useState<"frame25" | "fix15">("fix15");
  const [styleId, setStyleId] = useState("front-lit");
  const [depth, setDepth] = useState(50);
  const [backThick, setBackThick] = useState(2);
  const [acrylicThick, setAcrylicThick] = useState(3);
  const [ledgeH, setLedgeH] = useState(4);
  const [clearance, setClearance] = useState(0.1);
  const [explode, setExplode] = useState(0);
  const [panelSide, setPanelSide] = useState<"left" | "right">("right");
  const [showBody, setShowBody] = useState(true);
  const [showBack, setShowBack] = useState(true);
  const [showFace, setShowFace] = useState(true);
  const [dxfPolys, setDxfPolys] = useState<any>(null);
  const [dxfName, setDxfName] = useState("");
  const [status, setStatus] = useState("Siap — impor teks/DXF/SVG, pilih style, lalu export.");

  const approxW = useMemo(() => {
    const n = Math.max(1, text.trim().length);
    return Math.round((n * letterH * 0.62 + (n - 1) * spacing) * 10) / 10;
  }, [text, letterH, spacing]);

  const ringsOf = (polys: any[]): number[][][] => {
    const out: number[][][] = [];
    (polys || []).forEach((p: any) => {
      out.push(p.outer);
      (p.holes || []).forEach((h: any) => out.push(h));
    });
    return out;
  };

  const demoPolys = (): any => GEOM().rectPoly(340, 370, 460, 430);

  const engineParams = () => {
    const gc = GC();
    const P = gc.cloneParams(gc.PRESETS[preset]);
    P.height = depth;
    return P;
  };

  const onDxfFile = async (f: File | null) => {
    if (!f) return;
    try {
      const txt = await f.text();
      const r = DXF().parseDXF(txt);
      if (r.polys && r.polys.length) {
        setDxfPolys(r.polys);
        setDxfName(f.name);
        setStatus(`DXF "${f.name}" terimpor: ${r.polys.length} kontur, ${r.loops} loop. Siap export G-code/dimensi.`);
      } else {
        setStatus(`DXF "${f.name}" tidak membentuk kontur tertutup (${(r.warnings || []).join("; ") || "kosong"}).`);
      }
    } catch (e: any) {
      setStatus("Gagal membaca DXF: " + String(e && e.message ? e.message : e));
    }
  };

  const exportGcode = () => {
    try {
      const gc = GC();
      const polys = dxfPolys || demoPolys();
      const P = engineParams();
      const { gcode, stats } = gc.emitGcode(polys, P);
      download(`letterlabs-${preset}${dxfPolys ? "-dxf" : "-demo"}.gcode`, gcode, "text/plain");
      setStatus(`G-code dialek dibuat (${gc.layerZs(P).length} lapis, filamen ±${Math.round(stats.filamentMm)} mm E). ` +
        (dxfPolys ? "Sumber: DXF kamu." : "Sumber: kontur demo (impor DXF untuk hurufmu)."));
    } catch (e: any) {
      setStatus("Export G-code gagal: " + String(e && e.message ? e.message : e));
    }
  };

  const exportPreviewPng = () => {
    const c = document.createElement("canvas");
    c.width = 1400; c.height = 900;
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff0f6"; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = "#f3c6da"; x.lineWidth = 1;
    for (let gx = 0; gx <= c.width; gx += 70) { x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, c.height); x.stroke(); }
    for (let gy = 0; gy <= c.height; gy += 70) { x.beginPath(); x.moveTo(0, gy); x.lineTo(c.width, gy); x.stroke(); }
    x.font = `800 170px "${font}", sans-serif`;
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
    x.fillText(`H ${letterH} mm   ·   D ${depth} mm   ·   ${preset === "frame25" ? "25 mm / 3 dinding" : "15 mm / 1 dinding"}`, c.width / 2, by + 96);
    x.font = "700 30px Prompt, sans-serif"; x.fillStyle = "#8a4060";
    x.fillText("LetterLabs Studio — dimensional preview", c.width / 2, 52);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = "letterlabs-preview-dimensi.png";
    a.click();
    setStatus("Preview PNG + dimensi diunduh.");
  };

  const exportFitDxf = () => {
    try {
      const polys = dxfPolys || demoPolys();
      const off = (engineParams().bead || 1.2) / 2 + clearance;
      const fitted = GEOM().offsetPolys(polys, off);
      const dxf = dxfFromRings(ringsOf(fitted), clearance);
      download(`letterlabs-face-fit-${preset}.dxf`, dxf, "text/plain");
      setStatus(`DXF fit channel dibuat (offset ${(off).toFixed(2)} mm = bead/2 + clearance ${clearance} mm) — pas untuk muka akrilik/plaswood dari dinding letter.`);
    } catch (e: any) {
      setStatus("Export DXF fit gagal: " + String(e && e.message ? e.message : e));
    }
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
            <div><span className="dot g" />H (Y): {letterH} mm</div>
            <div><span className="dot b" />D (Z): {depth} mm</div>
          </div>
          <div className="preview-toolbar">
            <span>On-site preview</span>
            <label>Explode
              <input type="range" min={0} max={80} value={explode} onChange={(e) => setExplode(Number(e.target.value))} />
              <span>{explode} mm</span>
            </label>
          </div>
          <div className="preview-stage" style={{ transform: `perspective(900px) rotateX(52deg) rotateZ(-18deg) translateZ(${explode}px)` }}>
            <div className="preview-text" style={{ fontFamily: `"${font}", sans-serif` }}>{text || "LetterLabs"}</div>
          </div>
          <div className="part-toggles">
            <label><input type="checkbox" checked={showBody} onChange={(e) => setShowBody(e.target.checked)} /> Body (base + wall + ledge)</label>
            <label><input type="checkbox" checked={showFace} onChange={(e) => setShowFace(e.target.checked)} /> Face (akrilik)</label>
            <label><input type="checkbox" checked={showBack} onChange={(e) => setShowBack(e.target.checked)} /> Back panel</label>
          </div>
          <p className="hint">Drag = rotate · wheel = zoom · right-drag = pan (preview 3D penuh di Fase 2)</p>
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
              <label>Teks<input value={text} maxLength={30} onChange={(e) => setText(e.target.value)} placeholder="Nama toko…" /></label>
              <label>Font
                <select value={font} onChange={(e) => setFont(e.target.value)}>
                  {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </label>
              <label>Tinggi huruf: {letterH} mm
                <input type="range" min={20} max={600} step={5} value={letterH} onChange={(e) => setLetterH(Number(e.target.value))} />
              </label>
              <label>Jarak antar huruf: {spacing} mm
                <input type="range" min={0} max={40} step={1} value={spacing} onChange={(e) => setSpacing(Number(e.target.value))} />
              </label>
              <label className="file-btn">Impor DXF huruf
                <input type="file" accept=".dxf" hidden onChange={(e) => onDxfFile(e.target.files?.[0] || null)} />
              </label>
              {dxfName && <p className="mini">Aktif: {dxfName}</p>}
              <p className="mini">SVG/logo + upload font sendiri menyusul di Fase 2 (parser existing).</p>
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
              <label>Panel side
                <span className="seg">
                  <button className={panelSide === "left" ? "on" : ""} onClick={() => setPanelSide("left")}>Left</button>
                  <button className={panelSide === "right" ? "on" : ""} onClick={() => setPanelSide("right")}>Right</button>
                </span>
              </label>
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
              <h3>Export files — output terkunci</h3>
              <button className="primary big" onClick={exportGcode}>⬇ G-code dialek LitCAD (.gcode)</button>
              <button className="big" onClick={exportPreviewPng}>⬇ Preview 3D + dimensi (.png)</button>
              <button className="big" onClick={exportFitDxf}>⬇ DXF fit channel letter (.dxf)</button>
              <p className="mini">ZIP produksi (STL + DXF + SVG + README), Facade SVG, dan Quotation menyusul di Fase 2 lanjutan — G-code tetap prioritas utama.</p>
            </section>
          )}

          <p className="status" role="status">{status}</p>
        </aside>
      </main>
    </div>
  );
}
