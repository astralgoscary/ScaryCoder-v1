# Сборка ScaryCoder 2.7 Idea

Требуются JDK 21, ECJ, Android SDK 34, Build Tools 35+, zip и ключ подписи. Задайте SDK, BUILD_TOOLS, STORE и PASS; запустите `PREVIEW=1 bash mobile/build.sh`. Веса в APK не вшиты и скачиваются приложением с проверкой размера и SHA‑256. Для обновления существующей сборки используйте тот же ключ подписи.

Native-анализатор собирается скриптом `native/build-syntax.sh` с NDK r27c. Для локальных проверок запустите `node tests/library-context.test.js` и `node tests/quality.test.js` из корня. Тест WebView-моста: `JSDOM_PATH=/absolute/path/to/jsdom node tests/idea-bridge.test.cjs`, jsdom 26.1.0. Это проверка логики моста в модели DOM, не эмулятор Android. Физическое устройство не тестировалось.

Android разрешает запись только в выбранную через системный диалог папку. ScaryCoder создаёт в ней выделенные подпапки; отключение папки не удаляет выгруженные файлы.
