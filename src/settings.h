#pragma once
#include <string>

namespace cc {

struct AppSettings {
    bool orange = false;        // false = black, true = orange
    int size = 78;              // 55, 78, 116
    bool ultraLowPower = false; // false = 60 FPS max, true = 30 FPS max
    bool keepPointer = false;   // true = never replace system cursor
    int opacity = 100;          // 10..100
};

std::wstring getDataFolder();
AppSettings loadSettings();
void saveSettings(const AppSettings& s);
bool isAutoStartEnabled();
bool setAutoStart(bool enable);

} // namespace cc
