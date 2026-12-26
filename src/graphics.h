#pragma once
#include "com_ptr.h"
#include <windows.h>
#include <wincodec.h>
#include <array>
#include <algorithm>
#include <cmath>
#include <cstdint>

namespace cc {

struct Clip {
    int first;
    int dirs;
    int count;
};

#include "clips.h"

struct Frame {
    int32_t x, y, w, h, offset, length;
};
static_assert(sizeof(Frame) == 24, "Frame header must be 24 bytes");

struct Bitmap {
    int id = -1;
    int width = 0;
    int height = 0;
    int x = 0;
    int y = 0;
    double scale = 0.0;
    uint64_t lastUsed = 0;
    HBITMAP image = nullptr;
    void* pixels = nullptr;

    ~Bitmap() {
        if (image) DeleteObject(image);
    }
};

struct BitmapStats {
    int width = 0;
    int height = 0;
    int visiblePixels = 0;
    int cornerAlphaMax = 0;
};

// All frames are embedded compressed inside RCDATA resource 102.
// Only a bounded 64-slot LRU cache of scaled premultiplied DIBs stays in RAM.
// Zero GPU device, zero Direct3D/Direct2D/DirectComposition dependencies.
class Atlas {
public:
    bool init() {
        HRESULT hr = CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER,
                                      __uuidof(IWICImagingFactory), factory_.PutVoid());
        if (FAILED(hr)) return false;

        HRSRC res = FindResourceW(nullptr, MAKEINTRESOURCEW(102), RT_RCDATA);
        if (!res) return false;
        HGLOBAL hMem = LoadResource(nullptr, res);
        if (!hMem) return false;
        bytes_ = static_cast<const BYTE*>(LockResource(hMem));
        return bytes_ != nullptr;
    }

    Bitmap* get(int id, double scale) {
        if (!bytes_ || !factory_ || id < 0) return nullptr;
        ++tick_;
        Bitmap* victim = &cache_[0];
        for (auto& b : cache_) {
            if (b.id == id && std::fabs(b.scale - scale) < 1e-6) {
                b.lastUsed = tick_;
                return &b;
            }
            if (b.id == -1 || (victim->id != -1 && b.lastUsed < victim->lastUsed)) {
                victim = &b;
            }
        }
        return decodeInto(*victim, id, scale) ? victim : nullptr;
    }

    BitmapStats inspect(int id, double scale) {
        BitmapStats st{};
        Bitmap* b = get(id, scale);
        if (!b || !b->pixels) return st;
        st.width = b->width;
        st.height = b->height;
        const auto* px = static_cast<const uint8_t*>(b->pixels);
        for (int y = 0; y < b->height; ++y) {
            for (int x = 0; x < b->width; ++x) {
                uint8_t a = px[(static_cast<size_t>(y) * b->width + x) * 4 + 3];
                if (a > 0) ++st.visiblePixels;
                if ((x == 0 || x == b->width - 1) && (y == 0 || y == b->height - 1)) {
                    st.cornerAlphaMax = std::max<int>(st.cornerAlphaMax, a);
                }
            }
        }
        return st;
    }

private:
    bool decodeInto(Bitmap& b, int id, double scale) {
        const Frame& f = reinterpret_cast<const Frame*>(bytes_)[id];
        if (f.w <= 0 || f.h <= 0 || f.length <= 0) return false;

        ComPtr<IWICStream> stream;
        if (FAILED(factory_->CreateStream(stream.GetAddressOf()))) return false;
        if (FAILED(stream->InitializeFromMemory(const_cast<BYTE*>(bytes_ + f.offset), static_cast<DWORD>(f.length))))
            return false;

        ComPtr<IWICBitmapDecoder> decoder;
        if (FAILED(factory_->CreateDecoderFromStream(stream.Get(), nullptr, WICDecodeMetadataCacheOnDemand, decoder.GetAddressOf())))
            return false;

        ComPtr<IWICBitmapFrameDecode> png;
        if (FAILED(decoder->GetFrame(0, png.GetAddressOf()))) return false;

        ComPtr<IWICFormatConverter> rgba;
        if (FAILED(factory_->CreateFormatConverter(rgba.GetAddressOf()))) return false;
        if (FAILED(rgba->Initialize(png.Get(), GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone,
                                    nullptr, 0.0, WICBitmapPaletteTypeCustom)))
            return false;

        int w = std::max(1, static_cast<int>(std::lround(f.w * scale)));
        int h = std::max(1, static_cast<int>(std::lround(f.h * scale)));

        ComPtr<IWICBitmapScaler> scaled;
        if (FAILED(factory_->CreateBitmapScaler(scaled.GetAddressOf()))) return false;
        if (FAILED(scaled->Initialize(rgba.Get(), static_cast<UINT>(w), static_cast<UINT>(h),
                                      WICBitmapInterpolationModeLinear)))
            return false;

        BITMAPINFO info{};
        info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
        info.bmiHeader.biWidth = w;
        info.bmiHeader.biHeight = -h; // top-down
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        info.bmiHeader.biCompression = BI_RGB;

        void* pixels = nullptr;
        HBITMAP bmp = CreateDIBSection(nullptr, &info, DIB_RGB_COLORS, &pixels, nullptr, 0);
        if (!bmp || !pixels) {
            if (bmp) DeleteObject(bmp);
            return false;
        }

        if (FAILED(scaled->CopyPixels(nullptr, static_cast<UINT>(4 * w),
                                      static_cast<UINT>(4 * w * h), static_cast<BYTE*>(pixels)))) {
            DeleteObject(bmp);
            return false;
        }

        if (b.image) DeleteObject(b.image);
        b.image = bmp;
        b.pixels = pixels;
        b.width = w;
        b.height = h;
        b.x = static_cast<int>(std::lround(f.x * scale));
        b.y = static_cast<int>(std::lround(f.y * scale));
        b.id = id;
        b.scale = scale;
        b.lastUsed = tick_;
        return true;
    }

    ComPtr<IWICImagingFactory> factory_;
    const BYTE* bytes_ = nullptr;
    std::array<Bitmap, 64> cache_{};
    uint64_t tick_ = 0;
};

struct Layer {
    HWND hwnd = nullptr;
    HDC dc = nullptr;
    int lastId = -1;
    int lastAlpha = 0;
    double lastScale = 0.0;
    POINT pos{};

    Layer() : dc(CreateCompatibleDC(nullptr)) {}
    ~Layer() {
        if (dc) DeleteDC(dc);
    }

    void hide() {
        if (lastId != -1 && hwnd) ShowWindow(hwnd, SW_HIDE);
        lastId = -1;
    }

    bool show(Atlas& atlas, int id, double scale, double x, double y, int alpha = 255) {
        if (!hwnd || !dc) return false;
        Bitmap* b = atlas.get(id, scale);
        if (!b || !b->image) return false;

        POINT p{
            static_cast<LONG>(std::lround(x)) + b->x,
            static_cast<LONG>(std::lround(y)) + b->y
        };
        if (lastId == id && std::fabs(lastScale - scale) < 1e-6 && lastAlpha == alpha) {
            if (p.x != pos.x || p.y != pos.y) {
                SetWindowPos(hwnd, nullptr, p.x, p.y, 0, 0,
                             SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
            }
        } else {
            HGDIOBJ old = SelectObject(dc, b->image);
            SIZE sz{ b->width, b->height };
            POINT src{ 0, 0 };
            BLENDFUNCTION blend{ AC_SRC_OVER, 0, static_cast<BYTE>(std::clamp(alpha, 0, 255)), AC_SRC_ALPHA };
            BOOL ok = UpdateLayeredWindow(hwnd, nullptr, &p, &sz, dc, &src, 0, &blend, ULW_ALPHA);
            SelectObject(dc, old);
            if (!ok) return false;
            if (lastId == -1) {
                ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                SetWindowPos(hwnd, HWND_TOPMOST, p.x, p.y, 0, 0,
                             SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
            }
        }
        pos = p;
        lastId = id;
        lastScale = scale;
        lastAlpha = alpha;
        return true;
    }
};

} // namespace cc
