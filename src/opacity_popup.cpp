#include "opacity_popup.h"
#include <shellscalingapi.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cwchar>

namespace cc {
namespace {

constexpr const wchar_t* kPopupClassName = L"CatCursorNative.OpacityPopup";
constexpr int kMinOpacity = 10;
constexpr int kMaxOpacity = 100;
constexpr DWORD kDwmwaUseImmersiveDarkMode = 20;
constexpr DWORD kDwmwaWindowCornerPreference = 33;
constexpr DWORD kDwmwcpRound = 2;

using DwmSetWindowAttributeFn = HRESULT(WINAPI*)(HWND, DWORD, LPCVOID, DWORD);

void applyDwmAttributes(HWND hwnd, bool dark) {
    HMODULE dwm = GetModuleHandleW(L"dwmapi.dll");
    if (!dwm) dwm = LoadLibraryW(L"dwmapi.dll");
    if (!dwm) return;
    auto fn = reinterpret_cast<DwmSetWindowAttributeFn>(
        GetProcAddress(dwm, "DwmSetWindowAttribute"));
    if (!fn) return;
    BOOL useDark = dark ? TRUE : FALSE;
    fn(hwnd, kDwmwaUseImmersiveDarkMode, &useDark, sizeof(useDark));
    DWORD corner = kDwmwcpRound;
    fn(hwnd, kDwmwaWindowCornerPreference, &corner, sizeof(corner));
}

bool queryDarkTheme() {
    HKEY key = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER,
                      L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
                      0, KEY_QUERY_VALUE, &key) != ERROR_SUCCESS) {
        return false;
    }
    DWORD val = 1;
    DWORD size = sizeof(val);
    DWORD type = 0;
    LONG res = RegQueryValueExW(key, L"AppsUseLightTheme", nullptr, &type,
                                reinterpret_cast<LPBYTE>(&val), &size);
    RegCloseKey(key);
    if (res != ERROR_SUCCESS || type != REG_DWORD) return false;
    return val == 0;
}

struct Palette {
    COLORREF bg;
    COLORREF border;
    COLORREF text;
    COLORREF muted;
    COLORREF accent;
    COLORREF track;
    COLORREF thumbFill;
    COLORREF thumbOutline;
    COLORREF tick;
};

Palette getPalette(bool dark) {
    if (dark) {
        return {
            RGB(0x2C, 0x2C, 0x2C), // bg
            RGB(0x45, 0x45, 0x45), // border
            RGB(0xF3, 0xF3, 0xF3), // text
            RGB(0xA6, 0xA6, 0xA6), // muted
            RGB(0x60, 0xCD, 0xFF), // accent
            RGB(0x5A, 0x5A, 0x5A), // track
            RGB(0x45, 0x45, 0x45), // thumbFill
            RGB(0x66, 0x66, 0x66), // thumbOutline
            RGB(0x70, 0x70, 0x70), // tick
        };
    }
    return {
        RGB(0xF9, 0xF9, 0xF9), // bg
        RGB(0xD6, 0xD6, 0xD6), // border
        RGB(0x1C, 0x1C, 0x1C), // text
        RGB(0x66, 0x66, 0x66), // muted
        RGB(0x00, 0x67, 0xC0), // accent
        RGB(0xD0, 0xD0, 0xD0), // track
        RGB(0xFF, 0xFF, 0xFF), // thumbFill
        RGB(0xBF, 0xBF, 0xBF), // thumbOutline
        RGB(0xB8, 0xB8, 0xB8), // tick
    };
}

inline uint32_t toBgra(COLORREF c) {
    return 0xFF000000u | (static_cast<uint32_t>(GetRValue(c)) << 16) |
           (static_cast<uint32_t>(GetGValue(c)) << 8) | GetBValue(c);
}

inline void blendPixel(uint32_t& dst, COLORREF src, double cov) {
    if (cov <= 0.0) return;
    if (cov >= 1.0) {
        dst = toBgra(src);
        return;
    }
    double inv = 1.0 - cov;
    uint32_t dr = (dst >> 16) & 0xFF;
    uint32_t dg = (dst >> 8) & 0xFF;
    uint32_t db = dst & 0xFF;
    uint32_t r = static_cast<uint32_t>(std::lround(dr * inv + GetRValue(src) * cov));
    uint32_t g = static_cast<uint32_t>(std::lround(dg * inv + GetGValue(src) * cov));
    uint32_t b = static_cast<uint32_t>(std::lround(db * inv + GetBValue(src) * cov));
    dst = 0xFF000000u | (r << 16) | (g << 8) | b;
}

double sdRoundedSegment(double px, double py, double x0, double x1, double cy, double r) {
    double cx = std::clamp(px, x0, x1);
    return std::hypot(px - cx, py - cy) - r;
}

inline int paramX(LPARAM lp) {
    return static_cast<int>(static_cast<short>(LOWORD(lp)));
}

inline int paramY(LPARAM lp) {
    return static_cast<int>(static_cast<short>(HIWORD(lp)));
}

} // namespace

bool OpacityPopup::init(HINSTANCE inst, HWND owner) {
    inst_ = inst;
    owner_ = owner;
    dark_ = queryDarkTheme();

    WNDCLASSEXW cls{};
    cls.cbSize = sizeof(cls);
    cls.style = CS_HREDRAW | CS_VREDRAW | CS_DROPSHADOW;
    cls.lpfnWndProc = wndProc;
    cls.hInstance = inst_;
    cls.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    cls.lpszClassName = kPopupClassName;
    if (!RegisterClassExW(&cls) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {
        return false;
    }

    hwnd_ = CreateWindowExW(
        WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
        kPopupClassName,
        L"不透明度",
        WS_POPUP,
        0, 0, 1, 1,
        owner_,
        nullptr,
        inst_,
        this);
    if (!hwnd_) return false;

    applyDwmAttributes(hwnd_, dark_);
    return true;
}

void OpacityPopup::destroy() {
    if (hwnd_) {
        if (dragging_) ReleaseCapture();
        DestroyWindow(hwnd_);
        hwnd_ = nullptr;
    }
    open_ = false;
    dragging_ = false;
    hovering_ = false;
    trackingLeave_ = false;
}

void OpacityPopup::refreshTheme() {
    bool nextDark = queryDarkTheme();
    if (nextDark != dark_) {
        dark_ = nextDark;
        if (hwnd_) applyDwmAttributes(hwnd_, dark_);
    } else if (hwnd_) {
        applyDwmAttributes(hwnd_, dark_);
    }
}

void OpacityPopup::show(POINT anchor, int opacity) {
    if (!hwnd_) return;
    opacity_ = std::clamp(opacity, kMinOpacity, kMaxOpacity);
    refreshTheme();

    RECT work{ 0, 0, 1920, 1080 };
    HMONITOR mon = MonitorFromPoint(anchor, MONITOR_DEFAULTTONEAREST);
    MONITORINFO mi{};
    mi.cbSize = sizeof(mi);
    if (GetMonitorInfoW(mon, &mi)) work = mi.rcWork;
    UINT dx = 96, dy = 96;
    if (SUCCEEDED(GetDpiForMonitor(mon, MDT_EFFECTIVE_DPI, &dx, &dy)) && dx > 0) {
        dpi_ = dx / 96.0;
    } else {
        dpi_ = 1.0;
    }

    width_ = static_cast<int>(std::lround(256.0 * dpi_));
    height_ = static_cast<int>(std::lround(84.0 * dpi_));
    int margin = static_cast<int>(std::lround(10.0 * dpi_));

    int x = anchor.x - width_ / 2;
    int y = anchor.y - height_ - margin;
    if (y < work.top + margin) y = anchor.y + margin;
    x = std::clamp(x, static_cast<int>(work.left) + margin,
                   std::max(static_cast<int>(work.left) + margin, static_cast<int>(work.right) - width_ - margin));
    y = std::clamp(y, static_cast<int>(work.top) + margin,
                   std::max(static_cast<int>(work.top) + margin, static_cast<int>(work.bottom) - height_ - margin));

    open_ = true;
    dragging_ = false;
    hovering_ = false;
    trackingLeave_ = false;

    SetWindowPos(hwnd_, HWND_TOPMOST, x, y, width_, height_, SWP_SHOWWINDOW);
    SetForegroundWindow(hwnd_);
    SetFocus(hwnd_);
    InvalidateRect(hwnd_, nullptr, FALSE);
}

void OpacityPopup::hide(bool notifyCommit) {
    if (!open_) return;
    if (dragging_) {
        dragging_ = false;
        ReleaseCapture();
    }
    open_ = false;
    hovering_ = false;
    trackingLeave_ = false;
    if (hwnd_) ShowWindow(hwnd_, SW_HIDE);
    if (notifyCommit && owner_) {
        SendMessageW(owner_, WM_OPACITY_COMMIT, static_cast<WPARAM>(opacity_), 1);
    }
}

int OpacityPopup::opacityFromX(int px) const {
    double left = 18.0 * dpi_;
    double right = width_ - 18.0 * dpi_;
    if (right <= left) return opacity_;
    double ratio = std::clamp((px - left) / (right - left), 0.0, 1.0);
    return std::clamp(static_cast<int>(std::lround(kMinOpacity + ratio * (kMaxOpacity - kMinOpacity))),
                      kMinOpacity, kMaxOpacity);
}

bool OpacityPopup::hitSlider(int px, int py) const {
    double left = 10.0 * dpi_;
    double right = width_ - 10.0 * dpi_;
    double cy = 48.0 * dpi_;
    return px >= left && px <= right && std::fabs(py - cy) <= 16.0 * dpi_;
}

void OpacityPopup::setOpacityAndNotify(int value, bool commit, bool stayOpen) {
    int clamped = std::clamp(value, kMinOpacity, kMaxOpacity);
    bool changed = (clamped != opacity_);
    opacity_ = clamped;
    if (changed) InvalidateRect(hwnd_, nullptr, FALSE);
    if (owner_) {
        if (changed) {
            SendMessageW(owner_, WM_OPACITY_PREVIEW, static_cast<WPARAM>(opacity_), 0);
        }
        if (commit) {
            SendMessageW(owner_, WM_OPACITY_COMMIT, static_cast<WPARAM>(opacity_), stayOpen ? 0 : 1);
        }
    }
}

void OpacityPopup::paint() {
    PAINTSTRUCT ps{};
    HDC hdc = BeginPaint(hwnd_, &ps);
    if (!hdc) return;

    RECT rc{};
    GetClientRect(hwnd_, &rc);
    int w = rc.right - rc.left;
    int h = rc.bottom - rc.top;
    if (w <= 0 || h <= 0) {
        EndPaint(hwnd_, &ps);
        return;
    }

    BITMAPINFO bmi{};
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = w;
    bmi.bmiHeader.biHeight = -h; // top-down
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    void* bits = nullptr;
    HBITMAP bmp = CreateDIBSection(hdc, &bmi, DIB_RGB_COLORS, &bits, nullptr, 0);
    HDC mem = CreateCompatibleDC(hdc);
    if (!bmp || !bits || !mem) {
        if (bmp) DeleteObject(bmp);
        if (mem) DeleteDC(mem);
        EndPaint(hwnd_, &ps);
        return;
    }

    HGDIOBJ oldBmp = SelectObject(mem, bmp);
    Palette pal = getPalette(dark_);
    auto* px = static_cast<uint32_t*>(bits);
    uint32_t bg = toBgra(pal.bg);
    uint32_t border = toBgra(pal.border);

    for (int y = 0; y < h; ++y) {
        uint32_t* row = px + static_cast<size_t>(y) * w;
        bool edgeY = (y == 0 || y == h - 1);
        for (int x = 0; x < w; ++x) {
            row[x] = (edgeY || x == 0 || x == w - 1) ? border : bg;
        }
    }

    // Anti-aliased WinUI-style slider drawn directly into the DIB
    double trackLeft = 18.0 * dpi_;
    double trackRight = w - 18.0 * dpi_;
    double trackY = 48.0 * dpi_;
    double trackR = 2.0 * dpi_;
    double ratio = (opacity_ - kMinOpacity) / static_cast<double>(kMaxOpacity - kMinOpacity);
    double thumbX = trackLeft + ratio * (trackRight - trackLeft);
    double thumbOuterR = (dragging_ || hovering_) ? 9.5 * dpi_ : 8.5 * dpi_;
    double thumbInnerR = dragging_ ? 5.5 * dpi_ : (hovering_ ? 5.0 * dpi_ : 4.2 * dpi_);
    double outlineW = std::max(1.0, 1.0 * dpi_);

    int yStart = std::max(1, static_cast<int>(std::floor(trackY - thumbOuterR - 3.0 * dpi_)));
    int yEnd = std::min(h - 2, static_cast<int>(std::ceil(trackY + thumbOuterR + 12.0 * dpi_)));
    int xStart = std::max(1, static_cast<int>(std::floor(trackLeft - thumbOuterR - 2.0 * dpi_)));
    int xEnd = std::min(w - 2, static_cast<int>(std::ceil(trackRight + thumbOuterR + 2.0 * dpi_)));

    const int tickValues[] = { 20, 40, 60, 80, 100 };
    double tickY = trackY + 10.0 * dpi_;
    double tickR = 1.2 * dpi_;

    for (int y = yStart; y <= yEnd; ++y) {
        double py = y + 0.5;
        uint32_t* row = px + static_cast<size_t>(y) * w;
        for (int x = xStart; x <= xEnd; ++x) {
            double pxx = x + 0.5;

            // Unfilled track
            double dTrack = sdRoundedSegment(pxx, py, trackLeft, trackRight, trackY, trackR);
            double cTrack = std::clamp(0.5 - dTrack, 0.0, 1.0);
            if (cTrack > 0.0) blendPixel(row[x], pal.track, cTrack);

            // Filled accent portion
            if (thumbX > trackLeft) {
                double dFill = sdRoundedSegment(pxx, py, trackLeft, thumbX, trackY, trackR);
                double cFill = std::clamp(0.5 - dFill, 0.0, 1.0);
                if (cFill > 0.0) blendPixel(row[x], pal.accent, cFill);
            }

            // Subtle tick dots below the track
            for (int tv : tickValues) {
                double tr = (tv - kMinOpacity) / static_cast<double>(kMaxOpacity - kMinOpacity);
                double tx = trackLeft + tr * (trackRight - trackLeft);
                double dTick = std::hypot(pxx - tx, py - tickY) - tickR;
                double cTick = std::clamp(0.5 - dTick, 0.0, 1.0);
                if (cTick > 0.0) blendPixel(row[x], pal.tick, cTick * 0.75);
            }

            // Thumb outer ring + fill
            double distThumb = std::hypot(pxx - thumbX, py - trackY);
            double dOuter = distThumb - thumbOuterR;
            double cOuter = std::clamp(0.5 - dOuter, 0.0, 1.0);
            if (cOuter > 0.0) {
                blendPixel(row[x], pal.thumbOutline, cOuter);
                double dFill = distThumb - (thumbOuterR - outlineW);
                double cFill = std::clamp(0.5 - dFill, 0.0, 1.0);
                if (cFill > 0.0) blendPixel(row[x], pal.thumbFill, cFill);
            }

            // Thumb inner accent dot
            double dInner = distThumb - thumbInnerR;
            double cInner = std::clamp(0.5 - dInner, 0.0, 1.0);
            if (cInner > 0.0) blendPixel(row[x], pal.accent, cInner);
        }
    }

    // ClearType labels
    SetBkMode(mem, TRANSPARENT);
    HFONT titleFont = CreateFontW(-static_cast<int>(std::lround(14.0 * dpi_)), 0, 0, 0, FW_SEMIBOLD,
                                  FALSE, FALSE, FALSE, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS,
                                  CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_SWISS,
                                  L"Microsoft YaHei UI");
    HFONT smallFont = CreateFontW(-static_cast<int>(std::lround(11.0 * dpi_)), 0, 0, 0, FW_NORMAL,
                                  FALSE, FALSE, FALSE, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS,
                                  CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_SWISS,
                                  L"Microsoft YaHei UI");

    int padX = static_cast<int>(std::lround(16.0 * dpi_));
    if (titleFont) {
        HGDIOBJ oldFont = SelectObject(mem, titleFont);
        SetTextColor(mem, pal.text);
        RECT tr{ padX, static_cast<int>(std::lround(12.0 * dpi_)), w - padX, static_cast<int>(std::lround(36.0 * dpi_)) };
        DrawTextW(mem, L"不透明度", -1, &tr, DT_LEFT | DT_SINGLELINE | DT_VCENTER);

        wchar_t valBuf[16];
        swprintf(valBuf, _countof(valBuf), L"%d%%", opacity_);
        SetTextColor(mem, pal.accent);
        DrawTextW(mem, valBuf, -1, &tr, DT_RIGHT | DT_SINGLELINE | DT_VCENTER);
        SelectObject(mem, oldFont);
        DeleteObject(titleFont);
    }

    if (smallFont) {
        HGDIOBJ oldFont = SelectObject(mem, smallFont);
        SetTextColor(mem, pal.muted);
        RECT br{ padX, static_cast<int>(std::lround(60.0 * dpi_)), w - padX, h - static_cast<int>(std::lround(6.0 * dpi_)) };
        DrawTextW(mem, L"10%", -1, &br, DT_LEFT | DT_SINGLELINE | DT_VCENTER);
        DrawTextW(mem, L"100%", -1, &br, DT_RIGHT | DT_SINGLELINE | DT_VCENTER);
        SelectObject(mem, oldFont);
        DeleteObject(smallFont);
    }

    BitBlt(hdc, 0, 0, w, h, mem, 0, 0, SRCCOPY);
    SelectObject(mem, oldBmp);
    DeleteDC(mem);
    DeleteObject(bmp);
    EndPaint(hwnd_, &ps);
}

LRESULT CALLBACK OpacityPopup::wndProc(HWND w, UINT msg, WPARAM wp, LPARAM lp) {
    OpacityPopup* self = nullptr;
    if (msg == WM_NCCREATE) {
        auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
        self = reinterpret_cast<OpacityPopup*>(cs->lpCreateParams);
        self->hwnd_ = w;
        SetWindowLongPtrW(w, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
    } else {
        self = reinterpret_cast<OpacityPopup*>(GetWindowLongPtrW(w, GWLP_USERDATA));
    }
    if (self) {
        LRESULT res = self->handleMessage(msg, wp, lp);
        if (msg == WM_NCDESTROY) self->hwnd_ = nullptr;
        return res;
    }
    return DefWindowProcW(w, msg, wp, lp);
}

LRESULT OpacityPopup::handleMessage(UINT msg, WPARAM wp, LPARAM lp) {
    switch (msg) {
        case WM_ERASEBKGND:
            return 1;
        case WM_PAINT:
            paint();
            return 0;
        case WM_LBUTTONDOWN: {
            dragging_ = true;
            SetCapture(hwnd_);
            int next = opacityFromX(paramX(lp));
            InvalidateRect(hwnd_, nullptr, FALSE);
            setOpacityAndNotify(next, false);
            return 0;
        }
        case WM_MOUSEMOVE: {
            if (!trackingLeave_) {
                TRACKMOUSEEVENT tme{};
                tme.cbSize = sizeof(tme);
                tme.dwFlags = TME_LEAVE;
                tme.hwndTrack = hwnd_;
                if (TrackMouseEvent(&tme)) trackingLeave_ = true;
            }
            if (dragging_) {
                setOpacityAndNotify(opacityFromX(paramX(lp)), false);
            } else {
                bool nextHover = hitSlider(paramX(lp), paramY(lp));
                if (nextHover != hovering_) {
                    hovering_ = nextHover;
                    InvalidateRect(hwnd_, nullptr, FALSE);
                }
            }
            return 0;
        }
        case WM_MOUSELEAVE:
            trackingLeave_ = false;
            if (hovering_) {
                hovering_ = false;
                InvalidateRect(hwnd_, nullptr, FALSE);
            }
            return 0;
        case WM_LBUTTONUP:
            if (dragging_) {
                dragging_ = false;
                ReleaseCapture();
                InvalidateRect(hwnd_, nullptr, FALSE);
                setOpacityAndNotify(opacity_, true, true);
            }
            return 0;
        case WM_CAPTURECHANGED:
            if (dragging_) {
                dragging_ = false;
                InvalidateRect(hwnd_, nullptr, FALSE);
            }
            return 0;
        case WM_MOUSEWHEEL: {
            int delta = GET_WHEEL_DELTA_WPARAM(wp);
            int step = (delta / WHEEL_DELTA) * 5;
            if (step == 0) step = delta > 0 ? 5 : -5;
            setOpacityAndNotify(opacity_ + step, true, true);
            return 0;
        }
        case WM_KEYDOWN:
            if (wp == VK_LEFT || wp == VK_DOWN) {
                setOpacityAndNotify(opacity_ - 5, true, true);
                return 0;
            }
            if (wp == VK_RIGHT || wp == VK_UP) {
                setOpacityAndNotify(opacity_ + 5, true, true);
                return 0;
            }
            if (wp == VK_HOME) {
                setOpacityAndNotify(kMinOpacity, true, true);
                return 0;
            }
            if (wp == VK_END) {
                setOpacityAndNotify(kMaxOpacity, true, true);
                return 0;
            }
            if (wp == VK_ESCAPE || wp == VK_RETURN) {
                hide(true);
                return 0;
            }
            break;
        case WM_ACTIVATE:
            if (LOWORD(wp) == WA_INACTIVE && open_) {
                hide(true);
                return 0;
            }
            break;
        case WM_SETTINGCHANGE:
            refreshTheme();
            InvalidateRect(hwnd_, nullptr, FALSE);
            return 0;
    }
    return DefWindowProcW(hwnd_, msg, wp, lp);
}

} // namespace cc
