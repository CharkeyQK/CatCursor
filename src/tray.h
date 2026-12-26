#pragma once
#include "settings.h"
#include <windows.h>
#include <shellapi.h>

namespace cc {

constexpr UINT WM_TRAY_CALLBACK = WM_APP + 10;

enum TrayCmd : UINT {
    CMD_BLACK = 1001,
    CMD_ORANGE = 1002,
    CMD_PANDA = 1003,
    CMD_SIZE_SMALL = 1011,
    CMD_SIZE_MED = 1012,
    CMD_SIZE_LARGE = 1013,
    CMD_OPACITY_SLIDER = 1040,
    CMD_OPACITY_100 = 1041,
    CMD_OPACITY_80 = 1042,
    CMD_OPACITY_60 = 1043,
    CMD_OPACITY_40 = 1044,
    CMD_OPACITY_20 = 1045,
    CMD_ULTRA_LOW_POWER = 1021,
    CMD_KEEP_POINTER = 1022,
    CMD_AUTO_START = 1023,
    CMD_TOGGLE_PAUSE = 1031,
    CMD_EXIT = 1099
};

class TrayIcon {
public:
    bool init(HWND owner, HICON icon);
    void remove();
    void showMenu(const AppSettings& settings, bool paused, bool autoStart);
    void setTooltip(const wchar_t* text);
    void readd();

private:
    HWND owner_ = nullptr;
    HICON icon_ = nullptr;
    NOTIFYICONDATAW nid_{};
    bool added_ = false;
};

} // namespace cc
