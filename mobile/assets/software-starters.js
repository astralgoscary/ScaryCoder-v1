(function (root, make) {
    const api = make();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.ScarySoftwareStarters = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
    'use strict';
    const file = (path, content) => ({ path, content: content.trimStart() });
    const create = (id, name, language, description, entryPath, instructions, files) => ({
        id, name, language, description, entryPath, instructions, files: [
            ...files, file('README.md', '# ' + name + '\n\n' + description + '\n\n' + instructions + '\n'),
        ],
    });

    const pythonCli = create(
        'python-cli', 'Статистика текста', 'Python', 'Консольная утилита считает строки, слова и символы в UTF-8.',
        'main.py', 'Нужен Python 3.10+. Запуск: python3 main.py example.txt; добавьте --json для JSON. Знак - вместо пути читает stdin. Сетевых зависимостей нет.',
        [
            file('main.py', String.raw`
import argparse
import json
import sys
from pathlib import Path

def measure(text):
    return {"lines": len(text.splitlines()), "words": len(text.split()), "characters": len(text)}

def main(argv=None):
    parser = argparse.ArgumentParser(description="Count lines, words and characters in UTF-8 text")
    parser.add_argument("input", help="UTF-8 file, or - for stdin")
    parser.add_argument("--json", action="store_true", help="print a JSON object")
    args = parser.parse_args(argv)
    try:
        if args.input == "-":
            text = sys.stdin.buffer.read().decode("utf-8")
        else:
            text = Path(args.input).read_bytes().decode("utf-8")
    except (OSError, UnicodeError) as error:
        parser.error(str(error))
    counts = measure(text)
    if args.json:
        print(json.dumps(counts))
    else:
        print("Lines: {lines}\nWords: {words}\nCharacters: {characters}".format(**counts))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
`),
            file('example.txt', 'Первая строка\nSecond line\n'),
        ],
    );

    const pythonHttp = create(
        'python-http', 'Локальный API статистики', 'Python', 'HTTP API выдаёт JSON и вычисляет статистику целых чисел.',
        'server.py', 'Нужен Python 3.10+. Запуск: python3 server.py --port 8000. Проверьте curl "http://127.0.0.1:8000/stats?n=3&n=7". Сервер слушает только 127.0.0.1, предназначен для локальной разработки и не годится как публичный сервер.',
        [
            file('server.py', String.raw`
import argparse
import json
import re
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

INTEGER = re.compile(r"-?[0-9]{1,9}")

def get_result(target):
    if len(target) > 4096:
        return 414, {"error": "URL too long"}
    try:
        url = urlsplit(target)
    except ValueError:
        return 400, {"error": "Invalid URL"}
    if url.path == "/health":
        return 200, {"status": "ok"}
    if url.path != "/stats":
        return 404, {"error": "Not found"}
    try:
        query = parse_qs(url.query, keep_blank_values=True, strict_parsing=True, max_num_fields=32)
    except ValueError:
        return 400, {"error": "Expected 1 to 32 parameters named n"}
    values = query.get("n", [])
    if set(query) != {"n"} or not values or not all(INTEGER.fullmatch(value) for value in values):
        return 400, {"error": "Each n must be a signed integer of up to nine digits"}
    numbers = [int(value) for value in values]
    return 200, {"count": len(numbers), "sum": sum(numbers), "min": min(numbers), "max": max(numbers)}

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        status, result = get_result(self.path)
        body = json.dumps(result).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

def main():
    parser = argparse.ArgumentParser(description="Run a local statistics API")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("port must be between 1 and 65535")
    with HTTPServer(("127.0.0.1", args.port), Handler) as server:
        print(f"Listening on http://127.0.0.1:{args.port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__ == "__main__":
    main()
`),
            file('test_server.py', String.raw`
import unittest
from server import get_result

class RouteTests(unittest.TestCase):
    def test_stats(self):
        self.assertEqual(get_result("/stats?n=-2&n=4"), (200, {"count": 2, "sum": 2, "min": -2, "max": 4}))

    def test_invalid(self):
        for url in ["/stats", "/stats?n=", "/stats?n=nan", "/stats?other=1", "/stats?n=1000000000"]:
            with self.subTest(url=url):
                self.assertEqual(get_result(url)[0], 400)

    def test_health_and_missing(self):
        self.assertEqual(get_result("/health"), (200, {"status": "ok"}))
        self.assertEqual(get_result("/absent")[0], 404)

if __name__ == "__main__":
    unittest.main()
`),
        ],
    );

    const webStatic = create(
        'web-static', 'Список дел в браузере', 'HTML', 'Веб-приложение без CDN: добавление, завершение и удаление задач.',
        'index.html', 'Откройте index.html в браузере. Для стабильного хранения можно запустить python3 -m http.server 8000 --bind 127.0.0.1 в папке проекта. Хранение локальное и зависит от профиля браузера; синхронизации и сервера у приложения нет.',
        [
            file('index.html', `
<!doctype html>
<html lang="ru">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Список дел</title>
    <link rel="stylesheet" href="style.css">
    <script src="app.js" defer></script>
</head>
<body>
<main>
    <h1>Список дел</h1>
    <form id="form">
        <label for="task">Новая задача</label>
        <div class="input-row">
            <input id="task" maxlength="120" required>
            <button type="submit">Добавить</button>
        </div>
    </form>
    <p id="status" role="status"></p>
    <ul id="tasks"></ul>
</main>
</body>
</html>
`),
            file('style.css', `
:root { color-scheme: light dark; font-family: system-ui, sans-serif; line-height: 1.5; }
main { max-width: 38rem; margin: 3rem auto; padding: 0 1rem; }
h1 { line-height: 1.1; margin-bottom: 1.5rem; }
label { display: block; font-weight: 600; margin-bottom: .4rem; }
.input-row, li { display: flex; gap: .6rem; align-items: center; }
input:not([type=checkbox]) { min-width: 0; flex: 1; }
input, button { font: inherit; padding: .45rem; }
ul { list-style: none; padding: 0; }
li { border-block-end: 1px solid currentColor; padding: .65rem 0; }
li span { flex: 1; overflow-wrap: anywhere; }
li[data-done=true] span { text-decoration: line-through; opacity: .75; }
`),
            file('app.js', String.raw`
'use strict';

const form = document.querySelector('#form');
const input = document.querySelector('#task');
const list = document.querySelector('#tasks');
const status = document.querySelector('#status');
const key = 'scary-starter-tasks-v1';
let tasks = [];
let storageError = false;

try {
    const previous = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(previous)) {
        tasks = previous.filter(task => task && typeof task.title === 'string' && typeof task.done === 'boolean');
    }
} catch (_) {
    storageError = true;
}

function saveAndRender() {
    try {
        localStorage.setItem(key, JSON.stringify(tasks));
        storageError = false;
    } catch (_) {
        storageError = true;
    }
    render();
}

function render() {
    list.replaceChildren();
    for (const task of tasks) {
        const row = document.createElement('li');
        row.dataset.done = String(task.done);
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = task.done;
        check.setAttribute('aria-label', 'Отметить задачу: ' + task.title);
        check.addEventListener('change', () => { task.done = check.checked; saveAndRender(); });
        const text = document.createElement('span');
        text.textContent = task.title;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Удалить';
        remove.setAttribute('aria-label', 'Удалить задачу: ' + task.title);
        remove.addEventListener('click', () => {
            tasks = tasks.filter(entry => entry !== task);
            saveAndRender();
        });
        row.append(check, text, remove);
        list.appendChild(row);
    }
    status.textContent = 'Осталось: ' + tasks.filter(task => !task.done).length +
        (storageError ? '. Браузер не смог сохранить изменения.' : '');
}

form.addEventListener('submit', event => {
    event.preventDefault();
    const title = input.value.trim();
    if (!title || title.length > 120) return;
    tasks.push({ title, done: false });
    input.value = '';
    saveAndRender();
    input.focus();
});
render();
`),
        ],
    );

    const javaSwing = create(
        'java-swing', 'Секундомер Swing', 'Java', 'Настольное приложение запускает, приостанавливает и сбрасывает секундомер.',
        'src/Main.java', 'Нужен настольный JDK 17+ с GUI. Соберите: javac -encoding UTF-8 -d out src/Main.java. Запустите: java -cp out Main. Самопроверка формата: java -cp out Main --self-test. Swing не запускается как Android-приложение.',
        [
            file('src/Main.java', String.raw`
import java.awt.BorderLayout;
import java.awt.FlowLayout;
import java.awt.Font;
import java.util.Locale;
import javax.swing.JButton;
import javax.swing.JFrame;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.SwingConstants;
import javax.swing.SwingUtilities;
import javax.swing.Timer;

public final class Main {
    private long accumulated;
    private long started;
    private boolean running;
    private final JLabel display = new JLabel("00:00.0", SwingConstants.CENTER);

    static String format(long milliseconds) {
        long seconds = milliseconds / 1000;
        return String.format(Locale.ROOT, "%02d:%02d.%d", seconds / 60, seconds % 60, (milliseconds / 100) % 10);
    }

    private void refresh() {
        long nanos = accumulated + (running ? System.nanoTime() - started : 0);
        display.setText(format(nanos / 1_000_000));
    }

    private void show() {
        JFrame frame = new JFrame("Секундомер");
        frame.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
        display.setFont(new Font(Font.MONOSPACED, Font.BOLD, 38));
        frame.add(display, BorderLayout.CENTER);
        JPanel controls = new JPanel(new FlowLayout());
        JButton toggle = new JButton("Старт");
        JButton reset = new JButton("Сброс");
        toggle.addActionListener(event -> {
            if (running) accumulated += System.nanoTime() - started;
            else started = System.nanoTime();
            running = !running;
            toggle.setText(running ? "Пауза" : "Дальше");
            refresh();
        });
        reset.addActionListener(event -> {
            accumulated = 0;
            running = false;
            toggle.setText("Старт");
            refresh();
        });
        controls.add(toggle);
        controls.add(reset);
        frame.add(controls, BorderLayout.SOUTH);
        frame.setSize(330, 170);
        frame.setLocationRelativeTo(null);
        frame.setVisible(true);
        new Timer(50, event -> refresh()).start();
    }

    public static void main(String[] args) {
        if (args.length == 1 && "--self-test".equals(args[0])) {
            if (!format(61_950).equals("01:01.9") || !format(0).equals("00:00.0"))
                throw new IllegalStateException("Unexpected time format");
            System.out.println("OK");
            return;
        }
        SwingUtilities.invokeLater(() -> new Main().show());
    }
}
`),
        ],
    );

    const cppCli = create(
        'cpp-cli', 'Статистика чисел на C++', 'C++', 'Кроссплатформенная консольная программа вычисляет минимум, максимум и среднее.',
        'src/main.cpp', 'Нужны C++17 и CMake 3.16+. Соберите: cmake -S . -B build; затем cmake --build build. Запуск: ./build/number_stats 3 -2 7. В Linux можно собрать напрямую: g++ -std=c++17 src/main.cpp -o number_stats. В Windows путь к .exe зависит от генератора CMake.',
        [
            file('CMakeLists.txt', `
cmake_minimum_required(VERSION 3.16)
project(number_stats LANGUAGES CXX)
add_executable(number_stats src/main.cpp)
set_target_properties(number_stats PROPERTIES CXX_STANDARD 17 CXX_STANDARD_REQUIRED YES CXX_EXTENSIONS NO)
enable_testing()
add_test(NAME sample COMMAND number_stats 3 -2 7)
set_tests_properties(sample PROPERTIES PASS_REGULAR_EXPRESSION "count=3 min=-2 max=7 mean=2[.]666666667")
`),
            file('src/main.cpp', String.raw`
#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <limits>
#include <locale>
#include <sstream>
#include <string>

bool parse_number(const std::string& text, double& result) {
    std::istringstream input(text);
    input.imbue(std::locale::classic());
    input >> std::noskipws >> result;
    return input && input.peek() == std::char_traits<char>::eof() && std::isfinite(result);
}

int main(int argc, char** argv) {
    if (argc < 2) {
        std::cerr << "Usage: number_stats NUMBER [NUMBER ...]\n";
        return 2;
    }
    double low = std::numeric_limits<double>::infinity();
    double high = -low;
    long double mean = 0;
    for (int i = 1; i < argc; ++i) {
        double value = 0;
        if (!parse_number(argv[i], value)) {
            std::cerr << "Invalid number at position " << i << '\n';
            return 2;
        }
        low = std::min(low, value);
        high = std::max(high, value);
        mean += static_cast<long double>(value) / (argc - 1);
    }
    std::cout.imbue(std::locale::classic());
    std::cout << std::setprecision(10) << "count=" << (argc - 1)
              << " min=" << low << " max=" << high << " mean=" << mean << '\n';
    return 0;
}
`),
        ],
    );

    const androidJava = create(
        'android-java', 'Счётчик для Android', 'Java', 'Мини-приложение на нативной Activity: счёт, сброс и сохранение при повороте.',
        'app/src/main/java/com/example/scarystarter/MainActivity.java',
        'Собирается на компьютере: Android Studio, Android SDK 34, JDK 17, Gradle 8.9 и Android Gradle Plugin 8.7.3. Откройте корень проекта и выберите Run или выполните gradle :app:assembleDebug. При первом разрешении зависимостей нужна сеть. Приложение не запрашивает разрешений. Проект не собирается прямо в телефоне внутри ScaryCoder; файл gradle-wrapper.jar не включён.',
        [
            file('settings.gradle', `
pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}
rootProject.name = 'ScaryCounter'
include ':app'
`),
            file('build.gradle', `
plugins {
    id 'com.android.application' version '8.7.3' apply false
}
`),
            file('app/build.gradle', `
plugins {
    id 'com.android.application'
}
android {
    namespace 'com.example.scarystarter'
    compileSdk 34
    defaultConfig {
        applicationId 'com.example.scarystarter'
        minSdk 23
        targetSdk 34
        versionCode 1
        versionName '1.0'
    }
    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}
`),
            file('app/src/main/AndroidManifest.xml', `
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name" android:theme="@android:style/Theme.Material.Light.NoActionBar" android:allowBackup="false">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN"/>
                <category android:name="android.intent.category.LAUNCHER"/>
            </intent-filter>
        </activity>
    </application>
</manifest>
`),
            file('app/src/main/res/values/strings.xml', `
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">Счётчик</string>
    <string name="count_fmt">Счёт: %1$d</string>
    <string name="increment">Плюс один</string>
    <string name="reset">Сброс</string>
</resources>
`),
            file('app/src/main/java/com/example/scarystarter/MainActivity.java', `
package com.example.scarystarter;

import android.app.Activity;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class MainActivity extends Activity {
    private int count;
    private TextView display;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) count = state.getInt("count");
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        int margin = Math.round(16 * getResources().getDisplayMetrics().density);
        layout.setPadding(margin, margin, margin, margin);
        display = new TextView(this);
        display.setTextSize(30);
        display.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        layout.addView(display);
        Button plus = new Button(this);
        plus.setText(R.string.increment);
        plus.setOnClickListener(view -> {
            if (count < Integer.MAX_VALUE) count++;
            refresh();
        });
        Button reset = new Button(this);
        reset.setText(R.string.reset);
        reset.setOnClickListener(view -> {
            count = 0;
            refresh();
        });
        layout.addView(plus);
        layout.addView(reset);
        setContentView(layout);
        refresh();
    }

    private void refresh() {
        display.setText(getString(R.string.count_fmt, count));
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        state.putInt("count", count);
        super.onSaveInstanceState(state);
    }
}
`),
        ],
    );

    const sqlite = create(
        'sqlite-python', 'Задачи в SQLite', 'Python', 'Консольный список задач с SQLite, отдельной схемой и сохранением на диск.',
        'tasks.py', 'Нужен Python 3.10+ с модулем sqlite3. Запуск: python3 tasks.py add "Тест"; python3 tasks.py list; python3 tasks.py done 1. Путь к базе можно задать как python3 tasks.py --db notes.sqlite3 list. Сетевой доступ и сервер БД не нужны.',
        [
            file('schema.sql', `
CREATE TABLE IF NOT EXISTS task (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
    done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0, 1))
);
`),
            file('tasks.py', String.raw`
import argparse
from contextlib import closing
from pathlib import Path
import sqlite3

SCHEMA = Path(__file__).with_name("schema.sql")

def main():
    parser = argparse.ArgumentParser(description="Store tasks in a local SQLite database")
    parser.add_argument("--db", default="tasks.sqlite3")
    commands = parser.add_subparsers(dest="action", required=True)
    add = commands.add_parser("add")
    add.add_argument("title")
    commands.add_parser("list")
    done = commands.add_parser("done")
    done.add_argument("id", type=int)
    args = parser.parse_args()
    if args.action == "add" and not 1 <= len(args.title.strip()) <= 120:
        parser.error("title must contain 1 to 120 characters")
    if args.action == "done" and args.id < 1:
        parser.error("id must be positive")
    try:
        with closing(sqlite3.connect(args.db)) as db:
            db.executescript(SCHEMA.read_text(encoding="utf-8"))
            with db:
                if args.action == "add":
                    task = db.execute("INSERT INTO task(title) VALUES (?)", (args.title.strip(),))
                    print(f"Added #{task.lastrowid}")
                elif args.action == "done":
                    task = db.execute("UPDATE task SET done = 1 WHERE id = ?", (args.id,))
                    if not task.rowcount:
                        parser.error("task does not exist")
                    print(f"Completed #{args.id}")
                else:
                    for task_id, title, completed in db.execute("SELECT id, title, done FROM task ORDER BY id"):
                        print(f"{task_id}: {'[x]' if completed else '[ ]'} {title}")
    except (OSError, sqlite3.Error) as error:
        parser.error(str(error))

if __name__ == "__main__":
    main()
`),
        ],
    );

    const templates = [pythonCli, pythonHttp, webStatic, javaSwing, cppCli, androidJava, sqlite];
    const entries = Object.freeze(templates.map(({ id, name, language, description }) =>
        Object.freeze({ id, name, language, description })
    ));

    function project(id, title) {
        const template = templates.find(entry => entry.id === id);
        if (!template) return null;
        const name = typeof title === 'string' ? title.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 100) : '';
        return { ...template, name: name || template.name, files: template.files.map(entry => ({ ...entry })) };
    }

    return Object.freeze({ entries, project });
});
