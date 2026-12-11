using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

namespace LetterLabsSend
{
    // Docker "LetterLabs Send" untuk CorelDRAW X7+ (.NET Framework 4.8).
    // Alur: pilih objek -> pilih style -> Send. Seleksi diekspor ke DXF
    // di %TEMP%\LetterLabsSend\job.dxf lalu LetterLabs Studio dibuka
    // dengan parameter handoff file=&style=&lang=id.
    [Guid("7B3F2E1A-4C5D-4E6F-9A8B-1C2D3E4F5A6B")]
    [ProgId("LetterLabsSend.Docker")]
    [ComVisible(true)]
    public class Docker
    {
        private const string StudioUrl = "http://localhost:4173/";

        public string Name { get { return "LetterLabs Send"; } }

        public void SendToLetterLabs(string styleId)
        {
            try
            {
                dynamic corel = Marshal.GetActiveObject("CorelDRAW.Application");
                dynamic doc = corel.ActiveDocument;
                if (doc == null) return;
                dynamic sel = doc.SelectionRange;
                if (sel == null || sel.Count == 0) return;

                string dir = Path.Combine(Path.GetTempPath(), "LetterLabsSend");
                Directory.CreateDirectory(dir);
                string file = Path.Combine(dir, "job.dxf");
                doc.Export(file, 6, null); // cdrDXF

                string url = StudioUrl + "?handoffFile=" + Uri.EscapeDataString(file)
                    + "&style=" + Uri.EscapeDataString(styleId ?? "front-lit")
                    + "&lang=id";
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch (Exception)
            {
                // Diam: jangan ganggu CorelDRAW; fallback Export DXF manual.
            }
        }
    }
}
