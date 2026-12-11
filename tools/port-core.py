#!/usr/bin/env python3
"""Port packages/core/js/*.js (UMD) -> src/*.ts (ESM) mechanically.

Strategy: unwrap the IIFE into createApi(global), replace the
Node/browser require-global loading block with a real ESM import,
replace the UMD footer with `export default api`. Bodies unchanged.
Run from packages/core/:  python3 ../tools/port-core.py
"""
from pathlib import Path

CORE = Path(__file__).resolve().parent.parent / "packages" / "core"


def transform(src, dst, import_lines, subs):
    t = (CORE / src).read_text()
    orig = t
    assert "(function (global) {" in t, dst
    t = t.replace("(function (global) {", "function createApi(global: any): any {", 1)
    for old, new in subs:
        assert old in t, f"{dst}: pattern not found: {old[:70]!r}"
        t = t.replace(old, new, 1)
    t = import_lines + "\n// @ts-nocheck -- port JS->TS tahap 1; typing bertahap berikutnya.\n" + t
    (CORE / dst).write_text(t)
    print(dst, "ok, delta chars:", len(t) - len(orig))


def main():
    transform(
        "js/geometry.js", "src/geometry.ts",
        'import ClipperLib from "../vendor/clipper.js";',
        [
            (
                """  var ClipperLib;
  if (typeof module !== "undefined" && module.exports) {
    ClipperLib = require("../vendor/clipper.js");
  } else {
    ClipperLib = global.ClipperLib;
  }
  if (!ClipperLib) throw new Error("ClipperLib not loaded");""",
                """  if (!ClipperLib) throw new Error("ClipperLib not loaded");""",
            ),
            (
                """  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.LitGeom = api;
})(typeof window !== "undefined" ? window : globalThis);""",
                """  return api;
}
const api = createApi(globalThis as any);
(globalThis as any).LitGeom = api;
export default api;""",
            ),
        ],
    )
    transform(
        "js/dxf.js", "src/dxf.ts",
        'import LitGeom from "./geometry.js";',
        [
            (
                """  var LitGeom = (typeof module !== "undefined" && module.exports)
    ? require("./geometry.js") : global.LitGeom;""",
                """  // LitGeom diimpor di atas (ESM).""",
            ),
            (
                """  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.LitDXF = api;
})(typeof window !== "undefined" ? window : globalThis);""",
                """  return api;
}
const api = createApi(globalThis as any);
(globalThis as any).LitDXF = api;
export default api;""",
            ),
        ],
    )
    transform(
        "js/gcode.js", "src/gcode.ts",
        'import G from "./geometry.js";',
        [
            (
                """  var G = (typeof module !== "undefined" && module.exports)
    ? require("./geometry.js") : global.LitGeom;
  if (!G) throw new Error("LitGeom (geometry.js) not loaded");""",
                """  if (!G) throw new Error("LitGeom (geometry.js) not loaded");""",
            ),
            (
                """  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.LitGcode = api;
})(typeof window !== "undefined" ? window : globalThis);""",
                """  return api;
}
const api = createApi(globalThis as any);
(globalThis as any).LitGcode = api;
export default api;""",
            ),
        ],
    )
    print("transform done")


if __name__ == "__main__":
    main()
