package app.hwasaek.android;

import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.webkit.*;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.android.gms.ads.*;
import com.google.android.gms.ads.rewarded.*;
import com.google.android.ump.*;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

public class MainActivity extends ComponentActivity {
    static final String ORIGIN="https://appassets.androidplatform.net";
    static final String HOME=ORIGIN+"/assets/web/index.html";
    static final String SITE="https://hwasaek.vercel.app";
    static final String GUIDES="https://hwasaek-site.vercel.app";
    // A look link carries only palette colors and settings, encoded as base64url after a version prefix.
    private static final java.util.regex.Pattern LOOK=java.util.regex.Pattern.compile("[A-Za-z0-9._-]{1,1500}");
    private String pendingLook;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ExecutorService photoWorker=Executors.newSingleThreadExecutor();
    private final ExecutorService exportWorker=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private WebView web;
    private FrameLayout root;
    private AppIntro intro;
    private boolean introAccepted;
    private LinearLayout gate;
    private ScrollView gateScroll;
    private TextView gateTitle,gateText;
    private Button gateAction;
    private boolean checking, ready, loaded, pageLoaded, versionAllowed, exportConfirmed, exportShare, adsInitialized, adBusy, foreground, webSupported=true;
    private AppPopup popup;
    private Runnable popupBack;
    private volatile boolean destroyed;
    private ConsentInformation consent;
    private ValueCallback<Uri[]> pickerCallback;
    private volatile Uri selectedPhotoUri;
    private File selectedPhotoFile;
    private int photoGeneration;
    private SaveRequest saveRequest;
    private int exportConfirmation;
    private enum AdStage { IDLE, CONSENT, CONSENT_FORM, INITIALIZING, LOADING, READY, UNAVAILABLE }
    private AdStage adStage=AdStage.IDLE;
    private RewardedAd cachedAd;
    private long cachedAdAt,adUnavailableAt;
    private int adGeneration;
    private boolean consentChecked,preloadRequested;
    private static final long SAVE_AD_WAIT_MS=2500;
    private final Runnable refresh=new Runnable(){public void run(){if(adBusy)main.postDelayed(this,30000);else checkVersion();}};
    private final ActivityResultLauncher<PickVisualMediaRequest> picker=registerForActivityResult(
        new ActivityResultContracts.PickVisualMedia(),this::acceptPickedPhoto
    );

    private void acceptPickedPhoto(Uri uri){
        ValueCallback<Uri[]> callback=pickerCallback;pickerCallback=null;
        if(callback==null)return;
        final int generation=++photoGeneration;
        if(uri==null){callback.onReceiveValue(null);return;}
        photoWorker.execute(()->{
            File prepared=null;
            try{
                prepared=SelectedPhoto.prepare(this,uri);final File photo=prepared;
                main.post(()->{
                    if(destroyed||generation!=photoGeneration){photo.delete();if(!destroyed)callback.onReceiveValue(null);return;}
                    File previous=selectedPhotoFile;selectedPhotoFile=photo;
                    selectedPhotoUri=androidx.core.content.FileProvider.getUriForFile(this,getPackageName()+".photos",photo);
                    callback.onReceiveValue(new Uri[]{selectedPhotoUri});
                    if(previous!=null)previous.delete();
                });
            }catch(IOException|RuntimeException error){
                if(prepared!=null)prepared.delete();
                main.post(()->{if(destroyed)return;callback.onReceiveValue(null);if(generation==photoGeneration)Toast.makeText(this,NativeStrings.t("사진을 읽을 수 없어요. 다른 사진을 선택해주세요."),Toast.LENGTH_LONG).show();});
            }
        });
    }

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        androidx.core.view.WindowCompat.enableEdgeToEdge(getWindow());
        getWindow().setStatusBarContrastEnforced(false);getWindow().setNavigationBarContrastEnforced(false);
        androidx.core.view.WindowInsetsControllerCompat barsController=new androidx.core.view.WindowInsetsControllerCompat(getWindow(),getWindow().getDecorView());
        barsController.setAppearanceLightStatusBars(true);barsController.setAppearanceLightNavigationBars(true);
        root=new FrameLayout(this);root.setBackgroundColor(0xfffaf9f7);setContentView(root);
        ViewCompat.setOnApplyWindowInsetsListener(root,(view,insets)->{
            androidx.core.graphics.Insets bars=insets.getInsets(WindowInsetsCompat.Type.systemBars()|WindowInsetsCompat.Type.displayCutout()|WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left,bars.top,bars.right,bars.bottom);return insets;
        });
        web=new WebView(this);root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        createGate();configureWeb();web.setOnTouchListener((v,e)->!ready);
        introAccepted=state!=null&&state.getBoolean("introAccepted",false);
        intro=new AppIntro(this,()->{introAccepted=true;if(versionAllowed&&pageLoaded)openEditor();},()->openUrl(policyUrl("privacy.html")),()->openUrl(policyUrl("terms.html")),this::finish);
        root.addView(intro,new FrameLayout.LayoutParams(-1,-1));
        if(introAccepted||!webSupported)intro.setVisibility(View.GONE);
        // A recreated activity or a relaunch from Recents carries the old link intent again; keep only an undelivered look.
        boolean fromHistory=(getIntent().getFlags()&Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY)!=0;
        pendingLook=state!=null?state.getString("pendingLook"):fromHistory?null:lookFrom(getIntent());
        web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        consent=UserMessagingPlatform.getConsentInformation(this);
        getOnBackPressedDispatcher().addCallback(this,new OnBackPressedCallback(true){@Override public void handleOnBackPressed(){
            if(popup!=null){if(!ready)return;if(popupBack!=null)popupBack.run();return;}
            if(!ready){finish();return;}
            web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d){d.close();return true;}return false;})()",value->{
                if(!"true".equals(value))showExit();
            });
        }});
    }

    private void configureWeb(){
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(true);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);settings.setJavaScriptCanOpenWindowsAutomatically(false);
        if(WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING))WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings,false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
            webSupported=false;showGate("WebView 업데이트가 필요합니다","Android System WebView를 업데이트한 뒤 화색을 다시 실행해주세요.","WebView 업데이트",()->openUrl("https://play.google.com/store/apps/details?id=com.google.android.webview"));return;
        }
        WebViewAssetLoader loader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();
                // Only the exact, app-owned normalized selection may use content://.
                if(uri.equals(selectedPhotoUri))return null;
                if(!"https".equals(uri.getScheme())||!"appassets.androidplatform.net".equals(uri.getHost()))return blocked();
                WebResourceResponse result=loader.shouldInterceptRequest(uri);
                if(result!=null&&uri.getPath()!=null){if(uri.getPath().endsWith(".wasm"))result.setMimeType("application/wasm");if(uri.getPath().endsWith(".mjs"))result.setMimeType("text/javascript");}
                return result!=null?result:blocked();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();
                if(request.isForMainFrame()&&!uri.toString().equals(HOME)){
                    if("https".equals(uri.getScheme())&&"hwasaek.vercel.app".equals(uri.getHost()))openUrl(uri.toString());
                    return true;
                }
                return false;
            }
            @Override public void onPageFinished(WebView view,String url){web.evaluateJavascript("window.HwasaekI18n?.setLanguage("+JSONObject.quote(NativeStrings.language())+")",ignored->{pageLoaded=true;if(versionAllowed)openEditor();});}
            @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){
                if(request.isForMainFrame())showGate("화면을 열지 못했어요","Android System WebView를 업데이트하고 다시 시도해주세요.","다시 시도",()->{loaded=false;checkVersion();});
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(!ready)return false;
                if(pickerCallback!=null)pickerCallback.onReceiveValue(null);pickerCallback=callback;
                picker.launch(new PickVisualMediaRequest.Builder().setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE).build());return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request){request.deny();}
        });
        WebViewCompat.addWebMessageListener(web,"HwasaekNative",java.util.Collections.singleton(ORIGIN),(view,message,source,isMainFrame,reply)->{
            if(!isMainFrame||!ORIGIN.equals(source.toString())||!ready)return;
            try{
                if(message.getType()==WebMessageCompat.TYPE_ARRAY_BUFFER){requestPixelSave(message.getArrayBuffer(),null,reply);return;}
                JSONObject data=new JSONObject(message.getData());String id=data.getString("id"),type=data.getString("type");
                if(!id.matches("[a-zA-Z0-9-]{1,80}"))return;
                if("info".equals(type)){showInfo();reply(reply,id,true,"");}
                else if("prepareAds".equals(type)){preloadRequested=true;prepareAd();reply(reply,id,true,"");}
                else if("confirmSave".equals(type))confirmSave(id,reply,false);
                else if("confirmShare".equals(type))confirmSave(id,reply,true);
                else if("shareText".equals(type))shareText(id,data,reply);
                else if("cancelSave".equals(type)){exportConfirmed=false;exportShare=false;adBusy=saveRequest!=null;reply(reply,id,true,"");}
                else if("savePixels".equals(type)){
                    String packet=data.getString("packet");
                    if(packet.length()>14000000){reply(reply,id,false,"사진을 준비하지 못했어요. 다시 시도해주세요.");return;}
                    requestPixelSave(Base64.decode(packet,Base64.NO_WRAP),id,reply);
                }
            }catch(Exception ignored){/* Reject malformed or untrusted messages without logging photo data. */}
        });
        // Download URLs cannot bypass the native rewarded-export flow.
        web.setDownloadListener((url,userAgent,disposition,mime,length)->{});
    }
    private static WebResourceResponse blocked(){return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",java.util.Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    private Button button(String text,Runnable action){Button b=new Button(this);b.setText(NativeStrings.t(text));b.setMinHeight(dp(48));b.setOnClickListener(v->action.run());return b;}
    private int dp(int n){return Math.round(getResources().getDisplayMetrics().density*n);}
    private void createGate(){
        gateScroll=new ScrollView(this);gateScroll.setFillViewport(true);gateScroll.setBackgroundColor(0xfffaf9f7);
        gate=new LinearLayout(this);gate.setOrientation(LinearLayout.VERTICAL);gate.setGravity(Gravity.CENTER);gate.setPadding(dp(24),dp(24),dp(24),dp(24));gate.setBackgroundColor(0xfffaf9f7);gate.setClickable(true);
        gateTitle=new TextView(this);gateTitle.setTextSize(24);gateTitle.setTextColor(0xff5b21b6);gate.addView(gateTitle);
        gateText=new TextView(this);gateText.setTextSize(16);gateText.setPadding(0,dp(20),0,dp(20));gateText.setTextColor(0xff292526);gate.addView(gateText);
        gateAction=button("다시 확인",this::checkVersion);gateAction.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff5b21b6));gateAction.setTextColor(0xffffffff);gate.addView(gateAction);
        gate.addView(button("개인정보 처리방침",()->openUrl(policyUrl("privacy.html"))));
        gate.addView(button("이용약관",()->openUrl(policyUrl("terms.html"))));
        gate.addView(button("종료",this::finish));gateScroll.addView(gate,new ScrollView.LayoutParams(-1,-2));root.addView(gateScroll,new FrameLayout.LayoutParams(-1,-1));gateScroll.setVisibility(View.GONE);
    }
    private void showGate(String title,String text,String action,Runnable click){ready=false;versionAllowed=false;if(popup!=null)popup.close();if(intro!=null)intro.setVisibility(View.GONE);gateTitle.setText(NativeStrings.t(title));gateText.setText(NativeStrings.t(text));gateAction.setText(NativeStrings.t(action));gateAction.setOnClickListener(v->click.run());
        String[] links={"개인정보 처리방침","이용약관","종료"};for(int i=0;i<links.length;i++)((Button)gate.getChildAt(i+3)).setText(NativeStrings.t(links[i]));
        gateScroll.setVisibility(View.VISIBLE);web.setVisibility(View.INVISIBLE);}
    @Override protected void onNewIntent(@NonNull Intent intent){
        super.onNewIntent(intent);
        String look=lookFrom(intent);if(look==null)return;
        setIntent(intent);pendingLook=look;deliverLook();
    }
    /** Only https://hwasaek.vercel.app/?look=… opens a look; anything else just opens the app. */
    static String lookFrom(Intent intent){
        if(intent==null||!Intent.ACTION_VIEW.equals(intent.getAction())||intent.getData()==null)return null;
        Uri uri=intent.getData();
        if(!"https".equals(uri.getScheme())||!"hwasaek.vercel.app".equals(uri.getHost()))return null;
        try{String look=uri.getQueryParameter("look");return look!=null&&LOOK.matcher(look).matches()?look:null;}catch(Exception e){return null;}
    }
    private void deliverLook(){
        if(!ready||pendingLook==null)return;
        String look=pendingLook;pendingLook=null;
        web.evaluateJavascript("window.HwasaekShare?.receive("+JSONObject.quote(look)+")",null);
    }
    // Look links hold no photo, so sending one needs no ad: Android's share sheet opens directly.
    private void shareText(String id,JSONObject data,JavaScriptReplyProxy proxy){
        String url=data.optString("url"),text=data.optString("text");
        String prefix=SITE+"/?look=";
        if(!url.startsWith(prefix)||!LOOK.matcher(url.substring(prefix.length())).matches()||text.length()>300){reply(proxy,id,false,"");return;}
        Intent send=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text.isEmpty()?url:text+'\n'+url);
        try{startActivity(Intent.createChooser(send,null));reply(proxy,id,true,"");}
        catch(ActivityNotFoundException e){reply(proxy,id,false,"연결할 앱이 없습니다.");}
    }
    @Override protected void onSaveInstanceState(Bundle state){super.onSaveInstanceState(state);state.putBoolean("introAccepted",introAccepted);state.putString("pendingLook",pendingLook);}
    @Override public void onResume(){super.onResume();foreground=true;web.onResume();if(webSupported&&!adBusy)checkVersion();}
    @Override public void onPause(){super.onPause();foreground=false;web.onPause();main.removeCallbacks(refresh);}
    private void checkVersion(){
        if(checking||destroyed)return;checking=true;ready=false;gateAction.setEnabled(false);
        worker.execute(()->{
            try{
                JSONObject policy;
                if(BuildConfig.DEBUG&&getIntent().getBooleanExtra("qa_update",false))policy=new JSONObject().put("schemaVersion",1).put("packageName",getPackageName()).put("latestVersionCode",BuildConfig.VERSION_CODE+1).put("minimumVersionCode",BuildConfig.VERSION_CODE+1);
                else {
                    if(BuildConfig.DEBUG&&getIntent().getBooleanExtra("qa_offline",false))throw new IOException();
                    HttpURLConnection connection=(HttpURLConnection)new URL(SITE+"/android-release.json").openConnection();
                    connection.setConnectTimeout(7000);connection.setReadTimeout(7000);connection.setInstanceFollowRedirects(false);connection.setUseCaches(false);connection.setRequestProperty("Cache-Control","no-cache");
                    try{if(connection.getResponseCode()!=200)throw new IOException();ByteArrayOutputStream buffer=new ByteArrayOutputStream();try(InputStream stream=connection.getInputStream()){byte[] chunk=new byte[2048];int count;while((count=stream.read(chunk))!=-1){buffer.write(chunk,0,count);if(buffer.size()>16384)throw new IOException();}}policy=new JSONObject(buffer.toString("UTF-8"));}finally{connection.disconnect();}
                }
                if(policy.getInt("schemaVersion")!=1||!getPackageName().equals(policy.getString("packageName")))throw new IOException();
                boolean mustUpdate=VersionPolicy.requiresUpdate(BuildConfig.VERSION_CODE,policy.getInt("latestVersionCode"),policy.getInt("minimumVersionCode"));
                main.post(()->{if(destroyed)return;checking=false;gateAction.setEnabled(true);
                    if(mustUpdate)showGate("업데이트가 필요합니다","새 버전의 화색을 설치해야 계속 사용할 수 있습니다.","스토어에서 업데이트",this::openStore);
                    else{openEditor();main.removeCallbacks(refresh);main.postDelayed(refresh,300000);}
                });
            }catch(Exception e){main.post(()->{if(destroyed)return;checking=false;gateAction.setEnabled(true);showGate("버전을 확인하지 못했어요","인터넷 연결을 확인하고 다시 시도해주세요. 버전 확인 전에는 앱을 사용할 수 없습니다.","다시 확인",this::checkVersion);});}
        });
    }
    private void openEditor(){
        versionAllowed=true;gateScroll.setVisibility(View.GONE);web.setVisibility(View.VISIBLE);
        if(!loaded){loaded=true;web.loadUrl(HOME);return;}
        if(!pageLoaded)return;
        if(!introAccepted){intro.setVisibility(View.VISIBLE);return;}
        intro.setVisibility(View.GONE);
        ready=true;web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        web.evaluateJavascript("window.HwasaekApp?.start()",null);
        deliverLook();
        if(preloadRequested)prepareAd();
    }
    private AppPopup modal(String title,String message){
        if(popup!=null)popup.close();
        web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        popup=new AppPopup(root,title,message,()->{popup=null;popupBack=null;if(ready)web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);});popupBack=popup::close;return popup;
    }
    private void showExit(){
        AppPopup exit=modal("편집을 마칠까요?","저장하지 않은 사진과 편집 내용은 사라져요.");
        exit.action("계속 편집하기",()->{});exit.secondary("앱 종료",()->{exit.close();finish();});
    }
    // Saving and sending (a card to another app) follow the same rewarded-ad rule.
    private void confirmSave(String id,JavaScriptReplyProxy proxy,boolean share){
        if(adBusy||saveRequest!=null){reply(proxy,id,false,"사진을 저장하고 있어요. 잠시만 기다려주세요.");return;}
        adBusy=true;
        AppPopup confirmation=share?modal("카드를 보낼까요?","광고를 끝까지 보면 카드를 보낼 앱을 고를 수 있어요."):modal("사진을 저장할까요?","광고를 끝까지 보면 지금 편집한 사진 1장이 갤러리에 저장돼요.");
        confirmation.detail(share?"시청을 완료하기 전에 광고를 닫으면 보내기가 취소돼요. 광고를 제공할 수 없을 때는 광고 없이 보내 드려요.":"시청을 완료하기 전에 광고를 닫으면 저장이 취소돼요. 광고를 제공할 수 없을 때는 광고 없이 저장해드려요.");
        confirmation.action(share?"광고 보고 보내기":"광고 보고 저장",()->{
            exportConfirmed=true;exportShare=share;final int generation=++exportConfirmation;
            boolean binary=WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)&&!(BuildConfig.DEBUG&&getIntent().getBooleanExtra("qa_text_export",false));
            try{proxy.postMessage(new JSONObject().put("id",id).put("ok",true).put("arrayBuffer",binary).toString());}catch(Exception ignored){}
            main.postDelayed(()->{if(exportConfirmed&&exportConfirmation==generation){exportConfirmed=false;exportShare=false;adBusy=false;}},45000);
        });
        confirmation.secondary("취소",()->{confirmation.close();adBusy=false;reply(proxy,id,false,"");});
        popupBack=()->{confirmation.close();adBusy=false;reply(proxy,id,false,"");};
    }
    private void openStore(){
        try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("market://details?id="+getPackageName())).setPackage("com.android.vending"));}
        catch(ActivityNotFoundException e){openUrl("https://play.google.com/store/apps/details?id="+getPackageName());}
    }
    private void openUrl(String url){try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}catch(ActivityNotFoundException e){Toast.makeText(this,NativeStrings.t("연결할 앱이 없습니다."),Toast.LENGTH_LONG).show();}}
    private void showInfo(){
        AppPopup info=modal("화색에 오신 걸 환영해요","내 사진에 메이크업과 헤어 색상을 적용하고, 전후 모습을 비교할 수 있어요.");
        info.actions("사용 방법",()->web.evaluateJavascript("window.HwasaekTour.open()",null),"닫기",()->{});
        // The situational guides on the official site are written in Korean only.
        if("ko".equals(NativeStrings.language()))info.guides("상황별 메이크업 가이드",new String[]{"웨딩 메이크업","면접 메이크업","웜톤·쿨톤 립 비교","모든 가이드 보기"},
            new Runnable[]{()->openUrl(GUIDES+"/wedding.html"),()->openUrl(GUIDES+"/interview.html"),()->openUrl(GUIDES+"/personal-color.html"),()->openUrl(GUIDES+"/")});
        if(consent.getPrivacyOptionsRequirementStatus()==ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED)info.secondary("광고 개인정보 설정",this::showPrivacyOptions);
        info.infoLinks(()->openUrl(policyUrl("privacy.html")),()->openUrl(policyUrl("terms.html")),NativeStrings.name(),this::showLanguages);
        info.metadata("appleap385@gmail.com · "+NativeStrings.t("버전")+" "+BuildConfig.VERSION_NAME);
    }
    private void showLanguages(){
        AppPopup choices=modal("언어",null);
        for(int i=0;i<NativeStrings.CODES.length;i++){
            final String code=NativeStrings.CODES[i];
            choices.choice(NativeStrings.NAMES[i],code.equals(NativeStrings.language()),()->{
                NativeStrings.setLanguage(code);choices.close();
                web.evaluateJavascript("window.HwasaekI18n?.setLanguage("+JSONObject.quote(code)+")",null);
                showInfo();
            });
        }
    }
    private String policyUrl(String file){return SITE+"/"+file+"?lang="+NativeStrings.language();}
    private void showPrivacyOptions(){
        consent.requestConsentInfoUpdate(this,new ConsentRequestParameters.Builder().build(),()->{
            if(destroyed)return;
            if(consent.getPrivacyOptionsRequirementStatus()==ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED)UserMessagingPlatform.showPrivacyOptionsForm(this,error->{if(error!=null)Toast.makeText(this,NativeStrings.t("설정을 불러오지 못했어요. 다시 시도해주세요."),Toast.LENGTH_LONG).show();});
            else Toast.makeText(this,NativeStrings.t("현재 지역에서 변경할 광고 동의 항목이 없습니다."),Toast.LENGTH_LONG).show();
        },error->Toast.makeText(this,NativeStrings.t("광고 개인정보 설정을 확인하지 못했어요. 인터넷 연결을 확인해주세요."),Toast.LENGTH_LONG).show());
    }
    static void reply(JavaScriptReplyProxy proxy,String id,boolean ok,String message){
        try{proxy.postMessage(new JSONObject().put("id",id).put("ok",ok).put("message",NativeStrings.t(message)).toString());}catch(Exception ignored){}
    }
    private static final class SaveRequest {
        final String id;final JavaScriptReplyProxy reply;final ExportSession session=new ExportSession();
        byte[] image;volatile boolean finished;boolean showing,adResolved,prepareFailed,share;
        boolean exporting,cancelledByViewer;
        volatile long preparedAt;long adClosedAt,writeCompletedAt;
        long adWaitStartedAt=SystemClock.elapsedRealtime();
        SaveRequest(String id,JavaScriptReplyProxy reply){this.id=id;this.reply=reply;}
    }
    private void requestPixelSave(byte[] packet,String expectedId,JavaScriptReplyProxy proxy){
        String id=expectedId;boolean queued=false;
        try{
            if(packet.length<5||packet.length>10240516)throw new IOException();
            int headerLength=ByteBuffer.wrap(packet).getInt();if(headerLength<1||headerLength>512||packet.length<4+headerLength)throw new IOException();
            JSONObject data=new JSONObject(new String(packet,4,headerLength,StandardCharsets.UTF_8));
            id=data.getString("id");if(!id.matches("[a-zA-Z0-9-]{1,80}")||expectedId!=null&&!expectedId.equals(id))throw new IOException();
            final int width=data.getInt("width"),height=data.getInt("height"),offset=4+headerLength;
            if(width<1||height<1||width>1600||height>1600||packet.length-offset!=(long)width*height*4)throw new IOException();
            if(!exportConfirmed||saveRequest!=null){reply(proxy,id,false,"저장 안내를 다시 확인해주세요.");return;}
            exportConfirmed=false;
            SaveRequest request=new SaveRequest(id,proxy);request.share=exportShare;exportShare=false;saveRequest=request;adBusy=true;
            exportWorker.execute(()->prepareImage(request,packet,offset,width,height));queued=true;
            gatherConsent(request);awaitPreparedAd(request);
        }catch(Exception e){if(saveRequest==null)adBusy=false;if(id!=null)reply(proxy,id,false,"사진을 준비하지 못했어요. 다시 시도해주세요.");}
        finally{if(!queued)java.util.Arrays.fill(packet,(byte)0);}
    }
    private void prepareImage(SaveRequest request,byte[] packet,int offset,int width,int height){
        try{
            if(request.finished||destroyed)return;
            if(BuildConfig.DEBUG){long delay=getIntent().getLongExtra("qa_prepare_delay_ms",0);if(delay>0)Thread.sleep(Math.min(delay,10000));}
            if(request.finished||destroyed)return;
            if(BuildConfig.DEBUG&&getIntent().getBooleanExtra("qa_prepare_error",false))throw new IOException();
            final byte[] png=PixelExport.encode(packet,offset,width,height);request.preparedAt=SystemClock.elapsedRealtime();
            main.post(()->{if(!active(request)){java.util.Arrays.fill(png,(byte)0);return;}request.image=png;saveImage(request);});
        }catch(IOException|RuntimeException|OutOfMemoryError error){main.post(()->{if(active(request)){request.prepareFailed=true;saveImage(request);}});}
        catch(InterruptedException error){Thread.currentThread().interrupt();}
        finally{java.util.Arrays.fill(packet,(byte)0);}
    }
    private void gatherConsent(SaveRequest request){
        if(!adActive(request))return;
        if(BuildConfig.DEBUG&&getIntent().getBooleanExtra("qa_no_ad",false)){
            adUnavailable(request);return;
        }
        if(BuildConfig.DEBUG){
            String outcome=getIntent().getStringExtra("qa_ad_case");
            if("load-error".equals(outcome)||"show-error".equals(outcome)){adUnavailable(request);return;}
            if("timeout".equals(outcome)){main.postDelayed(()->adUnavailable(request),100);return;}
            if("waiting".equals(outcome)){adStage=AdStage.LOADING;return;}
            if("early-close".equals(outcome)){adClosed(request);return;}
            if("earned-close".equals(outcome)){request.session.earned();adClosed(request);return;}
        }
        if(freshAd()){showPreparedAd(request);return;}
        if(adStage==AdStage.UNAVAILABLE){adUnavailable(request);return;}
        Toast.makeText(this,NativeStrings.t("광고를 준비하고 있어요."),Toast.LENGTH_SHORT).show();
        prepareAd();
    }
    private boolean active(SaveRequest request){return !destroyed&&saveRequest==request&&!request.finished;}
    private boolean adActive(SaveRequest request){return active(request)&&!request.adResolved;}
    private void awaitPreparedAd(SaveRequest request){
        if(!adActive(request)||request.showing)return;
        // Never interrupt a Google consent form while a person is reading it.
        if(adStage==AdStage.CONSENT_FORM)request.adWaitStartedAt=SystemClock.elapsedRealtime();
        if(SystemClock.elapsedRealtime()-request.adWaitStartedAt>=SAVE_AD_WAIT_MS){
            if(adStage==AdStage.CONSENT)adLoadUnavailable(adGeneration);else adUnavailable(request);
            return;
        }
        main.postDelayed(()->awaitPreparedAd(request),100);
    }
    private void adUnavailable(SaveRequest request){
        if(!adActive(request)||!request.session.unavailable())return;
        request.adResolved=true;
        Toast.makeText(this,NativeStrings.t(request.share?"광고를 불러올 수 없어 광고 없이 카드를 보내요.":"광고를 불러올 수 없어 광고 없이 사진을 저장해요."),Toast.LENGTH_LONG).show();
        saveImage(request);
    }
    private void adClosed(SaveRequest request){
        if(!adActive(request))return;
        request.adClosedAt=SystemClock.elapsedRealtime();request.adResolved=true;
        if(request.session.dismiss())saveImage(request);
        else{request.cancelledByViewer=true;finishRequest(request,false,request.share?"광고 시청이 완료되지 않아 보내기가 취소됐어요. 다시 시청하거나 편집을 계속할 수 있어요.":"광고 시청이 완료되지 않아 저장이 취소됐어요. 다시 시청하거나 편집을 계속할 수 있어요.");}
    }
    private boolean fakeAds(){return BuildConfig.DEBUG&&(getIntent().getBooleanExtra("qa_no_ad",false)||getIntent().getStringExtra("qa_ad_case")!=null);}
    private boolean freshAd(){
        if(cachedAd!=null&&SystemClock.elapsedRealtime()-cachedAdAt<55*60*1000L)return true;
        if(cachedAd!=null){cachedAd=null;adStage=AdStage.IDLE;}
        return false;
    }
    private boolean currentAdLoad(int generation){return !destroyed&&generation==adGeneration;}
    private void prepareAd(){
        if(destroyed||!ready||!foreground||fakeAds()||saveRequest!=null&&saveRequest.showing)return;
        if(freshAd()){if(saveRequest!=null&&adActive(saveRequest))showPreparedAd(saveRequest);return;}
        if(adStage==AdStage.CONSENT||adStage==AdStage.CONSENT_FORM||adStage==AdStage.INITIALIZING||adStage==AdStage.LOADING)return;
        if(adStage==AdStage.UNAVAILABLE&&SystemClock.elapsedRealtime()-adUnavailableAt<60000)return;
        final int generation=++adGeneration;
        if(consentChecked){initializeAds(generation);return;}
        adStage=AdStage.CONSENT;
        consent.requestConsentInfoUpdate(this,new ConsentRequestParameters.Builder().build(),()->{
            if(!currentAdLoad(generation))return;
            if(consent.getConsentStatus()!=ConsentInformation.ConsentStatus.REQUIRED){consentChecked=true;if(consent.canRequestAds())initializeAds(generation);else adLoadUnavailable(generation);return;}
            UserMessagingPlatform.loadConsentForm(this,form->{
                if(!currentAdLoad(generation))return;adStage=AdStage.CONSENT_FORM;
                form.show(this,error->{
                    if(!currentAdLoad(generation))return;consentChecked=true;
                    if(consent.canRequestAds())initializeAds(generation);else adLoadUnavailable(generation);
                });
            },error->{if(currentAdLoad(generation))adLoadUnavailable(generation);});
        },error->{if(!currentAdLoad(generation))return;consentChecked=true;if(consent.canRequestAds())initializeAds(generation);else adLoadUnavailable(generation);});
    }
    private void adLoadUnavailable(int generation){
        if(!currentAdLoad(generation))return;
        ++adGeneration;cachedAd=null;adStage=AdStage.UNAVAILABLE;adUnavailableAt=SystemClock.elapsedRealtime();
        if(saveRequest!=null&&adActive(saveRequest))adUnavailable(saveRequest);
    }
    private void initializeAds(int generation){
        if(!currentAdLoad(generation))return;
        if(!consent.canRequestAds()){adLoadUnavailable(generation);return;}
        adStage=AdStage.INITIALIZING;
        // Do not time-limit reading a consent form. This covers only SDK/ad loading.
        main.postDelayed(()->{if(currentAdLoad(generation)&&adStage!=AdStage.READY)adLoadUnavailable(generation);},45000);
        if(adsInitialized){loadAd(generation);return;}
        worker.execute(()->MobileAds.initialize(this,status->main.post(()->{adsInitialized=true;if(currentAdLoad(generation))loadAd(generation);})));
    }
    private void loadAd(int generation){
        if(!currentAdLoad(generation))return;adStage=AdStage.LOADING;
        RewardedAd.load(this,BuildConfig.REWARDED_AD_UNIT_ID,new AdRequest.Builder().build(),new RewardedAdLoadCallback(){
            @Override public void onAdFailedToLoad(@NonNull LoadAdError error){adLoadUnavailable(generation);}
            @Override public void onAdLoaded(@NonNull RewardedAd ad){
                if(!currentAdLoad(generation))return;
                cachedAd=ad;cachedAdAt=SystemClock.elapsedRealtime();adStage=AdStage.READY;
                main.postDelayed(()->{if(currentAdLoad(generation)&&adStage==AdStage.READY){cachedAd=null;adStage=AdStage.IDLE;prepareAd();}},55*60*1000L);
                if(saveRequest!=null&&adActive(saveRequest))showPreparedAd(saveRequest);
            }
        });
    }
    private void showPreparedAd(SaveRequest request){
        if(!adActive(request)||request.showing||!freshAd())return;
        if(!hasWindowFocus()){adUnavailable(request);return;}
        RewardedAd ad=cachedAd;cachedAd=null;adStage=AdStage.IDLE;++adGeneration;
        request.showing=true;
        ad.setFullScreenContentCallback(new FullScreenContentCallback(){
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError error){adUnavailable(request);}
            @Override public void onAdDismissedFullScreenContent(){adClosed(request);}
        });
        ad.show(this,reward->{if(adActive(request))request.session.earned();});
    }
    private void saveImage(SaveRequest request){
        if(!active(request)||request.exporting||!request.adResolved)return;
        if(request.prepareFailed){finishRequest(request,false,"사진을 준비하지 못했어요. 다시 시도해주세요.");return;}
        if(request.image==null)return;
        request.exporting=true;
        final byte[] image=request.image.clone();
        if(request.share){shareImage(request,image);return;}
        exportWorker.execute(()->{
            Uri output=null;
            try{
                if(destroyed||Thread.currentThread().isInterrupted())throw new IOException();
                ContentValues values=new ContentValues();values.put(MediaStore.Images.Media.DISPLAY_NAME,"hwasaek-"+System.currentTimeMillis()+".png");values.put(MediaStore.Images.Media.MIME_TYPE,"image/png");values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/Hwasaek");values.put(MediaStore.Images.Media.IS_PENDING,1);
                output=getContentResolver().insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY),values);if(output==null)throw new IOException();
                try(OutputStream stream=getContentResolver().openOutputStream(output)){if(stream==null)throw new IOException();stream.write(image);}
                if(destroyed||Thread.currentThread().isInterrupted())throw new IOException();
                values.clear();values.put(MediaStore.Images.Media.IS_PENDING,0);if(getContentResolver().update(output,values,null,null)!=1)throw new IOException();
                request.writeCompletedAt=SystemClock.elapsedRealtime();main.post(()->finishRequest(request,true,""));
            }catch(Exception e){if(output!=null)getContentResolver().delete(output,null,null);main.post(()->finishRequest(request,false,"사진을 저장하지 못했어요. 저장 공간을 확인해주세요."));}
            finally{java.util.Arrays.fill(image,(byte)0);}
        });
    }
    // A card to send is written to the app's private cache (shared through FileProvider,
    // read-only, to the app the person picks) and never to the gallery. Old cards are removed.
    private void shareImage(SaveRequest request,byte[] image){
        exportWorker.execute(()->{
            try{
                if(destroyed||Thread.currentThread().isInterrupted())throw new IOException();
                File folder=new File(getCacheDir(),"shared-cards");if(!folder.isDirectory()&&!folder.mkdirs())throw new IOException();
                File[] old=folder.listFiles();long now=System.currentTimeMillis();
                if(old!=null)for(File file:old)if(now-file.lastModified()>24L*60*60*1000)file.delete();
                File card=new File(folder,"hwasaek-card-"+now+".png");
                try(OutputStream stream=new FileOutputStream(card)){stream.write(image);}
                Uri uri=androidx.core.content.FileProvider.getUriForFile(this,getPackageName()+".photos",card);
                request.writeCompletedAt=SystemClock.elapsedRealtime();
                main.post(()->{
                    if(!active(request))return;
                    Intent send=new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    send.setClipData(ClipData.newRawUri("",uri));
                    try{startActivity(Intent.createChooser(send,NativeStrings.t("카드 보내기")));finishRequest(request,true,"");}
                    catch(ActivityNotFoundException e){finishRequest(request,false,"카드를 보낼 앱을 찾지 못했어요.");}
                });
            }catch(Exception e){main.post(()->finishRequest(request,false,"카드를 준비하지 못했어요. 다시 시도해주세요."));}
            finally{java.util.Arrays.fill(image,(byte)0);}
        });
    }
    private void finishRequest(SaveRequest request,boolean ok,String message){
        if(!active(request))return;request.finished=true;if(!ok)request.session.cancel();saveRequest=null;adBusy=false;
        if(request.image!=null)java.util.Arrays.fill(request.image,(byte)0);
        if(!ok){
            AppPopup error=modal(request.share?(request.cancelledByViewer?"보내기가 취소됐어요":"카드를 보내지 못했어요"):request.cancelledByViewer?"저장이 취소됐어요":"사진을 저장하지 못했어요",message);
            error.action(request.cancelledByViewer?"다시 시청하기":"다시 시도",()->web.evaluateJavascript(request.share?"document.getElementById('card-share').click()":"document.getElementById('save-button').click()",null));
            error.secondary("계속 편집하기",error::close);
        }
        reply(request.reply,request.id,ok,"");
        main.removeCallbacks(refresh);if(foreground)main.postDelayed(refresh,300000);
        if(preloadRequested)main.postDelayed(this::prepareAd,500);
    }
    @Override public void onDestroy(){
        destroyed=true;cachedAd=null;++adGeneration;main.removeCallbacksAndMessages(null);
        if(saveRequest!=null){saveRequest.finished=true;saveRequest.session.cancel();if(saveRequest.image!=null)java.util.Arrays.fill(saveRequest.image,(byte)0);saveRequest=null;}
        if(pickerCallback!=null)pickerCallback.onReceiveValue(null);
        web.stopLoading();web.destroy();worker.shutdownNow();photoWorker.shutdownNow();exportWorker.shutdownNow();
        if(selectedPhotoFile!=null)selectedPhotoFile.delete();
        super.onDestroy();
    }
}
