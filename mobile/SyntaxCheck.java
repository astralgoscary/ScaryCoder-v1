package app.scarycoder.studio;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

final class SyntaxCheck {
    private static final int MAX_BYTES = 128 * 1024;
    private static final boolean LOADED = load();

    private SyntaxCheck() {}

    private static boolean load() {
        try {
            System.loadLibrary("scarysyntax");
            return true;
        } catch (UnsatisfiedLinkError | SecurityException ignored) {
            return false;
        }
    }

    private static int languageId(String language) {
        if (language == null) return -1;
        switch (language.trim().toLowerCase(Locale.ROOT)) {
            case "c++": case "cpp": case "cxx": return 0;
            case "python": case "py": case "python3": return 1;
            case "java": return 2;
            default: return -1;
        }
    }

    static boolean supports(String language) {
        return languageId(language) >= 0;
    }

    // null means no conclusion; a syntax error is always a nonempty result.
    static String check(String language, String source) {
        int lang = languageId(language);
        if (lang < 0 || source == null || source.length() > MAX_BYTES || !LOADED) return null;
        byte[] utf8 = source.getBytes(StandardCharsets.UTF_8);
        if (utf8.length > MAX_BYTES) return null;
        int[] result;
        try {
            result = checkNative(lang, utf8);
        } catch (UnsatisfiedLinkError ignored) {
            return null;
        }
        if (result == null || result.length != 3) return null;
        switch (result[0]) {
            case 0: return "";
            case 1: case 2:
                String problem = result[0] == 2 ? "пропущен обязательный элемент" : "синтаксическая ошибка";
                return "Строка " + result[1] + ", столбец " + result[2] + ": " + problem;
            default: return null;
        }
    }

    private static native int[] checkNative(int language, byte[] source);
}
