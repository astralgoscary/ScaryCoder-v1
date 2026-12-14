# ScaryCoder Build Companion

Локальный помощник для сборки **одного файла Java в запускаемый JAR** или **одного файла C++17 в Windows x64 EXE**. Компилятор работает на ПК, Android передаёт ему текст через USB и получает файл. Приложение и помощник **не запускают** результат. Для безопасной работы требуется Linux или WSL2 с поддержкой изоляции.

## 1. Подготовьте ПК

Пример для Debian/Ubuntu или WSL2:

```sh
sudo apt install python3 openjdk-17-jdk bubblewrap util-linux curl xz-utils
```

Java нужна только для JAR. Для EXE нужен официальный [Zig 0.15.2](https://ziglang.org/download/). Пример установки для Linux x86-64:

```sh
curl -fLO https://ziglang.org/download/0.15.2/zig-x86_64-linux-0.15.2.tar.xz
printf '%s  %s\n' 02aa270f183da276e5b5920b1dac44a63f1a49e55050ebde3aecc9eb82f93239 zig-x86_64-linux-0.15.2.tar.xz | sha256sum -c -
tar -xJf zig-x86_64-linux-0.15.2.tar.xz
```

Для ARM64 используйте [архив Linux aarch64](https://ziglang.org/download/0.15.2/zig-aarch64-linux-0.15.2.tar.xz), SHA-256 `958ed7d1e00d0ea76590d27666efbf7a932281b3d7ba0c6b01b0ff26498f667f`. Целевой EXE всё равно Windows x64. Обе суммы взяты из [официального индекса](https://ziglang.org/download/index.json). В командах ниже подставьте путь к своему `zig`; для Java можно указать `--jdk-home /путь/к/jdk`, если `javac` не найден автоматически.

```sh
python3 companion.py doctor --zig ./zig-x86_64-linux-0.15.2/zig
umask 077
python3 companion.py token > .bridge-token
python3 companion.py serve --zig ./zig-x86_64-linux-0.15.2/zig --token-file .bridge-token
```

Перед запуском на ПК установите [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools). На телефоне включите отладку по USB, подключите его к доверенному ПК и подтвердите подключение. Команды запускайте в том же окружении, где работает ADB-сервер:

```sh
adb devices
adb reverse tcp:8765 tcp:8765
```

Затем укажите в приложении токен из `.bridge-token`. Адрес моста на телефоне: `http://127.0.0.1:8765`. Для отключения: `adb reverse --remove tcp:8765`, затем остановите мост через Ctrl+C. После переподключения телефона может понадобиться повторить `adb reverse`.

На Windows можно запустить мост в WSL2, а Android подключить через Windows ADB. Перед `adb reverse` проверьте в PowerShell, что `curl.exe http://127.0.0.1:8765/health` возвращает `{"ok":true}`: WSL должен передавать localhost в Windows. Если нет, проверьте [настройку сети WSL](https://learn.microsoft.com/windows/wsl/networking); не переводите мост на публичный адрес. Вариант с полноценным Linux тоже подходит.

**Termux:** сам Python в Termux не заменяет JDK, Zig и Linux sandbox. Запуск моста в обычном Termux без проверенной изоляции не поддерживается. Полноценный Linux внутри подходящего окружения возможен только если `doctor` действительно подтверждает bubblewrap/seccomp; на Android этот путь не проверен.

## 2. Сборка и ограничения

- **Java:** обычный Java-код, одна точка входа `public static void main(String[] args)`, стандартная библиотека JDK, целевая совместимость Java 17+. Kotlin, Android SDK, Gradle и сторонние зависимости не поддерживаются.
- **C++:** один исходник, `int main()`, стандартные заголовки C/C++ из разрешённого набора, Windows x64. Локальные `#include`, нештатные заголовки, inline asm и внешние директивы отклоняются. `<bits/stdc++.h>` не является стандартным заголовком; используйте нужные `<iostream>`, `<vector>` и т. д.
- Исходник до 96 КБ, артефакт до 16 МБ, одна сборка одновременно. Холодная сборка Zig может занять значительно больше времени, чем Java. В случае отказа апп получает диагностику, а не ложный файл.
- Мост слушает только `127.0.0.1`; нужен случайный токен. Компиляторы запускаются фиксированным argv без shell, с ограничениями ресурсов, отдельным файловым пространством и seccomp-блокировкой сокетов. У Java отключены annotation processors. Не открывайте порт в локальную сеть или Интернет. Содержимое исходника всё равно проверяйте перед ручным запуском результата.

Без приложения можно собрать локальный файл:

```sh
python3 companion.py build --language Java Example.java -o Example.jar
python3 companion.py build --language C++ --zig ./zig-x86_64-linux-0.15.2/zig main.cpp -o Example.exe
```

## API для приложения

`POST /build`, `Authorization: Bearer TOKEN`, `Content-Type: application/json`, тело: `{"language":"Java","source":"..."}` или `"C++"`. Успех: HTTP 200, байты `ScaryProject.jar` или `ScaryProject.exe`, имя в `Content-Disposition`. Ошибки возвращаются как JSON `{"error":"..."}`. `GET /health` подтверждает доступность моста и не раскрывает настройки. Вызов не отправляет код в Интернет.

Проверки:

```sh
SCARYCODER_TEST_JDK=/путь/к/jdk SCARYCODER_TEST_ZIG=/путь/к/zig python3 -m unittest -v test_companion
```

Тесты проверяют форматы артефактов, но не запускают их. См. официальные материалы: [ADB](https://developer.android.com/tools/adb), [bubblewrap](https://github.com/containers/bubblewrap), [javac](https://docs.oracle.com/en/java/javase/17/docs/specs/man/javac.html), [PE](https://learn.microsoft.com/windows/win32/debug/pe-format).
