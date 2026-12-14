package app.scarycoder.studio;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.net.Uri;
import android.webkit.*;
import java.io.*;
import java.security.MessageDigest;
import java.util.Locale;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class Main extends Activity {
    static final String HOME="https://scarycoder.invalid/";
    static final ExecutorService worker=Executors.newSingleThreadExecutor();
    static final AtomicBoolean busy=new AtomicBoolean();
    static volatile boolean ready;
    static final long MODEL_BYTES=1117320768L;
    static final String MODEL_SHA="cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046";
    private boolean pickerOpen;
    volatile boolean cancelled;
    WebView web;
    WebMessagePort port;
    private static native byte[] infer(String dir,byte[] input,int mode);
    private static native void resetCancel();
    private static native void cancel();
    private void send(final String value){
        runOnUiThread(()->{
            if(!isDestroyed() && port!=null)port.postMessage(new WebMessage(value));
        });
    }
    private void prepare(String asset,long length)throws IOException{
        File file=new File(getFilesDir(),asset);
        if(length>0 && file.length()==length)return;
        File tmp=new File(getFilesDir(),asset+".tmp");
        try(InputStream in=getAssets().open(asset); FileOutputStream out=new FileOutputStream(tmp)){
            byte[] buffer=new byte[256*1024];
            int n;
            while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
        }
        if((length>0&&tmp.length()!=length)||!tmp.renameTo(file))throw new IOException();
    }
    private byte[] export;
    private void saveAs(String text){
        int pos=text.indexOf('\n');
        if(pos<6||pos>96||export!=null)return;
        String name=text.substring(5,pos).replaceAll("[^a-zA-Z0-9_.-]","_");
        export=text.substring(pos+1).getBytes(StandardCharsets.UTF_8);
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(name.endsWith(".html")?"text/html":"text/plain");
        intent.putExtra(Intent.EXTRA_TITLE,name);
        try{startActivityForResult(intent,7);}
        catch(Exception e){export=null;send("FILE Нет приложения для сохранения");}
    }
    private boolean modelImported(){
        return new File(getFilesDir(),"coder.gguf").length()==MODEL_BYTES;
    }
    private void pickModel(){
        if(pickerOpen)return;
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        try{
            startActivityForResult(intent,8);
            pickerOpen=true;
            send("ERROR Выберите официальный файл Qwen2.5-Coder 1.5B Instruct Q4_K_M (.gguf).");
        }catch(Exception e){send("ERROR Не удалось открыть выбор файла.");}
    }
    private void importModel(Uri uri){
        if(!busy.compareAndSet(false,true)){send("FILE Приложение занято. Выберите файл позже.");return;}
        send("FILE Проверяю и копирую модель. Дождитесь сообщения о завершении.");
        worker.execute(()->{
            File tmp=new File(getFilesDir(),"coder-import.tmp");
            try {
                MessageDigest hash=MessageDigest.getInstance("SHA-256");
                long written=0;
                try(InputStream in=getContentResolver().openInputStream(uri);
                    FileOutputStream out=new FileOutputStream(tmp)){
                    if(in==null)throw new IOException();
                    byte[] buffer=new byte[512*1024];
                    int n;
                    while((n=in.read(buffer))!=-1){
                        if(n==0)continue;
                        written+=n;
                        if(written>MODEL_BYTES)throw new IllegalArgumentException();
                        hash.update(buffer,0,n);
                        out.write(buffer,0,n);
                    }
                    out.getFD().sync();
                }
                StringBuilder hex=new StringBuilder();
                for(byte b:hash.digest())hex.append(String.format(Locale.ROOT,"%02x",b&0xff));
                if(written!=MODEL_BYTES||!MODEL_SHA.equals(hex.toString()))throw new IllegalArgumentException();
                if(!tmp.renameTo(new File(getFilesDir(),"coder.gguf")))throw new IOException();
                send("FILE Модель импортирована. Отправьте запрос ещё раз.");
            }catch(IllegalArgumentException e){
                send("FILE Это другой или неполный GGUF. Скачайте точный файл Qwen 1.5B Q4_K_M.");
            }catch(Exception e){send("FILE Не удалось скопировать модель. Проверьте свободное место.");}
            finally{tmp.delete();busy.set(false);}
        });
    }
    protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==8){
            pickerOpen=false;
            if(result==RESULT_OK&&data!=null&&data.getData()!=null)importModel(data.getData());
            return;
        }
        if(request!=7)return;
        final byte[] bytes=export;
        export=null;
        if(result!=RESULT_OK||data==null||data.getData()==null)return;
        if(bytes==null){send("FILE Повторите сохранение");return;}
        final Uri uri=data.getData();
        worker.execute(()->{
            try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                out.write(bytes);out.flush();
            }catch(Exception e){send("FILE Ошибка записи");return;}
            send("FILE Файл сохранён");
        });
    }
    private void request(String text){
        if(text.startsWith("SAVE ")){saveAs(text);return;}
        if(text.equals("STOP")){
            cancelled=true;
            if(ready)cancel();
            return;
        }
        final int mode=text.startsWith("RUN RAW\n")?1:text.startsWith("RUN TEST\n")?2:0;
        final String prompt=mode==0?text:text.substring(text.indexOf('\n')+1);
        if(prompt.length()>16000){send("ERROR Сократите запрос или отключите передачу открытого кода.");return;}
        if(busy.get()){send("ERROR Модель занята или импортируется.");return;}
        if(!ready&&!modelImported()){pickModel();return;}
        if(!busy.compareAndSet(false,true)){send("ERROR Модель занята");return;}
        cancelled=false;
        worker.execute(()->{
            try{
                if(!ready){
                    System.loadLibrary("coder");
                    if(!modelImported())throw new IOException();
                    prepare("adapter.bin",0);
                    prepare("web.bin",0);
                    prepare("algo.bin",0);
                    prepare("filter.bin",0);
                    prepare("filter-test.bin",0);
                    prepare("convert.bin",0);
                    ready=true;
                }
                resetCancel();
                if(!cancelled)send("STATUS Создаю код на устройстве…");
                String result=cancelled?"":new String(infer(getFilesDir().getAbsolutePath(),
                    prompt.getBytes(StandardCharsets.UTF_8),mode),StandardCharsets.UTF_8);
                send(cancelled?"ERROR Генерация остановлена":result.startsWith("ERROR ")?result:"CODE "+result);
            }catch(Throwable e){
                send("ERROR Не удалось загрузить модель. Проверьте свободное место и память.");
            }finally{busy.set(false);}
        });
    }
    public void onCreate(Bundle state){
        super.onCreate(state);
        web=new WebView(this);
        web.setBackgroundColor(0xfff7f8ef);
        getWindow().setStatusBarColor(0xfff7f8ef);
        getWindow().setNavigationBarColor(0xfff7f8ef);
        getWindow().getDecorView().setSystemUiVisibility(0x2010);
        setContentView(web);
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            public void onPageFinished(WebView v,String url){
                if(!url.equals(HOME)||port!=null)return;
                WebMessagePort[] pair=v.createWebMessageChannel();
                port=pair[0];
                port.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
                    public void onMessage(WebMessagePort p,WebMessage m){
                        if(m.getData()!=null)request(m.getData());
                    }
                });
                v.postWebMessage(new WebMessage("SCARY_READY",new WebMessagePort[]{pair[1]}),Uri.parse(HOME));
            }
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String url=r.getUrl().toString();
                if(!url.startsWith(HOME))return null;
                String name=url.substring(HOME.length());
                if(name.isEmpty())name="index.html";
                String type;
                switch(name){
                    case "index.html":type="text/html";break;
                    case "engine.js":type="application/javascript";break;
                    case "manifest.webmanifest":type="application/manifest+json";break;
                    case "icon.png":type="image/png";break;
                    default:return null;
                }
                try{return new WebResourceResponse(type,"UTF-8",getAssets().open(name));}
                catch(IOException e){return null;}
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.loadUrl(HOME);
    }
    protected void onDestroy(){
        cancelled=true;
        if(ready&&busy.get())cancel();
        if(port!=null)port.close();
        web.destroy();
        super.onDestroy();
    }
}
