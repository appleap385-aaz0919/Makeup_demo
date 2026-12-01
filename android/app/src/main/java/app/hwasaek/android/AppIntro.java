package app.hwasaek.android;

import android.content.Context;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;

/** Native, accessible launch screen. The generated reference supplies only the portrait. */
final class AppIntro extends ScrollView {
    private final LinearLayout content;
    private final View hero;
    private final TextView start;
    AppIntro(Context context,Runnable begin,Runnable privacy,Runnable terms,Runnable exit){
        super(context);setFillViewport(true);setBackgroundColor(0xfffaf7fb);setClickable(true);
        setAccessibilityPaneTitle(NativeStrings.t("화색 인트로"));
        content=new LinearLayout(context);content.setOrientation(LinearLayout.VERTICAL);content.setGravity(Gravity.CENTER_HORIZONTAL);
        content.setPadding(dp(24),dp(16),dp(24),dp(12));
        content.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xfff2e8fa,0xfffcf9f7,0xfffcf9f7}));
        addView(content,new ScrollView.LayoutParams(-1,-2));
        TextView logo=text("화색",32,0xff4e168e,true);logo.setTypeface(Typeface.create("serif",Typeface.BOLD));add(logo,0);
        Bitmap image;try(java.io.InputStream stream=context.getAssets().open("intro-reference.png")){image=BitmapFactory.decodeStream(stream);}catch(java.io.IOException error){throw new IllegalStateException("Missing intro portrait",error);}
        hero=new View(context){
            private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
            @Override protected void onDraw(Canvas canvas){
                super.onDraw(canvas);
                Rect source=new Rect((int)(image.getWidth()*.185f),(int)(image.getHeight()*.10f),(int)(image.getWidth()*.808f),(int)(image.getHeight()*.479f));
                float scale=Math.min(getWidth()/(float)source.width(),getHeight()/(float)source.height());
                float width=source.width()*scale,height=source.height()*scale;
                RectF oval=new RectF((getWidth()-width)/2,dp(2),(getWidth()+width)/2,height-dp(2));
                Path clip=new Path();clip.addOval(oval,Path.Direction.CW);canvas.save();canvas.clipPath(clip);canvas.drawBitmap(image,source,oval,paint);canvas.restore();
                paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dp(2));paint.setColor(0xffd9bce9);canvas.drawOval(oval,paint);paint.setStyle(Paint.Style.FILL);
                int[] colors={0xff8e3c68,0xffce6b87,0xffe68371,0xffd9bba7,0xffa485b5};
                float radius=width*.044f;
                for(int i=0;i<colors.length;i++){float x=oval.left+width*(.595f+i*.095f),y=height*.90f;paint.setColor(0xffffffff);canvas.drawCircle(x,y,radius+dp(1),paint);paint.setColor(colors[i]);canvas.drawCircle(x,y,radius,paint);}
            }
        };
        hero.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);content.addView(hero,new LinearLayout.LayoutParams(-1,dp(240)));
        add(text("화색에 오신 걸\n환영해요",28,0xff221c29,true),12);
        add(text("내 사진에 메이크업과 헤어 색상을 적용하고\n전후 모습을 비교해 보세요.",15,0xff3d3346,false),12);
        TextView colors=text("브랜드와 관계없는 가상 색상표예요.\n사진의 조명과 원래 색상에 따라 결과가 달라질 수 있어요.",12,0xff716575,false);colors.setGravity(Gravity.START);add(colors,24);
        TextView photo=text("사진과 얼굴 분석은 기기 안에서만 처리하며 서버로 보내지 않아요. 사진 저장 시 보상형 광고를 사용해요.",12,0xff716575,false);photo.setGravity(Gravity.START);add(photo,12);
        View spacer=new View(context);content.addView(spacer,new LinearLayout.LayoutParams(1,0,1));
        start=text("확인하고 시작  →",17,0xffffffff,true);start.setMinHeight(dp(52));start.setPadding(dp(12),dp(12),dp(12),dp(12));
        GradientDrawable shape=new GradientDrawable();shape.setColor(0xff6425bd);shape.setCornerRadius(dp(16));start.setBackground(shape);
        start.setOnClickListener(v->{start.setEnabled(false);start.setText(NativeStrings.t("준비하고 있어요…"));begin.run();});start.setFocusable(true);start.setAccessibilityDelegate(new View.AccessibilityDelegate(){@Override public void onInitializeAccessibilityNodeInfo(View host,android.view.accessibility.AccessibilityNodeInfo info){super.onInitializeAccessibilityNodeInfo(host,info);info.setClassName(Button.class.getName());}});add(start,24);
        LinearLayout links=new LinearLayout(context);links.setGravity(Gravity.CENTER);
        link(links,"개인정보 처리방침",privacy);link(links,"이용약관",terms);link(links,"종료",exit);add(links,4);
    }
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private TextView text(String value,int size,int color,boolean bold){
        value=NativeStrings.t(value);TextView text=new TextView(getContext());android.text.SpannableString copy=new android.text.SpannableString(value);
        java.util.regex.Matcher words=java.util.regex.Pattern.compile("\\S+").matcher(value);
        while(NativeStrings.language().equals("ko")&&words.find())copy.setSpan(new android.text.style.ReplacementSpan(){
            @Override public int getSize(Paint paint,CharSequence text,int start,int end,Paint.FontMetricsInt metrics){if(metrics!=null)paint.getFontMetricsInt(metrics);return (int)Math.ceil(paint.measureText(text,start,end));}
            @Override public void draw(Canvas canvas,CharSequence text,int start,int end,float x,int top,int y,int bottom,Paint paint){canvas.drawText(text,start,end,x,y,paint);}
        },words.start(),words.end(),android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        text.setText(copy);text.setTextSize(size);text.setTextColor(color);text.setGravity(Gravity.CENTER);text.setLineSpacing(dp(3),1);if(bold)text.setTypeface(null,Typeface.BOLD);return text;
    }
    private void add(View view,int margin){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(margin);content.addView(view,p);}
    private void link(LinearLayout row,String label,Runnable action){TextView link=text(label,12,0xff716575,false);link.setMinHeight(dp(48));link.setPadding(dp(7),0,dp(7),0);link.setOnClickListener(v->action.run());link.setFocusable(true);row.addView(link);}
    @Override protected void onMeasure(int widthSpec,int heightSpec){
        int side=Math.max(0,(MeasureSpec.getSize(widthSpec)-dp(480))/2);setPadding(side,0,side,0);
        int height=MeasureSpec.getSize(heightSpec);boolean compact=height<dp(700);content.setMinimumHeight(height);
        content.setPadding(dp(24),dp(compact?8:16),dp(24),dp(compact?4:12));
        ((TextView)content.getChildAt(0)).setTextSize(compact?28:32);
        ((TextView)content.getChildAt(2)).setTextSize(compact?24:28);
        ((TextView)content.getChildAt(3)).setTextSize(compact?14:15);
        int[] margins=compact?new int[]{0,0,8,8,14,8,0,16,2}:new int[]{0,0,12,12,24,12,0,24,4};
        for(int i=0;i<content.getChildCount();i++)((LinearLayout.LayoutParams)content.getChildAt(i).getLayoutParams()).topMargin=dp(margins[i]);
        hero.getLayoutParams().height=Math.max(dp(80),Math.min(dp(310),(int)(height*.34f)));
        super.onMeasure(widthSpec,heightSpec);
        int excess=content.getMeasuredHeight()-height;
        if(excess>0&&hero.getLayoutParams().height>dp(80)){
            hero.getLayoutParams().height=Math.max(dp(80),hero.getLayoutParams().height-excess);
            super.onMeasure(widthSpec,heightSpec);
        }
    }
}
