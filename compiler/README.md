# ScaryCoder Build Companion

Локальный помощник для одного исходного файла: **Python → PYZ**, **Java → JAR**, **C++17 → Windows x64 EXE или ELF для Linux x64/ARM64 и Android ARM64/ARMv7**. Компилятор работает на ПК, Android передаёт ему текст через USB и получает файл. Приложение и помощник **не запускают** результат. Для безопасной работы требуется Linux или WSL2 с поддержкой изоляции.

## 1. Подготовьте ПК

Пример для Debian/Ubuntu или WSL2:

```sh
sudo apt install python3 openjdk-17-jdk build-essential bubblewrap util-linux curl xz-utils
```

JDK нужен только для JAR. Для Linux x64 ELF помощник предпочитает системный G++ на ПК x86-64; без него использует Zig. Для Linux ARM64 ELF и Windows EXE нужен официальный [Zig 0.15.2](https://ziglang.org/download/). Пример установки для Linux x86-64:

```sh
curl -fLO https://ziglang.org/download/0.15.2/zig-x86_64-linux-0.15.2.tar.xz
printf '%s  %s\n' 02aa270f183da276e5b5920b1dac44a63f1a49e55050ebde3aecc9eb82f93239 zig-x86_64-linux-0.15.2.tar.xz | sha256sum -c -
tar -xJf zig-x86_64-linux-0.15.2.tar.xz
```

Для ARM64 используйте [архив Linux aarch64](https://ziglang.org/download/0.15.2/zig-aarch64-linux-0.15.2.tar.xz), SHA-256 `958ed7d1e00d0ea76590d27666efbf7a932281b3d7ba0c6b01b0ff26498f667f`. Архитектура архива Zig относится к компьютеру сборки; целевая архитектура результата задаётся отдельно. Сборка на хосте ARM64 и резервная сборка Linux x64 ELF через Zig здесь не тестировались. Обе суммы взяты из [официального индекса](https://ziglang.org/download/index.json). В командах ниже подставьте путь к своему `zig`; для Java можно указать `--jdk-home /путь/к/jdk`, если `javac` не найден автоматически.

Для Android ARM64 и ARMv7 отдельно установите официальный [Android NDK r27c](https://developer.android.com/ndk/downloads) для Linux x86-64 (ревизия 27.2.12479018). Мост принимает локальный путь с `--ndk-home` либо через `SCARYCODER_NDK_HOME`; сам ничего не скачивает. Официальный архив: `https://dl.google.com/android/repository/android-ndk-r27c-linux.zip`, SHA-1 из индекса SDK: `090e8083a715fdb1a3e402d0763c388abb03fb4e`. Мост проверяет ревизию и использует [NDK Clang с целевым API 26](https://developer.android.com/ndk/guides/other_build_systems). На этих целях требуется ПК x86-64.

```sh
python3 companion.py doctor --zig ./zig-x86_64-linux-0.15.2/zig
umask 077
python3 companion.py token > .bridge-token
python3 companion.py serve --zig ./zig-x86_64-linux-0.15.2/zig --ndk-home ./android-ndk-r27c --token-file .bridge-token
```

Если Windows EXE и Linux ARM64 не нужны и доступны системные G++/Python/JDK, параметр `--zig` можно опустить. Если не нужны Android ELF, можно не указывать `--ndk-home`.

Перед запуском на ПК установите [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools). На телефоне включите отладку по USB, подключите его к доверенному ПК и подтвердите подключение. Команды запускайте в том же окружении, где работает ADB-сервер:

```sh
adb devices
adb reverse tcp:8765 tcp:8765
```

Затем укажите в приложении токен из `.bridge-token`. Адрес моста на телефоне: `http://127.0.0.1:8765`. Для отключения: `adb reverse --remove tcp:8765`, затем остановите мост через Ctrl+C. После переподключения телефона может понадобиться повторить `adb reverse`.

На Windows можно запустить мост в WSL2, а Android подключить через Windows ADB. Перед `adb reverse` проверьте в PowerShell, что `curl.exe http://127.0.0.1:8765/health` возвращает `{"ok":true}`: WSL должен передавать localhost в Windows. Если нет, проверьте [настройку сети WSL](https://learn.microsoft.com/windows/wsl/networking); не переводите мост на публичный адрес. Вариант с полноценным Linux тоже подходит.

**Termux:** сам Python в Termux не заменяет JDK, Zig и Linux sandbox. Запуск моста в обычном Termux без проверенной изоляции не поддерживается. Полноценный Linux внутри подходящего окружения возможен только если `doctor` действительно подтверждает bubblewrap/seccomp; на Android этот путь не проверен.

## 2. Сборка и ограничения

- **Python:** исходник проверяется на синтаксис в системном Python 3 без исполнения, затем упаковывается как ZIP-приложение с `__main__.py`. `*.pyz` не является EXE и не содержит интерпретатор или сторонние пакеты. Для ручного запуска после проверки исходника: `python3 Example.pyz`.
- **Java:** обычный Java-код, одна точка входа `public static void main(String[] args)`, стандартная библиотека JDK, целевая совместимость Java 17+. Kotlin, Android SDK, Gradle и сторонние зависимости не поддерживаются.
- **C++:** один исходник, `int main()`, стандартные заголовки C/C++ из разрешённого набора. Windows x64, Linux x64/ARM64 и Android ARM64/ARMv7 предназначены для разных систем. Linux ARM64 — статический ELF. Android ARM64 и ARMv7 — нативные **консольные ELF для API 26 (Android 8.0) и выше по целевому ABI**, а не APK и не приложения с интерфейсом. ARMv7 требует поддержки 32-битного ARM на устройстве. Прямой запуск из общей памяти Android может быть запрещён; работа на конкретных телефонах не проверялась. После передачи ELF на Linux может понадобиться `chmod +x Example.elf`. Локальные `#include`, нештатные заголовки, inline asm и внешние директивы отклоняются. `<bits/stdc++.h>` не является стандартным заголовком; используйте нужные `<iostream>`, `<vector>` и т. д.
- Исходник до 96 КБ, артефакт до 16 МБ, одна сборка одновременно. Изолированная сборка Zig использует новый кэш на каждый запрос и может занять до трёх минут. В случае отказа приложение получает диагностику, а не файл.
- Мост слушает только `127.0.0.1`; нужен случайный токен. Компиляторы запускаются фиксированным argv без shell, с ограничениями ресурсов, отдельным файловым пространством и seccomp-блокировкой сокетов. У Java отключены annotation processors. Не открывайте порт в локальную сеть или Интернет. Содержимое исходника всё равно проверяйте перед ручным запуском результата.

Без приложения можно собрать локальный файл:

```sh
python3 companion.py build --language Python Example.py -o Example.pyz
python3 companion.py build --language Java Example.java -o Example.jar
python3 companion.py build --language C++ --target exe --zig ./zig-x86_64-linux-0.15.2/zig main.cpp -o Example.exe
python3 companion.py build --language C++ --target elf main.cpp -o Example-linux-x64.elf
python3 companion.py build --language C++ --target linux-arm64 --zig ./zig-x86_64-linux-0.15.2/zig main.cpp -o Example-linux-arm64.elf
python3 companion.py build --language C++ --target android-arm64 --ndk-home ./android-ndk-r27c main.cpp -o Example-android-arm64.elf
python3 companion.py build --language C++ --target android-armv7 --ndk-home ./android-ndk-r27c main.cpp -o Example-android-armv7.elf
```

## API для приложения

`POST /build`, `Authorization: Bearer TOKEN`, `Content-Type: application/json`. Например: `{"language":"C++","source":"int main() {}","target":"elf"}`. Поле `target` необязательно: у Python по умолчанию `pyz`, у Java — `jar`, у C++ — `exe`. Дополнительные цели C++: `elf` (Linux x64), `linux-arm64`, `android-arm64`, `android-armv7`. Успех: HTTP 200, байты `ScaryProject.pyz`, `ScaryProject.jar`, `ScaryProject.exe` или `ScaryProject.elf`; для новых платформ имя включает цель, например `ScaryProject-android-arm64.elf`. Имя в `Content-Disposition`. Ошибки — JSON `{"error":"..."}`: 400 при неправильном запросе или сочетании языка и формата, 401 при неправильном токене, 422 при ошибке компиляции, 429 при занятости моста, 503 при отсутствии инструмента. `GET /health` подтверждает доступность моста и не раскрывает настройки. Вызов не отправляет код в Интернет.

Проверки:

```sh
SCARYCODER_TEST_JDK=/путь/к/jdk SCARYCODER_TEST_ZIG=/путь/к/zig \
  SCARYCODER_TEST_NDK=/путь/к/ndk python3 -m unittest -v test_companion
```

Тесты проверяют форматы артефактов, но не запускают их. См. официальные материалы: [ADB](https://developer.android.com/tools/adb), [bubblewrap](https://github.com/containers/bubblewrap), [javac](https://docs.oracle.com/en/java/javase/17/docs/specs/man/javac.html), [PE](https://learn.microsoft.com/windows/win32/debug/pe-format).
