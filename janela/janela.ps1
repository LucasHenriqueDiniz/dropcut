# janela.ps1 <pasta> [-mostrar]    Monta a janela de salvar do Windows passo a passo, como o DropCut faz, e diz o que cada passo devolve. Sem -mostrar, nada aparece na tela.
param([Parameter(Mandatory)][string]$pasta, [switch]$mostrar)
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading;
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct Spec { [MarshalAs(UnmanagedType.LPWStr)] public string name; [MarshalAs(UnmanagedType.LPWStr)] public string spec; }
[ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IFileDialog {
  [PreserveSig] int Show(IntPtr parent);
  [PreserveSig] int SetFileTypes(uint n, [MarshalAs(UnmanagedType.LPArray)] Spec[] types);
  [PreserveSig] int SetFileTypeIndex(uint i); [PreserveSig] int GetFileTypeIndex(out uint i);
  [PreserveSig] int Advise(IntPtr e, out uint c); [PreserveSig] int Unadvise(uint c);
  [PreserveSig] int SetOptions(uint o); [PreserveSig] int GetOptions(out uint o);
  [PreserveSig] int SetDefaultFolder(IntPtr i); [PreserveSig] int SetFolder(IntPtr i); [PreserveSig] int GetFolder(out IntPtr i); [PreserveSig] int GetCurrentSelection(out IntPtr i);
  [PreserveSig] int SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); [PreserveSig] int GetFileName(out IntPtr n);
  [PreserveSig] int SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); [PreserveSig] int SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t); [PreserveSig] int SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
  [PreserveSig] int GetResult(out IntPtr i); [PreserveSig] int AddPlace(IntPtr i, int p);
  [PreserveSig] int SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string e); [PreserveSig] int Close(int hr);
}
public static class Janela {
  [DllImport("ole32.dll")] static extern int CoCreateInstance(ref Guid c, IntPtr o, uint ctx, ref Guid i, out IntPtr p);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string p, IntPtr b, ref Guid i, out IntPtr o);
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  static string where = "comeco"; static readonly List<string> said = new List<string>();
  static bool Did(string name, Stopwatch w, int hr) { lock (said) said.Add(name + ": 0x" + hr.ToString("X8") + ", " + w.ElapsedMilliseconds + " ms"); w.Restart(); return hr >= 0; }
  static void Run(string folder, bool show) {
    var w = Stopwatch.StartNew(); Guid cls = new Guid("C0B4E2F3-BA21-4773-8DBA-335EC946EB8B"), iid = new Guid("84bccd23-5fde-4cdb-aea4-af64b83d78ab"), item = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"); IntPtr p;
    where = "criar"; if (!Did("criar", w, CoCreateInstance(ref cls, IntPtr.Zero, 1, ref iid, out p))) return;
    var d = (IFileDialog)Marshal.GetObjectForIUnknown(p);
    where = "extensao"; Did("extensao", w, d.SetDefaultExtension("mp4"));
    where = "tipos"; Did("tipos", w, d.SetFileTypes(1, new[] { new Spec { name = "Video", spec = "*.mp4" } }));
    IntPtr f; where = "achar a pasta"; if (Did("achar a pasta", w, SHCreateItemFromParsingName(folder, IntPtr.Zero, ref item, out f))) { where = "pasta"; Did("pasta", w, d.SetFolder(f)); }
    where = "nome"; Did("nome", w, d.SetFileName("10mb_teste.mp4"));
    if (show) { where = "mostrar"; Did("mostrar (0x800704C7 = cancelada)", w, d.Show(IntPtr.Zero)); }
    where = "fim";
  }
  static Dictionary<IntPtr, string> Windows() { var all = new Dictionary<IntPtr, string>(); EnumWindows((h, _) => { var s = new StringBuilder(256); GetClassName(h, s, 256); uint id; GetWindowThreadProcessId(h, out id); string n = "?"; try { n = Process.GetProcessById((int)id).ProcessName; } catch { } all[h] = s + " de " + n + (id == Process.GetCurrentProcess().Id ? " (este)" : "") + (IsWindowVisible(h) ? ", visivel" : ", escondida"); return true; }, IntPtr.Zero); return all; }
  public static string Testa(string folder, bool show) {
    var before = Windows(); var t = new Thread(() => Run(folder, show)); t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start();
    if (show && !t.Join(6000)) {
      foreach (var x in Windows()) if (!before.ContainsKey(x.Key)) said.Add("janela nova: " + x.Value);
      uint me = (uint)Process.GetCurrentProcess().Id; EnumWindows((h, _) => { uint id; GetWindowThreadProcessId(h, out id); var s = new StringBuilder(256); GetClassName(h, s, 256); if (id == me && s.ToString() == "#32770") PostMessage(h, 0x111, (IntPtr)2, IntPtr.Zero); return true; }, IntPtr.Zero);
    }
    bool ok = t.Join(20000); lock (said) return string.Join("\n", said.ToArray()) + "\n" + (ok ? "terminou" : "TRAVOU em: " + where);
  }
}
'@
[Janela]::Testa($pasta, [bool]$mostrar)
