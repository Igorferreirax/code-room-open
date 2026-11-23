namespace CodeRoom {
  using System;
  using System.Collections.Generic;
  using System.Runtime.InteropServices;

  public static class IconeJanela {
    [StructLayout(LayoutKind.Sequential)]
    struct PropertyKey {
      public Guid fmtid;
      public uint pid;
      public PropertyKey(uint id) {
        fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); pid = id;
      }
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PropVariant {
      public ushort vt, r1, r2, r3;
      public IntPtr ptr, padding;
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface PropertyStore {
      int GetCount(out uint count);
      int GetAt(uint index, out PropertyKey key);
      [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
      [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant value);
      int Commit();
    }

    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr window, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out PropertyStore store);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant value);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadImage(IntPtr module, string file, uint type, int width, int height, uint flags);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icon);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int metric);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr window, uint msg, IntPtr arg, IntPtr data, uint flags, uint timeout, out IntPtr result);

    sealed class WindowState {
      public DateTime Next;
      public readonly string[] PreviousProperties = new string[4];
      public readonly IntPtr[] PreviousIcons = new IntPtr[2];
      public bool PropertiesRead;
    }

    static readonly uint[] propertyIds = { 2, 3, 4, 5 };
    static readonly IntPtr[] icons = new IntPtr[2];
    static readonly Dictionary<IntPtr, WindowState> windows = new Dictionary<IntPtr, WindowState>();
    static string[] properties;

    public static void Configure(string path, int port, string relaunch) {
      properties = new[] { relaunch, path + ",0", "Code Room", "CodeRoom.Desktop." + port };
      icons[0] = LoadImage(IntPtr.Zero, path, 1, GetSystemMetrics(49), GetSystemMetrics(50), 0x10);
      icons[1] = LoadImage(IntPtr.Zero, path, 1, GetSystemMetrics(11), GetSystemMetrics(12), 0x10);
    }

    static PropertyStore Open(IntPtr hwnd) {
      Guid iid = typeof(PropertyStore).GUID;
      PropertyStore store;
      return SHGetPropertyStoreForWindow(hwnd, ref iid, out store) == 0 ? store : null;
    }

    static string Read(PropertyStore store, uint id) {
      PropertyKey key = new PropertyKey(id);
      PropVariant v;
      if (store.GetValue(ref key, out v) < 0) return null;
      try { return v.vt == 31 ? Marshal.PtrToStringUni(v.ptr) : null; }
      finally { PropVariantClear(ref v); }
    }

    static void Write(PropertyStore store, uint id, string value) {
      PropertyKey key = new PropertyKey(id);
      PropVariant v = new PropVariant();
      if (value != null) { v.vt = 31; v.ptr = Marshal.StringToCoTaskMemUni(value); }
      try { store.SetValue(ref key, ref v); }
      finally { PropVariantClear(ref v); }
    }

    static IntPtr GetIcon(IntPtr window, int size) {
      IntPtr value;
      SendMessageTimeout(window, 0x007f, new IntPtr(size), IntPtr.Zero, 2, 50, out value);
      return value;
    }

    static void SetIcon(IntPtr window, int size, IntPtr value) {
      IntPtr ignored;
      SendMessageTimeout(window, 0x0080, new IntPtr(size), value, 2, 50, out ignored);
    }

    public static void Apply(IntPtr hwnd) {
      if (properties == null) return;
      DateTime now = DateTime.UtcNow;
      WindowState state;
      if (!windows.TryGetValue(hwnd, out state)) {
        foreach (IntPtr previous in new List<IntPtr>(windows.Keys))
          if (!IsWindow(previous)) windows.Remove(previous);
        state = new WindowState();
        for (int i = 0; i < icons.Length; i++) state.PreviousIcons[i] = GetIcon(hwnd, i);
        windows.Add(hwnd, state);
      }
      if (state.Next > now) return;
      state.Next = now.AddSeconds(3);
      if (icons[0] != IntPtr.Zero && GetIcon(hwnd, 0) != icons[0]) SetIcon(hwnd, 0, icons[0]);
      if (icons[1] != IntPtr.Zero && GetIcon(hwnd, 1) != icons[1]) SetIcon(hwnd, 1, icons[1]);
      PropertyStore store = Open(hwnd);
      if (store == null) return;
      try {
        if (!state.PropertiesRead) {
          for (int i = 0; i < propertyIds.Length; i++) state.PreviousProperties[i] = Read(store, propertyIds[i]);
          state.PropertiesRead = true;
        }
        // O ID é gravado por último para o Windows usar as propriedades de reabertura.
        for (int i = 0; i < propertyIds.Length; i++)
          if (Read(store, propertyIds[i]) != properties[i]) Write(store, propertyIds[i], properties[i]);
      } finally { Marshal.ReleaseComObject(store); }
    }

    public static void Close() {
      foreach (KeyValuePair<IntPtr, WindowState> row in windows) {
        if (!IsWindow(row.Key)) continue;
        for (int i = 0; i < icons.Length; i++)
          if (icons[i] != IntPtr.Zero && GetIcon(row.Key, i) == icons[i]) SetIcon(row.Key, i, row.Value.PreviousIcons[i]);
        PropertyStore store = row.Value.PropertiesRead ? Open(row.Key) : null;
        if (store == null) continue;
        try {
          for (int i = 0; i < propertyIds.Length; i++)
            if (Read(store, propertyIds[i]) == properties[i]) Write(store, propertyIds[i], row.Value.PreviousProperties[i]);
        } finally { Marshal.ReleaseComObject(store); }
      }
      windows.Clear();
      for (int i = 0; i < icons.Length; i++)
        if (icons[i] != IntPtr.Zero) { DestroyIcon(icons[i]); icons[i] = IntPtr.Zero; }
      properties = null;
    }
  }
}
