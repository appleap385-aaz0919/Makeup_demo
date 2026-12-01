package app.hwasaek.android;

import android.content.Context;
import android.content.res.Configuration;
import java.util.Locale;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/** Uses the same message keys as the editor, backed by Android string resources. */
final class NativeStrings {
    static final String[] CODES={"ko","en","ja","zh-CN","es"};
    static final String[] NAMES={"한국어","English","日本語","简体中文","Español"};
    private static Context app;
    static void initialize(Context context){app=context.getApplicationContext();}
    static String normalize(String value){
        String tag=value.replace('_','-').toLowerCase(Locale.ROOT);
        if(tag.startsWith("ko"))return "ko";if(tag.startsWith("ja"))return "ja";if(tag.startsWith("es"))return "es";
        if(tag.equals("zh")||tag.equals("zh-cn")||tag.equals("zh-sg")||tag.startsWith("zh-hans"))return "zh-CN";
        return "en";
    }
    static String language(){
        String saved=app.getSharedPreferences("hwasaek-language",0).getString("language",null);
        if(saved!=null&&java.util.Arrays.asList(CODES).contains(saved))return saved;
        return normalize(android.content.res.Resources.getSystem().getConfiguration().getLocales().get(0).toLanguageTag());
    }
    static void setLanguage(String language){if(java.util.Arrays.asList(CODES).contains(language))app.getSharedPreferences("hwasaek-language",0).edit().putString("language",language).apply();}
    static String name(){return NAMES[java.util.Arrays.asList(CODES).indexOf(language())];}
    static String t(String source){
        if(source==null||source.isEmpty()||app==null||language().equals("ko"))return source;
        try{
            byte[] digest=MessageDigest.getInstance("SHA-256").digest(source.getBytes(StandardCharsets.UTF_8));StringBuilder key=new StringBuilder("msg_");
            for(int i=0;i<6;i++)key.append(String.format(Locale.ROOT,"%02x",digest[i]&255));
            int id=app.getResources().getIdentifier(key.toString(),"string",app.getPackageName());if(id==0)return source;
            Configuration config=new Configuration(app.getResources().getConfiguration());config.setLocale(Locale.forLanguageTag(language()));
            return app.createConfigurationContext(config).getString(id);
        }catch(Exception error){return source;}
    }
}
