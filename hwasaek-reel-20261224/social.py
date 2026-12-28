from pathlib import Path
import re,base64,subprocess as sp,json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
out=root/'out/social'
out.mkdir(exist_ok=True,parents=True)
rows="""lipstick|오늘 립은 무슨 색?|립스틱 세 가지를 비교해요|주황빛과 분홍빛이 섞인 코랄|밝은 핑크로 바꿔 보세요|채도를 낮춘 장밋빛도 확인해요
dark-hair|검은 머리에서 한 톤만|어두운 갈색 세 가지의 차이|원래 머리색 옆에서 비교해요|붉은 기가 얼마나 보이나요?|빛이 닿는 정수리를 살펴보세요
blush|볼에 살짝, 무슨 색?|블러셔만 바꿔 보는 세 가지 방법|살구빛을 약하게 올려요|립 색은 그대로 두고 비교해요|차분한 보랏빛도 입혀 보세요
color-lens|눈동자 색만 바꾸면?|컬러렌즈는 눈을 확대해서 봐요|원래 눈동자와 비교해요|따뜻한 금빛이 얼마나 보이나요?|화면을 줄여 얼굴 전체도 봐요
foundation|같은 21호도 다를까?|파운데이션은 밝기와 색을 따로 봐요|기준으로 삼을 색을 정해요|같은 밝기에서 분홍빛을 봐요|노란빛으로 바꿔 턱선을 비교해요
personal-color|코랄과 핑크 사이|퍼스널컬러가 궁금할 때 립 비교법|따뜻한 피치부터 시작해요|같은 강도로 핑크를 입혀요|조명을 바꾸지 않고 비교해요
eyeshadow|눈매에 빛을 더할까?|아이섀도부터 아이라인까지|눈두덩에 밝은 색을 입혀요|피치빛과 번갈아 비교해요|아이라이너로 눈매를 잡아요
interview|면접 전날, 세 가지 색|한 가지씩 더하는 면접 메이크업|립은 차분한 장밋빛으로|블러셔는 옅은 피치로|눈매는 갈색 라인으로 정리해요
wedding|하객 메이크업 한 끗|립과 볼을 두 가지로 조합해 봐요|첫 번째 조합은 코랄 립|볼에는 피치빛을 더해요|볼은 그대로 두고 립만 바꿔요
hair-color|브라운 다음엔 블론드?|염색 전 밝기 차이부터 확인해요|회색빛이 도는 애쉬로 시작해요|같은 강도로 장밋빛을 입혀요|눈썹과 머리색의 대비를 봐요"""
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True)
 page=b.new_page(viewport={'width':1080,'height':1920})
 page.goto((root/'social.html').as_uri())
 page.evaluate("document.fonts.load('700 96px Heading').then(f=>f.length)")
 for i,line in enumerate(rows.splitlines(),1):
  kind,title,sub,*tips=line.split('|')
  html=(root.parent.parent/'hwasaek-site'/f'{kind}.html').read_text(encoding='utf8')
  colors=[(name,v) for v,name in re.findall(r'(#[a-fA-F0-9]{6})"></i>([^<]+)</span>',html)]
  if kind=='foundation':colors=[colors[k] for k in [0,2,3]]
  if kind=='hair-color':colors=[('애쉬 브라운','#827a6e'),('로즈 브라운','#a77580'),('허니 블론드','#d6b16a')]
  colors=colors[:3]
  assert len(colors)==3,(kind,colors)
  d=[i,kind,title,sub,colors,tips]
  name=f'{i:02}-{kind}'
  print(name,colors,flush=True)
  page.evaluate('d=>window.info=d',d)
  (out/(name+'.txt')).write_text(title+' | 화색 앱으로 무료 비교'+'\n\nGoogle Play에서 화색 - 메이크업 미리보기를 무료로 설치하고, 내 사진에 색을 입혀 보세요.\n\n'+'\n'.join(n+' · '+tip for (n,_),tip in zip(colors,tips))+'\n\n공식 홈페이지 https://hwasaek-site.vercel.app/'+kind+'.html\n\n사진은 기기에서 처리하며 회원가입 없이 무료로 비교할 수 있어요. 저장할 때 보상형 광고가 표시될 수 있어요. 가상 색상은 실제 발색과 다를 수 있어요.\n\n#화색 #가상메이크업 #'+['립스틱','염색','블러셔','컬러렌즈','파운데이션','퍼스널컬러','아이섀도','면접메이크업','하객메이크업','헤어컬러'][i-1],encoding='utf8')
  dest=out/(name+'.mp4')
  if dest.exists() and sp.run(['ffprobe','-v','error',str(dest)]).returncode==0:continue
  proc=sp.Popen(['ffmpeg','-v','error','-y','-f','image2pipe','-framerate','24','-vcodec','mjpeg','-i','-','-c:v','libx264','-threads','5','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE)
  for frame in range(288):
   data=base64.b64decode(page.evaluate('t=>draw(window.info,t)',frame/24))
   if frame==245:(out/(name+'-end.jpg')).write_bytes(data)
   if frame==60:(out/(name+'.jpg')).write_bytes(data)
   proc.stdin.write(data)
  proc.stdin.close()
  assert proc.wait()==0
 b.close()
