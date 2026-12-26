#pragma once
#include <windows.h>

namespace cc {

constexpr UINT WM_OPACITY_PREVIEW = WM_APP + 20; // wParam = opacity (10..100)
constexpr UINT WM_OPACITY_COMMIT  = WM_APP + 21; // wParam = opacity (10..100), lParam = 1 if closed else 0

class OpacityPopup {
public:
    bool init(HINSTANCE inst, HWND owner);
    void destroy();
    void show(POINT anchor, int opacity);
    void hide(bool notifyCommit = true);

    bool isOpen() const { return open_; }
    HWND hwnd() const { return hwnd_; }

private:
    static LRESULT CALLBACK wndProc(HWND w, UINT msg, WPARAM wp, LPARAM lp);
    LRESULT handleMessage(UINT msg, WPARAM wp, LPARAM lp);
    int opacityFromX(int px) const;
    bool hitSlider(int px, int py) const;
    void setOpacityAndNotify(int value, bool commit, bool stayOpen = true);
    void paint();
    void refreshTheme();

    HINSTANCE inst_ = nullptr;
    HWND owner_ = nullptr;
    HWND hwnd_ = nullptr;
    int opacity_ = 100;
    double dpi_ = 1.0;
    int width_ = 256;
    int height_ = 84;
    bool open_ = false;
    bool dragging_ = false;
    bool hovering_ = false;
    bool trackingLeave_ = false;
    bool dark_ = false;
};

} // namespace cc
