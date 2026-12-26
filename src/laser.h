#pragma once
#include <windows.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdint>

namespace cc {

inline bool restoreScheme() {
    return SystemParametersInfoW(SPI_SETCURSORS, 0, nullptr, 0) != FALSE;
}

// Inherit parent process & active event handles directly rather than re-opening by PID.
// Runs before COM/WIC initialization so the watchdog stays ultra-tiny (~0% CPU, minimal RAM).
inline int guardMain(const wchar_t* args) {
    unsigned long long parentVal = 0;
    unsigned long long activeVal = 0;
    if (swscanf(args, L"--guard %llx %llx", &parentVal, &activeVal) != 2) return 1;
    HANDLE parent = reinterpret_cast<HANDLE>(static_cast<uintptr_t>(parentVal));
    HANDLE active = reinterpret_cast<HANDLE>(static_cast<uintptr_t>(activeVal));
    if (!parent || !active) return 1;
    if (WaitForSingleObject(parent, INFINITE) == WAIT_OBJECT_0 &&
        WaitForSingleObject(active, 0) == WAIT_OBJECT_0) {
        restoreScheme();
    }
    CloseHandle(parent);
    CloseHandle(active);
    return 0;
}

class Laser {
public:
    HANDLE active = nullptr;
    HANDLE guard = nullptr;

    bool init() {
        dot_ = makeCursor(false);
        blank_ = makeCursor(true);
        if (!dot_ || !blank_) return false;

        SECURITY_ATTRIBUTES sa{ sizeof(sa), nullptr, TRUE };
        active = CreateEventW(&sa, TRUE, FALSE, nullptr);
        HANDLE parent = OpenProcess(SYNCHRONIZE, TRUE, GetCurrentProcessId());
        if (!active || !parent) {
            if (parent) CloseHandle(parent);
            return false;
        }

        wchar_t exe[MAX_PATH]{};
        GetModuleFileNameW(nullptr, exe, MAX_PATH);
        wchar_t cmd[MAX_PATH + 96]{};
        swprintf(cmd, _countof(cmd), L"\"%s\" --guard %llx %llx",
                 exe,
                 static_cast<unsigned long long>(reinterpret_cast<uintptr_t>(parent)),
                 static_cast<unsigned long long>(reinterpret_cast<uintptr_t>(active)));

        STARTUPINFOW si{};
        si.cb = sizeof(si);
        PROCESS_INFORMATION pi{};
        BOOL ok = CreateProcessW(exe, cmd, nullptr, nullptr, TRUE, CREATE_NO_WINDOW,
                                 nullptr, nullptr, &si, &pi);
        CloseHandle(parent);
        if (!ok) return false;
        CloseHandle(pi.hThread);
        guard = pi.hProcess;
        return true;
    }

    // target: 0 = system cursor restored, 1 = red laser dot, 2 = blank hidden cursor (dragging yarn)
    void set(int target) {
        if (mode_ == target) return;
        if (target == 0) {
            if (restoreScheme()) {
                if (active) ResetEvent(active);
                mode_ = 0;
            }
            return;
        }
        if (!dot_ || !blank_) return;
        if (active) SetEvent(active);
        mode_ = target;
        static constexpr DWORD kIds[] = {
            32512, 32513, 32514, 32515, 32516,
            32642, 32643, 32644, 32645, 32646,
            32648, 32649, 32650, 32651
        };
        for (DWORD id : kIds) {
            HCURSOR copy = CopyCursor(target == 2 ? blank_ : dot_);
            if (copy && !SetSystemCursor(copy, id)) {
                DestroyCursor(copy);
            }
        }
    }

    ~Laser() {
        set(0);
        if (dot_) DestroyCursor(dot_);
        if (blank_) DestroyCursor(blank_);
        if (guard) CloseHandle(guard);
        if (active) CloseHandle(active);
    }

private:
    static HCURSOR makeCursor(bool hidden) {
        int n = std::max(32, GetSystemMetrics(SM_CXCURSOR));
        BITMAPINFO bi{};
        bi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
        bi.bmiHeader.biWidth = n;
        bi.bmiHeader.biHeight = -n; // top-down
        bi.bmiHeader.biPlanes = 1;
        bi.bmiHeader.biBitCount = 32;
        bi.bmiHeader.biCompression = BI_RGB;

        void* data = nullptr;
        HBITMAP color = CreateDIBSection(nullptr, &bi, DIB_RGB_COLORS, &data, nullptr, 0);
        HBITMAP mask = CreateBitmap(n, n, 1, 1, nullptr);
        if (!color || !mask || !data) {
            if (color) DeleteObject(color);
            if (mask) DeleteObject(mask);
            return nullptr;
        }

        HDC dc = CreateCompatibleDC(nullptr);
        HGDIOBJ old = SelectObject(dc, mask);
        PatBlt(dc, 0, 0, n, n, hidden ? WHITENESS : BLACKNESS);
        SelectObject(dc, old);
        DeleteDC(dc);

        auto* px = static_cast<DWORD*>(data);
        for (int y = 0; y < n; ++y) {
            for (int x = 0; x < n; ++x) {
                double r = std::hypot(x - n / 2.0, y - n / 2.0) * 32.0 / n;
                int a = hidden ? 0 : (r <= 5.0 ? 255 : static_cast<int>(std::max(0.0, 12.0 - r) * 17.0));
                int w = (r < 1.1 || (r > 3.5 && r <= 5.0)) ? a : 0;
                px[y * n + x] = (static_cast<DWORD>(a) << 24) | (static_cast<DWORD>(a) << 16) |
                                (static_cast<DWORD>(w) << 8) | static_cast<DWORD>(w);
            }
        }

        ICONINFO icon{ FALSE, static_cast<DWORD>(n / 2), static_cast<DWORD>(n / 2), mask, color };
        HCURSOR c = CreateIconIndirect(&icon);
        DeleteObject(color);
        DeleteObject(mask);
        return c;
    }

    HCURSOR dot_ = nullptr;
    HCURSOR blank_ = nullptr;
    int mode_ = 0;
};

} // namespace cc
