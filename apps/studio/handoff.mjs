import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Kandidat file handoff dari plugin LetterLabs Send.
 * Plugin menulis ke %TEMP%\LetterLabsSend\job.dxf (Windows).
 * Dari WSL, file itu terlihat di /mnt/c/Users/<user>/AppData/Local/Temp/...
 */
export function handoffCandidates() {
  const out = [];
  if (process.env.LETTERLABS_HANDOFF) {
    out.push(process.env.LETTERLABS_HANDOFF);
  }
  out.push(path.join(here, "public", "handoff", "job.dxf"));
  for (const key of ["TEMP", "TMP", "TMPDIR"]) {
    if (process.env[key]) {
      out.push(path.join(process.env[key], "LetterLabsSend", "job.dxf"));
    }
  }
  if (process.platform !== "win32") {
    for (const base of ["/mnt/c/Users"]) {
      try {
        for (const user of fs.readdirSync(base)) {
          out.push(path.join(base, user, "AppData", "Local", "Temp", "LetterLabsSend", "job.dxf"));
        }
      } catch {
        // Bukan WSL atau folder Users tidak tersedia.
      }
    }
    out.push("/tmp/opencode/letterlabs-handoff/job.dxf");
  }
  return out;
}

/** File handoff terbaru yang ada dan tidak kosong. */
export function findHandoffFile() {
  let best = null;
  let bestTime = -1;
  for (const file of handoffCandidates()) {
    try {
      const st = fs.statSync(file);
      if (st.isFile() && st.size > 0 && st.mtimeMs > bestTime) {
        best = file;
        bestTime = st.mtimeMs;
      }
    } catch {
      // Lewati kandidat yang tidak ada.
    }
  }
  return best;
}
