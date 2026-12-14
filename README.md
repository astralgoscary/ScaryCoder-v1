# ScaryCoder 3.1 · Idea
[Подписанный APK 3.1](previews/ScaryCoder-3.1-Idea.apk) · [Готовые примеры Fabric и Paper](previews/Minecraft-1.21.11-Fabric-Paper.zip)

[Планировщик задач программирования](models/scaryCoder-v2/programming-3.1): новый код, исправления, тесты, рефакторинг, сборка и ревью. Автоматический режим подсказывает тип задачи; отдельное ревью не перезаписывает открытый файл.

В Idea выберите **Мод Fabric** или **Плагин Paper**. Оба профиля настроены на Minecraft Java 1.21.11 и JDK 21. Режимы не смешивают платформы. При выбранной рабочей папке вместе с Java-файлом сохраняются метаданные и сценарий сборки: Gradle для Fabric, Maven для Paper.

- [Новый обученный маршрутизатор](models/scaryCoder-v2/minecraft-3.0-planner) понимает естественные формулировки ответа на команду и личного приветствия при входе. Например: «При подключении напиши игроку „Рады видеть“». При неуверенности приложение оставляет запрос в режиме обычной генерации.
- Кнопка **Стартовый /idea** создаёт небольшой проект с командой.
- Для своей команды напишите, например, `команда /salute → «Привет!»`. Чётко указанная команда и короткий ответ попадают в проверяемый шаблон. Произвольные функции генерирует модель и их следует проверять перед сборкой.
- Для Fabric соберите проект на ПК через Gradle 9.2.1 и положите remapped JAR в `mods` вместе с Fabric API. Для Paper используйте Maven, JAR из `target` положите в `plugins`. Это не Bedrock.
- [Локальный сборщик](compiler/README.md) поддерживает простые Java JAR и Windows x64 EXE; Minecraft-проекты требуют своих API и собираются отдельно.

[Эксперимент обучения Minecraft и результаты](models/scaryCoder-v2/minecraft-2.9): на двух новых командах и базовая модель, и обученный адаптер дали 0/2 компилируемых ответов. Шаблоны прошли компиляцию 2/2. Экспериментальный адаптер не включён по умолчанию. На готовом примере Fabric отдельно прошёл выделенный серверный GameTest. Пример Paper собран Maven; в игре Paper не запускался.

[Эксперимент обучения запускаемых программ](models/scaryCoder-v2/build-2.8): оба профиля скомпилировали 8/8, правильный вывод на 6/8. Компилятор и приложение не запускают код автоматически.

APK использует ту же подпись и идентификатор Preview 1.5B, что и версия 2.7. Веса после первой проверенной загрузки работают офлайн. Физический Android и реальный USB-мост этой сборкой не тестировались.

## ScaryCoder 3.3

[Android ARM64 APK](previews/ScaryCoder-3.3-Idea.apk) (preview signature; Android 8 or newer). The catalog offers local 0.5B, 1.5B and optional official Qwen2.5-Coder 7B Instruct Q2_K downloads. The optional 7B requires a 3.02 GB download and tested simple inference on Linux only. No 7B weights are in the APK. Chat history and workspace exports remain local.

Seven starting projects: Python CLI/HTTP/SQLite, static web, Java Swing, C++/CMake and Android Java. Starter routing was trained separately (114 synthetic training requests; 26 correct suggestions and 7 abstentions out of 33 held-out requests). Base model weights were not updated.

The [optional builder companion](compiler/) supports Java JAR, Python PYZ and C++ Windows x64/Linux x64/Linux ARM64/Android ARM64/Android ARMv7. Android compiler outputs are console ELF binaries (API 26+), not APKs. Full Android app template builds use Android SDK/Gradle on a computer. All seven companion targets passed authenticated HTTP build tests; generated artifacts were not executed on target devices.

## ScaryCoder Agent 5.1 Offline

[Setup for Linux/WSL](agent/README.md) · [Download source bundle](previews/ScaryCoder-Agent-5.1-Offline.zip).
This release supersedes 5.0 Preview. Inference uses a locally installed Qwen2.5-Coder GGUF through native llama.cpp; no cloud provider or cloud API key is required.
Once the model and tools are installed, inference and compilation use only the local machine. The Android 3.3 APK is unchanged.

## ScaryCoder 3.4 Studio Preview

[Android ARM64 APK](previews/ScaryCoder-3.4-Idea.apk). Added a paper-and-ink chat
theme, a conversation mode separate from code editing, local follow-up context
within the current chat, and distinct profiles for all three model sizes. Android model
weights were not retrained or replaced. Native context limits are now 2,048 tokens
for 0.5B, 3,072 for 1.5B and 4,096 for 7B; these totals include the model's context,
instructions and response. Larger models need more memory. The APK uses local
generation, with an initial weights download per model, and no cloud inference API.
The existing 5.1 Offline CLI remains separate.
