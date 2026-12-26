#include "settings.h"
#include <windows.h>
#include <shlobj.h>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cwchar>

namespace cc {
namespace {

constexpr const wchar_t* kRunSubKey = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
constexpr const wchar_t* kStartupApprovedSubKey = L"Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run";
constexpr const wchar_t* kAutoStartValue = L"CatCursorNative";

std::wstring quotedExePath() {
    wchar_t exe[MAX_PATH]{};
    DWORD n = GetModuleFileNameW(nullptr, exe, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) return L"";
    return std::wstring(L"\"") + exe + L"\"";
}

} // namespace

bool isAutoStartEnabled() {
    std::wstring expected = quotedExePath();
    if (expected.empty()) return false;
    HKEY key = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, kRunSubKey, 0, KEY_QUERY_VALUE, &key) != ERROR_SUCCESS) {
        return false;
    }
    wchar_t buf[MAX_PATH + 16]{};
    DWORD type = 0;
    DWORD size = sizeof(buf);
    LONG res = RegQueryValueExW(key, kAutoStartValue, nullptr, &type,
                                reinterpret_cast<LPBYTE>(buf), &size);
    RegCloseKey(key);
    if (res != ERROR_SUCCESS || type != REG_SZ) return false;
    buf[_countof(buf) - 1] = L'\0';
    return _wcsicmp(buf, expected.c_str()) == 0;
}

bool setAutoStart(bool enable) {
    HKEY key = nullptr;
    if (enable) {
        std::wstring cmd = quotedExePath();
        if (cmd.empty()) return false;
        if (RegCreateKeyExW(HKEY_CURRENT_USER, kRunSubKey, 0, nullptr, 0,
                            KEY_SET_VALUE, nullptr, &key, nullptr) != ERROR_SUCCESS) {
            return false;
        }
        DWORD bytes = static_cast<DWORD>((cmd.size() + 1) * sizeof(wchar_t));
        LONG res = RegSetValueExW(key, kAutoStartValue, 0, REG_SZ,
                                  reinterpret_cast<const BYTE*>(cmd.c_str()), bytes);
        RegCloseKey(key);
        if (res != ERROR_SUCCESS) return false;

        // Clear any stale disabled override left by Task Manager.
        HKEY approved = nullptr;
        if (RegOpenKeyExW(HKEY_CURRENT_USER, kStartupApprovedSubKey, 0,
                          KEY_SET_VALUE, &approved) == ERROR_SUCCESS) {
            RegDeleteValueW(approved, kAutoStartValue);
            RegCloseKey(approved);
        }
        return true;
    }

    if (RegOpenKeyExW(HKEY_CURRENT_USER, kRunSubKey, 0, KEY_SET_VALUE, &key) != ERROR_SUCCESS) {
        return true;
    }
    LONG res = RegDeleteValueW(key, kAutoStartValue);
    RegCloseKey(key);
    return res == ERROR_SUCCESS || res == ERROR_FILE_NOT_FOUND;
}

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
            if (std::strcmp(line, "orange") == 0) s.skin = Skin::Orange;
            else if (std::strcmp(line, "panda") == 0) s.skin = Skin::Panda;
            else s.skin = Skin::Black;
        } else if (idx == 1) {
            int sz = std::atoi(line);
            if (sz == 55 || sz == 78 || sz == 116) s.size = sz;
        } else if (idx == 2) {
            s.ultraLowPower = (std::strcmp(line, "1") == 0);
        } else if (idx == 3) {
            s.keepPointer = (std::strcmp(line, "1") == 0);
        } else if (idx == 4) {
            int op = std::atoi(line);
            if (op >= 10 && op <= 100) s.opacity = op;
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
    const char* skinName = (s.skin == Skin::Orange) ? "orange" : ((s.skin == Skin::Panda) ? "panda" : "black");
    fprintf(f, "%s\n%d\n%d\n%d\n%d\n",
            skinName,
            s.size,
            s.ultraLowPower ? 1 : 0,
            s.keepPointer ? 1 : 0,
            std::clamp(s.opacity, 10, 100));
    fclose(f);
}

} // namespace cc
