package app.hwasaek.android;

import android.content.Context;
import android.content.Intent;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.uiautomator.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.nio.file.Files;
import java.lang.reflect.Field;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

/** Produces real Android store images; capture protection is relaxed only by test code. */
@RunWith(AndroidJUnit4.class)
public class StoreScreenshotsTest {
    private final Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final UiDevice device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
    private String js(ActivityScenario<MainActivity> scenario,String code)throws Exception {
        CountDownLatch latch=new CountDownLatch(1);AtomicReference<String> result=new AtomicReference<>();
        scenario.onActivity(a->{try{Field f=MainActivity.class.getDeclaredField("web");f.setAccessible(true);((WebView)f.get(a)).evaluateJavascript(code,v->{result.set(v);latch.countDown();});}catch(Exception e){throw new RuntimeException(e);}});
        assertTrue("WebView response",latch.await(90,TimeUnit.SECONDS));return result.get();
    }
    private void waitJs(ActivityScenario<MainActivity> scenario,String code,int seconds)throws Exception {
        long deadline=System.currentTimeMillis()+seconds*1000L;
        while(System.currentTimeMillis()<deadline){if("true".equals(js(scenario,code)))return;Thread.sleep(400);}
        fail("Timed out: "+code+"; "+js(scenario,"document.body.innerText.slice(-700)"));
    }
    private void capture(ActivityScenario<MainActivity> scenario,String name)throws Exception {
        File folder=new File(context.getExternalFilesDir(null),"qa/store");folder.mkdirs();
        scenario.onActivity(a->{assertTrue((a.getWindow().getAttributes().flags&WindowManager.LayoutParams.FLAG_SECURE)!=0);a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);});
        Thread.sleep(1400);assertTrue(device.takeScreenshot(new File(folder,name+".png")));
        scenario.onActivity(a->a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE));
    }
    @Test public void tabletIntroRecapture()throws Exception {
        NativeStrings.initialize(context);NativeStrings.setLanguage("ko");
        try {
            device.executeShellCommand("wm size 1600x2560");device.executeShellCommand("wm density 320");Thread.sleep(4000);
            Intent intent=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)) {
                waitJs(scenario,"Boolean(window.HwasaekI18n)",90);
                assertNotNull(device.wait(Until.findObject(By.text("확인하고 시작  →")),20000));
                Thread.sleep(4000);capture(scenario,"tablet-intro");
            }
        } finally {device.executeShellCommand("wm size reset");device.executeShellCommand("wm density reset");}
    }
    @Test public void introAndCompleteMakeup()throws Exception {
        NativeStrings.initialize(context);NativeStrings.setLanguage("ko");
        String portrait=Base64.encodeToString(Files.readAllBytes(new File(context.getExternalFilesDir(null),"store-portrait.png").toPath()),Base64.NO_WRAP);
        try {
            for(String kind:new String[]{"mobile","tablet"}) {
                device.executeShellCommand("wm size "+(kind.equals("mobile")?"1080x1920":"1600x2560"));
                device.executeShellCommand("wm density "+(kind.equals("mobile")?"400":"320"));
                Thread.sleep(1600);
                Intent intent=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)) {
                    waitJs(scenario,"Boolean(window.HwasaekI18n)",90);
                    UiObject2 begin=device.wait(Until.findObject(By.text("확인하고 시작  →")),20000);assertNotNull(begin);
                    capture(scenario,kind+"-intro");
                    js(scenario,"localStorage.setItem('hwasaek.onboarding.v1','1');localStorage.setItem('colormatch.onboarding.v1','1')");
                    begin.click();Thread.sleep(700);
                    js(scenario,"document.getElementById('onboarding-dialog').close()");
                    waitJs(scenario,"Boolean(window.HwasaekPhotoEngine)",60);
                    js(scenario,"(()=>{const bytes=Uint8Array.from(atob('"+portrait+"'),c=>c.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([bytes],'homepage-sample.png',{type:'image/png'}));const input=document.getElementById('photo-input');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
                    waitJs(scenario,"!sampleMode&&photoAssessment?.status==='ready'&&Boolean(livePhoto)",180);
                    js(scenario,"state=clone(initial);state.lip.color=lips.find(c=>c.code==='L02');state.lip.intensity=72;state.lip.finish='gloss';state.eyes.color=shadows.find(c=>c.name==='샴페인');state.eyes.intensity=38;state.eyes.liner=true;state.eyes.linerColor=MakeupPalettes.liner[1];state.eyes.linerThickness=32;state.eyes.linerLength=26;state.eyes.linerIntensity=55;state.eyes.lensColor=MakeupPalettes.lens.find(c=>c.name==='허니 브라운');state.eyes.lensIntensity=48;state.eyes.lensRing=18;state.hair.color=hairs.find(c=>c.name==='로즈 브라운');state.hair.intensity=55;activeTab='hair';render();document.getElementById('split-slider').value=50;setComparison(true);document.getElementById('toast').classList.remove('visible');");
                    if(kind.equals("mobile"))js(scenario,"(()=>{const h=document.getElementById('panel-resizer');for(const key of ['End','ArrowDown','ArrowDown'])h.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));})()");
                    waitJs(scenario,"comparisonMode&&state.lip.color.code==='L02'&&state.eyes.liner&&Boolean(state.hair.color)",20);
                    Thread.sleep(1800);capture(scenario,kind+"-makeup");
                }
            }
        } finally {device.executeShellCommand("wm size reset");device.executeShellCommand("wm density reset");}
    }
}
