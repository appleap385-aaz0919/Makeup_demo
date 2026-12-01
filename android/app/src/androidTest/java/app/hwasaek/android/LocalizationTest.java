package app.hwasaek.android;

import android.content.*;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.uiautomator.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.lang.reflect.Field;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LocalizationTest {
    private final Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final UiDevice device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
    private String js(ActivityScenario<MainActivity> scenario,String code)throws Exception{
        CountDownLatch latch=new CountDownLatch(1);AtomicReference<String> value=new AtomicReference<>();
        scenario.onActivity(activity->{try{Field f=MainActivity.class.getDeclaredField("web");f.setAccessible(true);((WebView)f.get(activity)).evaluateJavascript(code,result->{value.set(result);latch.countDown();});}catch(Exception e){throw new RuntimeException(e);}});
        assertTrue(latch.await(90,TimeUnit.SECONDS));return value.get();
    }
    private void waitJs(ActivityScenario<MainActivity> scenario,String code,int seconds)throws Exception{
        long end=System.currentTimeMillis()+seconds*1000L;while(System.currentTimeMillis()<end){if("true".equals(js(scenario,code)))return;Thread.sleep(300);}fail("Web condition: "+code);
    }
    private void click(String label)throws Exception{UiObject2 button=device.wait(Until.findObject(By.text(label)),15000);assertNotNull("Missing native control: "+label,button);button.click();}
    private void screenshot(ActivityScenario<MainActivity> scenario,String name)throws Exception{
        File folder=new File(context.getExternalFilesDir(null),"qa/i18n");folder.mkdirs();
        scenario.onActivity(a->{assertTrue((a.getWindow().getAttributes().flags&WindowManager.LayoutParams.FLAG_SECURE)!=0);a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);});
        Thread.sleep(700);assertTrue(device.takeScreenshot(new File(folder,name+".png")));
        scenario.onActivity(a->a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE));
    }
    @Test public void fiveLanguagesPersistAndPreserveEditing()throws Exception{
        String old=context.getSharedPreferences("hwasaek-language",0).getString("language",null);
        Intent intent=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try{
            NativeStrings.setLanguage("ko");device.executeShellCommand("wm density 320");device.executeShellCommand("wm size 720x1600");
            try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
                waitJs(scenario,"Boolean(window.HwasaekI18n)",60);click(NativeStrings.t("확인하고 시작  →"));
                js(scenario,"document.getElementById('onboarding-dialog').close()");waitJs(scenario,"Boolean(livePhoto)",90);
                js(scenario,"activeTab='lip';state.lip.color=lips[0];state.lip.intensity=67;render()");
                String state=js(scenario,"JSON.stringify(state)");
                for(int i=0;i<NativeStrings.CODES.length;i++){
                    if(i<2){device.executeShellCommand("wm size "+(i==0?"640x1600":"720x1600"));Thread.sleep(700);}
                    String code=NativeStrings.CODES[i];js(scenario,"document.getElementById('show-onboarding').click()");
                    click(NativeStrings.name());
                    assertEquals("Exactly five language choices",5,device.findObjects(By.clazz("android.widget.RadioButton")).size());
                    screenshot(scenario,"choices-before-"+code);
                    click(NativeStrings.NAMES[i]);waitJs(scenario,"document.documentElement.lang==='"+code+"'",10);
                    assertEquals(code,NativeStrings.language());assertEquals(state,js(scenario,"JSON.stringify(state)"));
                    screenshot(scenario,"info-"+code);
                    UiObject2 privacy=device.findObject(By.text(NativeStrings.t("개인정보 처리방침"))),terms=device.findObject(By.text(NativeStrings.t("이용약관"))),language=device.findObject(By.text(NativeStrings.name()));
                    assertNotNull(privacy);assertNotNull(terms);assertNotNull(language);
                    assertTrue("Footer policies share a row",Math.abs(privacy.getVisibleBounds().centerY()-terms.getVisibleBounds().centerY())<=1);
                    assertTrue("Language shares the policy row",Math.abs(privacy.getVisibleBounds().centerY()-language.getVisibleBounds().centerY())<=1);
                    assertTrue("Language retains a 44dp touch target",language.getVisibleBounds().height()>=Math.round(44*context.getResources().getDisplayMetrics().density));
                    assertTrue("Language control fits the screen",language.getVisibleBounds().right<=device.getDisplayWidth());
                    scenario.onActivity(a->{for(String label:NativeStrings.language().equals("ko")?new String[]{NativeStrings.name(),"개인정보 처리방침","이용약관"}:new String[]{NativeStrings.name()}){java.util.ArrayList<android.view.View> views=new java.util.ArrayList<>();a.getWindow().getDecorView().findViewsWithText(views,label,android.view.View.FIND_VIEWS_WITH_TEXT);for(android.view.View view:views)if(view instanceof android.widget.TextView&&((android.widget.TextView)view).getText().toString().equals(label))assertEquals("Footer label stays on one line: "+label,1,((android.widget.TextView)view).getLineCount());}});
                    UiObject2 metadata=device.findObject(By.textContains("appleap385@gmail.com"));assertNotNull(metadata);
                    assertTrue("Footer immediately precedes contact metadata",language.getVisibleBounds().bottom<=metadata.getVisibleBounds().top);
                    click(NativeStrings.t("닫기"));
                    js(scenario,"document.getElementById('save-button').click()");
                    assertNotNull(device.wait(Until.findObject(By.text(NativeStrings.t("사진을 저장할까요?"))),10000));
                    screenshot(scenario,"save-"+code);click(NativeStrings.t("취소"));
                    screenshot(scenario,"editor-"+code);
                    js(scenario,"activeTab='eyes';eyeTool='liner';render()");
                    screenshot(scenario,"eyes-"+code);
                    js(scenario,"activeTab='lip';render()");
                }
            }
            if("true".equals(InstrumentationRegistry.getArguments().getString("footerOnly")))return;
            for(String code:NativeStrings.CODES){
                NativeStrings.setLanguage(code);
                try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
                    assertNotNull(device.wait(Until.findObject(By.text(NativeStrings.t("확인하고 시작  →"))),15000));
                    screenshot(scenario,"intro-"+code);click(NativeStrings.t("확인하고 시작  →"));
                    waitJs(scenario,"document.documentElement.lang==='"+code+"'",60);
                }
            }
            for(String size:new String[]{"880x1912","1536x2048"}){
                device.executeShellCommand("wm size "+size);NativeStrings.setLanguage("es");
                try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
                    assertNotNull(device.wait(Until.findObject(By.text(NativeStrings.t("확인하고 시작  →"))),15000));screenshot(scenario,"intro-es-"+size);
                }
            }
            device.executeShellCommand("wm size 720x1600");
            for(String code:NativeStrings.CODES){
                NativeStrings.setLanguage(code);
                for(String gate:new String[]{"qa_update","qa_offline"}){
                    Intent blocked=new Intent(context,MainActivity.class).putExtra(gate,true).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(blocked)){
                        String title=gate.equals("qa_update")?"업데이트가 필요합니다":"버전을 확인하지 못했어요";
                        assertNotNull(device.wait(Until.findObject(By.text(NativeStrings.t(title))),15000));
                        assertEquals("Blocked versions never load the editor","false",js(scenario,"Boolean(window.HwasaekI18n)"));
                        screenshot(scenario,gate+"-"+code);
                    }
                }
            }
        }finally{
            context.getSharedPreferences("hwasaek-language",0).edit().putString("language",old).commit();
            device.executeShellCommand("wm size reset");device.executeShellCommand("wm density reset");
        }
    }
}
