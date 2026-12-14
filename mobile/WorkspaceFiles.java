package app.scarycoder.studio;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class WorkspaceFiles {
    public static final int REQUEST_CODE = 7319;
    private static final int ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final int MAX_FILES = 5000, MAX_BYTES = 64 * 1024 * 1024;
    private static final String PREFS = "scarycoder_workspace";
    private static final String TREE = "selected_tree", LABEL = "selected_label";
    private final Activity activity;
    private final ContentResolver resolver;
    private final SharedPreferences prefs;

    public WorkspaceFiles(Activity activity) {
        this.activity = activity;
        resolver = activity.getContentResolver();
        prefs = activity.getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
    }

    public void choose() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(ACCESS | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        Uri current = activeTree();
        if (current != null) intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, current);
        activity.startActivityForResult(intent, REQUEST_CODE);
    }

    public boolean onResult(int resultCode, Intent data) throws IOException {
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) return false;
        Uri picked = data.getData();
        if (!DocumentsContract.isTreeUri(picked) || (data.getFlags() & ACCESS) != ACCESS)
            throw new IOException("Нужен доступ на запись в папку.");
        Uri previous = activeTree();
        try {
            resolver.takePersistableUriPermission(picked, ACCESS);
            String name;
            try { name = displayName(rootDocument(picked)); } catch (RuntimeException e) { name = null; }
            prefs.edit().putString(TREE, picked.toString())
                .putString(LABEL, name == null || name.isEmpty() ? "Рабочая папка" : name).apply();
        } catch (RuntimeException e) {
            throw new IOException("Не удалось сохранить разрешение на папку.", e);
        }
        if (previous != null && !previous.equals(picked)) release(previous);
        return true;
    }

    public String label() {
        return activeTree() == null ? null : prefs.getString(LABEL, "Рабочая папка");
    }

    public void clear() {
        Uri previous = activeTree();
        prefs.edit().remove(TREE).remove(LABEL).apply();
        if (previous != null) release(previous);
    }

    private void release(Uri uri) {
        try { resolver.releasePersistableUriPermission(uri, ACCESS); }
        catch (RuntimeException ignored) { }
    }

    private Uri activeTree() {
        String text = prefs.getString(TREE, null);
        if (text == null) return null;
        try {
            Uri uri = Uri.parse(text);
            for (UriPermission permission : resolver.getPersistedUriPermissions())
                if (uri.equals(permission.getUri()) && permission.isReadPermission() && permission.isWritePermission()) return uri;
        } catch (RuntimeException ignored) { }
        return null;
    }

    private static Uri rootDocument(Uri tree) {
        return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
    }

    private String displayName(Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[]{Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            return cursor != null && cursor.moveToFirst() ? cursor.getString(0) : null;
        } catch (RuntimeException e) { return null; }
    }

    private boolean isDirectory(Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[]{Document.COLUMN_MIME_TYPE}, null, null, null)) {
            return cursor != null && cursor.moveToFirst() && Document.MIME_TYPE_DIR.equals(cursor.getString(0));
        } catch (RuntimeException e) { return false; }
    }

    private boolean childNamed(Uri directory, String name, Uri excluding) throws IOException {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(directory, DocumentsContract.getDocumentId(directory));
        try (Cursor cursor = resolver.query(children,
                new String[]{Document.COLUMN_DISPLAY_NAME, Document.COLUMN_DOCUMENT_ID}, null, null, null)) {
            if (cursor == null) throw new IOException("Папка не возвращает список файлов.");
            String excludingId = excluding == null ? null : DocumentsContract.getDocumentId(excluding);
            while (cursor.moveToNext()) {
                if (name.equalsIgnoreCase(cursor.getString(0)) && !cursor.getString(1).equals(excludingId)) return true;
            }
            return false;
        } catch (RuntimeException e) {
            throw new IOException("Не удалось проверить имена файлов в папке.", e);
        }
    }

    private Uri directory(Uri parent, String wanted, String key) throws IOException {
        String old = prefs.getString(key, null);
        if (old != null) {
            Uri saved = Uri.parse(old);
            if (isDirectory(saved)) return saved;
        }
        String name = childNamed(parent, wanted, null) ? wanted + "-" + token() : wanted;
        Uri result = DocumentsContract.createDocument(resolver, parent, Document.MIME_TYPE_DIR, name);
        if (result == null) throw new IOException("Не удалось создать папку для кода.");
        prefs.edit().putString(key, result.toString()).apply();
        return result;
    }

    private static String token() { return UUID.randomUUID().toString().substring(0, 8); }

    private static String hash(byte[] bytes) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
            StringBuilder hex = new StringBuilder(64);
            for (byte b : digest) {
                hex.append(Character.forDigit((b >>> 4) & 15, 16));
                hex.append(Character.forDigit(b & 15, 16));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException e) { throw new AssertionError(e); }
    }

    private static String digest(String text) { return hash(text.getBytes(StandardCharsets.UTF_8)); }

    private static String[] pathParts(String path) throws IOException {
        if (path.length() > 512) throw new IOException("Слишком длинный путь к файлу.");
        String[] parts = path.split("/", -1);
        if (parts.length > 8) throw new IOException("Слишком глубокий путь к файлу.");
        for (String part : parts) {
            if (part.length() > 128 || !part.matches("[\\p{L}\\p{M}\\p{N}_()\\[\\]. -]+")
                    || part.startsWith(".") || part.startsWith(" ") || part.endsWith(".") || part.endsWith(" ")
                    || part.matches("(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\\..*)?"))
                throw new IOException("В выгрузке есть недопустимое имя файла.");
        }
        return parts;
    }

    private static String field(JSONObject record, String name) throws JSONException {
        Object value = record.get(name);
        if (!(value instanceof String)) throw new JSONException("Поле " + name + " должно быть строкой.");
        return (String) value;
    }

    private static final class Entry {
        final String[] path;
        final byte[] bytes;
        Entry(String[] path, byte[] bytes) { this.path = path; this.bytes = bytes; }
    }

    private static final class Chat {
        final String id;
        final List<Entry> entries;
        Chat(String id, List<Entry> entries) { this.id = id; this.entries = entries; }
    }

    public static final class ExportResult {
        public final int written, unchanged, failed;
        public final String summary;
        private ExportResult(int written, int unchanged, int failed) {
            this.written = written;
            this.unchanged = unchanged;
            this.failed = failed;
            this.summary = "Записано: " + written + ", без изменений: " + unchanged + ", с ошибкой: " + failed + ".";
        }
    }

    public ExportResult export(String chatId, JSONArray files) throws JSONException, IOException {
        return exportAll(new JSONArray().put(new JSONObject().put("id", chatId).put("files", files)));
    }

    public ExportResult exportAll(JSONArray chats) throws JSONException, IOException {
        Uri tree = activeTree();
        if (tree == null) throw new IOException("Выберите папку рабочей области.");
        if (chats.length() > MAX_FILES) throw new IOException("Слишком много чатов для одной выгрузки.");
        List<Chat> requests = new ArrayList<>();
        HashSet<String> chatIds = new HashSet<>();
        long totalBytes = 0;
        int totalFiles = 0;
        for (int i = 0; i < chats.length(); i++) {
            JSONObject chat = chats.getJSONObject(i);
            String id = field(chat, "id");
            if (id.isEmpty() || id.length() > 256 || !chatIds.add(id)) throw new IOException("Не удалось различить чаты для выгрузки.");
            JSONArray entries = chat.getJSONArray("files");
            HashSet<String> names = new HashSet<>();
            List<Entry> validated = new ArrayList<>();
            for (int j = 0; j < entries.length(); j++) {
                JSONObject item = entries.getJSONObject(j);
                String path = field(item, "path");
                String[] components = pathParts(path);
                if (!names.add(path.toLowerCase(Locale.ROOT))) throw new IOException("В выгрузке есть повторяющиеся пути.");
                byte[] bytes = field(item, "content").getBytes(StandardCharsets.UTF_8);
                totalBytes += bytes.length;
                if (++totalFiles > MAX_FILES || totalBytes > MAX_BYTES) throw new IOException("Выгрузка превышает допустимый размер.");
                validated.add(new Entry(components, bytes));
            }
            for (String name : names) {
                for (int slash = name.indexOf('/'); slash >= 0; slash = name.indexOf('/', slash + 1)) {
                    if (names.contains(name.substring(0, slash)))
                        throw new IOException("Один путь указан и как файл, и как папка.");
                }
            }
            if (!validated.isEmpty()) requests.add(new Chat(id, validated));
        }
        if (totalFiles == 0) return new ExportResult(0, 0, 0);
        int written = 0, unchanged = 0, failed = 0;
        String workspaceKey = "workspace." + digest(tree.toString());
        Uri owner = directory(rootDocument(tree), "ScaryCoder-" + token(), workspaceKey);
        for (Chat chat : requests) {
            String id = digest(chat.id);
            String key = workspaceKey + "." + id;
            Uri dest;
            try {
                dest = directory(owner, "chat-" + id.substring(0, 16), key);
            } catch (IOException | RuntimeException e) {
                failed += chat.entries.size();
                continue;
            }
            for (Entry entry : chat.entries) {
                if (!tree.equals(activeTree())) { failed++; continue; }
                try {
                    if (write(dest, key, entry)) written++; else unchanged++;
                } catch (IOException | RuntimeException e) { failed++; }
            }
        }
        return new ExportResult(written, unchanged, failed);
    }

    private boolean write(Uri chat, String key, Entry entry) throws IOException {
        Uri parent = chat;
        for (int i = 0; i < entry.path.length - 1; i++) {
            key += "." + digest(entry.path[i]);
            parent = directory(parent, entry.path[i], key);
        }
        String requested = entry.path[entry.path.length - 1];
        String fileKey = key + ".file." + digest(requested);
        String contentHash = hash(entry.bytes);
        String oldUri = prefs.getString(fileKey + ".uri", null);
        Uri prior = oldUri == null ? null : Uri.parse(oldUri);
        String priorName = prior == null ? null : displayName(prior);
        if (priorName == null) prior = null;
        if (prior != null && contentHash.equals(prefs.getString(fileKey + ".sha", null))) return false;

        Uri temp = DocumentsContract.createDocument(resolver, parent, "application/octet-stream", "sc-export-" + token() + ".tmp");
        if (temp == null) throw new IOException("Не удалось создать временный файл.");
        boolean tempStillExists = true;
        Uri backup = null;
        try {
            try (OutputStream out = resolver.openOutputStream(temp, "wt")) {
                if (out == null) throw new IOException("Папка не поддерживает запись.");
                out.write(entry.bytes);
                out.flush();
            }
            String target = requested;
            if (prior != null && priorName.equalsIgnoreCase(requested)) {
                // Keep the previous app-owned copy until the replacement is available.
                backup = rename(prior, "sc-previous-" + token() + ".tmp");
                if (backup == null) target = alternative(requested);
            }
            if (childNamed(parent, target, null)) target = alternative(requested);
            Uri saved = rename(temp, target);
            if (saved != null) {
                tempStillExists = false;
            } else {
                // Some providers do not implement renames at all. Keep any old copy
                // and write a separate, fully named file rather than truncating it.
                if (backup != null) {
                    restore(backup, priorName, fileKey);
                    backup = null;
                }
                if (childNamed(parent, target, null)) target = alternative(requested);
                saved = DocumentsContract.createDocument(resolver, parent, "application/octet-stream", target);
                if (saved == null) throw new IOException("Не удалось создать файл кода.");
                try (OutputStream out = resolver.openOutputStream(saved, "wt")) {
                    if (out == null) throw new IOException("Папка не поддерживает запись.");
                    out.write(entry.bytes);
                    out.flush();
                } catch (IOException | RuntimeException e) {
                    delete(saved);
                    throw e;
                }
            }
            prefs.edit().putString(fileKey + ".uri", saved.toString()).putString(fileKey + ".sha", contentHash).apply();
            if (backup != null) delete(backup);
            return true;
        } catch (IOException | RuntimeException e) {
            if (backup != null) restore(backup, priorName, fileKey);
            throw e;
        } finally {
            if (tempStillExists) delete(temp);
        }
    }

    private static String alternative(String name) {
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot) + "-" + token() + name.substring(dot) : name + "-" + token();
    }

    private Uri rename(Uri uri, String name) {
        try { return DocumentsContract.renameDocument(resolver, uri, name); }
        catch (IOException | RuntimeException ignored) { return null; }
    }

    private void restore(Uri backup, String name, String key) {
        Uri restored = rename(backup, name);
        prefs.edit().putString(key + ".uri", (restored == null ? backup : restored).toString()).apply();
    }

    private void delete(Uri uri) {
        try { DocumentsContract.deleteDocument(resolver, uri); }
        catch (IOException | RuntimeException ignored) { }
    }
}
