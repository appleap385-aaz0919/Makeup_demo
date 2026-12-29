package app.hwasaek.android;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ReplacementSpan;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.*;
import android.widget.*;

/** In-app layer: shares the editor's safe area, without dimming the system bars. */
final class AppPopup extends FrameLayout {
    private final LinearLayout content;
    private final FrameLayout host;
    private final Runnable onClose;
    AppPopup(FrameLayout host,String title,String message,Runnable onClose){
        super(host.getContext());this.host=host;this.onClose=onClose;
        setBackgroundColor(0x6617101d);setClickable(true);setFocusable(true);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
        setAccessibilityPaneTitle(NativeStrings.t(title));
        ScrollView scroll=new ScrollView(getContext()){
            @Override protected void onMeasure(int width,int height){
                int limit=Math.max(dp(160),host.getHeight()-dp(40));
                super.onMeasure(width,MeasureSpec.makeMeasureSpec(limit,MeasureSpec.AT_MOST));
            }
        };
        scroll.setFillViewport(false);scroll.setClipToOutline(true);scroll.setBackground(shape(0xffffffff,22));scroll.setElevation(dp(16));
        content=new LinearLayout(getContext());content.setOrientation(LinearLayout.VERTICAL);content.setPadding(dp(24),dp(28),dp(24),dp(16));
        scroll.addView(content,new ScrollView.LayoutParams(-1,-2));
        FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(Math.min(dp(360),Math.max(dp(220),host.getWidth()-dp(44))),-2,Gravity.CENTER);
        params.setMargins(dp(22),dp(20),dp(22),dp(20));addView(scroll,params);
        TextView heading=text(title,24,0xff302039);heading.setTypeface(null,Typeface.BOLD);add(heading,0);
        if(message!=null)add(text(message,17,0xff493951),14);
        host.addView(this,new FrameLayout.LayoutParams(-1,-1));
        heading.post(()->heading.sendAccessibilityEvent(android.view.accessibility.AccessibilityEvent.TYPE_VIEW_FOCUSED));
    }
    private int dp(int n){return Math.round(getResources().getDisplayMetrics().density*n);}
    private GradientDrawable shape(int color,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));return d;}
    private TextView text(String value,int size,int color){
        value=NativeStrings.t(value);TextView t=new TextView(getContext());SpannableString copy=new SpannableString(value);
        // Android's default CJK line breaker can split a Korean word in the middle.
        java.util.regex.Matcher words=java.util.regex.Pattern.compile("\\S+").matcher(value);
        while(NativeStrings.language().equals("ko")&&words.find())copy.setSpan(new ReplacementSpan(){
            @Override public int getSize(Paint paint,CharSequence text,int start,int end,Paint.FontMetricsInt metrics){if(metrics!=null)paint.getFontMetricsInt(metrics);return (int)Math.ceil(paint.measureText(text,start,end));}
            @Override public void draw(Canvas canvas,CharSequence text,int start,int end,float x,int top,int y,int bottom,Paint paint){canvas.drawText(text,start,end,x,y,paint);}
        },words.start(),words.end(),Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        t.setText(copy);t.setTextSize(size);t.setTextColor(color);t.setLineSpacing(dp(4),1);return t;
    }
    private void add(View view,int top){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(top);content.addView(view,p);}
    void detail(String value){add(text(value,13,0xff75647c),16);}
    void action(String label,Runnable click){
        Button b=new Button(getContext());b.setText(NativeStrings.t(label));b.setTextSize(16);b.setTypeface(null,Typeface.BOLD);b.setAllCaps(false);b.setTextColor(0xffffffff);b.setMinHeight(dp(52));b.setMinimumHeight(dp(52));b.setPadding(dp(12),dp(8),dp(12),dp(8));
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33ffffff),shape(0xff5b21b6,13),null));b.setElevation(0);
        b.setOnClickListener(v->{close();click.run();});add(b,24);
    }
    void secondary(String label,Runnable click){TextView link=link(label,click);add(link,5);}
    void choice(String label,boolean selected,Runnable click){
        RadioButton button=new RadioButton(getContext());button.setText(label);button.setTextSize(16);button.setTextColor(0xff493951);
        button.setButtonTintList(ColorStateList.valueOf(0xff5b21b6));button.setChecked(selected);button.setMinHeight(dp(48));
        button.setOnClickListener(v->click.run());add(button,4);
    }
    void actions(String primary,Runnable primaryClick,String secondary,Runnable secondaryClick){
        LinearLayout row=new LinearLayout(getContext());row.setGravity(Gravity.CENTER_VERTICAL);
        for(int i=0;i<2;i++){
            boolean filled=i==0;Button b=new Button(getContext());b.setText(NativeStrings.t(filled?primary:secondary));b.setTextSize(15);b.setAllCaps(false);b.setTypeface(null,Typeface.BOLD);b.setTextColor(filled?0xffffffff:0xff5b21b6);
            b.setMinHeight(dp(52));b.setMinimumHeight(dp(52));b.setPadding(dp(12),dp(8),dp(12),dp(8));b.setElevation(0);
            GradientDrawable background=shape(filled?0xff5b21b6:0x00000000,13);if(!filled)background.setStroke(dp(1),0xffbda6d8);
            b.setBackground(new RippleDrawable(ColorStateList.valueOf(filled?0x33ffffff:0x145b21b6),background,shape(0xffffffff,13)));
            Runnable click=filled?primaryClick:secondaryClick;b.setOnClickListener(v->{close();click.run();});
            LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(0,-2,1);if(i==1)params.leftMargin=dp(10);row.addView(b,params);
        }
        add(row,24);
    }
    void infoLinks(Runnable privacy,Runnable terms,String language,Runnable changeLanguage){
        LinearLayout row=new LinearLayout(getContext());row.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        TextView[] links={link("개인정보 처리방침",privacy),link("이용약관",terms),link(language,changeLanguage)};
        android.graphics.drawable.Drawable chevron=new android.graphics.drawable.Drawable(){
            private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override public void draw(Canvas canvas){paint.setColor(0xff75647c);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dp(1));paint.setStrokeCap(Paint.Cap.ROUND);paint.setStrokeJoin(Paint.Join.ROUND);android.graphics.Path path=new android.graphics.Path();path.moveTo(dp(2),dp(4));path.lineTo(dp(6),dp(8));path.lineTo(dp(10),dp(4));canvas.drawPath(path,paint);}
            @Override public void setAlpha(int alpha){paint.setAlpha(alpha);}
            @Override public void setColorFilter(android.graphics.ColorFilter filter){paint.setColorFilter(filter);}
            @Override public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
        };
        chevron.setBounds(0,0,dp(12),dp(12));links[2].setCompoundDrawablesRelative(null,null,chevron,null);links[2].setCompoundDrawablePadding(dp(4));
        links[2].setSingleLine(true);links[2].setMinHeight(dp(44));
        links[2].setContentDescription(NativeStrings.t("언어")+": "+language);
        for(int i=0;i<links.length;i++){
            if(i>0){View separator=new View(getContext());separator.setBackgroundColor(0xffd7cddd);separator.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);LinearLayout.LayoutParams gap=new LinearLayout.LayoutParams(dp(1),dp(12));gap.setMargins(dp(4),0,dp(4),0);row.addView(separator,gap);}
            links[i].setTextSize(12);links[i].setMinWidth(0);links[i].setPadding(0,0,0,0);links[i].setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
            float weight=links[i].getPaint().measureText(links[i].getText().toString())+dp(i==2?16:0);
            row.addView(links[i],i==2?new LinearLayout.LayoutParams((int)Math.ceil(weight),-2):new LinearLayout.LayoutParams(0,-2,weight));
        }
        add(row,14);
    }
    /** A short titled block of outbound links, two per row. */
    void guides(String title,String[] labels,Runnable[] clicks){
        TextView heading=text(title,13,0xff493951);heading.setTypeface(null,Typeface.BOLD);add(heading,18);
        for(int i=0;i<labels.length;i+=2){
            LinearLayout row=new LinearLayout(getContext());row.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
            for(int j=i;j<Math.min(i+2,labels.length);j++){
                TextView link=link(labels[j],clicks[j]);link.setTextSize(14);link.setTextColor(0xff5b21b6);link.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);link.setPadding(0,0,dp(8),0);
                row.addView(link,new LinearLayout.LayoutParams(0,-2,1));
            }
            add(row,0);
        }
    }
    void metadata(String value){add(text(value,12,0xff75647c),4);}
    private TextView link(String label,Runnable click){TextView t=text(label,13,0xff75647c);t.setGravity(Gravity.CENTER);t.setMinHeight(dp(44));t.setMinWidth(dp(44));t.setPadding(dp(4),0,dp(4),0);t.setBackground(new RippleDrawable(ColorStateList.valueOf(0x145b21b6),null,shape(0xffffffff,8)));t.setOnClickListener(v->click.run());t.setFocusable(true);t.setClickable(true);t.setAccessibilityDelegate(new View.AccessibilityDelegate(){@Override public void onInitializeAccessibilityNodeInfo(View host,android.view.accessibility.AccessibilityNodeInfo info){super.onInitializeAccessibilityNodeInfo(host,info);info.setClassName(Button.class.getName());}});return t;}
    void legal(Runnable privacy,Runnable terms,Runnable exit){
        LinearLayout row=new LinearLayout(getContext());row.setGravity(Gravity.CENTER);
        for(Object[] item:new Object[][]{{"개인정보 처리방침",privacy},{"이용약관",terms},{"종료",exit}}){if(item[1]==null)continue;LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-2,-2);p.setMargins(dp(3),0,dp(3),0);row.addView(link((String)item[0],(Runnable)item[1]),p);}
        add(row,8);
    }
    void close(){if(getParent()!=null){host.removeView(this);onClose.run();}}
}
