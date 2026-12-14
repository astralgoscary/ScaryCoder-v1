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
    Result build(String language,String source,String requested)throws Exception{
        final String target=requested.isEmpty()?("Java".equals(language)?"jar":"Python".equals(language)?"pyz":"exe"):requested;
        final boolean jar="Java".equals(language)&&"jar".equals(target);
        final boolean pyz="Python".equals(language)&&"pyz".equals(target);
        final boolean exe="C++".equals(language)&&"exe".equals(target);
        final boolean elf="C++".equals(language)&&("elf".equals(target)||"linux-arm64".equals(target)||"android-arm64".equals(target)||"android-armv7".equals(target));
        if(!jar&&!pyz&&!exe&&!elf)throw new Failure("Формат не подходит для выбранного языка.");
        String token=settings().getString("token","");
        if(token.isEmpty())throw new Failure("Введите токен локального сборщика.");
        if(source.trim().isEmpty()||source.getBytes(StandardCharsets.UTF_8).length>SOURCE_LIMIT)
            throw new Failure("Нужен один непустой файл размером до 96 КиБ.");
        byte[] body=new JSONObject().put("language",language).put("source",source).put("target",target).toString().getBytes(StandardCharsets.UTF_8);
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
            int start=0;
            if(pyz&&bytes.length>4&&bytes[0]=='#'&&bytes[1]=='!'){
                while(start<Math.min(160,bytes.length)&&bytes[start]!='\n')start++;
                start++;
            }
            boolean zip=bytes.length>=start+4&&bytes[start]=='P'&&bytes[start+1]=='K'&&bytes[start+2]==3&&bytes[start+3]==4;
            int elfClass="android-armv7".equals(target)?1:2;
            int machine="elf".equals(target)?62:"android-armv7".equals(target)?40:183;
            boolean elfOk=bytes.length>=20&&bytes[0]==127&&bytes[1]=='E'&&bytes[2]=='L'&&bytes[3]=='F'&&
                bytes[4]==elfClass&&bytes[5]==1&&((bytes[18]&255)|((bytes[19]&255)<<8))==machine;
            boolean expected=(jar||pyz)?zip:exe?bytes.length>=2&&bytes[0]=='M'&&bytes[1]=='Z':elfOk;
            if(!expected||declared>=0&&declared!=bytes.length)throw new Failure("Сборщик не вернул ожидаемый файл.");
            String filename=elf&&!"elf".equals(target)?"ScaryProject-"+target+".elf":"ScaryProject."+target;
            return new Result(bytes,filename,jar?"application/java-archive":pyz?"application/zip":elf?"application/x-elf":"application/octet-stream");
        }catch(ConnectException e){throw new Failure("Локальный сборщик недоступен. Запустите его и проверьте adb reverse.");}
        catch(SocketTimeoutException e){throw new Failure("Сборщик не ответил вовремя.");}
        finally{conn.disconnect();}
    }
}
