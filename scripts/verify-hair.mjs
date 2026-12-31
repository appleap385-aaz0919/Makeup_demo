// Hair techniques on real photos with the real models: each technique changes only its region,
// short or tied hair falls back to one color, blondes stay golden, and brows stay off the hair.
import assert from 'node:assert/strict';
import {browserTask,pause} from './browser-test.mjs';
import {startStaticServer} from './static-server.mjs';
const local=process.env.HWASAEK_URL?null:await startStaticServer();
const site=new URL(process.env.HWASAEK_URL||local.url);
const longPhotos=['scripts/fixtures/hair-long-wavy.jpg','scripts/fixtures/hair-long-straight.jpg','scripts/fixtures/hair-layered-shoulder.jpg'];
try{
await browserTask(async({evaluate,navigate})=>{
  await navigate(site.href);
  for(let i=0;i<200;i++){if(await evaluate("!!window.HwasaekPhotoEngine&&typeof hairs!=='undefined'"))break;await pause(100);}
  // Mean change against the photo inside a band of hair rows; a band is fractions between two y values.
  await evaluate(`window.__hair={
    async open(src){const img=new Image();img.src=src;await img.decode();const r=(await HwasaekPhotoEngine.analyze(img)).renderer;await r.edgeReady;return r;},
    draw(r,hair){const s=structuredClone(initial);const by=n=>n?hairs.find(x=>x.name===n):null;Object.assign(s.hair,hair,{color:by(hair.color),color2:by(hair.color2)});
      const c=document.createElement('canvas');c.width=r.base.width;c.height=r.base.height;r.render(c,s);return c.getContext('2d').getImageData(0,0,c.width,c.height).data;},
    change(r,data,y0,y1,side=0){const W=r.base.width,base=r.base.getContext('2d').getImageData(0,0,W,r.base.height).data,mask=r.masks.hair.getContext('2d').getImageData(0,0,W,r.base.height).data;
      const a=r.points[168],b=r.points[152];let sum=0,n=0;
      for(let y=Math.max(0,Math.round(y0));y<Math.min(r.base.height,Math.round(y1));y+=2)for(let x=0;x<W;x+=2){const i=(y*W+x)*4;if(mask[i+3]<200)continue;
        if(side){const cross=(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x);if(Math.sign(cross)!==side)continue;}
        sum+=Math.abs(data[i]-base[i])+Math.abs(data[i+1]-base[i+1])+Math.abs(data[i+2]-base[i+2]);n++;}
      return n?sum/n/3:0;}
  };`);
  for(const photo of longPhotos){
    const r=await evaluate(`(async()=>{const r=await __hair.open(${JSON.stringify(photo)});window.__r=r;const e=r.hairExtent;return {long:r.hairLong,e};})()`);
    assert.equal(r.long,true,`${photo}: long hair is detected`);
    const e=r.e,len=e.bottom-e.top;
    // Gradient from the natural color: the top stays as photographed, the ends change.
    const ombre=await evaluate(`(()=>{const d=__hair.draw(__r,{style:'ombre',color:null,color2:'애쉬 베이지',intensity2:80,position:45,blend:30});
      return {top:__hair.change(__r,d,${e.top},${e.eyes}),ends:__hair.change(__r,d,${e.bottom-len*.15},${e.bottom})};})()`);
    assert(ombre.top<1.5&&ombre.ends>12,`${photo}: gradient keeps the top and colors the ends ${JSON.stringify(ombre)}`);
    // Root: the root band differs from the lengths, which carry the first color.
    const root=await evaluate(`(()=>{const d=__hair.draw(__r,{style:'root',color:null,color2:'밀크티',intensity2:80,position:30});
      return {root:__hair.change(__r,d,${e.top},${e.top+len*.05}),ends:__hair.change(__r,d,${e.bottom-len*.2},${e.bottom})};})()`);
    assert(root.root>12&&root.ends<1.5,`${photo}: root color stays near the scalp ${JSON.stringify(root)}`);
    // Underneath two-tone: above the line as photographed, below it colored.
    const under=await evaluate(`(()=>{const d=__hair.draw(__r,{style:'underneath',color:null,color2:'라벤더',intensity2:85,position:55});
      const line=${e.eyes}+(${e.bottom}-${e.eyes})*.55;return {above:__hair.change(__r,d,${e.top},line-${len*.08}),below:__hair.change(__r,d,line+${len*.08},${e.bottom})};})()`);
    assert(under.above<1.5&&under.below>12,`${photo}: underneath color starts at the line ${JSON.stringify(under)}`);
    // Split: one side natural, the other colored.
    const split=await evaluate(`(()=>{const d=__hair.draw(__r,{style:'split',color:null,color2:'애쉬 그레이',intensity2:80});
      const p=__r.points,side=(p[152].y-p[168].y)>0?1:-1;return {a:__hair.change(__r,d,${e.top},${e.bottom},side),b:__hair.change(__r,d,${e.top},${e.bottom},-side)};})()`);
    assert(Math.min(split.a,split.b)<2&&Math.max(split.a,split.b)>12,`${photo}: split colors one side ${JSON.stringify(split)}`);
    // Blondes read golden, not olive: Oklab hue of the painted hair stays near the palette hue and light.
    const blonde=await evaluate(`(()=>{const d=__hair.draw(__r,{color:'허니 블론드',intensity:85});const W=__r.base.width,m=__r.masks.hair.getContext('2d').getImageData(0,0,W,__r.base.height).data;
      const lin=c=>{c/=255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);};let A=0,B=0,L=0,n=0;
      for(let i=0;i<d.length;i+=16){if(m[i+3]<230)continue;const r=lin(d[i]),g=lin(d[i+1]),b=lin(d[i+2]);
        const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),mm=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
        L+=.2104542553*l+.793617785*mm-.0040720468*s;A+=1.9779984951*l-2.428592205*mm+.4505937099*s;B+=.0259040371*l+.7827717662*mm-.808675766*s;n++;}
      return {L:L/n,hue:Math.atan2(B/n,A/n)*180/Math.PI};})()`);
    // Honey blonde #d6b16a sits near 80° in Oklab. The old olive look kept that hue but sat at L 0.59,
    // so lightness is the measure that tells the two apart.
    assert(blonde.L>.62&&blonde.hue>55&&blonde.hue<90,`${photo}: honey blonde reads golden ${JSON.stringify(blonde)}`);
    // Brow dye: none on the hair at the temples, strands still visible under a bright color, and pink stays pink.
    const brow=await evaluate(`(()=>{const r=__r,W=r.base.width,H=r.base.height,read=c=>c.getContext('2d').getImageData(0,0,W,H).data,base=read(r.base),hair=read(r.masks.hair);
      const dye=(name,k)=>{const s=structuredClone(initial);s.eyes.browColor=MakeupPalettes.brow.find(c=>c.name===name);s.eyes.browIntensity=k;const c=document.createElement('canvas');r.render(c,s);return read(c);};
      const lum=(d,i)=>d[i]*.2126+d[i+1]*.7152+d[i+2]*.0722,gold=dye('골든 블론드',100),pink=dye('핑크 베이지',100);let all=0,over=0,before=0,after=0,red=0,n=0;
      for(let i=0;i<gold.length;i+=4){const c=Math.abs(gold[i]-base[i])+Math.abs(gold[i+1]-base[i+1])+Math.abs(gold[i+2]-base[i+2]);all+=c;if(hair[i+3]>204)over+=c;}
      for(const b of r.browPatches())for(let y=2;y<b.h-2;y++)for(let x=2;x<b.w-2;x++){const k=y*b.w+x;if(b.alpha[k]<.8||b.cover[k]<.4)continue;const i=((y+b.y)*W+x+b.x)*4,edge=d=>Math.abs(lum(d,i)*2-lum(d,i-8)-lum(d,i+8))+Math.abs(lum(d,i)*2-lum(d,i-W*8)-lum(d,i+W*8));before+=edge(base);after+=edge(gold);red+=pink[i]-(pink[i+1]+pink[i+2])/2;n++;}
      return {available:r.browAvailable,onHair:over/all,strands:after/before,red:red/n,n};})()`);
    assert(brow.available&&brow.n>200&&brow.onHair<.03,`${photo}: brow dye stays off the hair ${JSON.stringify(brow)}`);
    assert(brow.strands>.35,`${photo}: brow strands stay visible ${JSON.stringify(brow)}`);
    assert(brow.red>8,`${photo}: a pink brow is pink, not gray ${JSON.stringify(brow)}`);
    console.log('✔',photo,JSON.stringify({ombre,root,under,split,blonde,brow}));
  }
  // First-time visitors try techniques on the default sample, so it must have long, loose hair.
  assert.equal(await evaluate("(async()=>(await __hair.open(SAMPLE_PHOTO)).hairLong)()"),true,'The default sample shows every hair technique');
  // The tied-back portrait (the former sample) cannot show lengths: gradient and underneath fall back to one color.
  const tied=await evaluate(`(async()=>{const r=await __hair.open('scripts/fixtures/tied-portrait.png');
    const same=(a,b)=>{let d=0;for(let i=0;i<a.length;i++)d=Math.max(d,Math.abs(a[i]-b[i]));return d;};
    return {long:r.hairLong,ombre:same(__hair.draw(r,{style:'ombre',color:null,color2:'애쉬 베이지',intensity2:80}),__hair.draw(r,{color:'애쉬 베이지',intensity:80})),
      under:same(__hair.draw(r,{style:'underneath',color:'다크 브라운',intensity:55,color2:'라벤더',intensity2:85}),__hair.draw(r,{color:'다크 브라운',intensity:55})),
      root:same(__hair.draw(r,{style:'root',color:null,color2:'밀크티',intensity2:80}),__hair.draw(r,{color:'밀크티',intensity:80}))};})()`);
  assert.equal(tied.long,false,'Tied-back hair is not long');
  assert.equal(tied.ombre,0,'Gradient on tied hair shows the second color alone');
  assert.equal(tied.under,0,'Underneath on tied hair shows the first color alone');
  assert(tied.root>0,'Root dye still works on tied hair');
  console.log('✔ tied sample',JSON.stringify(tied));
  // Look links and saved looks carry the technique; links and saves from before it still open.
  const data=await evaluate(`(()=>{const h=n=>hairs.find(x=>x.name===n),s=clone(initial);
    s.hair={...s.hair,style:'ombre',color:null,color2:h('애쉬 베이지'),intensity2:80,position:40,blend:70};
    const code=HwasaekShare.encodeLook(s),back=HwasaekShare.decodeLook(code);
    // A link made before techniques existed: version 1 code with only the hair color and strength.
    const legacy='1.'+btoa(JSON.stringify({hair:{color:'#d6b16a',intensity:85}})).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
    const old=HwasaekShare.decodeLook(legacy),saved=withDefaults({...clone(initial),hair:{color:h('밀크 브라운'),intensity:75}});
    const prev=state;state=clone(initial);state.hair={...state.hair,style:'root',color2:h('다크 브라운')};const effect=hasEffect('hair');state=prev;
    return {roundTrip:JSON.stringify(back.hair)===JSON.stringify(s.hair),length:code.length,
      legacy:old.hair.color?.name==='허니 블론드'&&old.hair.style==='solid'&&old.hair.color2===null,
      saved:Object.keys(saved.hair).join()===Object.keys(initial.hair).join()&&saved.hair.color.name==='밀크 브라운',effect};})()`);
  assert.equal(data.roundTrip,true,'A gradient look survives the look link');
  assert(data.length<1500,'The look code stays within the Android app limit');
  assert.equal(data.legacy,true,'An old look link opens as one color');
  assert.equal(data.saved,true,'An old saved look gains the new fields in order');
  assert.equal(data.effect,true,'A technique with only the second color counts as applied');
  console.log('✔ links and saved looks',JSON.stringify(data));
  console.log('Hair techniques verified.');
});
}finally{await local?.close();}
