/*
 * gcode.js — clean-room LitCAD-dialect toolpath + G-code generator.
 *
 * Behaviour replicated from proven template G-code / INI pairs
 * (samples/template-gcode/) and docs/03-gcode-engine.md:
 *  - E/mm = bead^3 / (2.4010421189752496 * filamentD^3)
 *  - header/footer with 85 mm toolchange retract/prime, park X750 Y750
 *  - layer count: z = layerH, 2*layerH, ... while z < height + layerH
 *    (15 mm -> 51 layers @0.3; 25 mm -> 84 layers)
 *  - preside frame loops, anti-curl loop, wall passes, pangkon (footstep)
 *    lip passes every 0.6 mm, 3 mm retract at layer ends, E+8 prime blob
 * Simplifications vs LitCAD (documented in docs/13-litcad-studio.md):
 *  travel ritual is shortened; preside follows the union outline offset
 *  (LitCAD's exact frame generator is only partially mapped).
 *
 * Works in browser (window.LitGcode) and Node (module.exports).
 */
(function (global) {
  "use strict";

  var G = (typeof module !== "undefined" && module.exports)
    ? require("./geometry.js") : global.LitGeom;
  if (!G) throw new Error("LitGeom (geometry.js) not loaded");

  var E_CONST = 2.4010421189752496;
  var LIP_SPACING = 0.6; // dbGlueOffsetXY in proven INIs

  function defaultParams() {
    return {
      height: 25, layerH: 0.3, bead: 1.2, passes: 3, passOffset: 0.9,
      compensate: 0, slope: 0, panelH: 0, bottomH: 0, reverse: false,
      sideType: 0,
      preside: { on: true, offset: 15, count: 2 },
      curl: { on: true, width: 3 },
      footstep: { on: true, posLow: 8, posHigh: 22, thickness: 0.9, extension: 2.4, feed: 1800 },
      bottomFill: { on: false, bottUsed: false, gridUsed: false, distance: 8, height: 1.2,
        feed: 1260, sideOffset: 0.8, angle: 45, bottDistance: 10, bottAngle: 45,
        height2: 1.5, distance2: 8, feed2: 3000 },
      panelFill: { on: false },
      surround: { flat: false, sharp: false, outside: false, height1: 0.9, height2: 3,
        width: 3, speed: 2400, offsetFlat: 0.8, offsetSharp: 0.4 },
      colorZones: null, colorCompensate: 5,
      glueComp: { near: [0.1, 0.1, 0.1], far: [0.1, 0.1, 0.1], dis: [30, 30, 30] },
      connect: { on: false },
      temp: 220, work: 3000, first: 1260, travel: 18000,
      retract: 85, filamentD: 1.75,
      style: {
        id: "hollow-back", face: "acrylic", facePos: "top", back: "hollow",
        floorH: 1.2, capH: 1.2, topLip: 0, topLipThick: 0.6, frameLip: false,
        ribs: 0, led: "none", ledDepth: 5, retro: false, flange: 2.4, flangeH: 1.2,
        curve: 0, incline: 0, wedge: 0, organic: 0,
        cutout: { on: false, spacing: 12, dia: 6 }, lightbox: false
      }
    };
  }

  /* Letter-style templates (LetraMaker gallery names kept in EN;
     desc in Indonesian).  applyStyle() merges a style definition onto
     the current parameters — user sliders for speeds/temps survive,
     construction features come from the style. */
  var STYLES = [
    { id: "printed-back", name: "Acrylic Face - Printed Back", desc: "Muka akrilik + alas cetak penuh",
      style: { face: "acrylic", facePos: "top", back: "printed", topLip: 3 } },
    { id: "hollow-back", name: "Acrylic Face - Hollow Back", desc: "Muka akrilik, belakang terbuka (preset teruji)",
      style: { face: "acrylic", facePos: "top", back: "hollow", topLip: 1.5 } },
    { id: "dual-support", name: "Acrylic Face - Dual Support", desc: "Dua rib penahan di dalam huruf",
      style: { face: "acrylic", facePos: "top", back: "hollow", ribs: 2 } },
    { id: "frame-fit", name: "Frame-Fit", desc: "Bibir frame luar memeluk tepi muka akrilik",
      style: { face: "acrylic", facePos: "top", back: "hollow", frameLip: true } },
    { id: "single-support", name: "Acrylic Face - Single Support", desc: "Satu rib penahan di tengah huruf",
      style: { face: "acrylic", facePos: "top", back: "hollow", ribs: 1 } },
    { id: "back-fit", name: "Acrylic Face - Back Fit", desc: "Panel akrilik dipasang dari belakang + alas cetak",
      style: { face: "acrylic", facePos: "back", back: "printed", topLip: 0 } },
    { id: "retro", name: "Retroiluminado (Halo Backlit)", desc: "Flange bawah + halo cahaya belakang",
      style: { face: "printed", facePos: "top", back: "hollow", retro: true, led: "single", ledDepth: 2 } },
    { id: "acrylic-fit", name: "Acrylic Face - Fit", desc: "Muka akrilik masuk ke rebatan bibir atas (dalam)",
      style: { face: "acrylic", facePos: "top", back: "hollow", topLip: 4.5 } },
    { id: "printed-face-fit", name: "Printed Face - Fit", desc: "Muka cetak penuh duduk di bibir dalam",
      style: { face: "printed", facePos: "top", back: "hollow", topLip: 2.4 } },
    { id: "double-led", name: "Double LED", desc: "Dua kanal LED di dalam huruf",
      style: { face: "acrylic", facePos: "top", back: "hollow", led: "double" } },
    { id: "curva", name: "Letra Curva", desc: "Huruf melengkung mengikuti busur",
      style: { face: "acrylic", facePos: "top", back: "hollow", curve: 600 } },
    { id: "inclinada", name: "Letra Inclinada", desc: "Huruf miring (geser puncak)",
      style: { face: "acrylic", facePos: "top", back: "hollow", incline: 10 } },
    { id: "parametric-cutout", name: "Parametric Cutout", desc: "Muka cetak dengan pola lubang parametrik",
      style: { face: "printed", facePos: "top", back: "hollow", cutout: { on: true, spacing: 12, dia: 6 } } },
    { id: "neon", name: "Neon LED 2a Geracao", desc: "Kanal neon di bibir dalam atas",
      style: { face: "acrylic", facePos: "top", back: "hollow", led: "neon", ledDepth: 3 } },
    { id: "organic", name: "Organic", desc: "Kontur halus membulat (haluskan sudut huruf)",
      style: { face: "acrylic", facePos: "top", back: "hollow", organic: 2 } },
    { id: "fundo-inclinado", name: "Fundo Inclinado", desc: "Dasar miring (wedge) + alas cetak",
      style: { face: "acrylic", facePos: "top", back: "printed", wedge: 0.12 } },
    { id: "lightbox-multicolor", name: "Lightbox Multicolorido", desc: "Box lampu bundar, muka bundar warna-warni",
      style: { face: "printed", facePos: "top", back: "printed", lightbox: true } },
    { id: "luminoso-avanco", name: "Luminoso de Avanco", desc: "Lightbox bundar dengan ring logo di muka",
      style: { face: "printed", facePos: "top", back: "printed", lightbox: true } }
  ];

  function styleById(id) {
    for (var i = 0; i < STYLES.length; i++) if (STYLES[i].id === id) return STYLES[i];
    return null;
  }

  /* SEMANTICS (owner rule): the base preset (frame25 / fix15 — more may
     come later) owns machine/shell parameters (height, passes, speeds,
     footstep...).  A style only sets construction features (face/back,
     ribs, LED, curve...).  Switching preset re-applies the current
     style on top, so preset and style compose in either order. */
  function applyStyle(P, id) {
    var st = styleById(id);
    var out = cloneParams(P);
    if (!st) return out;
    var base = defaultParams().style;
    out.style = JSON.parse(JSON.stringify(base));
    Object.keys(st.style || {}).forEach(function (k) {
      var v = st.style[k];
      if (v && typeof v === "object" && !Array.isArray(v) && out.style[k] && typeof out.style[k] === "object") {
        Object.keys(v).forEach(function (kk) { out.style[k][kk] = v[kk]; });
      } else {
        out.style[k] = v;
      }
    });
    out.style.id = id;
    return out;
  }

  /* Switch base preset while preserving the currently chosen style. */
  function applyPreset(P, presetId) {
    var base = PRESETS[presetId] ? cloneParams(PRESETS[presetId]) : cloneParams(P);
    var styleId = P && P.style && P.style.id;
    if (styleId && styleById(styleId)) return applyStyle(base, styleId);
    return base;
  }

  var PRESETS = {
    frame25: defaultParams(),
    fix15: (function () {
      var p = defaultParams();
      p.height = 15; p.passes = 1; p.passOffset = 0.8;
      p.footstep = { on: true, posLow: 2, posHigh: 12.5, thickness: 0.3, extension: 1.2, feed: 2400 };
      p.travel = 12000;
      return p;
    })()
  };

  function cloneParams(p) { return JSON.parse(JSON.stringify(p)); }

  function ePerMm(P) {
    return Math.pow(P.bead, 3) / (E_CONST * Math.pow(P.filamentD, 3));
  }

  function layerZs(P) {
    var zs = [];
    for (var i = 1; ; i++) {
      var z = i * P.layerH;
      if (z > P.height + P.layerH + 1e-9) break;
      zs.push(Math.round(z * 1000) / 1000);
    }
    return zs;
  }

  function isLipLayer(z, P) {
    if (!P.footstep || !P.footstep.on) return false;
    var zb = z - P.layerH;
    var poss = [P.footstep.posLow, P.footstep.posHigh];
    for (var i = 0; i < poss.length; i++) {
      var pos = poss[i];
      if (zb >= pos - 1e-9 && zb < pos + P.footstep.thickness - 1e-9) return true;
    }
    return false;
  }

  /* Lip passes from the innermost body pass toward the cavity (-),
     every 0.6 mm, until the lip band edge reaches
     span + bead/2 + extension.  Used for footstep and top face-fit. */
  function lipPasses(base, span, extension, bead, feed, feature) {
    var out = [];
    var limit = span + extension + bead / 2;
    for (var j = 1; ; j++) {
      var rel = span + LIP_SPACING * j;
      if (rel > limit + 1e-9) break;
      out.push({ offset: base - rel, feed: feed, feature: feature });
    }
    return out;
  }

  function isTopLipLayer(layerIndex, layerCount, P) {
    var st = P.style;
    if (!st || !st.topLip || st.topLip <= 0 || !layerCount) return false;
    var n = Math.max(1, Math.round(st.topLipThick / P.layerH));
    return layerIndex >= layerCount - n;
  }

  /* Oblique (dbWidthSide) outward offset at height z — golden-capture
     E1 (2026-12-09): LitCAD expands the contour by the full oblique
     width at the bottom, tapering linearly to zero at
     z = height - panelH (dbHeightTop), held constant below bottomH
     (dbHeightLow).  Measured on CHEST: oblique=2 -> width +4.00mm at
     z=0.6 shrinking to +0.16mm at z=15.3; with panelH=3 the top band
     is exactly the unexpanded contour. */
  function binom(nn, kk) {
    var r = 1;
    for (var i = 0; i < kk; i++) r = r * (nn - i) / (i + 1);
    return r;
  }

  /* Curve side profile offsets per layer (golden E10_curve;
     get_data_bezier_line + bezier_curve in OutKF.cs).  profile =
     control points [[x,y],...] as returned by GetVectorDXF.
     Segments split at duplicate joints; samples allocated per
     segment by scaled Y span; Bernstein evaluation per segment.
     Normal: offset[n] = X[M-1-n] - X[M-1]; reverse: X[n] - X[0]. */
  function curveOffsets(profile, height, layerH, reverse) {
    if (!profile || profile.length < 2 || height < 0.01 || layerH < 0.01) return null;
    var M = Math.floor(height / layerH) + 1;
    var spanY = Math.abs(profile[0][1] - profile[profile.length - 1][1]);
    if (spanY < 1e-9) return null;
    var scale = height / spanY;
    // deleteSamePoint: drop consecutive duplicates (vs running anchor)
    var wd = [profile[0]];
    var ax = profile[0][0], ay = profile[0][1];
    for (var di = 1; di < profile.length; di++) {
      if (Math.hypot(profile[di][0] - ax, profile[di][1] - ay) < 0.001) continue;
      wd.push(profile[di]); ax = profile[di][0]; ay = profile[di][1];
    }
    if (wd.length < 2) return null;
    // nDYIndex: multiplicity of each deduped point in the original list
    var cnt = wd.map(function (p) {
      var c = 0;
      profile.forEach(function (q) { if (q[0] === p[0] && q[1] === p[1]) c++; });
      return c;
    });
    var nP = wd.length;
    var segs = [[wd[0], wd[1]]];
    for (var k = 1; k < nP - 1; k++) {
      var seg = [wd[k]];
      for (var l = k + 1; l < nP - 1; l++) {
        seg.push(wd[l]);
        if (cnt[l] === 4 || cnt[l] === 3 || cnt[l] === 2 ||
            Math.abs(wd[0][0] - wd[l][0]) < 0.0001) {
          segs.push(seg);
          k = l - 1;
          break;
        }
      }
    }
    segs.push([wd[nP - 2], wd[nP - 1]]);
    var samples = [];
    var used = 0;
    segs.forEach(function (sg, idx) {
      var num7;
      if (idx === segs.length - 1) {
        num7 = M - used;
      } else {
        var dY = Math.abs(sg[0][1] - sg[sg.length - 1][1]) * scale;
        num7 = Math.floor(dY / layerH) + 1;
        used += num7;
      }
      if (num7 <= 0) return;
      if (sg.length < 3) {
        var dx = (sg[1][0] - sg[0][0]) / num7;
        var dy = (sg[1][1] - sg[0][1]) / num7;
        for (var l2 = 0; l2 < num7; l2++) {
          samples.push([sg[0][0] + dx * l2, sg[0][1] + dy * l2]);
        }
      } else {
        var nn = sg.length - 1;
        for (var l3 = 0; l3 < num7; l3++) {
          var t = Math.min(1, l3 / num7);
          var bx = 0, by = 0;
          for (var i2 = 0; i2 <= nn; i2++) {
            var b = binom(nn, i2) * Math.pow(t, i2) * Math.pow(1 - t, nn - i2);
            bx += sg[i2][0] * b;
            by += sg[i2][1] * b;
          }
          samples.push([bx, by]);
        }
      }
    });
    if (!samples.length) return null;
    var out = new Array(samples.length);
    if (!reverse) {
      var xLast = samples[samples.length - 1][0];
      for (var i3 = 0; i3 < samples.length; i3++) {
        out[i3] = samples[samples.length - 1 - i3][0] - xLast;
      }
    } else {
      var xFirst = samples[0][0];
      for (var i4 = 0; i4 < samples.length; i4++) out[i4] = samples[i4][0] - xFirst;
    }
    return out;
  }

  function slopeOffset(P, z) {
    if (P.sideType === 2 && P.curveProfile && P.curveProfile.length >= 2) {
      var key = [P.height, P.layerH, P.reverse ? 1 : 0, P.curveProfile.length,
        P.curveProfile[0], P.curveProfile[P.curveProfile.length - 1]].join("|");
      if (!P._curveCache || P._curveCacheKey !== key) {
        P._curveCache = curveOffsets(P.curveProfile, P.height, P.layerH, !!P.reverse);
        P._curveCacheKey = key;
      }
      var arr = P._curveCache;
      if (arr && arr.length) {
        var idx = Math.round(z / P.layerH) - 1;
        if (idx < 0) idx = 0;
        if (idx > arr.length - 1) idx = arr.length - 1;
        return arr[idx];
      }
    }
    var s = P.slope || 0;
    if (!s) return 0;
    var H = P.height || 0;
    var top = Math.max(0, P.panelH || 0);
    var bot = Math.max(0, Math.min(P.bottomH || 0, H));
    var taperH = Math.max(0.0001, H - top - bot);
    var t;
    if (P.reverse && P.sideType !== 2) {
      // updateCoor reverse branch swaps dbHeightTop/dbHeightLow: the
      // profile mirrors vertically (zero at bottom, full in top band).
      t = (z - top) / taperH;
    } else {
      t = (H - top - z) / taperH;
    }
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    return s * t;
  }

  /* Wall-pass centreline offsets (mm from contour; +outward, -inward).
     Reverse print (bPrintDir, golden E6): same offset set, printed
     innermost-first — LitCAD flips print order, not the geometry. */
  function passCenters(z, P, layerIndex, layerCount) {
    var base = (P.compensate || 0) + slopeOffset(P, z);
    var feed = layerIndex === 0 ? P.first : P.work;
    var out = [];
    var span = (P.passes - 1) * P.passOffset;
    var k;
    for (k = 0; k < P.passes; k++) {
      out.push({ offset: base - k * P.passOffset, feed: feed, feature: "wall" });
    }
    if (P.reverse) out.reverse();
    if (isLipLayer(z, P)) {
      out = out.concat(lipPasses(base, span, P.footstep.extension, P.bead, P.footstep.feed, "lip"));
    }
    if (isTopLipLayer(layerIndex, layerCount, P)) {
      out = out.concat(lipPasses(base, span, P.style.topLip, P.bead, feed, "toplip"));
    }
    if (P.style && P.style.frameLip && !P.reverse && layerCount &&
        layerIndex >= layerCount - Math.max(1, Math.round(0.6 / P.layerH))) {
      out.push({ offset: base + P.bead * 0.6, feed: feed, feature: "framelip" });
      out.push({ offset: base + P.bead * 1.2, feed: feed, feature: "framelip" });
    }
    return out;
  }

  function ringsOf(polys) {
    var rings = [];
    polys.forEach(function (poly) {
      rings.push(poly.outer);
      poly.holes.forEach(function (h) { rings.push(h); });
    });
    return rings;
  }

  function cavityPolys(polys, P, z) {
    var span = (P.passes - 1) * P.passOffset;
    var inset = span + P.bead / 2;
    return G.offsetPolys(polys, -inset + (P.compensate || 0) + slopeOffset(P, z));
  }

  /* Cutout hole centres on a grid over the placed bbox. */
  function cutoutHoles(polys, P) {
    var st = P.style;
    if (!st || !st.cutout || !st.cutout.on) return [];
    var bb = G.bboxOfPolys(polys);
    if (!isFinite(bb.minX)) return [];
    var holes = [];
    var sp = Math.max(2, st.cutout.spacing);
    for (var x = bb.minX + sp / 2; x < bb.maxX; x += sp) {
      for (var y = bb.minY + sp / 2; y < bb.maxY; y += sp) {
        holes.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, r: st.cutout.dia / 2 });
      }
    }
    return holes;
  }

  /* Scanline spans of a vertical line x=const through cavity rings. */
  function scanlineYs(cavity, x) {
    var ys = [];
    cavity.forEach(function (poly) {
      [poly.outer].concat(poly.holes).forEach(function (ring) {
        for (var i = 0; i < ring.length; i++) {
          var p = ring[i], q = ring[(i + 1) % ring.length];
          if ((p[0] <= x && q[0] > x) || (q[0] <= x && p[0] > x)) {
            var t = (x - p[0]) / (q[0] - p[0]);
            ys.push(p[1] + (q[1] - p[1]) * t);
          }
        }
      });
    });
    ys.sort(function (a, b) { return a - b; });
    var spans = [];
    for (var s = 0; s + 1 < ys.length; s += 2) spans.push([ys[s], ys[s + 1]]);
    return spans;
  }

  /* Internal support rib rectangles [[x0,y0,x1,y1],...] at height z. */
  function ribRects(polys, P, z) {
    var st = P.style;
    if (!st || !st.ribs) return [];
    var cavity = cavityPolys(polys, P, z);
    var bb = G.bboxOfPolys(cavity);
    if (!isFinite(bb.minX)) return [];
    var fracs = st.ribs === 1 ? [0.5] : [1 / 3, 2 / 3];
    var rects = [];
    fracs.forEach(function (f) {
      var x = bb.minX + (bb.maxX - bb.minX) * f;
      scanlineYs(cavity, x).forEach(function (sp) {
        var y1 = sp[0] + P.bead / 2, y2 = sp[1] - P.bead / 2;
        if (y2 - y1 > P.bead) rects.push([x - P.bead / 2, y1, x + P.bead / 2, y2]);
      });
    });
    return rects;
  }

  function ledDepths(P) {
    var st = P.style;
    if (!st || !st.led || st.led === "none") return [];
    if (st.led === "double") return [4, 9];
    if (st.led === "neon") return [3];
    return [st.ledDepth || 5];
  }

  function fillGridLoops(polys, P, z, feed, opts) {
    opts = opts || {};
    var distance = opts.distance || P.bottomFill.distance;
    var feature = opts.feature || "fill";
    var holes = opts.holes || [];
    var cavity = cavityPolys(polys, P, z);
    var loops = [];
    [0, 1].forEach(function (axis) {
      var bb = G.bboxOfPolys(cavity);
      if (!isFinite(bb.minX)) return;
      var lo = axis === 0 ? bb.minY : bb.minX;
      var hi = axis === 0 ? bb.maxY : bb.maxX;
      var spans = [];
      for (var c = Math.ceil(lo / distance) * distance; c <= hi + 1e-9; c += distance) {
        // intersect scanline with cavity rings (even-odd) -> x/y intervals
        var xs = [];
        cavity.forEach(function (poly) {
          [poly.outer].concat(poly.holes).forEach(function (ring) {
            for (var i = 0; i < ring.length; i++) {
              var p = ring[i], q = ring[(i + 1) % ring.length];
              var pc = axis === 0 ? p[1] : p[0], qc = axis === 0 ? q[1] : q[0];
              if ((pc <= c && qc > c) || (qc <= c && pc > c)) {
                var t = (c - pc) / (qc - pc);
                xs.push(axis === 0 ? p[0] + (q[0] - p[0]) * t : p[1] + (q[1] - p[1]) * t);
              }
            }
          });
        });
        xs.sort(function (a, b) { return a - b; });
        var intervals = [];
        for (var s = 0; s + 1 < xs.length; s += 2) intervals.push([xs[s], xs[s + 1]]);
        // subtract cutout circles intersecting this scanline
        holes.forEach(function (h) {
          var cc = axis === 0 ? h.y : h.x, along = axis === 0 ? h.x : h.y;
          var dd = Math.abs(c - cc);
          if (dd >= h.r) return;
          var dx = Math.sqrt(h.r * h.r - dd * dd);
          var cut = [along - dx, along + dx];
          var next = [];
          intervals.forEach(function (iv) {
            if (cut[1] <= iv[0] || cut[0] >= iv[1]) { next.push(iv); return; }
            if (cut[0] > iv[0]) next.push([iv[0], cut[0]]);
            if (cut[1] < iv[1]) next.push([cut[1], iv[1]]);
          });
          intervals = next;
        });
        intervals.forEach(function (iv) {
          if (iv[1] - iv[0] <= 0.01) return;
          var pt1 = axis === 0 ? [iv[0], c] : [c, iv[0]];
          var pt2 = axis === 0 ? [iv[1], c] : [c, iv[1]];
          spans.push([pt1, pt2]);
        });
      }
      spans.forEach(function (sp) { loops.push({ feature: feature, z: z, feed: feed, pts: sp }); });
    });
    return loops;
  }

  /* Single-direction hatch at angleDeg (LitCAD floor fill: TC1/TC2
     alternate direction per layer; spacing from Serial.ini TCBJDisDB). */
  function fillHatchLoops(polys, P, z, feed, opts) {
    opts = opts || {};
    var distance = opts.distance || 10;
    var feature = opts.feature || "bottfill";
    var ang = (opts.angle || 45) * Math.PI / 180;
    var cavity = cavityPolys(polys, P, z);
    var bb = G.bboxOfPolys(cavity);
    if (!isFinite(bb.minX)) return [];
    var cx = (bb.minX + bb.maxX) / 2, cy = (bb.minY + bb.maxY) / 2;
    var cos = Math.cos(-ang), sin = Math.sin(-ang);
    function rot(p) {
      var dx = p[0] - cx, dy = p[1] - cy;
      return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    }
    var cosB = Math.cos(ang), sinB = Math.sin(ang);
    function unrot(p) {
      var dx = p[0] - cx, dy = p[1] - cy;
      return [cx + dx * cosB - dy * sinB, cy + dx * sinB + dy * cosB];
    }
    var rotCavity = cavity.map(function (poly) {
      var o = { outer: poly.outer.map(rot), holes: poly.holes.map(function (h) { return h.map(rot); }) };
      return o;
    });
    var rbb = G.bboxOfPolys(rotCavity);
    var loops = [];
    for (var c = Math.ceil(rbb.minY / distance) * distance; c <= rbb.maxY + 1e-9; c += distance) {
      var xs = [];
      rotCavity.forEach(function (poly) {
        [poly.outer].concat(poly.holes).forEach(function (ring) {
          for (var i = 0; i < ring.length; i++) {
            var p = ring[i], q = ring[(i + 1) % ring.length];
            if ((p[1] <= c && q[1] > c) || (q[1] <= c && p[1] > c)) {
              var t = (c - p[1]) / (q[1] - p[1]);
              xs.push(p[0] + (q[0] - p[0]) * t);
            }
          }
        });
      });
      xs.sort(function (a, b) { return a - b; });
      for (var s = 0; s + 1 < xs.length; s += 2) {
        if (xs[s + 1] - xs[s] <= 0.01) continue;
        loops.push({
          feature: feature, z: z, feed: feed,
          pts: [unrot([xs[s], c]), unrot([xs[s + 1], c])], layerEnd: false
        });
      }
    }
    return loops;
  }

  /* Surround side band loops (golden E2 flat / E3 sharp; decompile
     surroundSideProcess_flat/_sharp in OutKF.cs).  Offsets are from
     the contour base (compensate+slope), inward unless outside. */
  function surroundLoops(polys, P, z, li) {
    var S = P.surround;
    if (!S) return [];
    var out = [];
    var base = (P.compensate || 0) + slopeOffset(P, z);
    var h = P.layerH;
    var sgn = S.outside ? 1 : -1;
    if (S.flat && S.height1 >= h && li * h <= S.height1 + 1e-9) {
      var cnt = Math.floor((S.width - P.bead) / S.offsetFlat);
      var feedF = li === 0 ? P.first : S.speed;
      for (var i = 1; i <= cnt; i++) {
        ringsOf(G.offsetPolys(polys, base + sgn * i * S.offsetFlat)).forEach(function (ring) {
          out.push({ feature: "surroundFlat", z: z, feed: feedF, pts: ring, layerEnd: false });
        });
      }
    }
    if (S.sharp && S.width >= h && li >= 2) {
      var num = S.height2 / h + 1;
      if (li * h < num * h - 1e-9) {
        var step = S.width / num;
        var extra = sgn * (step * Math.max(0, li - 1) + S.offsetSharp);
        ringsOf(G.offsetPolys(polys, base + extra)).forEach(function (ring) {
          out.push({ feature: "surroundSharp", z: z, feed: S.speed, pts: ring, layerEnd: false });
        });
      }
    }
    return out;
  }

  /* Build ordered loops: {feature, z, feed, pts} pts[0] ~ start point. */
  function buildLoops(polys, P) {
    var loops = [];
    var zs = layerZs(P);
    var span = (P.passes - 1) * P.passOffset;

    if (P.preside && P.preside.on && P.preside.count > 0) {
      for (var i = 0; i < P.preside.count; i++) {
        var off = (P.preside.offset - span) - i * P.bead + (P.compensate || 0);
        var frame = G.offsetPolys(polys, off);
        G.outerRings(frame).forEach(function (ring) {
          loops.push({ feature: "preside", z: P.layerH, feed: P.first, pts: ring, layerEnd: false });
        });
      }
    }
    if (P.curl && P.curl.on) {
      var curlPolys = G.offsetPolys(polys, P.curl.width + (P.compensate || 0));
      ringsOf(curlPolys).forEach(function (ring) {
        loops.push({ feature: "curl", z: P.layerH, feed: P.first, pts: ring, layerEnd: false });
      });
    }

    var st = P.style || defaultParams().style;
    var layerCount = zs.length;
    var floorLayers = st.back === "printed" ? Math.max(1, Math.round(st.floorH / P.layerH)) : 0;
    var capLayers = st.face === "printed" ? Math.max(1, Math.round(st.capH / P.layerH)) : 0;
    var flangeLayers = st.retro ? Math.max(1, Math.round(st.flangeH / P.layerH)) : 0;
    var holes = cutoutHoles(polys, P);
    zs.forEach(function (z, li) {
      var layerLoops = [];
      var wfeed = li === 0 ? P.first : P.work;
      var base = (P.compensate || 0) + slopeOffset(P, z);
      if (li < floorLayers) {
        layerLoops = layerLoops.concat(fillGridLoops(polys, P, z, wfeed, { distance: P.bead * 0.9, feature: "floor" }));
      }
      var bf = P.bottomFill || {};
      var bfeed = li === 0 ? P.first : (bf.feed || P.first);
      if (bf.gridUsed && z <= bf.height + 1e-9) {
        layerLoops = layerLoops.concat(fillGridLoops(polys, P, z, bfeed,
          { distance: bf.distance2 || 8, feature: "grid" }));
      }
      if ((bf.bottUsed || (bf.on && !bf.gridUsed)) && z <= bf.height + 1e-9) {
        var bang = (bf.bottAngle != null ? bf.bottAngle : 45) + (li % 2 ? 90 : 0);
        layerLoops = layerLoops.concat(fillHatchLoops(polys, P, z, bfeed,
          { angle: bang, distance: bf.bottDistance || 10, feature: "bottfill" }));
      }
      passCenters(z, P, li, layerCount).forEach(function (pc) {
        var offPolys = G.offsetPolys(polys, pc.offset);
        ringsOf(offPolys).forEach(function (ring) {
          layerLoops.push({ feature: pc.feature, z: z, feed: pc.feed, pts: ring, layerEnd: false });
        });
      });
      layerLoops = layerLoops.concat(surroundLoops(polys, P, z, li));
      if (st.retro && li < flangeLayers) {
        [0.5, 1.5].forEach(function (k) {
          var off = base + P.bead * k;
          ringsOf(G.offsetPolys(polys, off)).forEach(function (ring) {
            layerLoops.push({ feature: "flange", z: z, feed: wfeed, pts: ring, layerEnd: false });
          });
        });
      }
      ribRects(polys, P, z).forEach(function (rc) {
        var ring = [[rc[0], rc[1]], [rc[2], rc[1]], [rc[2], rc[3]], [rc[0], rc[3]]];
        layerLoops.push({ feature: "rib", z: z, feed: wfeed, pts: ring, layerEnd: false });
      });
      ledDepths(P).forEach(function (depth) {
        var innerEdge = base - (span + P.bead / 2);
        ringsOf(G.offsetPolys(polys, innerEdge - depth)).forEach(function (ring) {
          layerLoops.push({ feature: "led", z: z, feed: wfeed, pts: ring, layerEnd: false });
        });
      });
      if (capLayers > 0 && li >= layerCount - capLayers) {
        layerLoops = layerLoops.concat(fillGridLoops(polys, P, z, wfeed,
          { distance: P.bead * 0.9, feature: "cap", holes: holes }));
      }
      if (st.incline) {
        var sx = st.incline * (P.height ? z / P.height : 0);
        layerLoops.forEach(function (lp) {
          lp.pts = lp.pts.map(function (p) { return [p[0] + sx, p[1]]; });
        });
      }
      if (layerLoops.length) layerLoops[layerLoops.length - 1].layerEnd = true;
      loops = loops.concat(layerLoops);
    });
    return loops;
  }

  function fmtCoord(n) { return String(Math.round(n * 10000) / 10000); }
  function fmtE(n) { return String(Number(n.toPrecision(15))); }
  function fmtFeed(n) { return String(Math.round(n)); }

  /* Colour zones (golden E7): cumulative heights + glue numbers.
     Reverse print swaps the zone arrays (sortPrint3D in OutKF.cs). */
  function effectiveZones(P) {
    var zs = (P.colorZones || []).filter(function (z) { return z && z.h > 0; });
    if (!zs.length) return null;
    var list = zs.map(function (z) { return { h: z.h, glue: z.glue || 3 }; });
    if (P.reverse) list.reverse();
    var cum = 0;
    list.forEach(function (z) { cum += z.h; z.cum = cum; });
    return list;
  }

  function zoneIdxForZ(zones, z) {
    for (var i = 0; i < zones.length; i++) if (z <= zones[i].cum + 1e-9) return i;
    return zones.length - 1;
  }

  function emitGcode(polys, P) {
    var loops = buildLoops(polys, P);
    var epm = ePerMm(P);
    var lines = [];
    var curE = 0, curZ = 0;
    var stats = { layers: layerZs(P).length, filamentMm: 0, estSeconds: 0, loops: loops.length };
    // wedge (fundo inclinado): per-point Z shift, lifted so min Z = layer z
    var wedge = (P.style && P.style.wedge) || 0;
    var BEDC = 400, wLift = 0;
    if (wedge) {
      var bbW = G.bboxOfPolys(polys);
      if (isFinite(bbW.minX)) {
        var sMin = Math.min(wedge * (bbW.minX - BEDC), wedge * (bbW.maxX - BEDC));
        wLift = -Math.min(0, sMin);
      }
    }
    function zOut(x, z) { return wedge ? z + wedge * (x - BEDC) + wLift : z; }
    function L(s) { lines.push(s); }

    L(";This G_Code provided by DongGuan ZhenCai Lmt");
    L(";G code start");
    L("M104 S" + P.temp + " T0");
    L("M109 S" + P.temp + " T0");
    L("M104 S" + P.temp + " T1");
    L("M109 S" + P.temp + " T1");
    L("G21"); L("G90"); L("G82");
    L("G28");
    L("G1 Z15 F3000");
    L("G92 E0");
    L("T0");
    L("G1 E-" + P.retract + " F1200");
    L("G92 E0");
    L("T1");
    L("G1 E" + P.retract + " F1500");
    L("G92 E0");
    L("T1");
    L("G1 E-" + P.retract + " F1200");
    L("G92 E0");
    L("T0");
    L("G1 E" + P.retract + " F1500");
    L("G92 E0");
    L("T0");
    L("M117 Printing...");
    L("M106 S255");
    L(";extruder switch");
    L("G92 E0");
    L("G91");
    L("G0 X5 Y5 F" + fmtFeed(P.travel));
    L("G0 F" + fmtFeed(P.travel) + " Z0");
    L("G90");
    L("G1 F1200 E-" + (P.retract / 2));
    L("M104 S" + P.temp + " T0");
    L("T2");
    L("G92 E0");
    L("G90");
    if (P.preside && P.preside.on) L(";calculatePreSide start");

    var firstLoop = true;
    var lastStart = null;
    var zones = effectiveZones(P);
    var curGlue = 3, curZoneIdx = 0;
    var presideOn = !!(P.preside && P.preside.on && P.preside.count > 0);
    var firstMainSeen = false;
    var prevStart = null;
    loops.forEach(function (loop) {
      var ring = G.cleanRing(loop.pts);
      if (ring.length < 2) return;
      var x0 = ring[0][0], y0 = ring[0][1];
      if (zones) {
        var zi = zoneIdxForZ(zones, loop.z);
        if (zi > curZoneIdx) {
          var wantGlue = zones[zi].glue;
          if (wantGlue !== curGlue) {
            L(";extruder switch");
            L("G92 E0");
            L("G91");
            L("G1 F1200 E-" + fmtE(P.retract));
            L("M104 S" + P.temp + " T0");
            L("T" + (wantGlue - 1));
            L("G92 E0");
            L("G90");
            curE = P.retract;
            L("G1 F" + fmtFeed(P.work) + " E" + fmtE(curE));
            curE += (P.colorCompensate != null ? P.colorCompensate : 5);
            L("G1 F" + fmtFeed(P.work) + " E" + fmtE(curE));
            curGlue = wantGlue;
          }
          curZoneIdx = zi;
        }
      }
      if (loop.feature !== "preside" && P.glueComp) {
        var gc = P.glueComp;
        var ti = Math.min(2, Math.max(0, curGlue - 1));
        var td = prevStart ? Math.hypot(x0 - prevStart[0], y0 - prevStart[1]) : 0;
        var doPrime = false;
        if (!firstMainSeen) { firstMainSeen = true; doPrime = presideOn; }
        else doPrime = true;
        if (doPrime) {
          var extraE = (gc.near[ti] || 0) +
            (gc.far[ti] || 0) * Math.floor(td / (gc.dis[ti] || 30));
          curE += extraE; stats.filamentMm += extraE;
        }
      }
      prevStart = [x0, y0];
      L(";start printf");
      if (firstLoop) {
        L("G0 F" + fmtFeed(P.travel / 2) + " X" + fmtCoord(x0 - 3) + " Y" + fmtCoord(y0 - 3));
        L("G0 F" + fmtFeed(P.travel) + " Z" + fmtCoord(zOut(x0 - 3, loop.z + 0.1)));
        L("G0 F" + fmtFeed(P.travel) + " X" + fmtCoord(x0 - 3) + " Y" + fmtCoord(y0 - 3));
        L("G0 F" + fmtFeed(P.travel) + " X" + fmtCoord(x0 - 3) + " Y" + fmtCoord(y0 - 3) + " Z" + fmtCoord(zOut(x0 - 3, loop.z + 0.6)));
        curE += 8; stats.filamentMm += 8;
        L("G1 F" + fmtFeed(loop.feed) + " E" + fmtE(curE));
        L("G1 F" + fmtFeed(loop.feed) + " Z" + fmtCoord(zOut(x0, loop.z)));
        curZ = zOut(x0, loop.z);
        L("G1 F" + fmtFeed(loop.feed) + " X" + fmtCoord(x0) + " Y" + fmtCoord(y0));
        firstLoop = false;
      } else {
        L("G0 F" + fmtFeed(P.travel) + " Z" + fmtCoord(Math.max(curZ, zOut(x0, loop.z)) + 0.1));
        L("G0 F" + fmtFeed(P.travel) + " X" + fmtCoord(x0) + " Y" + fmtCoord(y0));
        L("G0 F" + fmtFeed(P.travel) + " Z" + fmtCoord(zOut(x0, loop.z)));
        curZ = zOut(x0, loop.z);
      }
      var prev = [x0, y0];
      var seq = ring.slice(1).concat([ring[0]]);
      seq.forEach(function (pt, idx) {
        var d = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
        if (d < 1e-9) return;
        curE += d * epm;
        stats.filamentMm += d * epm;
        stats.estSeconds += d / loop.feed * 60;
        var fb = idx === 0 ? " F" + fmtFeed(loop.feed) : "";
        var zw = wedge ? " Z" + fmtCoord(zOut(pt[0], loop.z)) : "";
        L("G1" + fb + zw + " X" + fmtCoord(pt[0]) + " Y" + fmtCoord(pt[1]) + " E" + fmtE(curE));
        prev = pt;
      });
      lastStart = [x0, y0];
      if (loop.layerEnd) {
        curE -= 3; stats.filamentMm -= 3;
        L("G1 F3600 E" + fmtE(curE));
      }
    });

    var zs = layerZs(P);
    var lastZ = zs.length ? zs[zs.length - 1] : P.layerH;
    if (lastStart) {
      L("G0 F" + fmtFeed(P.travel) + " Z" + fmtCoord(lastZ + 0.3));
      L("G0 F" + fmtFeed(P.travel) + " Z" + fmtCoord(lastZ + 0.3));
      L("G0 F" + fmtFeed(P.travel) + " X" + fmtCoord(lastStart[0]) + " Y" + fmtCoord(lastStart[1]));
      L("G0 F" + fmtFeed(P.travel) + " X" + fmtCoord(lastStart[0]) + " Y" + fmtCoord(lastStart[1]) + " Z" + fmtCoord(lastZ + 0.3));
    }
    L(";G code end");
    L("G91");
    L("G0 X5 Y5 F" + fmtFeed(P.travel));
    L("G0 F" + fmtFeed(P.travel) + " Z0");
    L("G90");
    L("G0 X750 Y750 F" + fmtFeed(P.travel));
    L("G92 E0");
    L("G91");
    L("G1 F1200 E-" + P.retract);
    L("M84");
    L("G90");
    L("M107");
    L("M104 S30 T0");
    L("M104 S30 T1");
    L("M106 S0");
    L(";End of Gcode");
    return { gcode: lines.join("\n") + "\n", stats: stats, loops: loops };
  }

  /* Fast perimeter-based estimate for live UI stats (no segment emission). */
  function estimate(polys, P) {
    var zs = layerZs(P);
    var epm = ePerMm(P);
    var perCache = {};
    function perAt(off) {
      var key = Math.round(off * 20) / 20; // quantize 0.05 mm
      if (perCache[key] === undefined) {
        perCache[key] = G.polysPerimeter(G.offsetPolys(polys, key));
      }
      return perCache[key];
    }
    var totalLen = 0, seconds = 0;
    function add(len, feed) { totalLen += len; seconds += len / feed * 60; }
    var span = (P.passes - 1) * P.passOffset;
    if (P.preside && P.preside.on) {
      for (var i = 0; i < P.preside.count; i++) {
        var off = (P.preside.offset - span) - i * P.bead + (P.compensate || 0);
        add(G.polysPerimeter(G.outerRings(G.offsetPolys(polys, off)).map(function (r) { return { outer: r, holes: [] }; })), P.first);
      }
    }
    if (P.curl && P.curl.on) {
      add(G.polysPerimeter(G.offsetPolys(polys, P.curl.width + (P.compensate || 0))), P.first);
    }
    var stE = P.style || defaultParams().style;
    var floorLayersE = stE.back === "printed" ? Math.max(1, Math.round(stE.floorH / P.layerH)) : 0;
    var capLayersE = stE.face === "printed" ? Math.max(1, Math.round(stE.capH / P.layerH)) : 0;
    var flangeLayersE = stE.retro ? Math.max(1, Math.round(stE.flangeH / P.layerH)) : 0;
    var ribPerim = 0;
    ribRects(polys, P, P.layerH).forEach(function (rc) { ribPerim += 2 * ((rc[2] - rc[0]) + (rc[3] - rc[1])); });
    zs.forEach(function (z, li) {
      passCenters(z, P, li, zs.length).forEach(function (pc) { add(perAt(pc.offset), pc.feed); });
      var wfeed = li === 0 ? P.first : P.work;
      var baseE = (P.compensate || 0) + slopeOffset(P, z);
      if (li < floorLayersE) add(fillApprox(polys, P, z, P.bead * 0.9), wfeed);
      var bfE = P.bottomFill || {};
      var bfeedE = li === 0 ? P.first : (bfE.feed || P.first);
      if (bfE.gridUsed && z <= bfE.height + 1e-9) {
        add(fillApprox(polys, P, z, bfE.distance2 || 8), bfeedE);
      }
      if ((bfE.bottUsed || (bfE.on && !bfE.gridUsed)) && z <= bfE.height + 1e-9) {
        add(fillApprox(polys, P, z, bfE.bottDistance || 10) / 2, bfeedE);
      }
      surroundLoops(polys, P, z, li).forEach(function (lp) {
        add(G.polysPerimeter([{ outer: lp.pts, holes: [] }]), lp.feed);
      });
      if (ribPerim) add(ribPerim, wfeed);
      ledDepths(P).forEach(function (depth) {
        var innerEdge = baseE - (span + P.bead / 2);
        add(perAt(innerEdge - depth), wfeed);
      });
      if (stE.retro && li < flangeLayersE) {
        [0.5, 1.5].forEach(function (k) { add(perAt(baseE + P.bead * k), wfeed); });
      }
      if (capLayersE > 0 && li >= zs.length - capLayersE) add(fillApprox(polys, P, z, P.bead * 0.9), wfeed);
    });
    return {
      layers: zs.length,
      totalLenMm: totalLen,
      filamentMm: totalLen * epm + 8,
      estSeconds: seconds,
      ePerMm: epm
    };
  }

  function fillApprox(polys, P, z, dist) {
    var cavity = cavityPolys(polys, P, z);
    var area = 0;
    cavity.forEach(function (poly) {
      area += Math.abs(G.signedArea(poly.outer));
      poly.holes.forEach(function (h) { area -= Math.abs(G.signedArea(h)); });
    });
    return 2 * Math.max(0, area) / Math.max(0.1, dist);
  }

  /* Sections object for the LitCAD INI (single source for emitINI and
     the ZCCAD bridge write-back).  Values are strings, insertion order
     preserved. */
  function sectionsFromParams(P, srcName) {
    var S = {};
    function sec(s) { S[s] = {}; }
    function kv(k, v) { S[cur][k] = String(v); }
    var cur = null;
    function SEC(s) { sec(s); cur = s; }
    function b(v) { return v ? "True" : "False"; }
    function n(v) { return String(Math.round(v * 1000) / 1000); }
    var bf = P.bottomFill || {};
    var bottOn = !!(bf.bottUsed || bf.on);
    var zones = (P.colorZones || []).filter(function (z) { return z && z.h > 0; });
    var sur = P.surround || {};
    SEC("letterShell");
    kv("iSideLineSel", P.sideType || 0);
    kv("bPrintDir", b(P.reverse));
    kv("dbHeightShell", n(P.height));
    kv("dbWidthSide", n(P.slope || 0));
    kv("dbHeightTop", n(P.panelH || 0)); kv("dbHeightLow", n(P.bottomH || 0));
    kv("dbHeightLayer", n(P.layerH));
    kv("dbOffsetPreSide", n(P.preside.on ? P.preside.offset : 0));
    kv("iNumPreSide", P.preside.on ? P.preside.count : 0);
    kv("dbWidthKnife", 0.4);
    kv("dbThicknessOrigin", n(P.bead));
    kv("iThichnessType", 0);
    kv("dbThichnessCompensate", n(P.compensate || 0));
    kv("iThichnessCount", P.passes);
    kv("dbHeightPin", 0); kv("dbWidthSidePin", 0);
    kv("dbThichnessHeight", 0);
    kv("dbThichnessOffset", n(P.passOffset));
    kv("dbThicknessCompensate", n(P.compensate || 0));
    kv("sCurFileName", srcName || "");
    SEC("colorControl");
    kv("iLayerNum", zones.length || 1); kv("dbLayerOffset", 0);
    var zHeights = zones.length ? zones.map(function (z) { return z.h; }) : [P.height];
    var zTail = [10, 5, 5, 8, 8, 8];
    for (var i = 0; i < 7; i++) {
      kv("dbLayerHeight[" + i + "]", n(i < zHeights.length ? zHeights[i] : zTail[i - 1]));
    }
    for (var j = 0; j < 7; j++) {
      kv("iLayerGlueNo[" + j + "]", (zones.length && j < zones.length && zones[j].glue) || 3);
    }
    kv("bNozzleUsed", "False"); kv("dbNozzleOffset", 1); kv("iNozzleCount", 1);
    kv("iSpeed", 2400); kv("dbGlueWidth", n(P.bead));
    SEC("footStep");
    var fs = P.footstep;
    kv("bUsed[0]", b(fs.on)); kv("bUsed[1]", b(fs.on)); kv("bUsed[2]", "False");
    kv("dbPos[0]", n(fs.posLow)); kv("dbPos[1]", n(fs.posHigh)); kv("dbPos[2]", 22);
    kv("dbHeight[0]", 0); kv("dbHeight[1]", 0); kv("dbHeight[2]", 0);
    kv("dbWtop[0]", 3); kv("dbWtop[1]", 2.4); kv("dbWtop[2]", 2.4);
    kv("dbWbottom[0]", 0); kv("dbWbottom[1]", 0); kv("dbWbottom[2]", 0);
    kv("iSpeed", Math.round(fs.feed));
    kv("dbGlueOffsetXY", 0.6); kv("dbGlueWidth", n(P.bead));
    kv("dbWidth[0]", n(fs.extension)); kv("dbWidth[1]", n(fs.extension)); kv("dbWidth[2]", n(fs.extension));
    kv("dbGlueThickness", n(fs.thickness));
    for (var q = 3; q < 7; q++) kv("bUsed[" + q + "]", "False");
    for (var r = 3; r < 7; r++) kv("dbPos[" + r + "]", 55);
    for (var s2 = 3; s2 < 7; s2++) kv("dbHeight[" + s2 + "]", 0);
    for (var s3 = 3; s3 < 7; s3++) kv("dbWidth[" + s3 + "]", 1.2);
    SEC("preventCurl");
    kv("dbCurlBaseOffset", n(P.curl.width)); kv("dbCurlPressureWidth", 0.2);
    kv("dbCurlGlueWidth", n(P.bead)); kv("iCurlSpeed", 2400);
    kv("dbCurlHeight", n(P.layerH));
    kv("bGridUsed", "False"); kv("dbGridDisX", 20); kv("dbGridDisY", 20);
    kv("dbGridWidth", n(P.bead)); kv("dbGridAngle", 45); kv("bGridAllConnect", "False");
    kv("bVcurlUsedOut", "False"); kv("bVcurlUsedIn", "False");
    kv("dbVcurlDis", 8); kv("dbVcurlGap", 3);
    kv("bMiniUsed", "False"); kv("dbMiniWidthMin", 0); kv("dbMiniDis", 0); kv("dbMiniThickness", 0);
    kv("dbCurlWidth", n(P.curl.width));
    kv("bCurlUsedOut", b(P.curl.on)); kv("bCurlUsedIn", "False");
    kv("dbCurlLong", 8); kv("dbCurlGap", 3);
    kv("iSpeed", 1260);
    SEC("surroundSide");
    kv("bUsed", "False"); kv("bOutside", b(sur.outside));
    kv("dbHeight", 2.2); kv("dbWtop", 2); kv("dbWbottom", 2);
    kv("iSpeed", Math.round(sur.speed || 2400)); kv("dbGlueOffset", 0.8);
    kv("dbGlueWidth", n(P.bead));
    kv("bUsedFlat", b(sur.flat)); kv("bUsedSharp", b(sur.sharp));
    kv("dbHeight1", n(sur.height1 != null ? sur.height1 : 0.9));
    kv("dbHeight2", n(sur.height2 != null ? sur.height2 : 3));
    kv("dbWidth", n(sur.width != null ? sur.width : 3));
    kv("bUsedBoard", "False"); kv("dbBoardPosX", 300); kv("dbBoardPosY", 300); kv("dbBoardHeight", 5);
    kv("dbOffsetFlat", n(sur.offsetFlat != null ? sur.offsetFlat : 0.8));
    kv("dbOffsetSharp", n(sur.offsetSharp != null ? sur.offsetSharp : 0.4));
    SEC("ThousandColor");
    kv("bUsed", "False"); kv("dbOffset", 0); kv("dbHeight", 0);
    SEC("bottomFill");
    kv("bUsed", b(bottOn || bf.gridUsed));
    kv("dbSideOffset", n(bf.sideOffset != null ? bf.sideOffset : 0.8));
    kv("dbHeight", n(bf.height != null ? bf.height : 1.2));
    kv("dbDistance", n(bf.distance != null ? bf.distance : 8));
    kv("dbGlueWidth", n(P.bead));
    kv("dbAngle", n(bf.angle != null ? bf.angle : 45));
    kv("iSpeed", Math.round(bf.feed || 1260));
    kv("bBottUsed", b(bottOn)); kv("bGridUsed", b(bf.gridUsed));
    kv("iExtruder", 0); kv("dbInWidth", 0.8);
    kv("dbHeight2", n(bf.height2 != null ? bf.height2 : 1.5));
    kv("dbDistance2", n(bf.distance2 || 8));
    kv("dbGlueWidth2", n(P.bead)); kv("iSpeed2", Math.round(bf.feed2 || 3000));
    kv("iExtruder2", 0); kv("dbInWidth2", 0.8);
    kv("iType", 1); kv("iType2", 1);
    SEC("surfaceCalculate");
    kv("bLightUsed", "False"); kv("bLightInside", "False"); kv("dbLightOffset", 0);
    kv("bBottomUsed", "False"); kv("bBottomInside", "False"); kv("dbBottomOffset", 0.6);
    kv("bGlueUsed", "False"); kv("dbGlueHeight", 0); kv("dbGlueDensity", 0);
    kv("dbGluePara", 0); kv("dbGlueWaste", 0);
    SEC("printf3D_base");
    kv("strCurFilePath", "");
    kv("iSpeedWork", Math.round(P.work)); kv("iSpeedZ", 1200);
    kv("iSpeedGlueAhead", 3600); kv("iSpeedGlueBack", 3600);
    kv("iSpeedFirstLayer", Math.round(P.first));
    kv("dbDisGluePoint", 50); kv("iSpeedIdle", Math.round(P.travel));
    kv("dbHeightIdle", 0.3); kv("dbEndPosGluePoint", 0);
    kv("iT0", Math.round(P.temp)); kv("iT1", Math.round(P.temp));
    kv("bHeadTear", "False"); kv("dbDisClear", 8); kv("dbDisIdle", 1200);
    kv("dbDisEarlyOff", 0); kv("iMachineSel", 1);
    kv("bNonPullback", "False"); kv("dbHeightIdleSta", 0.3);
    SEC("gluePara");
    var gc = P.glueComp || { near: [0.1, 0.1, 0.1], far: [0.1, 0.1, 0.1], dis: [30, 30, 30] };
    kv("dbStuffWidth", n(P.filamentD)); kv("dbDisGlueBack", 3);
    kv("dbCompensateNear", 0.01); kv("dbCompensateFar", 0.02); kv("dbCompensateDis", 50);
    kv("dbDisOriginBack", 0);
    kv("iSpeedColorSwitch", 1200);
    kv("dbDisColorBack", n(P.retract));
    kv("dbCompensateColor", n(P.colorCompensate != null ? P.colorCompensate : 5));
    for (var t = 0; t < 3; t++) {
      kv("dbCompensateNear[" + t + "]", n(gc.near[t] != null ? gc.near[t] : 0.1));
      kv("dbCompensateFar[" + t + "]", n(gc.far[t] != null ? gc.far[t] : 0.1));
      kv("dbCompensateDis[" + t + "]", n(gc.dis[t] != null ? gc.dis[t] : 30));
    }
    kv("iSpeedColorBack", 1200); kv("dbPointGap", 0);
    SEC("panelFill");
    kv("bUsedFlower", "False"); kv("iColourType", 0); kv("bLineSide", "True");
    kv("dbHeight", 0.2); kv("dbInterval", 1); kv("dbWidth", n(P.bead));
    kv("dbDistance", 1); kv("dbAngle", 45);
    kv("iSpeed", 2400); kv("dbGlueWidth", n(P.bead));
    kv("bUsedFill", b(P.panelFill && P.panelFill.on));
    kv("dbThickBot", 0.6); kv("iExtruder", 0);
    SEC("connectWord");
    kv("bUsed", b(P.connect && P.connect.on)); kv("bType", "False");
    kv("dbWidth", 10); kv("dbHeight", 10);
    kv("dbHeightLow", 5); kv("dbOffsetSupport", 2.5); kv("dbExtra", 0); kv("dbRow", 0);
    SEC("boardCompensate");
    kv("bUsedTop", "False"); kv("bAlignTop", "False"); kv("dbComensateTop", 0);
    kv("bUsedBottom", "False"); kv("bAlignBottom", "False"); kv("dbComensateBottom", 0);
    SEC("baseplateGet");
    kv("bUsed[0]", "False"); kv("bOutside[0]", "False"); kv("dbAlignment[0]", 0);
    kv("strCurPathBasplate[0]", "D:\\baseplate.dxf");
    kv("bUsed[1]", "False"); kv("bOutside[1]", "False"); kv("dbAlignment[1]", 0);
    kv("strCurPathBasplate[1]", "D:\\panel.dxf");
    return S;
  }

  /* LitCAD-compatible INI (GcodePara.ini shape) with current parameters. */
  function emitINI(P, srcName) {
    var S = sectionsFromParams(P, srcName);
    var L = [];
    Object.keys(S).forEach(function (s) {
      L.push("[" + s + "]");
      Object.keys(S[s]).forEach(function (k) { L.push(k + "=" + S[s][k]); });
    });
    return L.join("\r\n") + "\r\n";
  }

  /* Inverse of sectionsFromParams: build P from parsed INI sections
     (missing keys keep defaults; values clamped to sane ranges). */
  function paramsFromINI(sections) {
    var P = defaultParams();
    function get(sec, key) {
      var o = sections && sections[sec];
      if (!o) return undefined;
      if (o[key] !== undefined) return o[key];
      var lk = key.toLowerCase();
      for (var k in o) if (k.toLowerCase() === lk) return o[k];
      return undefined;
    }
    function num(sec, key, fallback) {
      var v = get(sec, key);
      var x = v === undefined ? NaN : parseFloat(v);
      return isNaN(x) ? fallback : x;
    }
    function bool(sec, key, fallback) {
      var v = get(sec, key);
      if (v === undefined) return fallback;
      return /true/i.test(String(v));
    }
    function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
    P.reverse = bool("letterShell", "bPrintDir", P.reverse);
    P.height = clamp(num("letterShell", "dbHeightShell", P.height), 1, 200);
    P.slope = clamp(num("letterShell", "dbWidthSide", P.slope), 0, 20);
    P.panelH = clamp(num("letterShell", "dbHeightTop", P.panelH || 0), 0, 200);
    P.bottomH = clamp(num("letterShell", "dbHeightLow", P.bottomH || 0), 0, 200);
    P.layerH = clamp(num("letterShell", "dbHeightLayer", P.layerH), 0.05, 2);
    P.preside.count = clamp(Math.round(num("letterShell", "iNumPreSide", P.preside.count)), 0, 10);
    P.preside.on = P.preside.count > 0;
    P.preside.offset = clamp(num("letterShell", "dbOffsetPreSide", P.preside.offset), 0, 100);
    P.bead = clamp(num("letterShell", "dbThicknessOrigin", P.bead), 0.1, 5);
    var compRaw = get("letterShell", "dbThicknessCompensate");
    if (compRaw === undefined) compRaw = get("letterShell", "dbThichnessCompensate");
    var comp = compRaw === undefined ? NaN : parseFloat(compRaw);
    P.compensate = clamp(isNaN(comp) ? P.compensate : comp, -5, 5);
    P.passes = clamp(Math.round(num("letterShell", "iThichnessCount", P.passes)), 1, 20);
    P.passOffset = clamp(num("letterShell", "dbThichnessOffset", P.passOffset), 0.05, 5);
    P.footstep.on = bool("footStep", "bUsed[0]", P.footstep.on);
    P.footstep.posLow = clamp(num("footStep", "dbPos[0]", P.footstep.posLow), 0, 500);
    P.footstep.posHigh = clamp(num("footStep", "dbPos[1]", P.footstep.posHigh), 0, 500);
    P.footstep.thickness = clamp(num("footStep", "dbGlueThickness", P.footstep.thickness), 0.05, 10);
    P.footstep.extension = clamp(num("footStep", "dbWidth[0]", P.footstep.extension), 0, 20);
    P.footstep.feed = clamp(num("footStep", "iSpeed", P.footstep.feed), 60, 12000);
    P.curl.on = bool("preventCurl", "bCurlUsedOut", P.curl.on);
    P.curl.width = clamp(num("preventCurl", "dbCurlWidth", P.curl.width), 0, 30);
    P.bottomFill.on = bool("bottomFill", "bUsed", P.bottomFill.on);
    P.bottomFill.bottUsed = bool("bottomFill", "bBottUsed", P.bottomFill.bottUsed);
    P.bottomFill.gridUsed = bool("bottomFill", "bGridUsed", P.bottomFill.gridUsed);
    P.bottomFill.distance = clamp(num("bottomFill", "dbDistance", P.bottomFill.distance), 0.5, 100);
    P.bottomFill.height = clamp(num("bottomFill", "dbHeight", P.bottomFill.height), 0.05, 20);
    P.bottomFill.feed = clamp(num("bottomFill", "iSpeed", P.bottomFill.feed), 60, 12000);
    P.bottomFill.sideOffset = clamp(num("bottomFill", "dbSideOffset", P.bottomFill.sideOffset), 0, 10);
    P.bottomFill.angle = clamp(num("bottomFill", "dbAngle", P.bottomFill.angle), 0, 90);
    P.bottomFill.height2 = clamp(num("bottomFill", "dbHeight2", P.bottomFill.height2), 0.05, 20);
    P.bottomFill.distance2 = clamp(num("bottomFill", "dbDistance2", P.bottomFill.distance2), 0.5, 100);
    P.bottomFill.feed2 = clamp(num("bottomFill", "iSpeed2", P.bottomFill.feed2), 60, 12000);
    P.surround.flat = bool("surroundSide", "bUsedFlat", P.surround.flat);
    P.surround.sharp = bool("surroundSide", "bUsedSharp", P.surround.sharp);
    P.surround.outside = bool("surroundSide", "bOutside", P.surround.outside);
    P.surround.height1 = clamp(num("surroundSide", "dbHeight1", P.surround.height1), 0, 20);
    P.surround.height2 = clamp(num("surroundSide", "dbHeight2", P.surround.height2), 0, 50);
    P.surround.width = clamp(num("surroundSide", "dbWidth", P.surround.width), 0, 20);
    P.surround.speed = clamp(num("surroundSide", "iSpeed", P.surround.speed), 60, 12000);
    P.surround.offsetFlat = clamp(num("surroundSide", "dbOffsetFlat", P.surround.offsetFlat), 0.05, 5);
    P.surround.offsetSharp = clamp(num("surroundSide", "dbOffsetSharp", P.surround.offsetSharp), 0, 5);
    P.sideType = clamp(Math.round(num("letterShell", "iSideLineSel", P.sideType || 0)), 0, 2);
    P.panelFill.on = bool("panelFill", "bUsedFill", P.panelFill.on);
    P.connect.on = bool("connectWord", "bUsed", P.connect.on);
    P.colorCompensate = clamp(num("gluePara", "dbCompensateColor", P.colorCompensate != null ? P.colorCompensate : 5), 0, 50);
    for (var t2 = 0; t2 < 3; t2++) {
      P.glueComp.near[t2] = clamp(num("gluePara", "dbCompensateNear[" + t2 + "]", P.glueComp.near[t2]), -2, 5);
      P.glueComp.far[t2] = clamp(num("gluePara", "dbCompensateFar[" + t2 + "]", P.glueComp.far[t2]), -2, 5);
      P.glueComp.dis[t2] = clamp(num("gluePara", "dbCompensateDis[" + t2 + "]", P.glueComp.dis[t2]), 1, 500);
    }
    var lnZones = clamp(Math.round(num("colorControl", "iLayerNum", 1)), 1, 7);
    if (lnZones > 1) {
      P.colorZones = [];
      for (var zi2 = 0; zi2 < lnZones; zi2++) {
        P.colorZones.push({
          h: clamp(num("colorControl", "dbLayerHeight[" + zi2 + "]", P.height / lnZones), 0.1, 200),
          glue: clamp(Math.round(num("colorControl", "iLayerGlueNo[" + zi2 + "]", 3)), 1, 8)
        });
      }
    } else {
      P.colorZones = null;
    }
    P.work = clamp(num("printf3D_base", "iSpeedWork", P.work), 60, 12000);
    P.first = clamp(num("printf3D_base", "iSpeedFirstLayer", P.first), 60, 12000);
    P.travel = clamp(num("printf3D_base", "iSpeedIdle", P.travel), 60, 30000);
    P.temp = clamp(Math.round(num("printf3D_base", "iT0", P.temp)), 0, 350);
    P.retract = clamp(num("gluePara", "dbDisColorBack", P.retract), 0, 300);
    P.filamentD = clamp(num("gluePara", "dbStuffWidth", P.filamentD), 0.5, 4);
    return P;
  }

  var api = {
    E_CONST: E_CONST, LIP_SPACING: LIP_SPACING,
    defaultParams: defaultParams, PRESETS: PRESETS, cloneParams: cloneParams,
    ePerMm: ePerMm, layerZs: layerZs, isLipLayer: isLipLayer,
    passCenters: passCenters, buildLoops: buildLoops, fillGridLoops: fillGridLoops,
    emitGcode: emitGcode, estimate: estimate, emitINI: emitINI,
    sectionsFromParams: sectionsFromParams, paramsFromINI: paramsFromINI,
    STYLES: STYLES, styleById: styleById, applyStyle: applyStyle, applyPreset: applyPreset,
    ribRects: ribRects, ledDepths: ledDepths, cavityPolys: cavityPolys, slopeOffset: slopeOffset,
    fillHatchLoops: fillHatchLoops, surroundLoops: surroundLoops, curveOffsets: curveOffsets,
    cutoutHoles: cutoutHoles, isTopLipLayer: isTopLipLayer
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.LitGcode = api;
})(typeof window !== "undefined" ? window : globalThis);
