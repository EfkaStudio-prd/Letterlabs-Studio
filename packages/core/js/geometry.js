/*
 * geometry.js — polygon helpers on top of ClipperLib (vendored).
 * Works in the browser (window.LitGeom) and in Node (module.exports).
 *
 * Polygon model (all units mm, y-up):
 *   polys = [{ outer: [[x,y],...], holes: [ [[x,y],...], ... ] }]
 * Outer rings are normalized to positive signed area (CCW);
 * holes to negative signed area (CW).  This is the orientation
 * convention ClipperLib offsetting expects: negative delta shrinks
 * outers and grows holes (a wall growing into a letter cavity).
 */
(function (global) {
  "use strict";

  var ClipperLib;
  if (typeof module !== "undefined" && module.exports) {
    ClipperLib = require("../vendor/clipper.js");
  } else {
    ClipperLib = global.ClipperLib;
  }
  if (!ClipperLib) throw new Error("ClipperLib not loaded");

  var SCALE = 1000; // Clipper integer units per mm

  function signedArea(pts) {
    var a = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  }

  function cleanRing(pts) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (!out.length || Math.abs(p[0] - out[out.length - 1][0]) > 1e-12 ||
          Math.abs(p[1] - out[out.length - 1][1]) > 1e-12) out.push([p[0], p[1]]);
    }
    if (out.length > 1) {
      var f = out[0], l = out[out.length - 1];
      if (Math.abs(f[0] - l[0]) <= 1e-12 && Math.abs(f[1] - l[1]) <= 1e-12) out.pop();
    }
    return out;
  }

  function normalizeRing(pts, wantPositive) {
    var r = cleanRing(pts);
    if (r.length < 3) return r;
    var a = signedArea(r);
    if ((wantPositive && a < 0) || (!wantPositive && a > 0)) r.reverse();
    return r;
  }

  function normalizePolys(polys) {
    var out = [];
    (polys || []).forEach(function (poly) {
      var outer = normalizeRing(poly.outer || [], true);
      if (outer.length < 3 || Math.abs(signedArea(outer)) < 1e-9) return;
      var holes = [];
      (poly.holes || []).forEach(function (h) {
        var hh = normalizeRing(h, false);
        if (hh.length >= 3 && Math.abs(signedArea(hh)) >= 1e-9) holes.push(hh);
      });
      out.push({ outer: outer, holes: holes });
    });
    return out;
  }

  function clonePolys(polys) {
    return normalizePolys(polys);
  }

  function polysToPaths(polys) {
    var paths = [];
    normalizePolys(polys).forEach(function (poly) {
      [poly.outer].concat(poly.holes).forEach(function (ring) {
        paths.push(ring.map(function (p) {
          return { X: Math.round(p[0] * SCALE), Y: Math.round(p[1] * SCALE) };
        }));
      });
    });
    return paths;
  }

  function fromClipper(sol) {
    return (sol || []).map(function (path) {
      return path.map(function (p) { return [p.X / SCALE, p.Y / SCALE]; });
    }).filter(function (r) { return r.length >= 3; });
  }

  function pointInRing(pt, ring) {
    var x = pt[0], y = pt[1], inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > y) !== (yj > y) &&
          x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  /* Majority-vote containment probe (robust when a ring vertex lies
     exactly on another ring, e.g. font counters touching at the apex). */
  function ringInsideRing(ring, container) {
    var n = ring.length;
    var probes = [ring[0], ring[Math.floor(n / 4)], ring[Math.floor(n / 2)],
      ring[Math.floor((3 * n) / 4)], ring[n - 1]];
    var inside = 0;
    probes.forEach(function (p) { if (pointInRing(p, container)) inside++; });
    return inside >= 3;
  }

  /* Classify flat Clipper rings into outer/holes by nesting depth. */
  function pathsToPolys(ringsMm) {
    var rings = ringsMm.map(function (r) { return cleanRing(r); })
      .filter(function (r) { return r.length >= 3 && Math.abs(signedArea(r)) > 0.004; });
    var depth = rings.map(function (r, i) {
      var d = 0;
      for (var j = 0; j < rings.length; j++) {
        if (i !== j && ringInsideRing(r, rings[j])) d++;
      }
      return d;
    });
    var polys = [];
    var outerIndex = {}; // ring index -> polys index
    rings.forEach(function (r, i) {
      if (depth[i] % 2 === 0) {
        outerIndex[i] = polys.length;
        polys.push({ outer: normalizeRing(r, true), holes: [] });
      }
    });
    rings.forEach(function (r, i) {
      if (depth[i] % 2 === 1) {
        // hole belongs to the smallest-area outer containing it at depth-1
        var best = -1, bestArea = Infinity;
        rings.forEach(function (o, j) {
          if (depth[j] === depth[i] - 1 && ringInsideRing(r, o)) {
            var a = Math.abs(signedArea(o));
            if (a < bestArea) { bestArea = a; best = j; }
          }
        });
        if (best >= 0 && outerIndex[best] !== undefined) {
          polys[outerIndex[best]].holes.push(normalizeRing(r, false));
        }
      }
    });
    return polys;
  }

  function offsetPolys(polys, deltaMm) {
    polys = normalizePolys(polys);
    if (!polys.length) return [];
    if (!deltaMm) return polys;
    var cpo = new ClipperLib.ClipperOffset(2.0, 0.05 * SCALE);
    cpo.AddPaths(polysToPaths(polys), ClipperLib.JoinType.jtRound,
      ClipperLib.EndType.etClosedPolygon);
    var sol = [];
    cpo.Execute(sol, Math.round(deltaMm * SCALE));
    return normalizePolys(pathsToPolys(fromClipper(sol)));
  }

  function unionPolys(polys) {
    var paths = polysToPaths(polys);
    if (!paths.length) return [];
    var clipper = new ClipperLib.Clipper();
    clipper.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
    var sol = [];
    clipper.Execute(ClipperLib.ClipType.ctUnion, sol,
      ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    return normalizePolys(pathsToPolys(fromClipper(sol)));
  }

  function differencePolys(a, b) {
    var subj = polysToPaths(a), clip = polysToPaths(b);
    if (!subj.length) return [];
    var clipper = new ClipperLib.Clipper();
    clipper.AddPaths(subj, ClipperLib.PolyType.ptSubject, true);
    if (clip.length) clipper.AddPaths(clip, ClipperLib.PolyType.ptClip, true);
    var sol = [];
    clipper.Execute(ClipperLib.ClipType.ctDifference, sol,
      ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    return normalizePolys(pathsToPolys(fromClipper(sol)));
  }

  /* Outermost rings only (used for the preside frame outline). */
  function outerRings(polys) {
    return normalizePolys(polys).map(function (p) { return p.outer; });
  }

  function ringPerimeter(pts) {
    var s = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      s += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    return s;
  }

  function polysPerimeter(polys) {
    var s = 0;
    normalizePolys(polys).forEach(function (poly) {
      s += ringPerimeter(poly.outer);
      poly.holes.forEach(function (h) { s += ringPerimeter(h); });
    });
    return s;
  }

  function bboxOfPolys(polys) {
    var b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    normalizePolys(polys).forEach(function (poly) {
      [poly.outer].concat(poly.holes).forEach(function (ring) {
        ring.forEach(function (p) {
          if (p[0] < b.minX) b.minX = p[0];
          if (p[0] > b.maxX) b.maxX = p[0];
          if (p[1] < b.minY) b.minY = p[1];
          if (p[1] > b.maxY) b.maxY = p[1];
        });
      });
    });
    return b;
  }

  function mapPolys(polys, fn) {
    return normalizePolys(polys).map(function (poly) {
      return {
        outer: poly.outer.map(fn),
        holes: poly.holes.map(function (h) { return h.map(fn); })
      };
    });
  }

  function translatePolys(polys, dx, dy) {
    return mapPolys(polys, function (p) { return [p[0] + dx, p[1] + dy]; });
  }

  function scalePolys(polys, sx, sy, cx, cy) {
    cx = cx || 0; cy = cy || 0;
    return mapPolys(polys, function (p) {
      return [cx + (p[0] - cx) * sx, cy + (p[1] - cy) * sy];
    });
  }

  /* Closed-ring Douglas–Peucker simplification. */
  function simplifyRing(pts, tol) {
    var r = cleanRing(pts);
    if (r.length <= 4 || !tol) return r;
    var closed = r.concat([r[0]]);
    var keep = new Array(closed.length).fill(false);
    keep[0] = keep[closed.length - 1] = true;
    var stack = [[0, closed.length - 1]];
    while (stack.length) {
      var seg = stack.pop(), a = seg[0], b = seg[1];
      var pa = closed[a], pb = closed[b];
      var dx = pb[0] - pa[0], dy = pb[1] - pa[1];
      var len = Math.hypot(dx, dy) || 1e-12;
      var maxD = -1, maxI = -1;
      for (var i = a + 1; i < b; i++) {
        var p = closed[i];
        var d = Math.abs((p[0] - pa[0]) * dy - (p[1] - pa[1]) * dx) / len;
        if (d > maxD) { maxD = d; maxI = i; }
      }
      if (maxD > tol) {
        keep[maxI] = true;
        stack.push([a, maxI], [maxI, b]);
      }
    }
    var out = [];
    for (var i2 = 0; i2 < closed.length - 1; i2++) if (keep[i2]) out.push(closed[i2]);
    return out.length >= 3 ? out : r;
  }

  function simplifyPolys(polys, tol) {
    if (!tol) return normalizePolys(polys);
    return normalizePolys(polys.map(function (poly) {
      return {
        outer: simplifyRing(poly.outer, tol),
        holes: poly.holes.map(function (h) { return simplifyRing(h, tol); })
      };
    }));
  }

  function rectPoly(x0, y0, x1, y1) {
    return [{ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] }];
  }

  function circlePoly(cx, cy, r, seg) {
    var pts = [];
    var n = seg || 96;
    for (var i = 0; i < n; i++) {
      var a = 2 * Math.PI * i / n;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return [{ outer: pts, holes: [] }];
  }

  /* Chaikin corner-cutting smoothing (closed rings), iterations rounds. */
  function chaikinRing(pts, iterations) {
    var ring = cleanRing(pts);
    for (var it = 0; it < (iterations || 0); it++) {
      if (ring.length < 3) break;
      var out = [];
      for (var i = 0; i < ring.length; i++) {
        var p = ring[i], q = ring[(i + 1) % ring.length];
        out.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]]);
        out.push([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
      }
      ring = out;
    }
    return ring;
  }

  function smoothPolys(polys, iterations) {
    return normalizePolys(polys.map(function (poly) {
      return {
        outer: chaikinRing(poly.outer, iterations),
        holes: poly.holes.map(function (h) { return chaikinRing(h, iterations); })
      };
    }));
  }

  /* Bend flat layout around a horizontal arc axis through (cx, cy).
     Baseline (dy=0) maps onto circle radius R; edges lift (smile). */
  function bendPolys(polys, radius, cx, cy) {
    if (!radius || radius <= 0) return normalizePolys(polys);
    return mapPolys(polys, function (p) {
      var dx = p[0] - cx, dy = p[1] - cy;
      var th = dx / radius;
      var rho = radius - dy;
      return [cx + rho * Math.sin(th), cy + radius - rho * Math.cos(th)];
    });
  }

  var api = {
    SCALE: SCALE,
    signedArea: signedArea,
    cleanRing: cleanRing,
    normalizeRing: normalizeRing,
    normalizePolys: normalizePolys,
    clonePolys: clonePolys,
    polysToPaths: polysToPaths,
    pathsToPolys: pathsToPolys,
    offsetPolys: offsetPolys,
    unionPolys: unionPolys,
    differencePolys: differencePolys,
    outerRings: outerRings,
    ringPerimeter: ringPerimeter,
    polysPerimeter: polysPerimeter,
    bboxOfPolys: bboxOfPolys,
    translatePolys: translatePolys,
    scalePolys: scalePolys,
    simplifyRing: simplifyRing,
    simplifyPolys: simplifyPolys,
    rectPoly: rectPoly,
    circlePoly: circlePoly,
    chaikinRing: chaikinRing,
    smoothPolys: smoothPolys,
    bendPolys: bendPolys,
    pointInRing: pointInRing,
    ringInsideRing: ringInsideRing
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.LitGeom = api;
})(typeof window !== "undefined" ? window : globalThis);
