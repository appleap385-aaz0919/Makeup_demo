package app.hwasaek.android;

import android.graphics.Bitmap;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

/** Runs only on the export worker; Canvas ImageData uses unpremultiplied RGBA. */
final class PixelExport {
    static byte[] encode(byte[] packet,int offset,int width,int height)throws IOException {
        int[] colors=new int[width*height];
        for(int i=0,p=offset;i<colors.length;i++,p+=4)
            colors[i]=((packet[p+3]&255)<<24)|((packet[p]&255)<<16)|((packet[p+1]&255)<<8)|(packet[p+2]&255);
        Bitmap bitmap=Bitmap.createBitmap(colors,width,height,Bitmap.Config.ARGB_8888);
        java.util.Arrays.fill(colors,0);
        try(ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(!bitmap.compress(Bitmap.CompressFormat.PNG,100,out))throw new IOException("PNG encoding failed");
            return out.toByteArray();
        }finally{bitmap.recycle();}
    }
}
