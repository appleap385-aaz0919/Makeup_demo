package app.hwasaek.android;

import android.content.*;
import android.database.Cursor;
import android.provider.MediaStore;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.uiautomator.*;
import org.junit.*;
import org.junit.runner.RunWith;
import java.io.File;
import java.lang.reflect.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class AndroidFlowsTest {
    @Before public void useKoreanForExistingScenarios()throws Exception{
        NativeStrings.setLanguage("ko");
        device.executeShellCommand("wm density 320");
        device.executeShellCommand("wm size 720x1280");
        device.executeShellCommand("settings put secure immersive_mode_confirmations confirmed");
    }
    private final UiDevice device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
    private final Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
    private Object field(Object target,String name)throws Exception{Field f=target.getClass().getDeclaredField(name);f.setAccessible(true);return f.get(target);}
    private String js(ActivityScenario<MainActivity> scenario,String code)throws Exception{
        CountDownLatch latch=new CountDownLatch(1);AtomicReference<String> value=new AtomicReference<>();
        scenario.onActivity(activity->{try{((WebView)field(activity,"web")).evaluateJavascript(code,result->{value.set(result);latch.countDown();});}catch(Exception e){throw new RuntimeException(e);}});
        assertTrue("JavaScript response timed out during emulator inference",latch.await(90,TimeUnit.SECONDS));return value.get();
    }
    private void waitJs(ActivityScenario<MainActivity> scenario,String code,int seconds)throws Exception{
        long deadline=System.currentTimeMillis()+seconds*1000L;
        while(System.currentTimeMillis()<deadline){if("true".equals(js(scenario,code)))return;Thread.sleep(400);}
        fail("WebView condition failed: "+code+"; "+js(scenario,"document.body.innerText.slice(-1200)"));
    }
    private void capture(ActivityScenario<MainActivity> scenario,String name)throws Exception{
        if(name.contains("editor")||name.contains("onboarding")||name.contains("welcome")){
            js(scenario,"window.qaPaintReady=false;requestAnimationFrame(()=>requestAnimationFrame(()=>window.qaPaintReady=true))");
            waitJs(scenario,"window.qaPaintReady===true",20);
        }
        File folder=new File(context.getExternalFilesDir(null),"qa");folder.mkdirs();
        if(name.equals("android-editor"))assertTrue(device.takeScreenshot(new File(folder,"android-capture-protected.png")));
        // Test code only: production keeps FLAG_SECURE throughout normal usage.
        scenario.onActivity(a->{assertTrue((a.getWindow().getAttributes().flags&WindowManager.LayoutParams.FLAG_SECURE)!=0);a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);});
        Thread.sleep(1800);device.waitForIdle(3000);assertTrue(device.takeScreenshot(new File(folder,name+".png")));
        scenario.onActivity(a->a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE));
    }
    private int imageCount(){try(Cursor c=context.getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,new String[]{"_id"},"relative_path=?",new String[]{"Pictures/Hwasaek/"},null)){return c==null?0:c.getCount();}}
    // The WebView behind a native popup also has buttons named "닫기", so look only inside the popup.
    private android.view.View popupView(MainActivity activity,String label)throws Exception{
        java.util.ArrayList<android.view.View> matches=new java.util.ArrayList<>();
        ((android.view.View)field(activity,"popup")).findViewsWithText(matches,label,android.view.View.FIND_VIEWS_WITH_TEXT);
        for(android.view.View v:matches)if(v instanceof android.widget.TextView&&label.equals(((android.widget.TextView)v).getText().toString()))return v;
        throw new AssertionError("Native popup has no "+label);
    }
    private int popupCenterY(ActivityScenario<MainActivity> scenario,String label){
        AtomicReference<Integer> y=new AtomicReference<>();
        scenario.onActivity(a->{try{android.view.View v=popupView(a,label);int[] p=new int[2];v.getLocationOnScreen(p);y.set(p[1]+v.getHeight()/2);}catch(Exception e){throw new RuntimeException(e);}});
        return y.get();
    }
    private void clickPopup(ActivityScenario<MainActivity> scenario,String label){
        scenario.onActivity(a->{try{popupView(a,label).performClick();}catch(Exception e){throw new RuntimeException(e);}});
    }
    private void beginIntro()throws Exception{UiObject2 begin=device.wait(Until.findObject(By.text("확인하고 시작  →")),20000);assertNotNull(begin);begin.click();}

    @Test public void introEveryLaunchAndTourOnlyOnce()throws Exception{
        Intent intent=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
            waitJs(scenario,"Boolean(window.HwasaekTour)",45);
            js(scenario,"localStorage.removeItem('hwasaek.onboarding.v1');localStorage.removeItem('colormatch.onboarding.v1')");
            // Reload so the tour reads a genuinely first-use storage state.
            scenario.onActivity(a->{try{((WebView)field(a,"web")).reload();}catch(Exception e){throw new RuntimeException(e);}});
            Thread.sleep(1500);waitJs(scenario,"Boolean(window.HwasaekTour)",30);
            for(String size:new String[]{"720x1280","880x1912","1536x2048"}){
                device.executeShellCommand("wm size "+size);Thread.sleep(1200);
                assertNotNull(device.findObject(By.text("확인하고 시작  →")));
                assertEquals("Tour waits behind the intro","false",js(scenario,"document.getElementById('onboarding-dialog').open"));
                capture(scenario,"android-intro-"+size);
            }
            device.executeShellCommand("wm size 720x1280");Thread.sleep(1000);beginIntro();
            waitJs(scenario,"document.getElementById('onboarding-dialog').open",15);
            capture(scenario,"android-intro-first-tour");
            js(scenario,"document.getElementById('onboarding-next').click()");
            assertEquals("\"색 고르고 담기\"",js(scenario,"document.getElementById('onboarding-title').textContent"));
            js(scenario,"document.getElementById('onboarding-next').click()");
            assertEquals("\"저장과 보관\"",js(scenario,"document.getElementById('onboarding-title').textContent"));
            js(scenario,"document.getElementById('onboarding-next').click()");
            assertEquals("false",js(scenario,"document.getElementById('onboarding-dialog').open"));
        }
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
            waitJs(scenario,"Boolean(window.HwasaekTour)",45);
            scenario.onActivity(a->{try{assertNull(field(a,"popup"));assertEquals(android.view.View.VISIBLE,((android.view.View)field(a,"intro")).getVisibility());}catch(Exception e){throw new RuntimeException(e);}});
            capture(scenario,"android-intro-returning");beginIntro();
            waitJs(scenario,"Boolean(window.HwasaekApp)",15);Thread.sleep(700);
            assertEquals("Returning user skips the tour","false",js(scenario,"document.getElementById('onboarding-dialog').open"));
            scenario.recreate();waitJs(scenario,"Boolean(window.HwasaekApp)",30);
            scenario.onActivity(a->{try{assertEquals("Configuration recreation must preserve accepted intro",android.view.View.GONE,((android.view.View)field(a,"intro")).getVisibility());}catch(Exception e){throw new RuntimeException(e);}});
        }
    }

    @Test public void realModelOnboardingCancelAndCompletedRewardSave()throws Exception{
        context.getSharedPreferences("MainActivity",Context.MODE_PRIVATE).edit().putBoolean("privacyNoticeSeen",false).commit();
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            UiObject2 begin=device.wait(Until.findObject(By.text("확인하고 시작  →")),20000);assertNotNull(begin);
            waitJs(scenario,"HwasaekPhotoEngine.workerActive||Boolean(livePhoto)",20);
            assertEquals("true",js(scenario,"document.getElementById('portrait').naturalWidth>0"));
            capture(scenario,"android-welcome");
            device.executeShellCommand("wm size 880x1912");Thread.sleep(1200);capture(scenario,"android-welcome-440");
            device.executeShellCommand("wm size 720x1280");Thread.sleep(1200);
            js(scenario,"window.HwasaekTour.open()");beginIntro();
            System.out.println("Analysis active during first guide: "+js(scenario,"HwasaekPhotoEngine.workerActive"));
            long tapStarted=System.currentTimeMillis();
            js(scenario,"document.getElementById('onboarding-next').click()");
            long tourResponse=System.currentTimeMillis()-tapStarted;System.out.println("First tour next response: "+tourResponse+"ms");
            assertTrue("First onboarding must respond independently of model analysis",tourResponse<2000);
            assertEquals("\"색 고르고 담기\"",js(scenario,"document.getElementById('onboarding-title').textContent"));
            waitJs(scenario,"typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment.status==='ready'",180);
            assertEquals("Analysis must complete while the guide is still open","true",js(scenario,"document.getElementById('onboarding-dialog').open"));
            js(scenario,"document.getElementById('onboarding-next').click();document.getElementById('onboarding-next').click()");
            assertEquals("true",js(scenario,"window.HwasaekApp.isAndroid"));
            assertEquals("\"화색 | 내 사진으로 메이크업 미리보기\"",js(scenario,"document.title"));
            js(scenario,"window.HwasaekTour.open();document.getElementById('onboarding-next').click();document.getElementById('onboarding-next').click()");
            assertEquals("\"시작하기\"",js(scenario,"document.getElementById('onboarding-next').textContent"));
            assertEquals("false",js(scenario,"document.getElementById('onboarding-content').textContent.includes('삼성 인터넷')"));
            capture(scenario,"android-onboarding");
            js(scenario,"document.getElementById('onboarding-next').click();document.getElementById('tab-lip').click();document.querySelectorAll('.swatch')[2].click()");
            capture(scenario,"android-editor");
            String editing=js(scenario,"JSON.stringify(state)");
            device.executeShellCommand("wm size 880x1912");Thread.sleep(1500);capture(scenario,"android-editor-440");
            device.executeShellCommand("wm size 1536x2048");Thread.sleep(1500);capture(scenario,"android-editor-tablet");
            device.executeShellCommand("wm size 720x1280");Thread.sleep(1500);
            waitJs(scenario,"typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment.status==='ready'",180);
            assertEquals("Resizing must preserve the selected makeup",editing,js(scenario,"JSON.stringify(state)"));
            int before=imageCount();
            for(int attempt=0;attempt<3;attempt++){
                java.util.concurrent.atomic.AtomicLong laidOutAt=new java.util.concurrent.atomic.AtomicLong();
                AtomicReference<android.view.ViewTreeObserver.OnGlobalLayoutListener> observer=new AtomicReference<>();
                scenario.onActivity(a->{try{
                    android.view.View host=(android.view.View)field(a,"root");
                    observer.set(()->{try{android.view.View layer=(android.view.View)field(a,"popup");if(layer!=null&&layer.getWidth()>0)laidOutAt.compareAndSet(0,System.currentTimeMillis());}catch(Exception e){throw new RuntimeException(e);}});
                    host.getViewTreeObserver().addOnGlobalLayoutListener(observer.get());
                }catch(Exception e){throw new RuntimeException(e);}});
                long started=System.currentTimeMillis();js(scenario,"document.getElementById('save-button').click()");
                assertNotNull(device.wait(Until.findObject(By.text("사진을 저장할까요?")),2000));
                long elapsed=laidOutAt.get()-started;System.out.println("Save popup layout attempt "+attempt+": "+elapsed+"ms (automation wait "+(System.currentTimeMillis()-started)+"ms)");
                scenario.onActivity(a->{try{((android.view.View)field(a,"root")).getViewTreeObserver().removeOnGlobalLayoutListener(observer.get());}catch(Exception e){throw new RuntimeException(e);}});
                assertTrue("Popup must have reached layout",laidOutAt.get()>0);
                assertTrue("Repeated cancel must not encode PNG before confirmation",elapsed<2000);
                scenario.onActivity(a->{try{assertNull(field(a,"saveRequest"));}catch(Exception e){throw new RuntimeException(e);}});
                if(attempt==2)capture(scenario,"android-save-confirmation");
                device.findObject(By.text("취소")).click();waitJs(scenario,"!savingImage",10);assertEquals(before,imageCount());
            }
            device.pressBack();assertNotNull(device.wait(Until.findObject(By.text("편집을 마칠까요?")),3000));
            capture(scenario,"android-exit");device.findObject(By.text("계속 편집하기")).click();

            // Exercise the actual Google test ad separately from injected failure callbacks.
            if("true".equals(InstrumentationRegistry.getArguments().getString("liveAd"))){
                long preloadDeadline=System.currentTimeMillis()+60000;
                java.util.concurrent.atomic.AtomicBoolean cached=new java.util.concurrent.atomic.AtomicBoolean();
                while(!cached.get()&&System.currentTimeMillis()<preloadDeadline){scenario.onActivity(a->{try{cached.set(field(a,"cachedAd")!=null);}catch(Exception e){throw new RuntimeException(e);}});Thread.sleep(300);}
                assertTrue("An actual test ad must be cached before requesting export",cached.get());
                System.out.println("Actual Google test ad was cached before save confirmation");
                AtomicReference<Object> firstAd=new AtomicReference<>();
                scenario.onActivity(a->{try{firstAd.set(field(a,"cachedAd"));}catch(Exception e){throw new RuntimeException(e);}});
                js(scenario,"Promise.all(Array.from({length:4},()=>HwasaekApp.request('prepareAds')))");
                scenario.onActivity(a->{try{assertSame("Repeated preparation must reuse the cached ad",firstAd.get(),field(a,"cachedAd"));}catch(Exception e){throw new RuntimeException(e);}});
                int beforeAd=imageCount();
                AtomicReference<MainActivity> adHost=new AtomicReference<>();scenario.onActivity(adHost::set);
                js(scenario,"document.getElementById('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();Thread.sleep(35000);
                AtomicReference<Object> prepared=new AtomicReference<>();
                InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{try{
                    Object request=field(adHost.get(),"saveRequest");assertNotNull("Save remains pending during the ad",request);
                    assertNotNull("PNG must be ready while the ad covers the paused WebView",field(request,"image"));
                    assertTrue((Long)field(request,"preparedAt")>0);assertFalse((Boolean)field(request,"adResolved"));prepared.set(request);
                }catch(Exception error){throw new RuntimeException(error);}});
                assertEquals("Preparing PNG must never publish before ad completion",beforeAd,imageCount());
                File folder=new File(context.getExternalFilesDir(null),"qa");folder.mkdirs();device.dumpWindowHierarchy(new File(folder,"android-test-ad.xml"));
                UiObject2 close=device.findObject(By.desc(java.util.regex.Pattern.compile("(?i).*(close|닫기).*")));
                if(close==null)close=device.findObject(By.text(java.util.regex.Pattern.compile("(?i)close|닫기")));
                assertNotNull("Google test ad did not expose a close button after viewing; inspect android-test-ad.xml",close);close.click();
                waitJs(scenario,"!savingImage",30);assertEquals("Completed SDK test ad must save one image",beforeAd+1,imageCount());
                long preparedAt=(Long)field(prepared.get(),"preparedAt"),closedAt=(Long)field(prepared.get(),"adClosedAt"),writtenAt=(Long)field(prepared.get(),"writeCompletedAt");
                assertTrue("PNG completed before dismissal",preparedAt<closedAt);assertTrue(writtenAt>=closedAt);
                System.out.println("PNG ready "+(closedAt-preparedAt)+"ms before ad close; dismissal to gallery write: "+(writtenAt-closedAt)+"ms");
                cached.set(false);preloadDeadline=System.currentTimeMillis()+60000;
                while(!cached.get()&&System.currentTimeMillis()<preloadDeadline){scenario.onActivity(a->{try{cached.set(field(a,"cachedAd")!=null);}catch(Exception e){throw new RuntimeException(e);}});Thread.sleep(300);}
                assertTrue("The next ad must preload automatically after saving",cached.get());
                System.out.println("Next actual Google test ad automatically cached after first save");
            }
        }
        try(ActivityScenario<MainActivity> restarted=ActivityScenario.launch(MainActivity.class)){
            waitJs(restarted,"window.HwasaekApp&&document.readyState==='complete'",20);
            beginIntro();
            restarted.onActivity(a->{try{assertNull(field(a,"popup"));assertEquals(android.view.View.GONE,((android.view.View)field(a,"intro")).getVisibility());}catch(Exception e){throw new RuntimeException(e);}});
        }
    }
    @Test public void unavailableAdSavesButViewerCancellationRequiresRetry()throws Exception{
        context.getSharedPreferences("MainActivity",Context.MODE_PRIVATE).edit().putBoolean("privacyNoticeSeen",true).commit();
        Intent intent=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
            beginIntro();
            waitJs(scenario,"Boolean(window.HwasaekApp&&window.HwasaekTour)",20);
            js(scenario,"HwasaekApp.whenStarted.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{document.getElementById('onboarding-dialog').close();resolve()}))))");
            waitJs(scenario,"typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment.status==='ready'",180);
            js(scenario,"document.getElementById('onboarding-dialog').close();document.getElementById('tab-lip').click();document.querySelectorAll('.swatch')[2].click()");
            String editing=js(scenario,"JSON.stringify(state)");int before=imageCount();
            for(String adCase:new String[]{"no-fill","load-error","show-error","timeout","earned-close"}){
                scenario.onActivity(a->{a.getIntent().removeExtra("qa_no_ad");a.getIntent().putExtra("qa_no_ad",adCase.equals("no-fill"));a.getIntent().putExtra("qa_ad_case",adCase);});
                js(scenario,"document.getElementById('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
                waitJs(scenario,"!savingImage",30);assertEquals(adCase+" must save exactly once",++before,imageCount());
                assertEquals(editing,js(scenario,"JSON.stringify(state)"));
            }
            capture(scenario,"android-no-ad-saved");
            scenario.onActivity(a->a.getIntent().putExtra("qa_ad_case","early-close"));
            js(scenario,"document.getElementById('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
            assertNotNull(device.wait(Until.findObject(By.text("저장이 취소됐어요")),15000));
            waitJs(scenario,"!savingImage",10);assertEquals(before,imageCount());assertEquals(editing,js(scenario,"JSON.stringify(state)"));
            capture(scenario,"android-ad-cancelled");
            scenario.onActivity(a->a.getIntent().putExtra("qa_ad_case","earned-close"));
            device.findObject(By.text("다시 시청하기")).click();
            device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
            waitJs(scenario,"!savingImage",30);assertEquals(before+1,imageCount());
            // A failed prefetch must also grant a free save through the normal path.
            scenario.onActivity(a->{try{
                a.getIntent().removeExtra("qa_ad_case");a.getIntent().removeExtra("qa_no_ad");
                Method failure=MainActivity.class.getDeclaredMethod("adLoadUnavailable",int.class);failure.setAccessible(true);
                int generation=(Integer)field(a,"adGeneration");failure.invoke(a,generation);
                int after=(Integer)field(a,"adGeneration");failure.invoke(a,generation);
                assertEquals("A late failure must not change the new load generation",after,field(a,"adGeneration"));
            }catch(Exception e){throw new RuntimeException(e);}});
            js(scenario,"document.getElementById('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
            waitJs(scenario,"!savingImage",30);assertEquals("Prefetch unavailable grants one free save",before+2,imageCount());
        }
    }
    @Test public void informationPopupAndSaveSpacing()throws Exception{
        context.getSharedPreferences("MainActivity",Context.MODE_PRIVATE).edit().putBoolean("privacyNoticeSeen",true).commit();
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            beginIntro();
            waitJs(scenario,"Boolean(window.HwasaekApp&&window.HwasaekTour)",20);
            js(scenario,"HwasaekApp.whenStarted.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{document.getElementById('onboarding-dialog').close();resolve()}))))");
            for(String size:new String[]{"720x1280","880x1912"}){
                device.executeShellCommand("wm size "+size);Thread.sleep(1200);
                // v2: saving opens from the header; the old footer under the palette is gone.
                assertEquals("Header save button is on screen and tappable","true",js(scenario,"(()=>{const b=document.getElementById('save-open').getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight&&b.height>=44&&!document.querySelector('.editor-footer button')})()"));
                js(scenario,"document.getElementById('show-onboarding').click()");
                assertNotNull(device.wait(Until.findObject(By.text("화색에 오신 걸 환영해요")),5000));
                assertNotNull(device.findObject(By.text("사용 방법")));
                assertNotNull(device.findObject(By.text("닫기")));
                UiObject2 metadata=device.findObject(By.textContains("appleap385@gmail.com · 버전 "+BuildConfig.VERSION_NAME));assertNotNull(metadata);assertFalse(metadata.isClickable());
                assertEquals("Guide and close buttons share one row",popupCenterY(scenario,"사용 방법"),popupCenterY(scenario,"닫기"));
                assertNotNull("Situational guides on the official site",device.findObject(By.text("상황별 메이크업 가이드")));
                assertNotNull(device.findObject(By.text("웨딩 메이크업")));assertNotNull(device.findObject(By.text("모든 가이드 보기")));
                assertNull(device.findObject(By.text("광고 개인정보 설정")));
                assertNull(device.findObject(By.text("종료")));
                scenario.onActivity(a->{try{assertTrue(field(a,"popup") instanceof AppPopup);}catch(Exception e){throw new RuntimeException(e);}});
                capture(scenario,"android-info-"+(size.startsWith("720")?"360":"440"));
                if(size.startsWith("720")){
                    clickPopup(scenario,"사용 방법");
                    waitJs(scenario,"document.getElementById('onboarding-dialog').open",10);
                    js(scenario,"document.getElementById('onboarding-close').click()");
                }else clickPopup(scenario,"닫기");
            }
            device.executeShellCommand("wm size 720x1280");
            capture(scenario,"android-editor-footer");
            scenario.onActivity(a->{try{assertNull(field(a,"popup"));}catch(Exception e){throw new RuntimeException(e);}});
        }
    }
    @Test public void hairTechniquesPaintAndMakeSalonCard()throws Exception{
        context.getSharedPreferences("MainActivity",Context.MODE_PRIVATE).edit().putBoolean("privacyNoticeSeen",true).commit();
        Intent intent=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
            beginIntro();waitJs(scenario,"Boolean(window.HwasaekApp&&window.HwasaekTour)",45);
            js(scenario,"HwasaekApp.whenStarted.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{document.getElementById('onboarding-dialog').close();resolve()}))))");
            waitJs(scenario,"Boolean(livePhoto)&&photoAssessment?.status==='ready'",180);
            assertEquals("The bundled sample has long hair","true",js(scenario,"livePhoto.hairLong"));
            // Average change near the crown and near the ends, read back from the WebView's own canvas.
            js(scenario,"window.qaHair=()=>{const c=document.getElementById('rendered-photo'),W=c.width,e=livePhoto.hairExtent,d=c.getContext('2d').getImageData(0,0,W,c.height).data,b=livePhoto.base.getContext('2d').getImageData(0,0,W,c.height).data,m=livePhoto.masks.hair.getContext('2d').getImageData(0,0,W,c.height).data;const at=(a,z)=>{let s=0,n=0;for(let y=Math.round(a);y<z;y+=3)for(let x=0;x<W;x+=3){const i=(y*W+x)*4;if(m[i+3]>200){s+=Math.abs(d[i]-b[i]);n++;}}return n?s/n:0;};const h=e.bottom-e.top;return {top:at(e.top,e.top+h*.2),ends:at(e.bottom-h*.15,e.bottom)};};0");
            js(scenario,"selectTab('hair');chooseColor(hairs.find(c=>c.name==='애쉬 베이지'));[...document.querySelectorAll('#quick-chips button')].find(b=>b.textContent==='그라데이션').click()");
            waitJs(scenario,"state.hair.style==='ombre'&&state.hair.color===null&&qaHair().top<2&&qaHair().ends>10",15);
            capture(scenario,"android-hair-gradient");
            js(scenario,"selectHairStyle('root')");waitJs(scenario,"qaHair().top>10&&qaHair().ends<2",15);
            js(scenario,"selectHairStyle('ombre');document.getElementById('save-open').click()");
            assertEquals("A gradient over natural hair makes a card","false",js(scenario,"document.getElementById('sheet-salon').disabled"));
            js(scenario,"document.getElementById('sheet-salon').click()");
            waitJs(scenario,"document.getElementById('card-dialog').open&&document.getElementById('card-preview').naturalWidth===1080",60);
            capture(scenario,"android-salon-card");
        }
    }
    @Test public void galleryPickerReadsRotatedCameraPhoto()throws Exception{
        Assume.assumeTrue("Optional local camera-photo fixture",java.util.Arrays.asList(InstrumentationRegistry.getInstrumentation().getContext().getAssets().list("")).contains("import-original.jpg"));
        android.net.Uri selected=null;
        try{
            android.content.ContentValues values=new android.content.ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME,"Hwasaek QA original.jpg");values.put(MediaStore.Images.Media.MIME_TYPE,"image/jpeg");
            values.put(MediaStore.Images.Media.DATE_TAKEN,System.currentTimeMillis()+60000);
            values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/HwasaekQA/");values.put(MediaStore.Images.Media.IS_PENDING,1);
            selected=context.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);assertNotNull(selected);
            try(java.io.InputStream from=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("import-original.jpg");java.io.OutputStream to=context.getContentResolver().openOutputStream(selected)){from.transferTo(to);}
            values.clear();values.put(MediaStore.Images.Media.IS_PENDING,0);context.getContentResolver().update(selected,values,null,null);
            Intent intent=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
                beginIntro();waitJs(scenario,"Boolean(window.HwasaekTour)",45);
                js(scenario,"HwasaekApp.whenStarted.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{document.getElementById('onboarding-dialog').close();resolve()}))))");
                waitJs(scenario,"Boolean(livePhoto)",180);
                AtomicReference<MainActivity> host=new AtomicReference<>();scenario.onActivity(host::set);
                UiObject2 upload=device.wait(Until.findObject(By.text("사진 바꾸기")),5000);
                if(upload==null)upload=device.findObject(By.desc("사진 바꾸기"));
                assertNotNull("Photo picker requires a real user gesture",upload);upload.click();
                assertNotNull("Real system Photo Picker opens",device.wait(Until.findObject(By.desc("Albums")),10000));
                File folder=new File(context.getExternalFilesDir(null),"qa");folder.mkdirs();device.dumpWindowHierarchy(new File(folder,"photo-picker.xml"));
                // The system picker's albums vary by module version. Inject only its
                // selected URI; decoding, FileProvider, WebView and inference stay real.
                final android.net.Uri original=selected;
                InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{try{
                    Method callback=MainActivity.class.getDeclaredMethod("acceptPickedPhoto",android.net.Uri.class);callback.setAccessible(true);callback.invoke(host.get(),original);
                }catch(Exception error){throw new RuntimeException(error);}});
                device.pressBack();
                waitJs(scenario,"!sampleMode&&Boolean(livePhoto)&&photoAssessment?.status==='ready'",180);
                capture(scenario,"android-gallery-imported");
                assertEquals("Orientation and 1600px decoder bound","[1200,1600]",js(scenario,"[$('portrait').naturalWidth,$('portrait').naturalHeight]"));
                js(scenario,"state.hair.color=hairs[3];state.lip.color=lips[3];render();setEditorView('photo');for(let i=0;i<6;i++)$('photo-zoom-in').click();setComparison(true)");
                assertEquals("Divider spans the visible viewport at 250%","true",js(scenario,"(()=>{const v=document.querySelector('.portrait-viewport').getBoundingClientRect(),l=$('split-line').getBoundingClientRect();return l.top<=v.top+1&&l.bottom>=v.bottom-1})()"));
                capture(scenario,"android-gallery-250");
                js(scenario,"setEditorView('normal')");
                int before=imageCount();js(scenario,"$('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
                waitJs(scenario,"!savingImage",30);assertEquals(before+1,imageCount());
                System.out.println("Real system Photo Picker opened; original EXIF-6 JPEG URI result injected; real decoding 1200x1600, FileProvider, WebView, inference, 250% comparison and export passed");
            }
        }finally{if(selected!=null)context.getContentResolver().delete(selected,null,null);}
    }
    @Test public void lookLinkOpensInApp()throws Exception{
        String code;
        Intent plain=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(plain)){
            beginIntro();waitJs(scenario,"Boolean(window.HwasaekTour)",45);
            js(scenario,"HwasaekApp.whenStarted.then(()=>document.getElementById('onboarding-dialog').close())");
            waitJs(scenario,"Boolean(livePhoto)&&photoAssessment?.status==='ready'",180);
            js(scenario,"state.lip.color=lips[4];state.hair.color=hairs[5];render();document.getElementById('save-open').click()");
            assertEquals("Android offers look links","false",js(scenario,"document.getElementById('sheet-link').hidden"));
            assertEquals("App links point at the public web app","true",js(scenario,"HwasaekShare.lookLink(state).startsWith('https://hwasaek.vercel.app/?look=1.')"));
            code=js(scenario,"HwasaekShare.encodeLook(state)").replace("\"","");
        }
        assertTrue(code.matches("[A-Za-z0-9._-]+"));
        assertNull("Other hosts never open a look",MainActivity.lookFrom(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse("https://example.com/?look="+code))));
        Intent link=new Intent(Intent.ACTION_VIEW,android.net.Uri.parse("https://hwasaek.vercel.app/?look="+code)).setClass(context,MainActivity.class).putExtra("qa_no_ad",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(link)){
            beginIntro();
            waitJs(scenario,"Boolean(livePhoto)&&photoAssessment?.status==='ready'",180);
            waitJs(scenario,"HwasaekShare.encodeLook(state)==='"+code+"'",20);
            capture(scenario,"android-look-link-received");
        }
    }
    @Test public void pendingAdStopsWaitingBeforeImageEncoding()throws Exception{
        Intent intent=new Intent(context,MainActivity.class).putExtra("qa_ad_case","waiting").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
            beginIntro();waitJs(scenario,"Boolean(window.HwasaekTour)",45);js(scenario,"HwasaekApp.whenStarted.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{document.getElementById('onboarding-dialog').close();resolve()}))))");
            waitJs(scenario,"Boolean(livePhoto)",180);
            js(scenario,"window.qaEncodingStarted=0;window.qaOriginalBlob=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(...args){window.qaEncodingStarted=performance.now();return window.qaOriginalBlob.apply(this,args)}");
            int before=imageCount();js(scenario,"$('save-button').click()");
            assertNotNull(device.wait(Until.findObject(By.text("광고 보고 저장")),3000));
            long started=android.os.SystemClock.elapsedRealtime();
            scenario.onActivity(a->{try{android.view.View popup=(android.view.View)field(a,"popup");java.util.ArrayList<android.view.View> matches=new java.util.ArrayList<>();popup.findViewsWithText(matches,"광고 보고 저장",android.view.View.FIND_VIEWS_WITH_TEXT);matches.get(0).performClick();}catch(Exception e){throw new RuntimeException(e);}});
            assertEquals("Android export must not encode PNG in WebView","0",js(scenario,"window.qaEncodingStarted"));
            waitJs(scenario,"!savingImage",20);
            long elapsed=android.os.SystemClock.elapsedRealtime()-started;
            assertTrue("Pending ad must not impose a 45-second save wait: "+elapsed,elapsed<8000);
            assertEquals("Exactly one free export",before+1,imageCount());
            System.out.println("Pending-ad timeout plus gallery write: "+elapsed+"ms; PNG preparation ran on Android");
        }
    }
    @Test public void rgbaEncodingPreservesColorChannels()throws Exception{
        byte[] rgba={(byte)255,0,0,(byte)255,0,(byte)255,0,(byte)255,0,0,(byte)255,(byte)255,0,0,0,0};
        byte[] png=PixelExport.encode(rgba,0,2,2);
        android.graphics.Bitmap bitmap=android.graphics.BitmapFactory.decodeByteArray(png,0,png.length);
        assertEquals(android.graphics.Color.RED,bitmap.getPixel(0,0));assertEquals(android.graphics.Color.GREEN,bitmap.getPixel(1,0));
        assertEquals(android.graphics.Color.BLUE,bitmap.getPixel(0,1));assertEquals(android.graphics.Color.TRANSPARENT,bitmap.getPixel(1,1));bitmap.recycle();
    }
    @Test public void savingLabelCancellationLatePreparationAndTextBridge()throws Exception{
        Intent intent=new Intent(context,MainActivity.class).putExtra("qa_no_ad",true).putExtra("qa_prepare_delay_ms",5000L).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
            beginIntro();waitJs(scenario,"Boolean(window.HwasaekTour)",45);
            js(scenario,"HwasaekApp.whenStarted.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{document.getElementById('onboarding-dialog').close();resolve()}))))");
            waitJs(scenario,"Boolean(livePhoto)",180);int before=imageCount();
            js(scenario,"$('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
            waitJs(scenario,"$('save-button-label').textContent==='저장 중…'&&$('save-button').disabled&&$('save-button').getAttribute('aria-busy')==='true'",10);
            assertEquals(before,imageCount());capture(scenario,"android-saving");waitJs(scenario,"!savingImage",20);assertEquals(++before,imageCount());
            assertEquals("\"사진 저장\"",js(scenario,"$('save-button-label').textContent"));
            scenario.onActivity(a->{a.getIntent().putExtra("qa_no_ad",false).putExtra("qa_ad_case","early-close").putExtra("qa_prepare_delay_ms",3000L);});
            js(scenario,"$('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
            assertNotNull(device.wait(Until.findObject(By.text("저장이 취소됐어요")),10000));Thread.sleep(3500);assertEquals("Late preparation cannot publish after cancellation",before,imageCount());
            device.findObject(By.text("계속 편집하기")).click();
            scenario.onActivity(a->{a.getIntent().removeExtra("qa_ad_case");a.getIntent().putExtra("qa_no_ad",true).putExtra("qa_text_export",true).putExtra("qa_prepare_delay_ms",0L);});
            js(scenario,"$('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
            waitJs(scenario,"!savingImage",30);assertEquals("Older-WebView text transport also saves once",++before,imageCount());
            scenario.onActivity(a->a.getIntent().putExtra("qa_prepare_error",true));
            js(scenario,"$('save-button').click()");device.wait(Until.findObject(By.text("광고 보고 저장")),3000).click();
            assertNotNull(device.wait(Until.findObject(By.text("사진을 저장하지 못했어요")),10000));waitJs(scenario,"!savingImage",10);assertEquals(before,imageCount());
        }
    }
    @Test public void oldVersionCannotOpenEditor()throws Exception{
        Intent intent=new Intent(context,MainActivity.class).putExtra("qa_update",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
            assertNotNull(device.wait(Until.findObject(By.text("업데이트가 필요합니다")),12000));
            assertNotNull(device.findObject(By.text("스토어에서 업데이트")));
            assertEquals("false",js(scenario,"typeof livePhoto!=='undefined'"));capture(scenario,"android-forced-update");
        }
    }
    @Test public void failedVersionCheckCannotOpenEditor()throws Exception{
        Intent intent=new Intent(context,MainActivity.class).putExtra("qa_offline",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(intent)){
            assertNotNull(device.wait(Until.findObject(By.text("버전을 확인하지 못했어요")),12000));
            assertEquals("false",js(scenario,"typeof livePhoto!=='undefined'"));capture(scenario,"android-version-unavailable");
        }
    }
}
