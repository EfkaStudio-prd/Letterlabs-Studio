// @ts-nocheck -- port JS->TS tahap 1; typing bertahap berikutnya.
import LitGeom from "./geometry.js";
/*
 * dxf.js — minimal DXF (ASCII) -> polygons parser for letter outlines.
 * Supports LINE, LWPOLYLINE (incl. bulge arcs), POLYLINE/VERTEX, ARC,
 * CIRCLE, ELLIPSE and SPLINE (B-spline sampling via de Boor; rational
 * weights honoured; fit-points-only splines via Catmull-Rom).
 * Optional one-level BLOCKS + INSERT expansion.
 * Units: $INSUNITS converted to mm (default mm).
 *
 * Output polygon model matches geometry.js:
 *   { polys, bbox, units, warnings }
 */
function createApi(global: any): any {
  "use strict";

  // LitGeom diimpor di atas (ESM).

  var INSUNITS_MM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 0: 1 };

  function parsePairs(text) {
    var lines = text.split(/\r\n|\r|\n/);
    var pairs = [];
    for (var i = 0; i + 1 < lines.length; i += 2) {
      pairs.push({ code: lines[i].trim(), value: lines[i + 1].trim() });
    }
    return pairs;
  }

  function num(v, d) { var n = parseFloat(v); return isNaN(n) ? (d || 0) : n; }

  /* De Boor B-spline evaluation. knots/control/weights in mm. */
  function bsplinePoint(degree, knots, ctrl, weights, u) {
    var n = ctrl.length - 1;
    // find span
    var k = degree;
    while (k < n && u > knots[k + 1]) k++;
    if (u >= knots[n + 1]) k = n;
    var d = [];
    for (var j = 0; j <= degree; j++) {
      var idx = Math.min(k - degree + j, n);
      var w = weights ? weights[idx] : 1;
      d.push([ctrl[idx][0] * w, ctrl[idx][1] * w, w]);
    }
    for (var r = 1; r <= degree; r++) {
      for (var j2 = degree; j2 >= r; j2--) {
        var i2 = k - degree + j2;
        var denom = knots[i2 + degree - r + 1] - knots[i2];
        var alpha = denom === 0 ? 0 : (u - knots[i2]) / denom;
        d[j2][0] = (1 - alpha) * d[j2 - 1][0] + alpha * d[j2][0];
        d[j2][1] = (1 - alpha) * d[j2 - 1][1] + alpha * d[j2][1];
        d[j2][2] = (1 - alpha) * d[j2 - 1][2] + alpha * d[j2][2];
      }
    }
    var w0 = d[degree][2] || 1;
    return [d[degree][0] / w0, d[degree][1] / w0];
  }

  function catmullRom(pts, closed, samplesPerSeg) {
    var out = [];
    var n = pts.length;
    if (n < 2) return pts.slice();
    var segCount = closed ? n : n - 1;
    for (var i = 0; i < segCount; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i % n];
      var p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      if (!closed) {
        if (i === 0) p0 = p1;
        if (i === segCount - 1) p3 = p2;
      }
      for (var s = 0; s < samplesPerSeg; s++) {
        var t = s / samplesPerSeg, t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    if (!closed) out.push(pts[n - 1].slice());
    return out;
  }

  function bulgeArcPoints(p1, p2, bulge, out) {
    // bulge = tan(theta/4), theta signed included angle
    var theta = 4 * Math.atan(bulge);
    var steps = Math.max(2, Math.ceil(Math.abs(theta) / (Math.PI / 12)));
    var mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2;
    var dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    var chord = Math.hypot(dx, dy);
    if (chord < 1e-12) { out.push(p2.slice()); return; }
    var r = chord * (1 + bulge * bulge) / (4 * Math.abs(bulge));
    var sagitta = bulge * chord / 2; // signed distance from chord to arc apex
    // centre is at distance (r - |sagitta|) from chord midpoint, opposite bulge side
    var h = r - Math.abs(sagitta);
    var ux = -dy / chord, uy = dx / chord; // left normal
    var sgn = bulge > 0 ? 1 : -1;
    // DXF: positive bulge = CCW arc, centre on the LEFT of travel direction
    var cx = mx + sgn * ux * h, cy = my + sgn * uy * h;
    var a0 = Math.atan2(p1[1] - cy, p1[0] - cx);
    var sweep = theta;
    for (var i = 1; i <= steps; i++) {
      var a = a0 + sweep * (i / steps);
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }

  function arcPoints(cx, cy, r, a0deg, a1deg) {
    var a0 = a0deg * Math.PI / 180, a1 = a1deg * Math.PI / 180;
    while (a1 <= a0) a1 += 2 * Math.PI;
    var steps = Math.max(4, Math.ceil((a1 - a0) / (Math.PI / 36)));
    var out = [];
    for (var i = 0; i <= steps; i++) {
      var a = a0 + (a1 - a0) * (i / steps);
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return out;
  }

  /* Extract entities from a pair stream slice.
     Returns array of {type, groups:[{code,value}...]} plus VERTEX handling
     is done by the caller for POLYLINE (vertices are separate 0-entities). */
  function extractEntities(pairs, startIdx, endIdx) {
    var ents = [];
    var cur = null;
    for (var i = startIdx; i < endIdx; i++) {
      var p = pairs[i];
      if (p.code === "0") {
        if (cur) ents.push(cur);
        cur = { type: p.value, groups: [] };
      } else if (cur) {
        cur.groups.push(p);
      }
    }
    if (cur) ents.push(cur);
    return ents;
  }

  function groupVals(ent, code) {
    return ent.groups.filter(function (g) { return g.code === code; })
      .map(function (g) { return g.value; });
  }
  function groupNum(ent, code, dflt) {
    var vs = groupVals(ent, code);
    return vs.length ? num(vs[0], dflt) : dflt;
  }
  function pointsOf(ent, codeX, codeY) {
    var xs = groupVals(ent, codeX), ys = groupVals(ent, codeY), out = [];
    for (var i = 0; i < Math.min(xs.length, ys.length); i++) {
      out.push([num(xs[i]), num(ys[i])]);
    }
    return out;
  }

  /* Convert one entity to polyline pieces [{pts, closed}]. */
  function entityPieces(ent, warnings) {
    var t = ent.type;
    if (t === "LINE") {
      var a = [groupNum(ent, "10"), groupNum(ent, "20")];
      var b = [groupNum(ent, "11"), groupNum(ent, "21")];
      return [{ pts: [a, b], closed: false }];
    }
    if (t === "CIRCLE") {
      var c = [groupNum(ent, "10"), groupNum(ent, "20")], r = groupNum(ent, "40");
      return [{ pts: arcPoints(c[0], c[1], r, 0, 360), closed: true }];
    }
    if (t === "ARC") {
      var c2 = [groupNum(ent, "10"), groupNum(ent, "20")];
      return [{
        pts: arcPoints(c2[0], c2[1], groupNum(ent, "40"), groupNum(ent, "50"), groupNum(ent, "51")),
        closed: false
      }];
    }
    if (t === "ELLIPSE") {
      var ctr = [groupNum(ent, "10"), groupNum(ent, "20")];
      var maj = [groupNum(ent, "11"), groupNum(ent, "21")];
      var ratio = groupNum(ent, "40", 1);
      var a0 = groupNum(ent, "41", 0), a1 = groupNum(ent, "42", 2 * Math.PI);
      var majLen = Math.hypot(maj[0], maj[1]) || 1;
      var ux = maj[0] / majLen, uy = maj[1] / majLen;
      var pts = [], span = a1 - a0;
      if (span <= 0) span += 2 * Math.PI;
      var steps = Math.max(8, Math.ceil(span / (Math.PI / 36)));
      for (var i = 0; i <= steps; i++) {
        var th = a0 + span * (i / steps);
        var px = ctr[0] + majLen * Math.cos(th) * ux - majLen * ratio * Math.sin(th) * uy;
        var py = ctr[1] + majLen * Math.cos(th) * uy + majLen * ratio * Math.sin(th) * ux;
        pts.push([px, py]);
      }
      var closedE = Math.abs(span - 2 * Math.PI) < 1e-6;
      return [{ pts: pts, closed: closedE }];
    }
    if (t === "LWPOLYLINE") {
      var closedL = (groupNum(ent, "70", 0) & 1) === 1;
      var verts = []; // {p:[x,y], bulge} — bulge group 42 belongs to the
      // preceding vertex and is often omitted when 0 by writers, so it
      // must be attached per-vertex, not collected in a parallel array.
      var curX = null;
      ent.groups.forEach(function (g) {
        if (g.code === "10") { curX = num(g.value); }
        else if (g.code === "20" && curX !== null) { verts.push({ p: [curX, num(g.value)], bulge: 0 }); curX = null; }
        else if (g.code === "42" && verts.length) { verts[verts.length - 1].bulge = num(g.value); }
      });
      var pts = [];
      var n = verts.length;
      var segCount = closedL ? n : n - 1;
      for (var i2 = 0; i2 < segCount; i2++) {
        var p1 = verts[i2].p, p2 = verts[(i2 + 1) % n].p;
        if (!pts.length) pts.push(p1.slice());
        var bg = verts[i2].bulge || 0;
        if (Math.abs(bg) > 1e-12) bulgeArcPoints(p1, p2, bg, pts);
        else pts.push(p2.slice());
      }
      return [{ pts: pts, closed: closedL }];
    }
    if (t === "SPLINE") {
      var flags = groupNum(ent, "70", 0);
      var closedS = (flags & 1) === 1;
      var degree = groupNum(ent, "71", 3);
      var knots = groupVals(ent, "40").map(function (v) { return num(v); });
      var weights = groupVals(ent, "41").map(function (v) { return num(v); });
      var ctrl = pointsOf(ent, "10", "20");
      var fit = pointsOf(ent, "11", "21");
      var pts = [];
      if (ctrl.length >= 2 && knots.length >= ctrl.length + degree + 1) {
        var w = weights.length === ctrl.length ? weights : null;
        var u0 = knots[degree], u1 = knots[knots.length - degree - 1];
        var samples = Math.max(24, ctrl.length * 4);
        for (var i3 = 0; i3 <= samples; i3++) {
          var u = u0 + (u1 - u0) * (i3 / samples);
          pts.push(bsplinePoint(degree, knots, ctrl, w, u));
        }
      } else if (fit.length >= 2) {
        pts = catmullRom(fit, closedS, 8);
      } else if (ctrl.length >= 2) {
        pts = catmullRom(ctrl, closedS, 8);
      } else {
        warnings.push("SPLINE tanpa data kontrol/fit dilewati");
        return [];
      }
      return [{ pts: pts, closed: closedS }];
    }
    return [];
  }

  function piecesFromEntities(ents, warnings) {
    var pieces = [];
    for (var i = 0; i < ents.length; i++) {
      var ent = ents[i];
      if (ent.type === "POLYLINE") {
        var closedP = (groupNum(ent, "70", 0) & 1) === 1;
        var verts = [];
        var j = i + 1;
        while (j < ents.length && ents[j].type === "VERTEX") {
          verts.push([groupNum(ents[j], "10"), groupNum(ents[j], "20")]);
          j++;
        }
        if (verts.length >= 2) {
          pieces.push({ pts: verts, closed: closedP });
          i = j - 1; // consume vertices (+ SEQEND skipped as unknown)
        }
      } else if (ent.type === "VERTEX" || ent.type === "SEQEND") {
        continue;
      } else {
        entityPieces(ent, warnings).forEach(function (pc) { pieces.push(pc); });
      }
    }
    return pieces;
  }

  function transformPieces(pieces, sx, sy, rotDeg, tx, ty) {
    var a = rotDeg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    return pieces.map(function (pc) {
      return {
        closed: pc.closed,
        pts: pc.pts.map(function (p) {
          var x = p[0] * sx, y = p[1] * sy;
          return [x * cos - y * sin + tx, x * sin + y * cos + ty];
        })
      };
    });
  }

  function chainPieces(pieces, tol) {
    var loops = [];
    var open = [];
    pieces.forEach(function (pc) {
      if (pc.closed && pc.pts.length >= 3) loops.push(pc.pts.slice());
      else if (pc.pts.length >= 2) {
        // geometrically closed single chain (e.g. clamped spline whose
        // last control point duplicates the first) closes itself
        var a = pc.pts[0], b = pc.pts[pc.pts.length - 1];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol && pc.pts.length >= 3) loops.push(pc.pts.slice());
        else open.push(pc);
      }
    });
    function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
    var changed = true, guard = 0;
    while (changed && guard++ < 10000) {
      changed = false;
      outer:
      for (var i = 0; i < open.length; i++) {
        for (var j = i + 1; j < open.length; j++) {
          var A = open[i], B = open[j];
          var aS = A.pts[0], aE = A.pts[A.pts.length - 1];
          var bS = B.pts[0], bE = B.pts[B.pts.length - 1];
          var merged = null;
          if (dist(aE, bS) <= tol) merged = A.pts.concat(B.pts.slice(1));
          else if (dist(aE, bE) <= tol) merged = A.pts.concat(B.pts.slice().reverse().slice(1));
          else if (dist(aS, bS) <= tol) merged = A.pts.slice().reverse().concat(B.pts.slice(1));
          else if (dist(aS, bE) <= tol) merged = B.pts.concat(A.pts.slice().reverse().slice(1));
          if (merged) {
            var isClosed = dist(merged[0], merged[merged.length - 1]) <= tol;
            open.splice(j, 1); open.splice(i, 1);
            if (isClosed) loops.push(merged);
            else open.push({ pts: merged, closed: false });
            changed = true;
            break outer;
          }
        }
      }
    }
    return { loops: loops, openChains: open.length };
  }

  function parseDXF(text) {
    var warnings = [];
    var pairs = parsePairs(text);
    // sections
    var units = 1;
    var sections = []; // {name, start, end} indices into pairs
    var cur = null;
    for (var i = 0; i < pairs.length; i++) {
      if (pairs[i].code === "2" && pairs[i - 1] && pairs[i - 1].code === "0" && pairs[i - 1].value === "SECTION") {
        cur = pairs[i].value;
      }
      if (pairs[i].code === "0" && pairs[i].value === "ENDSEC") {
        if (cur) sections.push({ name: cur, end: i });
        cur = null;
      }
      if (cur === "HEADER" && pairs[i].code === "9" && pairs[i].value === "$INSUNITS") {
        for (var k = i + 1; k < Math.min(i + 6, pairs.length); k++) {
          if (pairs[k].code === "70") { units = num(pairs[k].value, 1); break; }
        }
      }
    }
    // find section starts
    var startOf = {};
    for (i = 0; i < pairs.length; i++) {
      if (pairs[i].code === "2" && pairs[i - 1] && pairs[i - 1].code === "0" && pairs[i - 1].value === "SECTION") {
        startOf[pairs[i].value] = i + 1;
      }
    }
    var secEnd = {};
    sections.forEach(function (s) { secEnd[s.name] = s.end; });

    function entsIn(name) {
      if (startOf[name] === undefined || secEnd[name] === undefined) return [];
      return extractEntities(pairs, startOf[name], secEnd[name]);
    }

    // BLOCKS: name -> entities (BLOCK header followed by entities until ENDBLK)
    var blocks = {};
    entsIn("BLOCKS").forEach(function (ent) { /* placeholder */ });
    (function collectBlocks() {
      var ents = entsIn("BLOCKS");
      var curName = null, curEnts = [];
      function flush() { if (curName) blocks[curName] = curEnts; }
      ents.forEach(function (ent) {
        if (ent.type === "BLOCK") {
          flush();
          curName = groupVals(ent, "2")[0] || groupVals(ent, "1")[0] || "";
          curEnts = [];
        } else if (ent.type === "ENDBLK") {
          flush(); curName = null; curEnts = [];
        } else if (curName) {
          curEnts.push(ent);
        }
      });
      flush();
    })();

    var pieces = [];
    var modelEnts = entsIn("ENTITIES");
    // INSERT expansion (one level)
    modelEnts.forEach(function (ent) {
      if (ent.type === "INSERT") {
        var bname = groupVals(ent, "2")[0] || "";
        var bents = blocks[bname] || [];
        var sx = groupNum(ent, "41", 1), sy = groupNum(ent, "42", sx);
        var rot = groupNum(ent, "50", 0);
        var tx = groupNum(ent, "10", 0), ty = groupNum(ent, "20", 0);
        var sub = piecesFromEntities(bents, warnings);
        transformPieces(sub, sx, sy, rot, tx, ty).forEach(function (pc) { pieces.push(pc); });
      }
    });
    piecesFromEntities(modelEnts, warnings).forEach(function (pc) { pieces.push(pc); });

    if (!pieces.length) {
      warnings.push("Tidak ada entitas geometri ditemukan di section ENTITIES/BLOCKS");
    }

    var scale = INSUNITS_MM[units] || 1;
    pieces = pieces.map(function (pc) {
      return {
        closed: pc.closed,
        pts: pc.pts.map(function (p) { return [p[0] * scale, p[1] * scale]; })
      };
    });

    // bbox of raw pieces (for tolerance + reporting)
    var bb = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    pieces.forEach(function (pc) {
      pc.pts.forEach(function (p) {
        if (p[0] < bb.minX) bb.minX = p[0];
        if (p[0] > bb.maxX) bb.maxX = p[0];
        if (p[1] < bb.minY) bb.minY = p[1];
        if (p[1] > bb.maxY) bb.maxY = p[1];
      });
    });
    var diag = Math.hypot(bb.maxX - bb.minX, bb.maxY - bb.minY);
    var tol = Math.max(0.05, diag * 0.0005);
    // Drop guide/frame rectangle pieces (Corel artboard border):
    // an axis-aligned 4-corner piece covering ~everything and
    // containing other pieces would otherwise classify every
    // letter as its hole (CHEST.dxf: +46% contour length).
    // Presenter parity: LitCAD canvas import ignores such guides.
    if (pieces.length > 2 && isFinite(bb.minX)) {
      var totalArea = Math.max(1e-9, (bb.maxX - bb.minX) * (bb.maxY - bb.minY));
      var kept = [];
      pieces.forEach(function (pc) {
        var uniq: any[] = [];
        pc.pts.forEach(function (p) {
          var last = uniq[uniq.length - 1];
          if (!last || last[0] !== p[0] || last[1] !== p[1]) uniq.push(p);
        });
        while (uniq.length > 1 && uniq[0][0] === uniq[uniq.length - 1][0] && uniq[0][1] === uniq[uniq.length - 1][1]) uniq.pop();
        var isGuideRect = false;
        if (uniq.length <= 4 && uniq.length >= 3) {
          var mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
          uniq.forEach(function (p) {
            if (p[0] < mnx) mnx = p[0]; if (p[0] > mxx) mxx = p[0];
            if (p[1] < mny) mny = p[1]; if (p[1] > mxy) mxy = p[1];
          });
          var area = (mxx - mnx) * (mxy - mny);
          var axisAligned = uniq.every(function (p) {
            return Math.abs(p[0] - mnx) < 1e-6 || Math.abs(p[0] - mxx) < 1e-6 ||
                   Math.abs(p[1] - mny) < 1e-6 || Math.abs(p[1] - mxy) < 1e-6;
          });
          if (axisAligned && area >= 0.95 * totalArea) {
            var inside = 0;
            pieces.forEach(function (o) {
              if (o === pc || !o.pts.length) return;
              var cx = 0, cy = 0;
              o.pts.forEach(function (p) { cx += p[0]; cy += p[1]; });
              cx /= o.pts.length; cy /= o.pts.length;
              if (cx > mnx && cx < mxx && cy > mny && cy < mxy) inside++;
            });
            isGuideRect = inside >= 2;
          }
        }
        if (isGuideRect) {
          warnings.push("bingkai persegi panduan diabaikan (guide rectangle)");
        } else {
          kept.push(pc);
        }
      });
      if (kept.length && kept.length < pieces.length) pieces = kept;
    }
    var chained = chainPieces(pieces, tol);
    if (chained.openChains) {
      warnings.push(chained.openChains + " rantai terbuka tidak membentuk loop tertutup (diabaikan)");
    }
    var rings = chained.loops.filter(function (r) { return r.length >= 3; });
    var polys = [];
    if (rings.length && LitGeom) {
      // Classify nesting first (outer rings vs holes), then union to
      // clean self-intersections at spline joins.  Unioning raw rings
      // as all-outers would fill counters (holes) of letters.
      var classified = LitGeom.pathsToPolys(rings);
      polys = LitGeom.unionPolys(classified);
      if (!polys.length) polys = classified;
    }
    // Raw SPLINE control points (curve side-profile files use these,
    // mirroring LitCAD GetVectorDXF which returns control points).
    var splines = [];
    modelEnts.forEach(function (ent) {
      if (ent.type === "SPLINE") {
        var ctrl = pointsOf(ent, "10", "20").map(function (p) { return [p[0] * scale, p[1] * scale]; });
        if (ctrl.length >= 2) splines.push({ ctrl: ctrl });
      }
    });
    return {
      polys: polys,
      bbox: isFinite(bb.minX) ? bb : null,
      units: units,
      scaleToMm: scale,
      warnings: warnings,
      rawPieces: pieces.length,
      loops: rings.length,
      splines: splines
    };
  }

  var api = { parseDXF: parseDXF, _bsplinePoint: bsplinePoint };
  return api;
}
const api = createApi(globalThis as any);
(globalThis as any).LitDXF = api;
export default api;
