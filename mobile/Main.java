package app.scarycoder.studio;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.net.Uri;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class Main extends Activity {
    static final String HOME="https://scarycoder.invalid/";
    static final ExecutorService worker=Executors.newSingleThreadExecutor();
    static final AtomicBoolean busy=new AtomicBoolean();
    static volatile boolean ready;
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
    protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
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
        if(!busy.compareAndSet(false,true)){send("ERROR Модель занята");return;}
        cancelled=false;
        worker.execute(()->{
            try{
                if(!ready){
                    System.loadLibrary("coder");
                    prepare("coder.gguf",491400064L);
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
