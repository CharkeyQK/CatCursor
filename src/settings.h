#pragma once
#include <string>

namespace cc {

enum class Skin : int {
    Black = 0,
    Orange = 1,
    Panda = 2
};

struct AppSettings {
    Skin skin = Skin::Black;
    int size = 78;              // 55, 78, 116
    bool ultraLowPower = false; // false = monitor Hz max, true = 30 FPS max
    bool keepPointer = false;   // true = never replace system cursor
    int opacity = 100;          // 10..100
};

std::wstring getDataFolder();
AppSettings loadSettings();
void saveSettings(const AppSettings& s);
bool isAutoStartEnabled();
bool setAutoStart(bool enable);

} // namespace cc
