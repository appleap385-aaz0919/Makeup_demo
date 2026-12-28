from pathlib import Path
import subprocess as sp
out=Path(__file__).resolve().parent/'out'
cmd=['ffmpeg','-loglevel','error','-y']
filters=[]
for i in range(4):
    cmd+=['-loop','1','-framerate','30','-t','3.6','-i',str(out/'brown'/f'{i+1:02}.png')]
    filters.append(f'[{i}:v]scale=900:-2,pad=1080:1920:52:310:color=0xfbf6ee,format=yuv444p,settb=AVTB[v{i}]')
prev='v0'
for i in range(1,4):
    filters.append(f'[{prev}][v{i}]xfade=transition=slideleft:duration=0.4:offset={3.2*i}[s{i}]')
    prev=f's{i}'
dest=out/'Hwasaek-Brown.mp4'
sp.run(cmd+['-filter_complex',';'.join(filters),'-map','[s3]','-c:v','libx264','-threads','4','-preset','fast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],check=True)
sp.run(['ffmpeg','-v','error','-xerror','-i',str(dest),'-f','null','-'],check=True)
sp.run(['ffprobe','-v','error','-show_entries','stream=width,height,nb_frames,duration',str(dest)],check=True)
