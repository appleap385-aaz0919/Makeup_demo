from pathlib import Path
from playwright.sync_api import sync_playwright
from zipfile import ZipFile
root=Path(__file__).resolve().parent
out=root/'out'/'brown'
out.mkdir(exist_ok=True,parents=True)
logo=(root.parent/'assets/logo.svg').read_text(encoding='utf8')
cards=[
('염색 전, 두 가지 브라운','애쉬일까,<br>로즈일까?','회색빛과 장밋빛, 어느 쪽이 더 끌리세요?', [('01','애쉬 브라운','#827a6e'),('02','로즈 브라운','#a77580')]),
('01   /   ASH BROWN','붉은 기를 줄인<br>차분한 갈색','화색에서  헤어 컬러 → 애쉬 → 애쉬 브라운',[('01','애쉬 브라운','#827a6e')]),
('02   /   ROSE BROWN','분홍빛이 도는<br>부드러운 갈색','화색에서  헤어 컬러 → 포인트 → 로즈 브라운',[('02','로즈 브라운','#a77580')]),
('내 사진으로 비교하기','색만 바꿔 보면<br>차이가 보여요','Google Play에서 화색을 검색하세요.',[])]
css="""
*{box-sizing:border-box}body{margin:0;background:#fbf6ee;color:#261926;font-family:'Malgun Gothic';padding:80px 82px;letter-spacing:-2px}
header,footer,section{display:flex;align-items:center;justify-content:space-between}header{font:bold 31px Arial;letter-spacing:4px}svg{width:64px;vertical-align:middle;margin-right:20px}
small{font:30px Georgia;letter-spacing:2px}h3{margin:82px 0 22px;color:#794962;font-size:36px;letter-spacing:0}
h1{font-size:114px;line-height:1.18;letter-spacing:-9px;margin:0 0 55px}
section{gap:20px;height:436px}article{height:100%;flex:1;border-radius:220px 220px 22px 22px;color:white;display:flex;flex-direction:column;justify-content:end;padding:38px}
i{font:italic 105px Georgia}strong{font-size:46px;letter-spacing:-3px}
p{font-size:39px;font-weight:bold;white-space:nowrap;margin:44px 0}
footer{position:absolute;bottom:70px;width:916px;border-top:2px solid #d8cec8;padding-top:24px;font-size:26px;letter-spacing:-1px}
main{width:100%}div{font-size:42px;border-bottom:2px solid #ded1cc;padding:33px 0}b{color:#794962;font:italic 50px Georgia;margin-right:40px}
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page(viewport={'width':1080,'height':1350})
    for n,(label,title,tip,colors) in enumerate(cards,1):
        art=''.join(f'<article style="background:{color}"><i>{idx}</i><strong>{name}</strong></article>' for idx,name,color in colors)
        if not art:
            art='<main>'+''.join(f'<div><b>0{j}</b>{s}</div>' for j,s in enumerate(['자연광에서 찍은 사진 한 장을 골라요.','같은 강도로 두 색을 번갈아 입혀요.','원본과 비교해 마음에 드는 색을 골라요.'],1))+'</main>'
        page.set_content(f'<style>{css}</style><header><span>{logo} HWASAEK</span><small>0{n} / 04</small></header><h3>{label}</h3><h1>{title}</h1><section>{art}</section><p>{tip}</p><footer>화색 · 헤어 컬러 가이드<span>실제 염색 결과와 다를 수 있어요.</span></footer>')
        assert page.evaluate("document.querySelector('p').scrollWidth<=920 && document.querySelector('p').getBoundingClientRect().bottom<document.querySelector('footer').getBoundingClientRect().top")
        page.screenshot(path=out/f'{n:02}.png')
    page.set_content('<style>body{display:flex;margin:0;align-items:start}img{width:270px;height:337.5px}</style>'+''.join('<img src="data:image/png;base64,'+__import__('base64').b64encode(f.read_bytes()).decode()+'">' for f in sorted(out.glob('??.png'))))
    page.screenshot(path=root/'out/brown-preview.png',clip=dict(x=0,y=0,width=1080,height=338))
    browser.close()
with ZipFile(root/'out/Hwasaek-Brown.zip','w') as z:
    for f in [*(out/f'{i:02}.png' for i in range(1,5)),root/'brown-copy.md']:
        z.write(f,f.name)
    assert z.testzip() is None

