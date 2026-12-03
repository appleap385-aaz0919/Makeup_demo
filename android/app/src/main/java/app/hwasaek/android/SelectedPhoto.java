package app.hwasaek.android;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.net.Uri;
import java.io.*;

/** Read only the picker-granted photo. Never decode a full camera-sized bitmap. */
final class SelectedPhoto {
    static File prepare(Context context,Uri uri)throws IOException {
        if(!"content".equals(uri.getScheme()))throw new IOException("Expected picker content URI");
        File directory=new File(context.getCacheDir(),"selected-photos");
        if(!directory.isDirectory()&&!directory.mkdirs())throw new IOException("Photo cache unavailable");
        File output=File.createTempFile("photo-",".png",directory);
        Bitmap bitmap=null;
        try {
            bitmap=ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.getContentResolver(),uri),(decoder,info,source)->{
                int width=info.getSize().getWidth(),height=info.getSize().getHeight();
                if(width<1||height<1)throw new IllegalArgumentException("Invalid image dimensions");
                double scale=Math.min(1d,1600d/Math.max(width,height));
                decoder.setTargetSize(Math.max(1,(int)Math.round(width*scale)),Math.max(1,(int)Math.round(height*scale)));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            });
            // ImageDecoder applies EXIF orientation. PNG avoids another lossy JPEG pass.
            try(OutputStream stream=new FileOutputStream(output)){
                if(!bitmap.compress(Bitmap.CompressFormat.PNG,100,stream))throw new IOException("Photo conversion failed");
            }
            return output;
        }catch(IOException|RuntimeException error){output.delete();throw error;}
        finally{if(bitmap!=null)bitmap.recycle();}
    }
}
