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
        dot_ = makeCursor(0);
        blank_ = makeCursor(1);
        bamboo_ = makeCursor(2);
        if (!dot_ || !blank_ || !bamboo_) return false;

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

    // target: 0 = system cursor restored, 1 = red laser dot, 2 = blank hidden cursor (dragging), 3 = green bamboo sprout cursor (panda)
    void set(int target) {
        if (mode_ == target) return;
        if (target == 0) {
            if (restoreScheme()) {
                if (active) ResetEvent(active);
                mode_ = 0;
            }
            return;
        }
        if (!dot_ || !blank_ || !bamboo_) return;
        if (active) SetEvent(active);
        mode_ = target;
        HCURSOR src = (target == 2) ? blank_ : ((target == 3) ? bamboo_ : dot_);
        static constexpr DWORD kIds[] = {
            32512, 32513, 32514, 32515, 32516,
            32642, 32643, 32644, 32645, 32646,
            32648, 32649, 32650, 32651
        };
        for (DWORD id : kIds) {
            HCURSOR copy = CopyCursor(src);
            if (copy && !SetSystemCursor(copy, id)) {
                DestroyCursor(copy);
            }
        }
    }

    ~Laser() {
        set(0);
        if (dot_) DestroyCursor(dot_);
        if (blank_) DestroyCursor(blank_);
        if (bamboo_) DestroyCursor(bamboo_);
        if (guard) CloseHandle(guard);
        if (active) CloseHandle(active);
    }

private:
    // kind: 0 = red laser dot, 1 = blank hidden, 2 = green bamboo sprout/leaf dot
    static HCURSOR makeCursor(int kind) {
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
        PatBlt(dc, 0, 0, n, n, kind == 1 ? WHITENESS : BLACKNESS);
        SelectObject(dc, old);
        DeleteDC(dc);

        auto* px = static_cast<DWORD*>(data);
        const double invScale = 32.0 / n;
        for (int y = 0; y < n; ++y) {
            for (int x = 0; x < n; ++x) {
                double dx = (x - n / 2.0) * invScale;
                double dy = (y - n / 2.0) * invScale;
                double r = std::hypot(dx, dy);
                if (kind == 1) {
                    px[y * n + x] = 0;
                } else if (kind == 0) {
                    int a = r <= 5.0 ? 255 : static_cast<int>(std::max(0.0, 12.0 - r) * 17.0);
                    int w = (r < 1.1 || (r > 3.5 && r <= 5.0)) ? a : 0;
                    px[y * n + x] = (static_cast<DWORD>(a) << 24) | (static_cast<DWORD>(a) << 16) |
                                    (static_cast<DWORD>(w) << 8) | static_cast<DWORD>(w);
                } else {
                    // Glowing emerald-green bamboo sprout & twin leaf tip centered on hotspot (n/2, n/2)
                    auto leafDist = [](double px0, double py0, double ang, double len, double wid) {
                        double ca = std::cos(-ang), sa = std::sin(-ang);
                        double lx = px0 * ca - py0 * sa;
                        double ly = px0 * sa + py0 * ca;
                        if (lx < -0.5 || lx > len) return 99.0;
                        double u = std::clamp(lx / len, 0.0, 1.0);
                        double profile = std::sin(u * 3.14159265) * wid;
                        return std::fabs(ly) - profile;
                    };
                    double dLeaf1 = leafDist(dx - 0.5, dy + 0.8, -0.78, 8.2, 2.7);
                    double dLeaf2 = leafDist(dx + 0.5, dy + 0.8, -2.36, 6.8, 2.2);
                    double dLeaf = std::min(dLeaf1, dLeaf2);
                    double dStem = (dy >= -1.0 && dy <= 4.0) ? (std::fabs(dx) - 1.15) : 99.0;
                    double dDot = r - 4.2;
                    double dShape = std::min({ dLeaf, dStem, dDot });

                    int a = 0, rr = 0, gg = 0, bb = 0;
                    if (r < 1.3) {
                        // Crisp white exact-click center dot
                        a = 255; rr = 255; gg = 255; bb = 255;
                    } else if (dShape <= 0.0) {
                        a = 255;
                        if (dShape > -1.05) {
                            // Deep forest-green crisp outline
                            rr = 43; gg = 109; bb = 48;
                        } else if (dLeaf1 < 0.0 && dy < -3.0) {
                            // Bright tender sprout highlight
                            rr = 165; gg = 228; bb = 136;
                        } else {
                            // Emerald bamboo green
                            rr = 78; gg = 184; bb = 81;
                        }
                    } else if (r <= 9.5) {
                        // Soft emerald halo around hotspot
                        double glow = std::max(0.0, (9.5 - r) / 5.3);
                        a = static_cast<int>(std::lround(glow * glow * 115.0));
                        rr = 92; gg = 210; bb = 102;
                    }
                    // Premultiplied ARGB
                    int pr = (rr * a + 127) / 255;
                    int pg = (gg * a + 127) / 255;
                    int pb = (bb * a + 127) / 255;
                    px[y * n + x] = (static_cast<DWORD>(a) << 24) | (static_cast<DWORD>(pr) << 16) |
                                    (static_cast<DWORD>(pg) << 8) | static_cast<DWORD>(pb);
                }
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
    HCURSOR bamboo_ = nullptr;
    int mode_ = 0;
};

} // namespace cc
