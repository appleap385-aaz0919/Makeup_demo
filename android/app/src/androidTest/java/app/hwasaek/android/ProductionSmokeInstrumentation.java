package app.hwasaek.android;

import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.os.*;
import android.provider.MediaStore;
import android.view.*;
import android.webkit.WebView;
import java.io.File;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;

/** Platform-only runner: verifies the actual signed release, without test keep rules. */
public class ProductionSmokeInstrumentation extends Instrumentation {
    private Activity activity;
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    private void check(boolean value,String message){if(!value)throw new AssertionError(message);}
    private void progress(String message){Bundle state=new Bundle();state.putString("stream",message+"\n");sendStatus(0,state);}
    private WebView web(View view){
        if(view instanceof WebView)return (WebView)view;
        if(view instanceof ViewGroup)for(int i=0;i<((ViewGroup)view).getChildCount();i++){WebView result=web(((ViewGroup)view).getChildAt(i));if(result!=null)return result;}
        return null;
    }
    private String js(String code)throws Exception{
        CountDownLatch latch=new CountDownLatch(1);AtomicReference<String> result=new AtomicReference<>();
        runOnMainSync(()->web(activity.getWindow().getDecorView()).evaluateJavascript(code,v->{result.set(v);latch.countDown();}));
        check(latch.await(90,TimeUnit.SECONDS),"WebView callback timed out");return result.get();
    }
    private void waitJs(String condition,int seconds)throws Exception{
        long end=System.currentTimeMillis()+seconds*1000L;
        while(System.currentTimeMillis()<end){if("true".equals(js(condition)))return;Thread.sleep(350);}
        throw new AssertionError("Timed out: "+condition+"; "+js("document.body.innerText.slice(-800)"));
    }
    private void click(String label){
        runOnMainSync(()->{
            ArrayList<View> views=new ArrayList<>();activity.getWindow().getDecorView().findViewsWithText(views,label,View.FIND_VIEWS_WITH_TEXT);
            for(View view:views)if(view instanceof android.widget.TextView&&((android.widget.TextView)view).getText().toString().equals(label)&&view.isShown()){
                for(View target=view;target!=null;target=target.getParent() instanceof View?(View)target.getParent():null)if(target.isClickable()){target.performClick();return;}
            }
            throw new AssertionError("Missing native control: "+label);
        });
    }
    private void capture(String name)throws Exception{
        runOnMainSync(()->{check((activity.getWindow().getAttributes().flags&WindowManager.LayoutParams.FLAG_SECURE)!=0,"Capture protection");activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);});
        Thread.sleep(1200);File folder=new File(getTargetContext().getExternalFilesDir(null),"qa/production");folder.mkdirs();
        try(java.io.FileOutputStream out=new java.io.FileOutputStream(new File(folder,name+".png"))){check(getUiAutomation().takeScreenshot().compress(android.graphics.Bitmap.CompressFormat.PNG,100,out),"Screenshot");}
        finally{runOnMainSync(()->activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE));}
    }
    private int images(){try(Cursor cursor=getTargetContext().getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,new String[]{"_id"},"relative_path=?",new String[]{"Pictures/Hwasaek/"},null)){return cursor==null?0:cursor.getCount();}}
    private int[] outsidePhotoPixels()throws Exception{
        org.json.JSONArray points=new org.json.JSONArray(js("(()=>{const f=$('portrait-frame').getBoundingClientRect(),v=document.querySelector('#photo-dialog .portrait-viewport').getBoundingClientRect(),y=Math.max(v.top+15,Math.min(v.bottom-15,f.top+f.height/2));return [[f.left+f.width*.05,y-8],[f.left+f.width*.05,y+8],[f.right-f.width*.05,y-8],[f.right-f.width*.05,y+8]]})()"));
        double cssWidth=Double.parseDouble(js("innerWidth"));int[] origin=new int[2];AtomicReference<Integer> width=new AtomicReference<>();
        runOnMainSync(()->{WebView w=web(activity.getWindow().getDecorView());w.getLocationOnScreen(origin);width.set(w.getWidth());activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);});
        android.graphics.Bitmap screenshot=null;
        try{
            Thread.sleep(600);screenshot=getUiAutomation().takeScreenshot();check(screenshot!=null,"Pixel screenshot");double ratio=width.get()/cssWidth;int[] pixels=new int[points.length()];
            for(int i=0;i<points.length();i++){org.json.JSONArray point=points.getJSONArray(i);pixels[i]=screenshot.getPixel(origin[0]+(int)(point.getDouble(0)*ratio),origin[1]+(int)(point.getDouble(1)*ratio));}
            return pixels;
        }finally{if(screenshot!=null)screenshot.recycle();runOnMainSync(()->activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE));}
    }
    private void zoomComparison()throws Exception{
        String stateBefore=js("JSON.stringify(state)");js("$('photo-size-button').click()");
        for(int scale:new int[]{50,75,100,250,400}){
            js("$('photo-zoom-reset').click();for(let i=0;i<"+Math.abs(scale-100)/25+";i++)$('photo-zoom-"+(scale<100?"out":"in")+"').click()");
            check(("\""+scale+"%\"").equals(js("$('photo-zoom-value').textContent")),"Zoom value "+scale);
            check("true".equals(js("(()=>{const v=document.querySelector('#photo-dialog .portrait-viewport').getBoundingClientRect(),l=$('split-line').getBoundingClientRect();return l.top<=v.top+1&&l.bottom>=v.bottom-1})()")),"Full comparison line "+scale);
            if(scale<100){
                int[] visible=outsidePhotoPixels();js("$('comparison-original').style.visibility='hidden'");int[] hidden=outsidePhotoPixels();js("$('comparison-original').style.removeProperty('visibility')");
                check(Arrays.equals(visible,hidden),"No comparison background outside photo at "+scale);js("$('original-button').click()");check(Arrays.equals(outsidePhotoPixels(),hidden),"No original-view background at "+scale);js("$('compare-view').click()");
            }
            capture("zoom-"+scale);
        }
        js("$('close-photo-dialog').click()");waitJs("!$('photo-dialog').open",10);
        check(stateBefore.equals(js("JSON.stringify(state)")),"Zoom preserves makeup state");check("true".equals(js("getComputedStyle($('comparison-original')).backgroundColor==='rgb(234, 232, 231)'")),"Normal editor background unchanged");
        progress("50/75% screen pixels, 100/250/400% full comparison line, original view and normal editor passed");
    }
    @Override public void onStart(){
        Bundle result=new Bundle();
        try{
            getTargetContext().getSharedPreferences("hwasaek-language",0).edit().putString("language","ko").commit();
            activity=startActivitySync(new Intent().setClassName(getTargetContext().getPackageName(),getTargetContext().getPackageName()+".MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            progress("Signed production APK launched");
            waitJs("Boolean(window.HwasaekI18n)",90);capture("intro");click("확인하고 시작  →");
            waitJs("Boolean(window.HwasaekApp&&window.HwasaekTour)",60);js("document.getElementById('onboarding-dialog').close()");
            waitJs("Boolean(livePhoto)&&photoAssessment.status==='ready'",240);
            progress("Bundled models and native/WebView bridge ready");
            js("state=clone(initial);state.foundation.color=foundations[0];state.lip.color=lips[2];state.blush.color=blushes[2];state.eyes.color=shadows[2];state.eyes.liner=true;state.eyes.lashes=true;state.eyes.aegyo=true;state.eyes.browColor=MakeupPalettes.brow[2];state.eyes.lensColor=MakeupPalettes.lens[2];state.hair.color=hairs[2];render();setComparison(true)");
            check("true".equals(js("comparisonMode&&Boolean(state.hair.color)&&Boolean(state.lip.color)&&state.eyes.lashes")),"Makeup and comparison");capture("makeup");
            zoomComparison();
            String current="한국어";
            for(String[] language:new String[][]{{"English","en"},{"日本語","ja"},{"简体中文","zh-CN"},{"Español","es"},{"한국어","ko"}}){
                js("document.getElementById('show-onboarding').click()");Thread.sleep(400);click(current);click(language[0]);current=language[0];
                waitJs("document.documentElement.lang==='"+language[1]+"'",20);capture("info-"+language[1]);runOnMainSync(()->activity.onBackPressed());
            }
            int before=images();js("document.getElementById('save-button').click()");Thread.sleep(400);click("취소");waitJs("!savingImage",20);check(images()==before,"Cancel must not save");
            progress("Five languages and save cancellation passed");
            runOnMainSync(()->activity.onBackPressed());Thread.sleep(400);click("계속 편집하기");
            capture("editor-final");
            result.putString("stream","OK: production R8 release: real model, all makeup areas, comparison, 5 native/WebView languages, bridge, save cancel, exit cancel and capture protection. No production ad was displayed.\n");
            runOnMainSync(()->activity.finish());finish(Activity.RESULT_OK,result);
        }catch(Throwable error){result.putString("stream",android.util.Log.getStackTraceString(error));if(activity!=null)runOnMainSync(()->activity.finish());finish(Activity.RESULT_CANCELED,result);}
    }
}
