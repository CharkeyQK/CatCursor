#include "settings.h"
#include <windows.h>
#include <shlobj.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace cc {

std::wstring getDataFolder() {
    wchar_t base[MAX_PATH]{};
    if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA, nullptr, 0, base))) {
        std::wstring dir = std::wstring(base) + L"\\CatCursorNative";
        CreateDirectoryW(dir.c_str(), nullptr);
        return dir;
    }
    return L".";
}

AppSettings loadSettings() {
    AppSettings s;
    std::wstring path = getDataFolder() + L"\\preferences.txt";
    FILE* f = _wfopen(path.c_str(), L"r");
    if (!f) return s;
    char line[64];
    int idx = 0;
    while (fgets(line, sizeof(line), f)) {
        size_t len = std::strlen(line);
        while (len > 0 && (line[len - 1] == '\r' || line[len - 1] == '\n')) line[--len] = '\0';
        if (idx == 0) {
            s.orange = (std::strcmp(line, "orange") == 0);
        } else if (idx == 1) {
            int sz = std::atoi(line);
            if (sz == 55 || sz == 78 || sz == 116) s.size = sz;
        } else if (idx == 2) {
            s.ultraLowPower = (std::strcmp(line, "1") == 0);
        } else if (idx == 3) {
            s.keepPointer = (std::strcmp(line, "1") == 0);
        }
        ++idx;
    }
    fclose(f);
    return s;
}

void saveSettings(const AppSettings& s) {
    std::wstring path = getDataFolder() + L"\\preferences.txt";
    FILE* f = _wfopen(path.c_str(), L"w");
    if (!f) return;
    fprintf(f, "%s\n%d\n%d\n%d\n",
            s.orange ? "orange" : "black",
            s.size,
            s.ultraLowPower ? 1 : 0,
            s.keepPointer ? 1 : 0);
    fclose(f);
}

} // namespace cc
