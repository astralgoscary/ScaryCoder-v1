package app.scarycoder.studio;

import android.content.Context;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

final class BuildBridge {
    private static final String SERVER="http://127.0.0.1:8765/build";
    private static final int SOURCE_LIMIT=96*1024, FILE_LIMIT=16*1024*1024, ERROR_LIMIT=16000;
    private final Context context;
    BuildBridge(Context context){this.context=context.getApplicationContext();}
    private android.content.SharedPreferences settings(){return context.getSharedPreferences("build-bridge",Context.MODE_PRIVATE);}
    boolean configured(){return !settings().getString("token","").isEmpty();}
    boolean setToken(String token){
        if(token.isEmpty()){settings().edit().remove("token").apply();return true;}
        if(!token.matches("[A-Za-z0-9_-]{32,128}"))return false;
        settings().edit().putString("token",token).apply();return true;
    }
    static final class Result {
        final byte[] bytes;final String name,mime;
        Result(byte[] bytes,String name,String mime){this.bytes=bytes;this.name=name;this.mime=mime;}
    }
    static final class Failure extends IOException {
        private static final long serialVersionUID=1L;
        final boolean diagnostic;
        Failure(String message){this(message,false);}
        Failure(String message,boolean diagnostic){super(message);this.diagnostic=diagnostic;}
    }
    private static byte[] read(InputStream input,int max)throws IOException{
        if(input==null)return new byte[0];
        try(InputStream in=input; ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[32768];int n;
            while((n=in.read(b))!=-1){
                if(out.size()+n>max)throw new Failure("Ответ сборщика превышает безопасный размер.");
                out.write(b,0,n);
            }
            return out.toByteArray();
        }
    }
    Result build(String language,String source)throws Exception{
        boolean java="Java".equals(language);
        if(!java&&!"C++".equals(language))throw new Failure("Для сборки выберите Java или C++.");
        String token=settings().getString("token","");
        if(token.isEmpty())throw new Failure("Введите токен локального сборщика.");
        if(source.trim().isEmpty()||source.getBytes(StandardCharsets.UTF_8).length>SOURCE_LIMIT)
            throw new Failure("Нужен один непустой файл размером до 96 КиБ.");
        byte[] body=new JSONObject().put("language",language).put("source",source).toString().getBytes(StandardCharsets.UTF_8);
        HttpURLConnection conn=(HttpURLConnection)new URL(SERVER).openConnection(Proxy.NO_PROXY);
        try{
            conn.setInstanceFollowRedirects(false);conn.setRequestMethod("POST");conn.setDoOutput(true);
            conn.setConnectTimeout(2500);conn.setReadTimeout(200000);
            conn.setRequestProperty("Content-Type","application/json; charset=utf-8");
            conn.setRequestProperty("Authorization","Bearer "+token);
            conn.setFixedLengthStreamingMode(body.length);
            try(OutputStream out=conn.getOutputStream()){out.write(body);}
            int code=conn.getResponseCode();
            if(code!=200){
                String detail="Сборщик вернул HTTP "+code+".";
                try{String error=new JSONObject(new String(read(conn.getErrorStream(),ERROR_LIMIT),StandardCharsets.UTF_8)).optString("error");if(!error.isEmpty())detail=error;}
                catch(Exception ignored){}
                throw new Failure(detail,code==422);
            }
            long declared=conn.getContentLengthLong();
            if(declared>FILE_LIMIT)throw new Failure("Файл сборки больше 16 МиБ.");
            byte[] bytes=read(conn.getInputStream(),FILE_LIMIT);
            if(bytes.length<4||(declared>=0&&declared!=bytes.length)||(java?
               (bytes[0]!='P'||bytes[1]!='K'||bytes[2]!=3||bytes[3]!=4):
               (bytes[0]!='M'||bytes[1]!='Z')))
                throw new Failure("Сборщик не вернул ожидаемый файл.");
            return new Result(bytes,java?"ScaryProject.jar":"ScaryProject.exe",java?"application/java-archive":"application/octet-stream");
        }catch(ConnectException e){throw new Failure("Локальный сборщик недоступен. Запустите его и проверьте adb reverse.");}
        catch(SocketTimeoutException e){throw new Failure("Сборщик не ответил вовремя.");}
        finally{conn.disconnect();}
    }
}
