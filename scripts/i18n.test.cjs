const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function load(device='en-US',saved=null,storageFails=false){
  const store=new Map(saved?[['hwasaek.language.v1',saved]]:[]);
  const context=vm.createContext({window:{},document:{documentElement:{},body:null,addEventListener(){},querySelector(){return null;},dispatchEvent(){}},location:{href:'https://example.test/'},navigator:{languages:[device]},localStorage:{getItem(key){if(storageFails)throw Error();return store.get(key);},setItem(key,value){if(storageFails)throw Error();store.set(key,value);}},URL,CustomEvent:class{}});
  for(const file of ['locales/ui.js','locales/editor.js','locales/colors.js','locales/legal.js','i18n.js'])vm.runInContext(fs.readFileSync(file,'utf8'),context);
  return context.window.HwasaekI18n;
}
test('device language and regional variants choose the intended language',()=>{
  for(const [device,expected] of [['ko-KR','ko'],['ja-JP','ja'],['es-MX','es'],['zh-CN','zh-CN'],['zh-Hans','zh-CN'],['zh-TW','en'],['zh-Hant','en'],['fr-FR','en']])assert.equal(load(device).language,expected);
});
test('an explicit preference overrides the device and no system choice exists',()=>{const i=load('ja-JP','es');assert.equal(i.language,'es');assert.equal(i.languages.length,5);assert.equal(i.setLanguage('system'),false);});
test('unavailable storage does not block startup or changing language',()=>{const i=load('es-ES',null,true);assert.equal(i.language,'es');assert.equal(i.setLanguage('ja'),true);assert.equal(i.language,'ja');});
test('long messages take precedence over individual words',()=>{const i=load();assert.equal(i.t('원본 / 적용 후'),'Original / Edited');assert.equal(i.t('아이섀도 미적용'),'No eyeshadow');assert.equal(i.t('L2 · 다크 브라운'),'L2 · Dark Brown');});
test('codes, numbers and CSS colors stay unchanged',()=>{const i=load();for(const value of ['13N','C01','#e89db6','67%',48])assert.equal(i.t(value),value);});
test('dynamic labels keep their values',()=>{const i=load();assert.equal(i.t('전체 (48)'),'All (48)');assert.equal(i.t('48가지'),'48 shades');assert.equal(i.t('위로 15°'),'Up 15°');});
test('Korean remains the original source',()=>{const i=load('ko-KR');assert.equal(i.t('사진을 저장할까요?'),'사진을 저장할까요?');});
test('foundation shade suffix preserves the following word boundary',()=>{for(const code of ['en','es','ja'])assert.equal(load(code).t('13호 N'),'13 N');assert.equal(load('zh-CN').t('13호 N'),'13号 N');});
