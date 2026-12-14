import java.lang.reflect.*;
import java.io.IOException;

class WorkspacePathsTest {
    public static void main(String[] args) throws Exception {
        Class<?> c = Class.forName("app.scarycoder.studio.WorkspaceFiles");
        Method path = c.getDeclaredMethod("pathParts", String.class);
        path.setAccessible(true);
        for (String valid : new String[]{"Main.java","python/Задача 1.py","src/one-two_[1].cc","cpp/file.hpp","README"}) {
            if (!String.join("/", (String[])path.invoke(null, valid)).equals(valid)) throw new AssertionError(valid);
        }
        for (String bad : new String[]{"", ".", "..", "../name.py", "nested/../../notes", "/storage/private", "a//b", ".hidden", "s\\foo", "a/b.", "CON.java", "aux", "x:y", "a\nb", "a/b/c/d/e/f/g/h/i"}) {
            try { path.invoke(null, bad); throw new AssertionError("accepted " + bad); }
            catch (InvocationTargetException e) { if (!(e.getCause() instanceof IOException)) throw e; }
        }
        System.out.println("20 workspace path checks passed");
    }
}
