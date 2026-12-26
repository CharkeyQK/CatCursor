#include "tray.h"
#include <cwchar>

namespace cc {

bool TrayIcon::init(HWND owner, HICON icon) {
    owner_ = owner;
    icon_ = icon;
    nid_ = {};
    nid_.cbSize = sizeof(NOTIFYICONDATAW);
    nid_.hWnd = owner_;
    nid_.uID = 1;
    nid_.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
    nid_.uCallbackMessage = WM_TRAY_CALLBACK;
    nid_.hIcon = icon_;
    wcsncpy(nid_.szTip, L"猫猫光标", _countof(nid_.szTip) - 1);
    added_ = Shell_NotifyIconW(NIM_ADD, &nid_) != FALSE;
    return added_;
}

void TrayIcon::readd() {
    if (!owner_) return;
    added_ = Shell_NotifyIconW(NIM_ADD, &nid_) != FALSE;
}

void TrayIcon::remove() {
    if (added_) {
        Shell_NotifyIconW(NIM_DELETE, &nid_);
        added_ = false;
    }
}

void TrayIcon::setTooltip(const wchar_t* text) {
    if (!added_) return;
    wcsncpy(nid_.szTip, text, _countof(nid_.szTip) - 1);
    nid_.szTip[_countof(nid_.szTip) - 1] = L'\0';
    nid_.uFlags = NIF_TIP;
    Shell_NotifyIconW(NIM_MODIFY, &nid_);
    nid_.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
}

void TrayIcon::showMenu(const AppSettings& s, bool paused, bool autoStart) {
    HMENU menu = CreatePopupMenu();
    if (!menu) return;

    auto addItem = [&](UINT id, const wchar_t* label, bool checked) {
        AppendMenuW(menu, MF_STRING | (checked ? MF_CHECKED : MF_UNCHECKED), id, label);
    };

    addItem(CMD_BLACK, L"黑猫", s.skin == Skin::Black);
    addItem(CMD_ORANGE, L"橘猫", s.skin == Skin::Orange);
    addItem(CMD_PANDA, L"大熊猫", s.skin == Skin::Panda);
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    addItem(CMD_SIZE_SMALL, L"小", s.size == 55);
    addItem(CMD_SIZE_MED, L"中", s.size == 78);
    addItem(CMD_SIZE_LARGE, L"大", s.size == 116);
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    HMENU opacityMenu = CreatePopupMenu();
    if (opacityMenu) {
        AppendMenuW(opacityMenu, MF_STRING, CMD_OPACITY_SLIDER, L"滑动条实时调节...");
        AppendMenuW(opacityMenu, MF_SEPARATOR, 0, nullptr);
        auto addOp = [&](UINT id, const wchar_t* label, int val) {
            AppendMenuW(opacityMenu, MF_STRING | (s.opacity == val ? MF_CHECKED : MF_UNCHECKED), id, label);
        };
        addOp(CMD_OPACITY_100, L"100%", 100);
        addOp(CMD_OPACITY_80, L"80%", 80);
        addOp(CMD_OPACITY_60, L"60%", 60);
        addOp(CMD_OPACITY_40, L"40%", 40);
        addOp(CMD_OPACITY_20, L"20%", 20);
        wchar_t opLabel[32];
        swprintf(opLabel, _countof(opLabel), L"不透明度（%d%%）", s.opacity);
        AppendMenuW(menu, MF_POPUP, reinterpret_cast<UINT_PTR>(opacityMenu), opLabel);
    }
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    addItem(CMD_ULTRA_LOW_POWER, L"省电模式（30 帧上限）", s.ultraLowPower);
    addItem(CMD_KEEP_POINTER, L"始终保留系统指针", s.keepPointer);
    addItem(CMD_AUTO_START, L"开机自动启动", autoStart);
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, CMD_TOGGLE_PAUSE, paused ? L"恢复猫猫光标" : L"暂停并恢复系统指针");
    AppendMenuW(menu, MF_STRING, CMD_EXIT, L"退出");

    POINT pt{};
    GetCursorPos(&pt);
    SetForegroundWindow(owner_);
    TrackPopupMenu(menu, TPM_RIGHTBUTTON | TPM_BOTTOMALIGN, pt.x, pt.y, 0, owner_, nullptr);
    PostMessageW(owner_, WM_NULL, 0, 0);
    DestroyMenu(menu);
}

} // namespace cc
