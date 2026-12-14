package app.scarycoder.studio;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.net.Uri;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import android.webkit.*;
import java.io.*;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import javax.net.ssl.HttpsURLConnection;
import java.util.Locale;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class Main extends Activity {
    static final String HOME="https://scarycoder.invalid/";
    static final ExecutorService worker=Executors.newSingleThreadExecutor();
    static final ExecutorService workspaceWorker=Executors.newSingleThreadExecutor();
    static final ExecutorService syntaxWorker=Executors.newSingleThreadExecutor();
    static final ExecutorService buildWorker=Executors.newSingleThreadExecutor();
    static final AtomicBoolean building=new AtomicBoolean();
    static final AtomicBoolean busy=new AtomicBoolean();
    static volatile boolean ready;
    static final long MODEL_BYTES=1117320768L;
    static final String MODEL_SHA="cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046";
    static final String MODEL_URL="https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf";
    private static final long SPACE_MARGIN=64L*1024*1024;
    volatile boolean cancelled;
    WebView web;
    WebMessagePort port;
    WorkspaceFiles workspace;
    BuildBridge buildBridge;
    private native byte[] infer(String dir,byte[] input,int mode);
    private static native void resetCancel();
    private static native void cancel();
    private void send(final String value){
        runOnUiThread(()->{
            if(!isDestroyed() && port!=null)port.postMessage(new WebMessage(value));
        });
    }
    private void onDelta(byte[] bytes){
        if(!cancelled)send("DELTA "+Base64.encodeToString(bytes,Base64.NO_WRAP));
    }
    private void sendWorkspace(String status){
        JSONObject state=new JSONObject();
        try{state.put("label",workspace.label());state.put("status",status);}catch(Exception ignored){}
        send("WORKSPACE "+state.toString());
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
    private static final class ModelSetupException extends IOException {
        private static final long serialVersionUID=1L;
        ModelSetupException(String message){super(message);}
    }
    private static void requireDownloadHost(URL url)throws IOException{
        String host=url.getHost().toLowerCase(Locale.ROOT);
        if(!"https".equalsIgnoreCase(url.getProtocol())||
           (url.getPort()!=-1&&url.getPort()!=443)||url.getUserInfo()!=null||
           !(host.equals("huggingface.co")||host.endsWith(".huggingface.co")||host.endsWith(".hf.co"))){
            throw new ModelSetupException("Источник модели перенаправил загрузку на неподдерживаемый адрес.");
        }
    }
    private void checkCancelled()throws InterruptedIOException{
        if(cancelled)throw new InterruptedIOException();
    }
    private HttpsURLConnection openModelConnection()throws IOException{
        URL url=new URL(MODEL_URL);
        for(int redirects=0;redirects<8;redirects++){
            checkCancelled();
            requireDownloadHost(url);
            HttpsURLConnection connection=(HttpsURLConnection)url.openConnection();
            boolean keep=false;
            try{
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(15000);
                connection.setUseCaches(false);
                connection.setRequestProperty("Accept-Encoding","identity");
                int status=connection.getResponseCode();
                if(status==200){
                    keep=true;
                    return connection;
                }
                if(status!=301&&status!=302&&status!=303&&status!=307&&status!=308){
                    throw new IOException("Model HTTP "+status);
                }
                String location=connection.getHeaderField("Location");
                if(location==null||location.isEmpty())throw new IOException("Missing redirect");
                url=new URL(url,location);
            }finally{
                if(!keep)connection.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }
    private void downloadModel()throws Exception{
        if(modelImported())return;
        File dir=getFilesDir();
        File out=new File(dir,"coder.gguf");
        File tmp=new File(dir,"coder-download.tmp");
        if(tmp.exists()&&!tmp.delete()){
            throw new ModelSetupException("Не удалось очистить временный файл модели.");
        }
        if(dir.getUsableSpace()<MODEL_BYTES+SPACE_MARGIN){
            throw new ModelSetupException("Недостаточно места: для модели нужно около 1,2 ГБ свободного пространства.");
        }
        send("STATUS Загружаю модель: 1,1 ГБ. Лучше использовать Wi-Fi.");
        HttpsURLConnection connection=null;
        try{
            connection=openModelConnection();
            long length=connection.getContentLengthLong();
            if(length>=0&&length!=MODEL_BYTES){
                throw new ModelSetupException("Размер файла от источника не совпал. Модель не установлена.");
            }
            MessageDigest hash=MessageDigest.getInstance("SHA-256");
            long written=0,lastUpdate=SystemClock.elapsedRealtime();
            try(InputStream in=connection.getInputStream();FileOutputStream dest=new FileOutputStream(tmp)){
                byte[] buffer=new byte[512*1024];
                for(;;){
                    checkCancelled();
                    int n=in.read(buffer);
                    if(n<0)break;
                    if(n==0)continue;
                    written+=n;
                    if(written>MODEL_BYTES){
                        throw new ModelSetupException("Получен файл неожиданного размера. Модель не установлена.");
                    }
                    hash.update(buffer,0,n);
                    dest.write(buffer,0,n);
                    long now=SystemClock.elapsedRealtime();
                    if(now-lastUpdate>=800){
                        send("STATUS Загружаю модель: "+(written*100/MODEL_BYTES)+"%");
                        lastUpdate=now;
                    }
                }
                checkCancelled();
                dest.getFD().sync();
            }
            send("STATUS Проверяю контрольную сумму модели…");
            StringBuilder hex=new StringBuilder();
            for(byte b:hash.digest())hex.append(String.format(Locale.ROOT,"%02x",b&0xff));
            if(written!=MODEL_BYTES||!MODEL_SHA.equals(hex.toString())){
                throw new ModelSetupException("Файл неполный или не прошёл проверку SHA-256. Повторите загрузку.");
            }
            checkCancelled();
            Files.move(tmp.toPath(),out.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        }finally{
            if(connection!=null)connection.disconnect();
            if(tmp.exists())tmp.delete();
        }
    }
    protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==WorkspaceFiles.REQUEST_CODE){
            try{sendWorkspace(workspace.onResult(result,data)?"Папка выбрана":"");}
            catch(Exception e){sendWorkspace("Не удалось получить доступ к папке.");}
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
    private void saveBuilt(BuildBridge.Result result){
        runOnUiThread(()->{
            if(isDestroyed())return;
            if(export!=null){send("BUILD STATUS Закройте открытое сохранение и повторите сборку.");return;}
            export=result.bytes;
            Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(result.mime);
            intent.putExtra(Intent.EXTRA_TITLE,result.name);
            try{startActivityForResult(intent,7);send("BUILD STATUS Сборка готова. Выберите, куда сохранить "+result.name+".");}
            catch(Exception e){export=null;send("BUILD STATUS Не удалось открыть сохранение.");}
        });
    }
    private void request(String text){
        if(text.equals("BUILD STATE")){send("BUILD CONFIG "+(buildBridge.configured()?"1":"0"));return;}
        if(text.startsWith("BUILD TOKEN ")){
            boolean ok=buildBridge.setToken(text.substring(12).trim());
            send("BUILD CONFIG "+(buildBridge.configured()?"1":"0"));
            send("BUILD STATUS "+(ok?"Настройки локального сборщика сохранены.":"Токен должен содержать от 32 до 128 символов A–Z, a–z, 0–9, _ и -."));
            return;
        }
        if(text.startsWith("BUILD REQUEST ")){
            if(text.length()>150000){send("BUILD STATUS Исходник слишком большой.");return;}
            if(!building.compareAndSet(false,true)){send("BUILD STATUS Сборка уже выполняется.");return;}
            buildWorker.execute(()->{
                try{
                    JSONObject json=new JSONObject(text.substring(14));
                    send("BUILD STATUS Компилирую на локальном сборщике…");
                    saveBuilt(buildBridge.build(json.getString("language"),json.getString("source")));
                }catch(BuildBridge.Failure e){send((e.diagnostic?"BUILD DIAGNOSTIC ":"BUILD STATUS ")+e.getMessage());}
                catch(Exception e){send("BUILD STATUS Не удалось получить файл сборки.");}
                finally{building.set(false);}
            });
            return;
        }

        if(text.equals("WS STATUS")){sendWorkspace("");return;}
        if(text.equals("WS PICK")){
            try{workspace.choose();}catch(Exception e){sendWorkspace("Выбор папки недоступен.");}
            return;
        }
        if(text.equals("WS CLEAR")){
            workspace.clear();sendWorkspace("Папка отключена. Экспортированные файлы остались на месте.");return;
        }
        if(text.startsWith("WS EXPORT ")){
            if(text.length()>2000000){sendWorkspace("Порция экспорта слишком велика.");return;}
            workspaceWorker.execute(()->{
                try{
                    WorkspaceFiles.ExportResult result=workspace.exportAll(new JSONArray(text.substring(10)));
                    sendWorkspace(result.summary);
                }catch(Exception e){sendWorkspace("Не удалось выгрузить код. Проверьте доступ к папке.");}
            });
            return;
        }
        if(text.startsWith("CHECK ")){
            int langEnd=text.indexOf('\n',6), idEnd=langEnd<0?-1:text.indexOf('\n',langEnd+1);
            if(langEnd<0||idEnd<0||text.length()>132000)return;
            final String language=text.substring(6,langEnd),id=text.substring(langEnd+1,idEnd);
            if(!id.matches("[0-9]{1,12}"))return;
            syntaxWorker.execute(()->{
                String result=SyntaxCheck.check(language,text.substring(idEnd+1));
                JSONObject report=new JSONObject();
                try{report.put("id",id);report.put("ok",result!=null);report.put("diagnostic",result==null?"":result);}catch(Exception ignored){}
                send("CHECKED "+report.toString());
            });
            return;
        }
        if(text.startsWith("SAVE ")){saveAs(text);return;}
        if(text.equals("STOP")){
            cancelled=true;
            if(ready)cancel();
            return;
        }
        final int mode=text.startsWith("RUN RAW\n")?1:text.startsWith("RUN TEST\n")?2:text.startsWith("RUN BUILD\n")?4:text.startsWith("RUN MC\n")?5:text.startsWith("RUN REVIEW\n")?3:0;
        final String prompt=mode==0?text:text.substring(text.indexOf('\n')+1);
        if(prompt.length()>16000){send("ERROR Сократите запрос или отключите передачу открытого кода.");return;}
        if(busy.get()){send("ERROR Модель занята или импортируется.");return;}
        if(!busy.compareAndSet(false,true)){send("ERROR Модель занята");return;}
        cancelled=false;
        worker.execute(()->{
            try{
                if(!ready){
                    if(!modelImported()){
                        try{downloadModel();}
                        catch(ModelSetupException e){
                            send(cancelled?"ERROR Загрузка модели отменена":"ERROR "+e.getMessage());
                            return;
                        }catch(Exception e){
                            send(cancelled?"ERROR Загрузка модели отменена":"ERROR Не удалось загрузить модель. Проверьте интернет и свободное место, затем отправьте запрос снова.");
                            return;
                        }
                    }
                    if(cancelled){send("ERROR Генерация остановлена");return;}
                    System.loadLibrary("coder");
                    prepare("adapter.bin",0);
                    prepare("web.bin",0);
                    prepare("algo.bin",0);
                    prepare("filter.bin",0);
                    prepare("filter-test.bin",0);
                    prepare("build-adapter.bin",0);
                    prepare("minecraft-adapter.bin",0);
                    prepare("convert.bin",0);
                    ready=true;
                }
                resetCancel();
                if(!cancelled)send("STATUS Создаю код на устройстве…");
                String result=cancelled?"":new String(infer(getFilesDir().getAbsolutePath(),
                    prompt.getBytes(StandardCharsets.UTF_8),mode),StandardCharsets.UTF_8);
                send(cancelled?"ERROR Генерация остановлена":result.startsWith("ERROR ")?result:(mode==3?"REVIEW ":"CODE ")+result);
            }catch(Throwable e){
                send("ERROR Не удалось загрузить модель. Проверьте свободное место и память.");
            }finally{busy.set(false);}
        });
    }
    private static WebResourceResponse blockedRequest(){
        return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",
            java.util.Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }
    public void onCreate(Bundle state){
        super.onCreate(state);
        workspace=new WorkspaceFiles(this);
        buildBridge=new BuildBridge(this);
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
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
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
                if(!url.startsWith(HOME)||!"GET".equals(r.getMethod()))return blockedRequest();
                String name=url.substring(HOME.length());
                if(name.isEmpty())name="index.html";
                String type;
                switch(name){
                    case "index.html":type="text/html";break;
                    case "engine.js":type="application/javascript";break;
                    case "library-context.js":type="application/javascript";break;
                    case "quality.js":type="application/javascript";break;
                    case "minecraft-projects.js":type="application/javascript";break;
                    case "code-intent-weights.js":type="application/javascript";break;
                    case "code-intent.js":type="application/javascript";break;
                    case "minecraft-plan-weights.js":type="application/javascript";break;
                    case "minecraft-planner.js":type="application/javascript";break;
                    case "idea.css":type="text/css";break;
                    case "manifest.webmanifest":type="application/manifest+json";break;
                    case "icon.png":type="image/png";break;
                    default:return blockedRequest();
                }
                try{return new WebResourceResponse(type,"UTF-8",getAssets().open(name));}
                catch(IOException e){return blockedRequest();}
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
