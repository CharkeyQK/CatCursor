#include "graphics.h"
#include "laser.h"
#include "opacity_popup.h"
#include "settings.h"
#include "tray.h"

#include <windows.h>
#include <psapi.h>
#include <shellapi.h>
#include <shellscalingapi.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cwchar>
#include <string>

#ifndef CREATE_WAITABLE_TIMER_HIGH_RESOLUTION
#define CREATE_WAITABLE_TIMER_HIGH_RESOLUTION 0x00000002
#endif

#define IDI_APPICON 101

namespace {

constexpr double kPi = 3.14159265358979323846;
constexpr double kTau = 2.0 * kPi;
constexpr double kSinElev = 0.37460659341591203; // sin(22 deg), matching CatRig.ELEVATION

double nowSec() {
    using namespace std::chrono;
    static const auto start = steady_clock::now();
    return duration<double>(steady_clock::now() - start).count();
}

double wrapAngle(double a) {
    return std::remainder(a, kTau);
}

struct SkinClips {
    cc::Clip walk, run, idle, stretch, pushWalk;
    cc::Clip pawLeft, pawRight, pawBoth;
    cc::Clip sit, lieDown, sleep, wake;
    cc::Clip roll, spinFall, purr360;
    cc::Clip propRight, propLeft;
};

constexpr SkinClips kSkins[3]{
    {
        cc::black_walk, cc::black_run, cc::black_idle, cc::black_stretch, cc::black_pushWalk,
        cc::black_pawLeft, cc::black_pawRight, cc::black_pawBoth,
        cc::black_sit, cc::black_lieDown, cc::black_sleep, cc::black_wake,
        cc::black_roll, cc::black_spinFall, cc::black_purr360,
        cc::ball, cc::ballLeft
    },
    {
        cc::orange_walk, cc::orange_run, cc::orange_idle, cc::orange_stretch, cc::orange_pushWalk,
        cc::orange_pawLeft, cc::orange_pawRight, cc::orange_pawBoth,
        cc::orange_sit, cc::orange_lieDown, cc::orange_sleep, cc::orange_wake,
        cc::orange_roll, cc::orange_spinFall, cc::orange_purr360,
        cc::ball, cc::ballLeft
    },
    {
        cc::panda_walk, cc::panda_run, cc::panda_idle, cc::panda_stretch, cc::panda_pushWalk,
        cc::panda_pawLeft, cc::panda_pawRight, cc::panda_pawBoth,
        cc::panda_sit, cc::panda_lieDown, cc::panda_sleep, cc::panda_wake,
        cc::panda_roll, cc::panda_spinFall, cc::panda_purr360,
        cc::bambooBall, cc::bambooBallLeft
    }
};

enum class ActionKind : int {
    None = 0,
    PawLeft,
    PawRight,
    PawBoth,
    Roll,
    SpinFall,
    Purr360
};

const SkinClips& clipsFor(cc::Skin s) {
    int idx = std::clamp(static_cast<int>(s), 0, 2);
    return kSkins[idx];
}

cc::Clip actionClip(const SkinClips& sc, ActionKind kind) {
    switch (kind) {
        case ActionKind::PawLeft: return sc.pawLeft;
        case ActionKind::PawRight: return sc.pawRight;
        case ActionKind::PawBoth: return sc.pawBoth;
        case ActionKind::Roll: return sc.roll;
        case ActionKind::SpinFall: return sc.spinFall;
        case ActionKind::Purr360: return sc.purr360;
        default: return sc.idle;
    }
}

struct Pet {
    cc::Atlas atlas;
    cc::Layer cat;
    cc::Layer yarn;

    HMONITOR screen = nullptr;
    RECT area{};
    double dpi = 1.0;
    double monitorHz = 60.0;

    double x = 0.0, y = 0.0;
    double angle = -kPi / 4.0;
    double phase = 0.0;
    double lastMove = 0.0;
    double actionTime = -10.0;
    double wakeTime = -10.0;

    double ballX = 0.0, ballY = 0.0;
    double vx = 0.0, vy = 0.0;
    double spin = 0.0;
    double released = -10.0;

    // Gentle stroke / hard shake reversal detector
    double lastTurn = -10.0;
    double firstStroke = -10.0;
    double strokeDistSum = 0.0;
    double strokeX0 = 0.0;
    int direction = 0;
    int turns = 0;

    ActionKind actionKind = ActionKind::None;
    double duration = 0.0;
    POINT last{};
    bool drag = false;
    bool wasDrag = false;
    bool ballTailLeft = false;
    double lastRenderTime = -10.0;
    cc::Skin skin = cc::Skin::Black;
    int size = 78;
    bool ultraLowPower = false;
    int opacity = 100;

    void play(ActionKind kind, double seconds, double t) {
        actionKind = kind;
        duration = seconds;
        actionTime = t;
        lastMove = t;
        wakeTime = -10.0;
    }

    void drop(double t) {
        if (!drag) return;
        POINT p = last;
        GetCursorPos(&p);
        if (lastRenderTime > 0.0) {
            double dt = std::clamp(t - lastRenderTime, 0.004, 0.1);
            double dx = p.x - last.x;
            double dy = p.y - last.y;
            if (dx != 0.0 || dy != 0.0) {
                double u = 1.0 - std::exp(-dt / 0.06);
                double invDt = 1.0 / std::max(dt, 0.004);
                vx += (dx * invDt - vx) * u;
                vy += (dy * invDt - vy) * u;
                last = p;
            }
        }
        double vz = vy / kSinElev;
        double speed = std::hypot(vx, vz);
        double minSpeed = 60.0 * dpi;
        double maxSpeed = 1100.0 * dpi;
        if (speed < minSpeed) {
            vx = 0.0;
            vy = 0.0;
        } else if (speed > maxSpeed) {
            double factor = maxSpeed / speed;
            vx *= factor;
            vy *= factor;
        }
        drag = false;
        wasDrag = false;
        released = t;
        lastMove = t;
    }

    void stepReleasedYarn(double dt, double s) {
        double r = 17.0 * s;
        double k = r + 8.0 * dpi;
        double x0 = area.left + k;
        double x1 = std::max(x0, area.right - k - r * 0.4);
        double y0 = area.top + k * 1.2;
        double y1 = std::max(y0, area.bottom - r * 0.6);

        double vz = vy / kSinElev;
        double spd = std::hypot(vx, vz);
        if (spd > 0.0) {
            double nextSpd = std::max(0.0, spd * std::exp(-1.05 * dt) - 46.0 * dpi * dt);
            double scaleV = nextSpd / spd;
            vx *= scaleV;
            vy *= scaleV;
            ballX += vx * dt;
            ballY += vy * dt;
            if (ballX < x0 && vx < 0.0) { ballX = x0; vx = std::fabs(vx) * 0.72; }
            if (ballX > x1 && vx > 0.0) { ballX = x1; vx = -std::fabs(vx) * 0.72; }
            if (ballY < y0 && vy < 0.0) { ballY = y0; vy = std::fabs(vy) * 0.72; }
            if (ballY > y1 && vy > 0.0) { ballY = y1; vy = -std::fabs(vy) * 0.72; }
        }
        ballX = std::clamp(ballX, x0, x1);
        ballY = std::clamp(ballY, y0, y1);
    }

    static int frameIndex(cc::Clip c, double yaw, double progress) {
        int d = (static_cast<int>(std::lround(yaw * c.dirs / kTau)) % c.dirs + c.dirs) % c.dirs;
        int f = std::clamp(static_cast<int>(progress * c.count), 0, c.count - 1);
        return c.first + d * c.count + f;
    }

    void updateMonitor(POINT p) {
        HMONITOR mon = MonitorFromPoint(p, MONITOR_DEFAULTTONEAREST);
        if (mon == screen && screen != nullptr) return;
        screen = mon;
        MONITORINFOEXW info{};
        info.cbSize = sizeof(info);
        if (GetMonitorInfoW(screen, &info)) {
            area = info.rcMonitor;
            bool remote = (GetSystemMetrics(SM_REMOTESESSION) != 0);
            DEVMODEW dm{};
            dm.dmSize = sizeof(dm);
            if (EnumDisplaySettingsW(info.szDevice, ENUM_CURRENT_SETTINGS, &dm) && dm.dmDisplayFrequency >= 24) {
                double maxHz = remote ? 32.0 : 120.0;
                monitorHz = std::clamp(static_cast<double>(dm.dmDisplayFrequency), 30.0, maxHz);
            } else {
                monitorHz = remote ? 30.0 : 60.0;
            }
        }
        UINT a = 96, b = 96;
        if (SUCCEEDED(GetDpiForMonitor(screen, MDT_EFFECTIVE_DPI, &a, &b)) && a > 0) {
            dpi = a / 96.0;
        }
    }

    double render(POINT p, double t, double dt) {
        bool wasNull = (screen == nullptr);
        HMONITOR prevMon = screen;
        updateMonitor(p);
        bool changed = wasNull || (screen != prevMon);

        double s = dpi * size / 100.0;
        if (changed) {
            x = p.x + 36.0 * s;
            y = p.y - 10.0 * s;
            last = p;
            lastMove = t;
            released = -10.0;
            vx = vy = 0.0;
            turns = 0;
            direction = 0;
            wasDrag = false;
            ballTailLeft = false;
        }
        if (!wasDrag && drag) {
            vx = 0.0;
            vy = 0.0;
            ballX = p.x;
            ballY = p.y + 15.8 * s;
        }
        wasDrag = drag;

        double dx = p.x - last.x;
        double dy = p.y - last.y;
        if (dx != 0.0 || dy != 0.0) {
            if (t - lastMove > 4.4) wakeTime = t;
            lastMove = t;
            if (!drag && std::fabs(dx) > 6.0 * dpi) {
                int sign = dx > 0.0 ? 1 : -1;
                if (sign != direction) {
                    double gap = t - lastTurn;
                    if (gap < 0.38) {
                        ++turns;
                        strokeDistSum += std::fabs(p.x - strokeX0);
                    } else {
                        turns = 1;
                        firstStroke = t;
                        strokeDistSum = 0.0;
                    }
                    strokeX0 = p.x;
                    direction = sign;
                    lastTurn = t;
                    double elapsed = std::max(0.01, t - firstStroke);
                    double avgSpeed = strokeDistSum / (elapsed * dpi);
                    if (t - actionTime > 2.0) {
                        if (turns >= 6 && gap < 0.19 && avgSpeed >= 700.0) {
                            play(ActionKind::SpinFall, 2.2, t);
                            turns = 0;
                        } else if (turns >= 5 && elapsed >= 0.55 && elapsed <= 2.6 &&
                                   avgSpeed >= 80.0 && avgSpeed < 700.0) {
                            play(ActionKind::Purr360, 2.2, t);
                            turns = 0;
                        }
                    }
                }
            }
        }
        last = p;

        if (drag) {
            double u = 1.0 - std::exp(-dt / 0.06);
            double invDt = 1.0 / std::max(dt, 0.004);
            vx += (dx * invDt - vx) * u;
            vy += (dy * invDt - vy) * u;
        }

        double quiet = t - lastMove;
        double dragYOff = 7.8 * s;
        double targetY = p.y + (drag ? dragYOff : 0.0);
        double ax = p.x - x;
        double ay = targetY - y;
        double dist = std::hypot(ax, ay);
        double desired = angle;
        if (drag) {
            double dragVel = std::hypot(vx, vy);
            if (dragVel > 40.0 * s) {
                desired = std::atan2(vx, vy / 0.55);
            }
        } else {
            if (dist > 6.0 * s) desired = std::atan2(ax, ay / 0.55);
            bool ballFlying = (t - released < 0.9);
            if (ballFlying && quiet > 0.15) {
                double bx = ballX - x;
                double by = ballY - y;
                if (std::hypot(bx, by) > 6.0 * s) desired = std::atan2(bx, by / 0.55);
            } else if (quiet > 0.35) {
                desired = -kPi / 4.0;
            }
        }
        double diff = wrapAngle(desired - angle);
        if (drag && std::fabs(diff) > kPi - 0.15) {
            // On a ~180 deg turnaround during drag, orbit front-facing (through angle = 0) so the cat's face/eyes stay visible.
            diff = (angle < 0.0) ? kPi : -kPi;
        }
        double turnRate = drag ? 28.0 : 14.0;
        angle = wrapAngle(angle + std::clamp(diff, -turnRate * dt, turnRate * dt));

        double gap = (drag ? 62.0 : 36.0) * s;
        double tx = p.x - gap * std::sin(angle);
        double ty = targetY - gap * (drag ? 0.375 : 0.42) * std::cos(angle);
        tx = std::clamp(tx, area.left + 32.0 * s, area.right - 32.0 * s);
        ty = std::clamp(ty, area.top + 80.0 * s, area.bottom - 12.0 * s);

        double speed = std::hypot(tx - x, ty - y) / s;
        double follow = 1.0 - std::exp(-dt * (drag ? 65.0 : 15.0));
        x += (tx - x) * follow;
        y += (ty - y) * follow;
        if (drag) {
            double lagX = x - tx;
            double lagY = y - ty;
            double lagDist = std::hypot(lagX, lagY);
            double maxLag = 10.0 * s;
            if (lagDist > maxLag) {
                double scaleLag = maxLag / lagDist;
                x = tx + lagX * scaleLag;
                y = ty + lagY * scaleLag;
            }
        }
        if (speed < 0.3) { x = tx; y = ty; }

        const SkinClips& sc = clipsFor(skin);
        const bool isPanda = (skin == cc::Skin::Panda);
        double activeHz = ultraLowPower ? std::min(30.0, monitorHz) : monitorHz;
        cc::Clip clip = sc.idle;
        double progress = std::fmod(t / 4.0, 1.0);
        double hz = activeHz;

        if (drag) {
            double dragSpeed = std::max(speed, std::hypot(vx, vy) / (s * 22.0));
            if (dragSpeed > 2.0) {
                clip = sc.pushWalk;
                phase = std::fmod(phase + dt * std::clamp(dragSpeed / 28.0, 1.1, 2.8), 1.0);
                progress = phase;
            } else {
                clip = sc.stretch;
                progress = std::fmod(t / 2.8, 1.0);
            }
        } else if (t - actionTime < duration) {
            clip = actionClip(sc, actionKind);
            progress = (t - actionTime) / duration;
        } else if (t - wakeTime < 0.32 && speed < 45.0) {
            clip = sc.wake;
            progress = (t - wakeTime) / 0.32;
        } else if (isPanda) {
            // Laid-back Chengdu panda schedule: munch bamboo (1.0..5.0s) -> lieDown (5.0..7.2s) -> sleep (>=7.2s)
            if (quiet >= 7.2) {
                clip = sc.sleep;
                progress = std::fmod((quiet - 7.2) / 3.6, 1.0);
                hz = ultraLowPower ? 8.0 : 10.0;
            } else if (quiet >= 5.0) {
                clip = sc.lieDown;
                progress = (quiet - 5.0) / 2.2;
                hz = ultraLowPower ? 15.0 : 20.0;
            } else if (quiet >= 1.0) {
                clip = sc.sit;
                progress = std::fmod((quiet - 1.0) / 4.0, 1.0);
                hz = ultraLowPower ? 10.0 : 12.0;
            } else if (speed > 2.5) {
                clip = speed > 22.0 ? sc.run : sc.walk;
                phase = std::fmod(phase + dt * (speed > 22.0 ? 2.1 : 1.25), 1.0);
                progress = phase;
            } else if (quiet > 0.85) {
                hz = ultraLowPower ? 12.0 : 15.0;
            }
        } else if (quiet >= 4.4) {
            clip = sc.sleep;
            progress = std::fmod((quiet - 4.4) / 3.6, 1.0);
            hz = ultraLowPower ? 8.0 : 10.0;
        } else if (quiet >= 2.3) {
            clip = sc.lieDown;
            progress = (quiet - 2.3) / 2.1;
            hz = ultraLowPower ? 15.0 : 20.0;
        } else if (quiet >= 1.1) {
            clip = sc.sit;
            progress = (quiet - 1.1) / 4.0;
            hz = ultraLowPower ? 10.0 : 12.0;
        } else if (speed > 2.5) {
            clip = speed > 20.0 ? sc.run : sc.walk;
            phase = std::fmod(phase + dt * (speed > 20.0 ? 2.27 : 1.39), 1.0);
            progress = phase;
        } else if (quiet > 0.85) {
            hz = ultraLowPower ? 12.0 : 15.0;
        }

        int id = frameIndex(clip, angle, progress);
        int baseAlpha = std::clamp(static_cast<int>(std::lround(255.0 * std::clamp(opacity, 10, 100) / 100.0)), 1, 255);

        if (drag) {
            // Anchor prop tightly to front paw contact point
            ballX = x + gap * std::sin(angle);
            ballY = y + 8.0 * s + gap * 0.375 * std::cos(angle);
            if (std::sin(angle) > 0.15) ballTailLeft = true;
            else if (std::sin(angle) < -0.15) ballTailLeft = false;
            double spinDir = (vx < -1.0) ? -1.0 : 1.0;
            spin = std::fmod(spin + spinDir * std::hypot(vx, vy / kSinElev) * dt / (kTau * 17.0 * s), 1.0);
            if (spin < 0.0) spin += 1.0;
            cc::Clip propClip = ballTailLeft ? sc.propLeft : sc.propRight;
            int propId = frameIndex(propClip, 0.0, spin);
            yarn.hide();
            cat.showComposite(atlas, id, s * 0.5, x, y, propId, s * 0.5, ballX, ballY, baseAlpha);
            hz = activeHz;
        } else {
            cat.show(atlas, id, s * 0.5, x, y, baseAlpha);
            if (t - released < 0.9) {
                stepReleasedYarn(dt, s);
                if (vx > 15.0) ballTailLeft = true;
                else if (vx < -15.0) ballTailLeft = false;
                double spinDir = (vx < -1.0) ? -1.0 : 1.0;
                spin = std::fmod(spin + spinDir * std::hypot(vx, vy / kSinElev) * dt / (kTau * 17.0 * s), 1.0);
                if (spin < 0.0) spin += 1.0;
                double fade = std::clamp((0.9 - (t - released)) / 0.5, 0.0, 1.0);
                int alpha = static_cast<int>(std::lround(baseAlpha * fade));
                if (alpha > 0) {
                    cc::Clip propClip = ballTailLeft ? sc.propLeft : sc.propRight;
                    yarn.show(atlas, frameIndex(propClip, 0.0, spin), s * 0.5, ballX, ballY, alpha);
                } else {
                    yarn.hide();
                }
                hz = activeHz;
            } else {
                yarn.hide();
            }
        }
        lastRenderTime = t;
        return 1.0 / hz;
    }
};

struct App {
    Pet pet;
    cc::Laser laser;
    cc::TrayIcon tray;
    cc::OpacityPopup opacityPopup;
    cc::AppSettings settings;
    HWND control = nullptr;
    HANDLE timer = nullptr;
    UINT taskbarMsg = RegisterWindowMessageW(L"TaskbarCreated");

    bool paused = false;
    bool held = false;
    bool dirty = true;
    bool quit = false;
    bool isTest = false;
    bool isBench = false;
    POINT down{};

    void applySettingsToPet() {
        pet.skin = settings.skin;
        pet.size = settings.size;
        pet.ultraLowPower = settings.ultraLowPower;
        pet.opacity = std::clamp(settings.opacity, 10, 100);
    }

    void updateLaser() {
        if (isTest || isBench || paused || settings.keepPointer || opacityPopup.isOpen()) {
            laser.set(0);
        } else {
            laser.set(pet.drag ? 2 : (pet.skin == cc::Skin::Panda ? 3 : 1));
        }
    }

    void togglePause() {
        paused = !paused;
        held = false;
        pet.drag = false;
        pet.wasDrag = false;
        if (paused) {
            opacityPopup.hide(false);
            tray.setTooltip(L"猫猫光标 · 已暂停");
            laser.set(0);
            pet.cat.hide();
            pet.yarn.hide();
            if (timer) CancelWaitableTimer(timer);
        } else {
            pet.screen = nullptr;
            dirty = true;
            updateLaser();
        }
    }

    void handleCommand(UINT cmd) {
        switch (cmd) {
            case cc::CMD_BLACK:
                settings.skin = cc::Skin::Black;
                break;
            case cc::CMD_ORANGE:
                settings.skin = cc::Skin::Orange;
                break;
            case cc::CMD_PANDA:
                settings.skin = cc::Skin::Panda;
                break;
            case cc::CMD_SIZE_SMALL:
                settings.size = 55;
                break;
            case cc::CMD_SIZE_MED:
                settings.size = 78;
                break;
            case cc::CMD_SIZE_LARGE:
                settings.size = 116;
                break;
            case cc::CMD_OPACITY_SLIDER: {
                POINT pt{};
                GetCursorPos(&pt);
                opacityPopup.show(pt, settings.opacity);
                updateLaser();
                return;
            }
            case cc::CMD_OPACITY_100:
                settings.opacity = 100;
                break;
            case cc::CMD_OPACITY_80:
                settings.opacity = 80;
                break;
            case cc::CMD_OPACITY_60:
                settings.opacity = 60;
                break;
            case cc::CMD_OPACITY_40:
                settings.opacity = 40;
                break;
            case cc::CMD_OPACITY_20:
                settings.opacity = 20;
                break;
            case cc::CMD_ULTRA_LOW_POWER:
                settings.ultraLowPower = !settings.ultraLowPower;
                break;
            case cc::CMD_KEEP_POINTER:
                settings.keepPointer = !settings.keepPointer;
                updateLaser();
                break;
            case cc::CMD_AUTO_START:
                cc::setAutoStart(!cc::isAutoStartEnabled());
                return;
            case cc::CMD_TOGGLE_PAUSE:
                togglePause();
                return;
            case cc::CMD_EXIT:
                quit = true;
                return;
            default:
                return;
        }
        applySettingsToPet();
        updateLaser();
        cc::saveSettings(settings);
        dirty = true;
    }

    void handleRawInput(HRAWINPUT h) {
        if (paused || isTest || isBench) return;
        RAWINPUT ri{};
        UINT len = sizeof(ri);
        if (GetRawInputData(h, RID_INPUT, &ri, &len, sizeof(RAWINPUTHEADER)) == static_cast<UINT>(-1)) return;
        const auto& m = ri.data.mouse;
        auto f = m.usButtonFlags;
        if (!f && !m.lLastX && !m.lLastY) return;
        dirty = true;
        if (!f) return;

        double t = nowSec();
        if (f & RI_MOUSE_LEFT_BUTTON_DOWN) {
            if (!opacityPopup.isOpen()) {
                GetCursorPos(&down);
                held = true;
                pet.play(ActionKind::PawLeft, 0.42, t);
            }
        }
        if (f & RI_MOUSE_LEFT_BUTTON_UP) {
            held = false;
            pet.drop(t);
            updateLaser();
        }
        if (f & RI_MOUSE_RIGHT_BUTTON_DOWN) {
            pet.play(ActionKind::PawRight, 0.42, t);
        }
        if (f & RI_MOUSE_MIDDLE_BUTTON_DOWN) {
            pet.play(ActionKind::PawBoth, 0.52, t);
        }
        if (f & (RI_MOUSE_WHEEL | RI_MOUSE_HWHEEL)) {
            if (pet.actionKind != ActionKind::Roll || t - pet.actionTime >= 0.64) {
                pet.play(ActionKind::Roll, 0.64, t);
            }
        }
    }

    static LRESULT CALLBACK wndProc(HWND w, UINT msg, WPARAM wp, LPARAM lp) {
        auto* self = reinterpret_cast<App*>(GetWindowLongPtrW(w, GWLP_USERDATA));
        if (msg == WM_NCHITTEST && self && (w == self->pet.cat.hwnd || w == self->pet.yarn.hwnd)) {
            return HTTRANSPARENT;
        }
        if (self) {
            if (msg == WM_INPUT) {
                self->handleRawInput(reinterpret_cast<HRAWINPUT>(lp));
                return 0;
            }
            if (msg == WM_DISPLAYCHANGE || (msg == WM_DPICHANGED && w == self->control)) {
                self->pet.screen = nullptr;
                self->dirty = true;
            }
            if (msg == cc::WM_TRAY_CALLBACK) {
                if (lp == WM_RBUTTONUP || lp == WM_CONTEXTMENU) self->tray.showMenu(self->settings, self->paused, cc::isAutoStartEnabled());
                else if (lp == WM_LBUTTONDBLCLK) self->togglePause();
                return 0;
            }
            if (msg == WM_COMMAND) {
                self->handleCommand(LOWORD(wp));
                return 0;
            }
            if (msg == cc::WM_OPACITY_PREVIEW) {
                self->settings.opacity = std::clamp(static_cast<int>(wp), 10, 100);
                self->applySettingsToPet();
                self->dirty = true;
                return 0;
            }
            if (msg == cc::WM_OPACITY_COMMIT) {
                self->settings.opacity = std::clamp(static_cast<int>(wp), 10, 100);
                self->applySettingsToPet();
                cc::saveSettings(self->settings);
                self->dirty = true;
                if (lp != 0) self->updateLaser();
                return 0;
            }
            if (msg == self->taskbarMsg && !self->isTest && !self->isBench) {
                self->tray.readd();
                return 0;
            }
            if (msg == WM_CLOSE || msg == WM_ENDSESSION) {
                self->laser.set(0);
                self->quit = true;
                return 0;
            }
        }
        return DefWindowProcW(w, msg, wp, lp);
    }

    bool init(HINSTANCE instance) {
        if (!pet.atlas.init()) return false;

        WNDCLASSW cls{};
        cls.lpfnWndProc = wndProc;
        cls.hInstance = instance;
        cls.lpszClassName = L"CatCursorNative.Baked";
        if (!RegisterClassW(&cls)) return false;

        auto makeWin = [&](DWORD extra) -> HWND {
            HWND w = CreateWindowExW(WS_EX_TOOLWINDOW | extra, cls.lpszClassName, L"CatCursorNative",
                                     WS_POPUP, 0, 0, 1, 1, nullptr, nullptr, instance, nullptr);
            if (!w) return nullptr;
            SetWindowLongPtrW(w, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(this));
            return w;
        };

        control = makeWin(0);
        DWORD overlay = WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED | WS_EX_TOPMOST;
        pet.cat.hwnd = makeWin(overlay);
        pet.yarn.hwnd = makeWin(overlay);
        if (!control || !pet.cat.hwnd || !pet.yarn.hwnd) return false;
        if (!opacityPopup.init(instance, control)) return false;

        timer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
        if (!timer) timer = CreateWaitableTimerW(nullptr, FALSE, nullptr);
        if (!timer) return false;

        settings = cc::loadSettings();
        applySettingsToPet();
        if (isTest || isBench) return true;

        if (!laser.init()) return false;

        RAWINPUTDEVICE mouse{ 1, 2, RIDEV_INPUTSINK, control };
        if (!RegisterRawInputDevices(&mouse, 1, sizeof(mouse))) return false;

        HICON icon = static_cast<HICON>(LoadImageW(instance, MAKEINTRESOURCEW(IDI_APPICON), IMAGE_ICON,
                                                   GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), 0));
        if (!icon) icon = LoadIconW(nullptr, IDI_APPLICATION);
        tray.init(control, icon);
        return true;
    }

    int runSelfTest() {
        std::wstring logPath = cc::getDataFolder() + L"\\test.log";
        FILE* log = _wfopen(logPath.c_str(), L"w");
        auto fail = [&](const char* msg) {
            if (log) { fprintf(log, "FAIL: %s\n", msg); fclose(log); }
            return 1;
        };

        POINT pt{ 600, 400 };
        pet.updateMonitor(pt);
        double s = pet.dpi * pet.size / 100.0;

        auto blackStats = pet.atlas.inspect(cc::black_idle.first, s * 0.5);
        auto orangeStats = pet.atlas.inspect(cc::orange_pawLeft.first, s * 0.5);
        auto sleepStats = pet.atlas.inspect(cc::black_sleep.first, s * 0.5);
        auto pushStats = pet.atlas.inspect(cc::black_pushWalk.first + 4, s * 0.5);
        auto yarnStats = pet.atlas.inspect(cc::ball.first, s * 0.5);
        auto yarnLeftStats = pet.atlas.inspect(cc::ballLeft.first, s * 0.5);
        auto pandaIdleStats = pet.atlas.inspect(cc::panda_idle.first, s * 0.5);
        auto pandaSitStats = pet.atlas.inspect(cc::panda_sit.first, s * 0.5);
        auto pandaPushStats = pet.atlas.inspect(cc::panda_pushWalk.first + 4, s * 0.5);
        auto bambooStats = pet.atlas.inspect(cc::bambooBall.first, s * 0.5);
        auto bambooLeftStats = pet.atlas.inspect(cc::bambooBallLeft.first, s * 0.5);

        if (blackStats.visiblePixels < 100 || blackStats.visiblePixels > 90000) return fail("black_idle pixel count invalid");
        if (orangeStats.visiblePixels < 100 || orangeStats.visiblePixels > 90000) return fail("orange_pawLeft pixel count invalid");
        if (sleepStats.visiblePixels < 100) return fail("black_sleep pixel count invalid");
        if (pushStats.visiblePixels < 100) return fail("black_pushWalk pixel count invalid");
        if (yarnStats.visiblePixels < 50) return fail("ball pixel count invalid");
        if (yarnLeftStats.visiblePixels < 50) return fail("ballLeft pixel count invalid");
        if (pandaIdleStats.visiblePixels < 100 || pandaSitStats.visiblePixels < 100 || pandaPushStats.visiblePixels < 100)
            return fail("panda pixel count invalid");
        if (bambooStats.visiblePixels < 50 || bambooLeftStats.visiblePixels < 50)
            return fail("bambooBall pixel count invalid");

        // Display layered window and verify click-through
        if (!pet.cat.show(pet.atlas, cc::black_idle.first, s * 0.5, pt.x, pt.y))
            return fail("UpdateLayeredWindow failed for cat");
        if (!pet.yarn.show(pet.atlas, cc::ball.first, s * 0.5, pt.x + 40.0, pt.y + 20.0))
            return fail("UpdateLayeredWindow failed for yarn");

        RECT rc{};
        GetWindowRect(pet.cat.hwnd, &rc);
        POINT hitPt{ (rc.left + rc.right) / 2, (rc.top + rc.bottom) / 2 };
        HWND hit = WindowFromPoint(hitPt);
        if (hit == pet.cat.hwnd || hit == pet.yarn.hwnd) return fail("overlay window captured click-through");

        LONG_PTR ex = GetWindowLongPtrW(pet.cat.hwnd, GWL_EXSTYLE);
        if ((ex & (WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE)) !=
            (WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE)) {
            return fail("overlay exStyle missing WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE");
        }

        // Verify short-distance edge bounce and long-distance roll without hitting edge
        const double savedBallX = pet.ballX, savedBallY = pet.ballY, savedVx = pet.vx, savedVy = pet.vy;
        pet.ballX = pet.area.right - 40.0 * pet.dpi;
        pet.ballY = (pet.area.top + pet.area.bottom) * 0.5;
        pet.vx = 900.0 * pet.dpi;
        pet.vy = 0.0;
        for (int i = 0; i < 20; ++i) pet.stepReleasedYarn(1.0 / 60.0, s);
        if (!(pet.vx < 0.0 && pet.ballX < pet.area.right)) {
            return fail("yarn short-distance edge bounce failed");
        }

        const double startX = pet.area.left + 120.0 * pet.dpi;
        pet.ballX = startX;
        pet.ballY = (pet.area.top + pet.area.bottom) * 0.5;
        pet.vx = 900.0 * pet.dpi;
        pet.vy = 0.0;
        for (int i = 0; i < 54; ++i) pet.stepReleasedYarn(1.0 / 60.0, s);
        const double rollPx = pet.ballX - startX;
        pet.ballX = savedBallX; pet.ballY = savedBallY; pet.vx = savedVx; pet.vy = savedVy;
        if (!(rollPx > 250.0 * pet.dpi)) {
            return fail("yarn long-distance roll too short");
        }

        if (!opacityPopup.hwnd()) return fail("opacityPopup window creation failed");
        if (!pet.cat.showComposite(pet.atlas, cc::black_pushWalk.first + 4, s * 0.5, pt.x, pt.y,
                                   cc::ballLeft.first, s * 0.5, pt.x + 62.0 * s, pt.y + 8.0 * s, 200))
            return fail("UpdateLayeredWindow composite drag failed");
        if (!pet.cat.showComposite(pet.atlas, cc::panda_pushWalk.first + 4, s * 0.5, pt.x, pt.y,
                                   cc::bambooBallLeft.first, s * 0.5, pt.x + 62.0 * s, pt.y + 8.0 * s, 200))
            return fail("UpdateLayeredWindow panda composite drag failed");
        if (!pet.cat.show(pet.atlas, cc::black_idle.first, s * 0.5, pt.x, pt.y, 128))
            return fail("UpdateLayeredWindow semi-transparent failed for cat");

        // Regression test: reversing drag direction must turn the cat around instead of moonwalking backwards
        pet.drag = true;
        pet.wasDrag = true;
        pet.angle = -kPi / 2.0;
        pet.vx = 0.0;
        pet.vy = 0.0;
        POINT dp{ 400, 400 };
        pet.last = dp;
        pet.x = dp.x + 62.0 * s;
        pet.y = dp.y + 7.8 * s;
        const double testDt = 1.0 / 60.0;
        for (int i = 0; i < 30; ++i) {
            dp.x += 12;
            pet.render(dp, 10.0 + i * testDt, testDt);
        }
        const bool turnOk = (std::sin(pet.angle) > 0.7 && pet.x < dp.x);
        pet.cat.hide();
        pet.yarn.hide();
        if (!turnOk) return fail("drag reversal moonwalk check failed");

        PROCESS_MEMORY_COUNTERS pmc{};
        GetProcessMemoryInfo(GetCurrentProcess(), &pmc, sizeof(pmc));
        if (log) {
            fprintf(log,
                    "PASS black_px=%d orange_px=%d sleep_px=%d push_px=%d yarn_px=%d panda_px=%d panda_sit_px=%d bamboo_px=%d dpi=%.2f ws_mb=%.2f private_mb=%.2f click_through_ok=1 bounce_ok=1 roll_px=%.0f opacity_ok=1 comp_ok=1 turn_ok=1 panda_ok=1 hz=%.0f\n",
                    blackStats.visiblePixels, orangeStats.visiblePixels, sleepStats.visiblePixels,
                    pushStats.visiblePixels, yarnStats.visiblePixels,
                    pandaIdleStats.visiblePixels, pandaSitStats.visiblePixels, bambooStats.visiblePixels,
                    pet.dpi,
                    pmc.WorkingSetSize / (1024.0 * 1024.0), pmc.PagefileUsage / (1024.0 * 1024.0), rollPx, pet.monitorHz);
            fclose(log);
        }
        return 0;
    }

    int runBenchmark() {
        double start = nowSec();
        double last = start - (1.0 / 60.0);
        double shortest = 10.0;
        int frames = 0;

        while (true) {
            double t = nowSec();
            double u = t - start;
            if (u >= 5.0) break;

            POINT p{
                static_cast<LONG>(700 + 350 * std::sin(u * 4.0)),
                static_cast<LONG>(600 + 210 * std::sin(u * 6.0))
            };
            pet.drag = (u >= 1.5 && u < 3.0);
            if (u >= 3.0 && pet.released < 0.0) pet.released = t;
            pet.skin = (u >= 3.5) ? cc::Skin::Orange : cc::Skin::Black;
            if (u >= 4.0 && pet.actionTime < 0.0) pet.play(ActionKind::Roll, 0.64, t);

            double dt = std::clamp(t - last, 0.001, 0.1);
            double period = pet.render(p, t, dt);
            if (frames > 0) shortest = std::min(shortest, t - last);
            ++frames;
            last = t;

            double waitSec = std::max(0.001, period - (nowSec() - t));
            LARGE_INTEGER due{};
            due.QuadPart = -static_cast<LONGLONG>(std::ceil(waitSec * 1e7));
            SetWaitableTimer(timer, &due, 0, nullptr, nullptr, FALSE);
            WaitForSingleObject(timer, 50);
        }

        double totalSec = nowSec() - start;
        PROCESS_MEMORY_COUNTERS pmc{};
        GetProcessMemoryInfo(GetCurrentProcess(), &pmc, sizeof(pmc));
        std::wstring logPath = cc::getDataFolder() + L"\\benchmark.log";
        if (FILE* log = _wfopen(logPath.c_str(), L"w")) {
            fprintf(log, "seconds=%.3f frames=%d fps=%.1f min_interval_ms=%.2f ws_mb=%.2f private_mb=%.2f\n",
                    totalSec, frames, frames / totalSec, shortest * 1000.0,
                    pmc.WorkingSetSize / (1024.0 * 1024.0), pmc.PagefileUsage / (1024.0 * 1024.0));
            fclose(log);
        }
        return 0;
    }

    void run() {
        double last = -1.0;
        double deadline = 0.0;
        double armed = -1.0;
        double report = nowSec();
        int frames = 0;

        HANDLE waits[]{ timer, laser.guard };
        DWORD waitCount = laser.guard ? 2 : 1;

        while (!quit) {
            MSG msg{};
            for (int i = 0; i < 64 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE); ++i) {
                if (msg.message == WM_QUIT) { quit = true; break; }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            if (quit) break;

            double t = nowSec();
            double targetHz = settings.ultraLowPower ? std::min(30.0, pet.monitorHz) : pet.monitorHz;
            double minInterval = 1.0 / targetHz;

            if (!paused) {
                if (dirty) {
                    deadline = std::min(deadline, last + minInterval);
                    dirty = false;
                }
                if (t >= deadline && (t - last) >= minInterval) {
                    POINT p = pet.last;
                    GetCursorPos(&p);
                    if (held && (GetAsyncKeyState(VK_LBUTTON) & 0x8000) == 0) {
                        held = false;
                        pet.drop(t);
                    }
                    if (held && std::hypot(p.x - down.x, p.y - down.y) >= 3.0) {
                        pet.drag = true;
                    }

                    double dt = last < 0.0 ? minInterval : std::clamp(t - last, 0.001, 0.1);
                    double period = pet.render(p, t, dt);
                    updateLaser();

                    ++frames;
                    last = t;
                    deadline = t + std::max(minInterval, period);

                    if (t - report >= 2.0) {
                        double fps = frames / (t - report);
                        frames = 0;
                        report = t;
                        wchar_t tip[64];
                        swprintf(tip, _countof(tip), L"猫猫光标 · %.1f FPS", fps);
                        tray.setTooltip(tip);
                    }
                }

                if (armed != deadline) {
                    double rem = std::max(0.001, deadline - nowSec());
                    LARGE_INTEGER due{};
                    due.QuadPart = -static_cast<LONGLONG>(std::ceil(rem * 1e7));
                    SetWaitableTimer(timer, &due, 0, nullptr, nullptr, FALSE);
                    armed = deadline;
                }
            } else {
                armed = -1.0;
            }

            DWORD res = MsgWaitForMultipleObjectsEx(waitCount, waits, INFINITE, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
            if (res == WAIT_OBJECT_0) {
                armed = -1.0;
            } else if (waitCount == 2 && res == WAIT_OBJECT_0 + 1) {
                // Guard process exited unexpectedly; restore cursor and exit cleanly.
                laser.set(0);
                quit = true;
            }
        }
    }

    ~App() {
        opacityPopup.destroy();
        laser.set(0);
        tray.remove();
        if (timer) CloseHandle(timer);
        for (HWND w : { pet.cat.hwnd, pet.yarn.hwnd, control }) {
            if (w) DestroyWindow(w);
        }
    }
};

} // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR args, int) {
    if (args && wcsncmp(args, L"--guard ", 8) == 0) return cc::guardMain(args);
    if (args && wcscmp(args, L"--restore") == 0) return cc::restoreScheme() ? 0 : 1;

    HANDLE single = CreateMutexW(nullptr, FALSE, L"Local\\CatCursorNative.Windows");
    if (!single || GetLastError() == ERROR_ALREADY_EXISTS) {
        if (single) CloseHandle(single);
        return 2;
    }

    if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED))) {
        CloseHandle(single);
        return 1;
    }

    int code = 0;
    {
        App app;
        app.isTest = (args && wcscmp(args, L"--self-test") == 0);
        app.isBench = (args && wcscmp(args, L"--benchmark") == 0);
        if (!app.init(instance)) {
            if (!app.isTest && !app.isBench) {
                MessageBoxW(nullptr, L"猫猫光标初始化失败，已尝试恢复系统指针。", L"猫猫光标", MB_ICONERROR);
            }
            code = 1;
        } else if (app.isTest) {
            code = app.runSelfTest();
        } else if (app.isBench) {
            code = app.runBenchmark();
        } else {
            app.run();
        }
    }

    CoUninitialize();
    CloseHandle(single);
    return code;
}
