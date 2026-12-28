from pathlib import Path
from zipfile import ZipFile
import subprocess as sp,json
p=Path('out/social')
videos=sorted(p.glob('*.mp4'))
assert len(videos)==10
with ZipFile('out/Hwasaek-Social-10.zip','w') as z:
 for f in videos:
  meta=json.loads(sp.check_output(['ffprobe','-v','error','-of','json','-show_streams',str(f)]))['streams'][0]
  assert (meta['width'],meta['height'],meta['nb_frames'],meta['codec_name'])==(1080,1920,'288','h264')
  sp.run(['ffmpeg','-v','error','-xerror','-i',str(f),'-f','null','-'],check=True)
  for ext in ['.mp4','.jpg','.txt']:
   file=f.with_suffix(ext)
   z.write(file,file.name)
with ZipFile('out/Hwasaek-Social-10.zip') as z:assert z.testzip()==None and len(z.namelist())==30
print('verified 10 videos, 30 files')
