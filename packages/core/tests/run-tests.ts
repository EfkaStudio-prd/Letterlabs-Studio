#!/usr/bin/env node
// @ts-nocheck -- port tahap 1; typing bertahap.
/*
 * run-tests.js — headless tests for LitCAD Studio core (geometry/dxf/gcode).
 * Run:  node tests/run-tests.js
 * Golden references: samples/template-gcode (T.gcode / Advertisingfix.gcode).
 */
"use strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
import G from "../src/geometry.js";
import GC from "../src/gcode.js";
import DXF from "../src/dxf.js";
import opentype from "../vendor/opentype.min.cjs";
import FONTS from "../src/fonts.cjs";

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log("  ok  " + msg); }
  else { fail++; console.log("FAIL  " + msg); }
}
function near(a, b, tol) { return Math.abs(a - b) <= tol; }

console.log("== geometry: offset direction with hole ==");
{
  const polys = [{ outer: [[0, 0], [20, 0], [20, 20], [0, 20]], holes: [[[5, 5], [5, 15], [15, 15], [15, 5]]] }];
  const inward = G.offsetPolys(polys, -1);
  const bb = G.bboxOfPolys(inward);
  ok(near(bb.minX, 1, 0.01) && near(bb.maxX, 19, 0.01), "outer shrinks by 1 (minX=" + bb.minX + ")");
  ok(inward[0].holes.length === 1, "hole preserved");
  const hb = { minX: 1e9, maxX: -1e9 };
  inward[0].holes[0].forEach(p => { hb.minX = Math.min(hb.minX, p[0]); hb.maxX = Math.max(hb.maxX, p[0]); });
  ok(near(hb.minX, 4, 0.01) && near(hb.maxX, 16, 0.01), "hole grows by 1 (minX=" + hb.minX + ")");
}

console.log("== fonts ==");
function fontPolys(font, text, fontSize) {
  const p = font.getPath(text, 0, 0, fontSize);
  let raw = [], ring = null, cur = null;
  const cubic = (p0, p1, p2, p3) => {
    const pts = []; const approx = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
    const steps = Math.max(8, Math.min(72, Math.ceil(approx / (fontSize * 0.02))));
    for (let i = 1; i <= steps; i++) { const t = i / steps, m = 1 - t; pts.push([m*m*m*p0[0]+3*m*m*t*p1[0]+3*m*t*t*p2[0]+t*t*t*p3[0], m*m*m*p0[1]+3*m*m*t*p1[1]+3*m*t*t*p2[1]+t*t*t*p3[1]]); }
    return pts;
  };
  const quad = (p0, p1, p2) => { const pts = []; for (let i = 1; i <= 20; i++) { const t = i / 20, m = 1 - t; pts.push([m*m*p0[0]+2*m*t*p1[0]+t*t*p2[0], m*m*p0[1]+2*m*t*p1[1]+t*t*p2[1]]); } return pts; };
  for (const c of p.commands) {
    if (c.type === "M") { if (ring && ring.length > 2) raw.push(ring); ring = [[c.x, -c.y]]; cur = [c.x, -c.y]; }
    else if (c.type === "L") { ring.push([c.x, -c.y]); cur = [c.x, -c.y]; }
    else if (c.type === "C") { cubic(cur, [c.x1, -c.y1], [c.x2, -c.y2], [c.x, -c.y]).forEach(pt => ring.push(pt)); cur = [c.x, -c.y]; }
    else if (c.type === "Q") { quad(cur, [c.x1, -c.y1], [c.x, -c.y]).forEach(pt => ring.push(pt)); cur = [c.x, -c.y]; }
    else if (c.type === "Z") { if (ring && ring.length > 2) raw.push(ring); ring = null; }
  }
  if (ring && ring.length > 2) raw.push(ring);
  return G.unionPolys(G.pathsToPolys(raw));
}
function b64ToAB(b64) { const bin = Buffer.from(b64, "base64"); return bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength); }
FONTS.forEach((f, i) => {
  const font = opentype.parse(b64ToAB(f.data));
  const polys = fontPolys(font, "Ag", 1000);
  ok(polys.length >= 2, f.name + " 'Ag' -> " + polys.length + " polys");
  ok(polys.some(p => p.holes.length > 0), f.name + " has counter hole(s): " + polys.map(p => p.holes.length).join(","));
});

console.log("== DXF sign.dxf ==");
{
  const p = path.join(__dirname, "../../../samples/template-gcode/sign.dxf");
  const res = DXF.parseDXF(fs.readFileSync(p, "utf8"));
  ok(res.polys.length === 4, "4 spline loops -> " + res.polys.length + " polys");
  const bb = G.bboxOfPolys(res.polys);
  ok(near(bb.maxX - bb.minX, 693.06, 1.5), "width matches header EXTMAX (" + (bb.maxX - bb.minX).toFixed(2) + ")");
  ok(near(bb.maxY - bb.minY, 199.01, 1.5), "height matches header EXTMAX (" + (bb.maxY - bb.minY).toFixed(2) + ")");
}

console.log("== DXF bulge probe ==");
{
  const p = path.join(__dirname, "../../../samples/golden-capture/probes/bulge_probe.dxf");
  const res = DXF.parseDXF(fs.readFileSync(p, "utf8"));
  const bb = G.bboxOfPolys(res.polys);
  ok(res.polys.length === 1 && near(bb.maxX - bb.minX, 100, 0.5) && near(bb.maxY - bb.minY, 60, 0.5),
    "rounded rect bulge arcs inside bbox 100x60 (got " + (bb.maxX - bb.minX).toFixed(1) + "x" + (bb.maxY - bb.minY).toFixed(1) + ")");
}

console.log("== gcode engine: T frame (25mm/3-wall) vs T.gcode ==");
{
  const T = [{ outer: [[365.7373, 274.0309], [434.2626, 274.0309], [434.2626, 463.6718], [487.5332, 463.6718], [487.5332, 525.9689], [312.4667, 525.9689], [312.4667, 463.6718], [365.7373, 463.6718]], holes: [] }];
  const P = GC.cloneParams(GC.PRESETS.frame25);
  ok(GC.layerZs(P).length === 84, "84 layers (like T.gcode)");
  const lips = GC.layerZs(P).filter(z => GC.isLipLayer(z, P));
  ok(JSON.stringify(lips) === JSON.stringify([8.4, 8.7, 9, 22.5, 22.8, 23.1]), "lip layers " + lips.join(","));
  const out = GC.emitGcode(T, P);
  ok(out.gcode.includes("M104 S220 T0"), "header 220C");
  ok(out.gcode.includes("G1 E-85 F1200"), "toolchange retract 85 @F1200");
  ok(out.gcode.includes("G0 X750 Y750 F18000"), "park 750,750 @F18000");
  ok(Math.abs(out.stats.filamentMm - 32497.8) / 32497.8 < 0.02, "filament " + out.stats.filamentMm.toFixed(0) + " vs LitCAD 32498 (within 2%)");
  // E/mm spot check on body segments (track ALL E words incl. retracts/primes)
  const lines = out.gcode.split("\n");
  let x = null, y = null, e = 0, good = 0, bad = 0, dirty = true;
  for (const l of lines) {
    if (/^G92 E0/.test(l)) { e = 0; dirty = true; continue; }
    const m0 = l.match(/^G0 .*X([\d.]+) Y([\d.]+)/);
    if (m0) { x = +m0[1]; y = +m0[2]; dirty = true; continue; }
    const mE = l.match(/^G1 .*E(-?[\d.]+)/);
    const m = l.match(/^G1 .*X([\d.]+) Y([\d.]+) E(-?[\d.]+)/);
    if (m) {
      const nx = +m[1], ny = +m[2], ne = +m[3];
      if (x !== null && !dirty) {
        const d = Math.hypot(nx - x, ny - y), de = ne - e;
        if (d > 5 && de > 0) { (Math.abs(de / d - 0.13428571428571429) < 1e-9 ? good++ : bad++); }
      }
      x = nx; y = ny; e = ne; dirty = false;
    } else if (mE) {
      e = +mE[1]; dirty = true; // retract/prime-only line: next segment catches up
    }
  }
  ok(good > 100 && bad === 0, "E/mm exact on " + good + " long segments (bad=" + bad + ")");
}

console.log("== gcode engine: box fix15 (15mm/1-wall) ==");
{
  const box = G.rectPoly(340, 370, 460, 430);
  const P = GC.cloneParams(GC.PRESETS.fix15);
  ok(GC.layerZs(P).length === 51, "51 layers (like Advertisingfix)");
  const lips = GC.layerZs(P).filter(z => GC.isLipLayer(z, P));
  ok(JSON.stringify(lips) === JSON.stringify([2.4, 12.9]), "lip layers " + lips.join(","));
  const est = GC.estimate(box, P);
  ok(est.layers === 51 && est.filamentMm > 2000, "estimate filament " + est.filamentMm.toFixed(0) + " mm");
  ok(near(est.ePerMm, 0.13428571428571429, 1e-12), "ePerMm formula");
}

console.log("== INI export ==");
{
  const ini = GC.emitINI(GC.cloneParams(GC.PRESETS.frame25), "SIGN.dxf");
  for (const frag of ["[letterShell]", "dbHeightShell=25", "iThichnessCount=3", "dbThichnessOffset=0.9",
    "iSpeedWork=3000", "iSpeedFirstLayer=1260", "iSpeedIdle=18000", "iT0=220", "dbDisColorBack=85",
    "[footStep]", "dbPos[0]=8", "dbPos[1]=22", "[preventCurl]", "dbCurlWidth=3", "[printf3D_base]", "[gluePara]"]) {
    ok(ini.includes(frag), "INI contains " + frag);
  }
}

console.log("== INI round-trip & paramsFromINI (bridge sync) ==");
{
  const P0 = GC.cloneParams(GC.PRESETS.frame25);
  const ini = GC.emitINI(P0, "SIGN.dxf");
  const sections = {}; let cur = null;
  ini.split("\r\n").forEach(l => {
    const m = l.match(/^\[(.+)\]$/);
    if (m) { cur = m[1]; sections[cur] = {}; }
    else if (cur && l.includes("=")) { const i = l.indexOf("="); sections[cur][l.slice(0, i)] = l.slice(i + 1); }
  });
  const P2 = GC.paramsFromINI(sections);
  ok(P2.height === 25 && P2.passes === 3 && P2.travel === 18000 && P2.temp === 220, "round-trip frame25 core values");
  ok(P2.footstep.posLow === 8 && P2.footstep.posHigh === 22 && P2.footstep.extension === 2.4, "round-trip footstep");
  ok(P2.curl.width === 3 && P2.preside.offset === 15 && P2.preside.count === 2, "round-trip preside/curl");
  const sections2 = GC.sectionsFromParams(P2, "SIGN.dxf");
  ok(sections2.letterShell.iThichnessCount === "3" && sections2.printf3D_base.iSpeedWork === "3000", "sectionsFromParams shape");
  const P3 = GC.paramsFromINI({ letterShell: { dbHeightShell: "15", iThichnessCount: "1", dbThicknessOrigin: "1.2" } });
  ok(P3.height === 15 && P3.passes === 1 && P3.travel === 18000, "partial INI keeps defaults elsewhere");
}

console.log("== letter styles ==");
{
  ok(GC.STYLES.length === 18, "18 styles (got " + GC.STYLES.length + ")");
  const box = G.rectPoly(340, 370, 460, 430);
  const feat = (loops, f) => loops.filter(l => l.feature === f);
  // printed-back: floor layers, no cap
  let P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "printed-back");
  let loops = GC.buildLoops(box, P);
  ok(feat(loops, "floor").length > 0 && feat(loops, "cap").length === 0, "printed-back: floor yes, cap no");
  ok(feat(loops, "toplip").length > 0, "printed-back: fit rebate toplip passes");
  // printed-face-fit: cap yes
  P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "printed-face-fit");
  loops = GC.buildLoops(box, P);
  ok(feat(loops, "cap").length > 0, "printed-face-fit: printed cap");
  // ribs
  P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "dual-support");
  ok(GC.ribRects(box, P, P.layerH).length >= 2, "dual-support ribs: " + GC.ribRects(box, P, P.layerH).length);
  loops = GC.buildLoops(box, P);
  ok(feat(loops, "rib").length > GC.layerZs(P).length, "rib loops per layer: " + feat(loops, "rib").length);
  // neon + double led
  P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "neon");
  ok(feat(GC.buildLoops(box, P), "led").length > 0, "neon led loops");
  P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "double-led");
  ok(GC.ledDepths(P).length === 2, "double-led depths " + GC.ledDepths(P).join(","));
  // retro flange
  P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "retro");
  ok(feat(GC.buildLoops(box, P), "flange").length > 0, "retro flange loops");
  // curva bend
  const flat = G.bboxOfPolys(box);
  const bent = G.bboxOfPolys(G.bendPolys(box, 300, 400, 400));
  ok(bent.maxY - bent.minY < flat.maxY - flat.minY, "bend lifts edges (height " + (bent.maxY - bent.minY).toFixed(1) + " < " + (flat.maxY - flat.minY).toFixed(1) + ")");
  // incline shift
  P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "inclinada");
  loops = GC.buildLoops(box, P);
  const wallBottom = loops.find(l => l.feature === "wall" && l.z === P.layerH);
  const wallTop = loops.filter(l => l.feature === "wall").pop();
  ok(Math.min(...wallTop.pts.map(p => p[0])) > Math.min(...wallBottom.pts.map(p => p[0])) + 5, "incline shifts top by ~" + P.style.incline + "mm");
  // wedge z in emitted gcode
  P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "fundo-inclinado");
  const wg = GC.emitGcode(box, P).gcode;
  const zmax = Math.max(...[...wg.matchAll(/Z([\d.]+)/g)].map(m => +m[1]));
  ok(zmax > P.height + 1, "wedge emits Z above height (max " + zmax.toFixed(1) + ")");
  // cutout reduces cap length
  const Pcut = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "parametric-cutout");
  const Pcap = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "printed-face-fit");
  const lenOf = (PP, f) => GC.buildLoops(box, PP).filter(l => l.feature === f)
    .reduce((a, l) => a + l.pts.reduce((s, p, i, arr) => s + (i ? Math.hypot(p[0] - arr[i-1][0], p[1] - arr[i-1][1]) : 0), 0), 0);
  ok(lenOf(Pcut, "cap") < lenOf(Pcap, "cap"), "cutout holes shorten cap path");
  // organic smoothing changes perimeter
  const sm = G.smoothPolys(G.rectPoly(340, 370, 460, 430), 2);
  ok(G.polysPerimeter(sm) !== G.polysPerimeter(box), "organic smoothing alters contour");
  // lightbox circle (height comes from the base preset, not the style)
  P = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "lightbox-multicolor");
  const circ = G.circlePoly(400, 400, 300, 96);
  loops = GC.buildLoops(circ, P);
  ok(P.height === 25 && feat(loops, "cap").length > 0 && feat(loops, "floor").length > 0, "lightbox: preset height kept + cap + floor");
  // preset <-> style compose in either order (owner rule)
  const Pneon25 = GC.applyStyle(GC.cloneParams(GC.PRESETS.frame25), "neon");
  const Pneon15 = GC.applyPreset(Pneon25, "fix15");
  ok(Pneon15.height === 15 && Pneon15.passes === 1 && Pneon15.style.led === "neon",
    "preset15 + neon preserved: h=" + Pneon15.height + " passes=" + Pneon15.passes + " led=" + Pneon15.style.led);
  const Pback = GC.applyPreset(GC.applyStyle(GC.cloneParams(GC.PRESETS.fix15), "dual-support"), "frame25");
  ok(Pback.height === 25 && Pback.passes === 3 && Pback.style.ribs === 2, "preset25 + dual-support preserved");
}

console.log("== slope formula (E1 golden capture) ==");
{
  const P = GC.cloneParams(GC.PRESETS.fix15); P.slope = 2; P.panelH = 3; P.bottomH = 0;
  ok(near(GC.slopeOffset(P, 0.3), 1.95, 0.01), "offset at z0.3 = " + GC.slopeOffset(P, 0.3).toFixed(2) + " (~oblique)");
  ok(near(GC.slopeOffset(P, 12), 0, 0.001) && near(GC.slopeOffset(P, 15), 0, 0.001), "offset zero above H-panelH");
  const Pb = GC.cloneParams(GC.PRESETS.fix15); Pb.slope = 2; Pb.bottomH = 3;
  ok(near(GC.slopeOffset(Pb, 1), 2, 0.001) && near(GC.slopeOffset(Pb, 9), 1, 0.001), "bottom band holds full oblique");
}

console.log("== surround side + hatch + reverse (E2/E3/E6 golden semantics) ==");
{
  const box = G.rectPoly(340, 370, 460, 430);
  const P = GC.cloneParams(GC.PRESETS.fix15);
  P.surround.flat = true; P.surround.sharp = true;
  const cnt = (li, f) => GC.surroundLoops(box, P, Math.round((li + 1) * 0.3 * 1000) / 1000, li)
    .filter(l => l.feature === f).length;
  ok(cnt(0, "surroundFlat") === 2 && cnt(3, "surroundFlat") === 2 && cnt(4, "surroundFlat") === 0,
    "surround flat: 2 loops on layers Z0.3-Z1.2 only");
  ok(cnt(1, "surroundSharp") === 0 && cnt(2, "surroundSharp") === 1 &&
     cnt(10, "surroundSharp") === 1 && cnt(11, "surroundSharp") === 0,
    "surround sharp: 1 loop on layers Z0.9-Z3.3 only");
  const fl = GC.surroundLoops(box, P, 0.3, 0).filter(l => l.feature === "surroundFlat");
  ok(fl.length === 2 && near(Math.min(...fl[0].pts.map(p => p[0])), 340.8, 0.01) &&
     near(Math.min(...fl[1].pts.map(p => p[0])), 341.6, 0.01),
    "surround flat offsets -0.8/-1.6 inward from contour");
  ok(GC.fillHatchLoops(box, P, 0.3, 1260, { angle: 45, distance: 10 }).length > 0,
    "floor hatch (45deg) produces lines");
  const P2 = GC.cloneParams(GC.PRESETS.frame25);
  const offs = PP => GC.passCenters(0.9, PP, 2, 84).filter(c => c.feature === "wall").map(c => c.offset);
  ok(JSON.stringify(offs(P2)) === JSON.stringify([0, -0.9, -1.8]), "normal passes out->in");
  P2.reverse = true;
  ok(JSON.stringify(offs(P2)) === JSON.stringify([-1.8, -0.9, 0]), "reverse passes in->out, same offset set");
}

console.log("== buildLoops wiring: surround/grid/bott (E2/E3/E4 golden) ==");
{
  const box = G.rectPoly(340, 370, 460, 430);
  let P = GC.cloneParams(GC.PRESETS.fix15);
  P.surround.flat = true;
  let loops = GC.buildLoops(box, P).filter(l => l.feature === "surroundFlat");
  ok(loops.length === 8 && Math.max(...loops.map(l => l.z)) === 1.2,
    "flat in buildLoops: 2x4 layers up to Z1.2 (got " + loops.length + ")");
  P = GC.cloneParams(GC.PRESETS.fix15);
  P.surround.sharp = true;
  loops = GC.buildLoops(box, P).filter(l => l.feature === "surroundSharp");
  ok(loops.length === 9 && Math.min(...loops.map(l => l.z)) === 0.9 && Math.max(...loops.map(l => l.z)) === 3.3,
    "sharp in buildLoops: Z0.9-Z3.3 (got " + loops.length + ")");
  P = GC.cloneParams(GC.PRESETS.fix15);
  P.bottomFill.gridUsed = true;
  loops = GC.buildLoops(box, P).filter(l => l.feature === "grid");
  ok(loops.length > 0 && Math.max(...loops.map(l => l.z)) === 1.2, "grid layers stop at Z1.2");
  P = GC.cloneParams(GC.PRESETS.fix15);
  P.bottomFill.bottUsed = true;
  loops = GC.buildLoops(box, P).filter(l => l.feature === "bottfill");
  const bzs = [...new Set(loops.map(l => l.z))].sort((a, b) => a - b);
  ok(loops.length > 0 && bzs[0] === 0.3 && bzs[bzs.length - 1] === 1.2 && bzs.length === 4,
    "bott hatch layers Z0.3-Z1.2 (got " + bzs.join(",") + ")");
}

console.log("== color zones + glue compensation (E7/E13 golden semantics) ==");
{
  const box = G.rectPoly(340, 370, 460, 430);
  const P = GC.cloneParams(GC.PRESETS.fix15);
  P.colorZones = [{ h: 5, glue: 1 }, { h: 5, glue: 2 }, { h: 5, glue: 3 }];
  const txt = GC.emitGcode(box, P).gcode;
  const swIdx = [...txt.matchAll(/;extruder switch/g)].map(m => m.index);
  const zoneTools = swIdx.slice(-2).map(i => {
    const m = txt.slice(i, i + 300).match(/\nT(\d)\n/);
    return m ? m[1] : "?";
  });
  ok(swIdx.length === 3 && zoneTools.join(",") === "1,2",
    "zone switches to T1 then T2 (got switches=" + swIdx.length + " tools=" + zoneTools.join(",") + ")");
  const eSeq = t => t.split("\n").map(l => { const m = l.match(/\bE(-?[\d.]+)/); return m ? parseFloat(m[1]) : null; });
  const Pbase = GC.cloneParams(GC.PRESETS.fix15);
  const Pcomp = GC.cloneParams(GC.PRESETS.fix15);
  Pcomp.glueComp.near = [0.3, 0.3, 0.3];
  const ea = eSeq(GC.emitGcode(box, Pbase).gcode), eb = eSeq(GC.emitGcode(box, Pcomp).gcode);
  let jumps = 0, prev = null, maxDelta = 0;
  for (let i = 0; i < Math.min(ea.length, eb.length); i++) {
    if (ea[i] == null || eb[i] == null) continue;
    const d = Math.round((eb[i] - ea[i]) * 1e6) / 1e6;
    if (prev === null) prev = d;
    else if (d > prev) { jumps++; prev = d; }
    if (d > maxDelta) maxDelta = d;
  }
  ok(jumps === 58, "glue-comp delta jumps = 58 loop starts (got " + jumps + ")");
  ok(maxDelta >= 11.6 - 1e-6, "glue-comp max delta >= 58*0.2 (got " + maxDelta.toFixed(2) + ")");
}

console.log("== INI parity vs golden E13a template ==");
{
  const raw = fs.readFileSync(path.join(__dirname, "../../../samples/golden-capture/out/E13a_base.ini"), "utf8");
  const golden = {}; let cur = null;
  raw.split(/\r?\n/).forEach(l => {
    const m = l.match(/^\[(.+)\]$/);
    if (m) { cur = m[1]; golden[cur] = {}; }
    else if (cur && l.includes("=")) { const i = l.indexOf("="); golden[cur][l.slice(0, i)] = l.slice(i + 1); }
  });
  const P = GC.paramsFromINI(golden);
  const mine = GC.sectionsFromParams(P, "CHEST.dxf");
  let mismatch = "";
  for (const secName of Object.keys(golden)) {
    const gk = Object.keys(golden[secName]), mk = Object.keys(mine[secName] || {});
    if (!mine[secName]) { mismatch = "missing section " + secName; break; }
    if (gk.join(",") !== mk.join(",")) { mismatch = secName + " key order/set differs"; break; }
    for (const k of gk) {
      if (secName === "printf3D_base" && k === "strCurFilePath") continue;
      if (mine[secName][k] !== golden[secName][k]) {
        mismatch = secName + "." + k + ": mine=" + mine[secName][k] + " golden=" + golden[secName][k];
        break;
      }
    }
    if (mismatch) break;
  }
  ok(!mismatch, mismatch ? "INI parity: " + mismatch : "INI sections identical to golden E13a (except strCurFilePath)");
}

console.log("== slope reverse mirror (updateCoor decompile) ==");
{
  const P = GC.cloneParams(GC.PRESETS.fix15);
  P.slope = 2; P.panelH = 3; P.bottomH = 1; P.reverse = true;
  ok(near(GC.slopeOffset(P, 0.3), 0, 0.001) && near(GC.slopeOffset(P, 15), 2, 0.001) &&
     near(GC.slopeOffset(P, 9), 2 * (9 - 3) / 11, 0.001),
    "reverse slope mirrors: 0 at bottom, full at top band");
}

console.log("== curve profile offsets (E10_curve golden, preset1) ==");
{
  const ctrl = [[-672.2592,-342.6611],[-672.2592,-345.1671],[-672.2592,-347.6731],[-672.2592,-350.1792],[-672.2592,-350.1792],[-672.2592,-350.1792],[-671.2421,-352.6904],[-671.2421,-352.6904],[-671.2421,-352.6904],[-671.2421,-352.6904],[-672.2592,-355.1443],[-672.2592,-355.1443],[-672.2592,-355.1443],[-672.2592,-355.1443],[-671.1543,-357.5379],[-671.1543,-357.5379],[-671.1543,-357.5379],[-671.1543,-357.5379],[-672.2592,-360.1115],[-672.2592,-360.1115],[-672.2592,-360.1115],[-672.2592,-360.1115],[-671.1678,-362.5183],[-671.1678,-362.5183],[-671.1678,-362.5183],[-671.1678,-362.5183],[-672.2592,-365.0427],[-672.2592,-365.0427],[-672.2592,-365.0427],[-672.2592,-365.0427],[-672.2592,-372.6611],[-672.2592,-372.6611]];
  const off = GC.curveOffsets(ctrl, 15, 0.3, false);
  const gold = { 7: 0.218, 9: 0.654, 10: 0.873, 11: 1.091, 14: 0.436, 16: 0, 17: 0.220, 21: 1.104, 25: 0, 30: 1.016, 35: 0 };
  let curveOk = off && off.length === 51;
  for (const n of Object.keys(gold)) {
    if (!near(off[n], gold[n], 0.01)) { curveOk = false; console.log("    n=" + n + " pred=" + off[n].toFixed(3) + " gold=" + gold[n]); }
  }
  ok(curveOk, "curveOffsets match golden E10_curve per-layer offsets");
  const P = GC.cloneParams(GC.PRESETS.fix15);
  P.sideType = 2; P.curveProfile = ctrl;
  ok(near(GC.slopeOffset(P, 3.6), 1.091, 0.01) && near(GC.slopeOffset(P, 0.6), 0, 0.01),
    "slopeOffset uses curve profile when sideType=2");
  const prof = DXF.parseDXF(fs.readFileSync(
    path.join(__dirname, "../../../samples/golden-capture/probes/curve_profile_preset1.dxf"), "utf8"));
  ok(prof.splines.length === 1 && prof.splines[0].ctrl.length === 32,
    "DXF parser exposes SPLINE control points (" + (prof.splines[0] ? prof.splines[0].ctrl.length : 0) + ")");
}

console.log("== DXF nesting: CHEST guide rectangle dropped ==");
{
  const chest = DXF.parseDXF(fs.readFileSync(
    path.join(__dirname, "../../../samples/golden-capture/probes/CHEST.dxf"), "utf8"));
  const perim = G.polysPerimeter(chest.polys);
  ok(chest.polys.length >= 4 && near(perim, 1278, 1278 * 0.05),
    "CHEST: letters are outers (polys=" + chest.polys.length + ", perim=" + Math.round(perim) + " vs golden wall 1279)");
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
