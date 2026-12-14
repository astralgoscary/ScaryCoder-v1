package app.scarycoder.studio;

import android.content.Context;
import android.os.SystemClock;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import javax.net.ssl.HttpsURLConnection;

public final class ModelStore {
    public static final String CODE_ONE = "code-one";
    public static final String CODER_15 = "coder15";
    public static final String CODER_7 = "coder7";

    private static final long SPACE_MARGIN = 64L * 1024 * 1024;
    private static final String[] ADAPTERS = {
        "adapter.bin", "algo.bin", "convert.bin", "filter.bin", "web.bin",
        "filter-test.bin", "build-adapter.bin", "minecraft-adapter.bin"
    };

    private static final Model ONE = new Model(
        "Code One", "model-one", "model-one/", "≈490 МБ", 491400064L,
        "1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32",
        "https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/ebb2015119c907b064c512bf053e945850b5875f/qwen2.5-coder-0.5b-instruct-q4_k_m.gguf"
    );
    private static final Model LARGE = new Model(
        "ScaryCoder 1.5B", "", "", "≈1,1 ГБ", 1117320768L,
        "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046",
        "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf"
    );

    private static final Model SEVEN = new Model(
        "Qwen 7B", "model-seven", "", "≈3,02 ГБ", 3015940032L,
        "6ce2630974b0ef631e2b29064cd10a9cb16b278d001961d72bfd86987392c8d9",
        "https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF/resolve/13fb94bfda8c8cf22497dc57b78f391a9acb426a/qwen2.5-coder-7b-instruct-q2_k.gguf"
    );

    private static final Set<String> loadedAdapterDirectories = new HashSet<>();

    private ModelStore() {}

    public static final class ModelSetupException extends IOException {
        private static final long serialVersionUID = 1L;
        ModelSetupException(String message) { super(message); }
        ModelSetupException(String message, Throwable cause) { super(message, cause); }
    }

    private static final class Model {
        final String label, directory, prefix, sizeLabel, sha, url;
        final long bytes;

        Model(String label, String directory, String prefix, String sizeLabel, long bytes,
                String sha, String url) {
            this.label = label;
            this.directory = directory;
            this.prefix = prefix;
            this.sizeLabel = sizeLabel;
            this.bytes = bytes;
            this.sha = sha;
            this.url = url;
        }
    }

    /** Synchronous disk/network work; invoke from the serialized inference worker. */
    public static synchronized File prepare(Context context, String id,
            Consumer<String> status, BooleanSupplier cancelled) throws IOException {
        final Model model;
        if (CODE_ONE.equals(id)) model = ONE;
        else if (CODER_15.equals(id)) model = LARGE;
        else if (CODER_7.equals(id)) model = SEVEN;
        else throw new ModelSetupException("Выбрана неизвестная модель.");

        File root = context.getFilesDir();
        File dir = model.directory.isEmpty() ? root : new File(root, model.directory);
        if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) {
            throw new ModelSetupException("Не удалось создать хранилище модели.");
        }
        checkCancelled(cancelled);
        prepareAdapters(context, dir, model, cancelled);

        File weights = new File(dir, "coder.gguf");
        if (weights.isFile() && weights.length() == model.bytes) {
            if (hasVerificationStamp(dir, weights, model)) return dir;
            status.accept("Проверяю файлы модели «" + model.label + "»…");
            if (model.sha.equals(hashFile(weights, cancelled))) {
                saveVerificationStamp(dir, weights, model);
                return dir;
            }
        }

        try {
            download(dir, weights, model, status, cancelled);
        } catch (ModelSetupException e) {
            throw e;
        } catch (IOException e) {
            checkCancelled(cancelled);
            throw new ModelSetupException(
                "Не удалось загрузить модель. Проверьте интернет и свободное место, затем повторите запрос.", e);
        }
        return dir;
    }

    private static void prepareAdapters(Context context, File dir, Model model,
            BooleanSupplier cancelled) throws IOException {
        String directory = dir.getAbsolutePath();
        if (loadedAdapterDirectories.contains(directory)) return;
        for (String name : ADAPTERS) {
            checkCancelled(cancelled);
            File file = new File(dir, name);
            File tmp = new File(dir, name + ".tmp");
            if (model == SEVEN) {
                // This GGUF uses raw Qwen. Never reuse dimension-specific adapters.
                try {
                    Files.write(tmp.toPath(), new byte[0]);
                    replace(tmp, file);
                } finally {
                    if (tmp.exists()) tmp.delete();
                }
                continue;
            }
            boolean required = name.equals("adapter.bin") ||
                (model == ONE && (name.equals("algo.bin") || name.equals("convert.bin") ||
                                   name.equals("filter.bin") || name.equals("web.bin")));
            InputStream asset;
            try {
                asset = context.getAssets().open(model.prefix + name);
            } catch (FileNotFoundException missing) {
                if (required) throw new ModelSetupException("В APK нет адаптера модели «" + model.label + "».");
                Files.deleteIfExists(file.toPath());
                continue;
            }
            try {
                try (InputStream in = asset; FileOutputStream out = new FileOutputStream(tmp)) {
                    byte[] buffer = new byte[64 * 1024];
                    for (int count; (count = in.read(buffer)) >= 0; ) {
                        checkCancelled(cancelled);
                        if (count > 0) out.write(buffer, 0, count);
                    }
                }
                if (required && tmp.length() == 0) {
                    throw new ModelSetupException("Адаптер модели «" + model.label + "» повреждён.");
                }
                replace(tmp, file);
            } finally {
                if (tmp.exists()) tmp.delete();
            }
        }
        loadedAdapterDirectories.add(directory);
    }

    private static void checkCancelled(BooleanSupplier cancelled) throws InterruptedIOException {
        if (cancelled.getAsBoolean()) throw new InterruptedIOException("Загрузка отменена.");
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static String digestHex(MessageDigest hash) {
        final char[] digits = "0123456789abcdef".toCharArray();
        StringBuilder result = new StringBuilder(64);
        for (byte value : hash.digest()) {
            result.append(digits[(value & 0xff) >>> 4]);
            result.append(digits[value & 0x0f]);
        }
        return result.toString();
    }

    private static String hashFile(File file, BooleanSupplier cancelled) throws IOException {
        MessageDigest hash = sha256();
        try (InputStream in = Files.newInputStream(file.toPath())) {
            byte[] buffer = new byte[512 * 1024];
            for (int count; (count = in.read(buffer)) >= 0; ) {
                checkCancelled(cancelled);
                if (count > 0) hash.update(buffer, 0, count);
            }
        }
        checkCancelled(cancelled);
        return digestHex(hash);
    }

    private static String verificationStamp(File weights, Model model) {
        return model.sha + "\n" + weights.length() + "\n" + weights.lastModified() + "\n";
    }

    private static boolean hasVerificationStamp(File dir, File weights, Model model) {
        File stamp = new File(dir, "coder.gguf.verified");
        if (stamp.length() == 0 || stamp.length() > 128) return false;
        try {
            return verificationStamp(weights, model).equals(
                new String(Files.readAllBytes(stamp.toPath()), StandardCharsets.US_ASCII));
        } catch (IOException e) {
            return false;
        }
    }

    private static void saveVerificationStamp(File dir, File weights, Model model) {
        File tmp = new File(dir, "coder-verify.tmp");
        try {
            Files.write(tmp.toPath(), verificationStamp(weights, model).getBytes(StandardCharsets.US_ASCII));
            replace(tmp, new File(dir, "coder.gguf.verified"));
        } catch (IOException ignored) {
            // The weights were already checked. A missing stamp just forces a later recheck.
        } finally {
            if (tmp.exists()) tmp.delete();
        }
    }

    private static void replace(File temporary, File target) throws IOException {
        Files.move(temporary.toPath(), target.toPath(),
            StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    private static void requireDownloadHost(URL url) throws IOException {
        String host = url.getHost().toLowerCase(Locale.ROOT);
        if (!"https".equalsIgnoreCase(url.getProtocol()) ||
            (url.getPort() != -1 && url.getPort() != 443) || url.getUserInfo() != null ||
            !(host.equals("huggingface.co") || host.endsWith(".huggingface.co") ||
              host.endsWith(".hf.co"))) {
            throw new ModelSetupException("Источник модели перенаправил загрузку на неподдерживаемый адрес.");
        }
    }

    private static HttpsURLConnection openModelConnection(Model model, BooleanSupplier cancelled)
            throws IOException {
        URL url = new URL(model.url);
        for (int redirects = 0; redirects < 8; redirects++) {
            checkCancelled(cancelled);
            requireDownloadHost(url);
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            boolean keep = false;
            try {
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(15000);
                connection.setUseCaches(false);
                connection.setRequestProperty("Accept-Encoding", "identity");
                int status = connection.getResponseCode();
                if (status == 200) {
                    keep = true;
                    return connection;
                }
                if (status != 301 && status != 302 && status != 303 && status != 307 && status != 308) {
                    throw new IOException("Model HTTP " + status);
                }
                String location = connection.getHeaderField("Location");
                if (location == null || location.isEmpty()) throw new IOException("Missing redirect");
                url = new URL(url, location);
            } finally {
                if (!keep) connection.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    private static void download(File dir, File out, Model model,
            Consumer<String> status, BooleanSupplier cancelled) throws IOException {
        File tmp = new File(dir, "coder-download.tmp");
        Files.deleteIfExists(tmp.toPath());
        if (dir.getUsableSpace() < model.bytes + SPACE_MARGIN) {
            throw new ModelSetupException("Недостаточно места для «" + model.label + "»: " +
                model.sizeLabel + " и ещё 64 МБ свободного пространства.");
        }

        status.accept("Загружаю «" + model.label + "»: " + model.sizeLabel + ". Лучше использовать Wi‑Fi.");
        HttpsURLConnection connection = null;
        try {
            connection = openModelConnection(model, cancelled);
            long length = connection.getContentLengthLong();
            if (length >= 0 && length != model.bytes) {
                throw new ModelSetupException("Размер файла не совпал. Модель не установлена.");
            }
            MessageDigest hash = sha256();
            long written = 0, last = SystemClock.elapsedRealtime();
            try (InputStream in = connection.getInputStream(); FileOutputStream dest = new FileOutputStream(tmp)) {
                byte[] buffer = new byte[512 * 1024];
                for (;;) {
                    checkCancelled(cancelled);
                    int count = in.read(buffer);
                    if (count < 0) break;
                    if (count == 0) continue;
                    written += count;
                    if (written > model.bytes) {
                        throw new ModelSetupException("Размер файла не совпал. Модель не установлена.");
                    }
                    hash.update(buffer, 0, count);
                    dest.write(buffer, 0, count);
                    long now = SystemClock.elapsedRealtime();
                    if (now - last >= 800) {
                        status.accept("Загружаю «" + model.label + "»: " + (written * 100 / model.bytes) + "%");
                        last = now;
                    }
                }
                checkCancelled(cancelled);
                dest.getFD().sync();
            }
            status.accept("Проверяю контрольную сумму «" + model.label + "»…");
            if (written != model.bytes || !model.sha.equals(digestHex(hash))) {
                throw new ModelSetupException("Файл неполный или не прошёл проверку SHA-256. Повторите загрузку.");
            }
            checkCancelled(cancelled);
            replace(tmp, out);
            saveVerificationStamp(dir, out, model);
        } finally {
            if (connection != null) connection.disconnect();
            if (tmp.exists()) tmp.delete();
        }
    }
}
