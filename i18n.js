/* Local text resources only. Photo state and palette identifiers stay unchanged. */
(function(){
  'use strict';
  const languages=['ko','en','ja','zh-CN','es'],names=['한국어','English','日本語','简体中文','Español'];
  const key='hwasaek.language.v1',sources=new WeakMap(),attributes=new WeakMap();
  const normalize=value=>{const tag=String(value||'').replaceAll('_','-').toLowerCase();if(tag.startsWith('ko'))return'ko';if(tag.startsWith('ja'))return'ja';if(tag.startsWith('es'))return'es';if(tag==='zh'||tag==='zh-cn'||tag==='zh-sg'||tag.startsWith('zh-hans'))return'zh-CN';return'en';};
  let language;try{language=localStorage.getItem(key);}catch{}
  const requested=new URL(location.href).searchParams.get('lang');
  if(requested)language=normalize(requested);
  if(!languages.includes(language))language=normalize(navigator.languages?.[0]||navigator.language);
  const dictionary=window.HwasaekMessages||{},keys=Object.keys(dictionary).sort((a,b)=>b.length-a.length);
  const matcher=new RegExp(keys.map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g');
  function t(value){
    if(typeof value!=='string'||language==='ko'||!/[가-힣]/.test(value))return value;
    const index=languages.indexOf(language)-1;
    if(dictionary[value])return dictionary[value][index];
    return value.replace(matcher,source=>dictionary[source][index]);
  }
  function translateText(node){
    if(!node.parentElement||node.parentElement.closest('script,style,textarea,[translate="no"]'))return;
    const previous=sources.get(node),current=node.nodeValue;
    const source=previous&&previous.output===current?previous.source:current;
    const longer=language!=='ko'&&node.parentElement.dataset.i18n; // a short label with a second meaning names its own key
    const output=t(longer||source);sources.set(node,{source,output});if(output!==current)node.nodeValue=output;
  }
  const translatedAttributes=['aria-label','aria-description','title','alt','placeholder'];
  function translateElement(element){
    if(element.closest('script,style,[translate="no"]'))return;
    let record=attributes.get(element);if(!record){record={};attributes.set(element,record);}
    for(const name of translatedAttributes){if(!element.hasAttribute(name))continue;const current=element.getAttribute(name),old=record[name],source=old&&old.output===current?old.source:current,output=t(source);record[name]={source,output};if(current!==output)element.setAttribute(name,output);}
    if(element.matches('a[href]')&&/^(privacy|terms|support)\.html(?:\?|$)/.test(element.getAttribute('href'))){const url=new URL(element.href);url.searchParams.set('lang',language);element.href=url.href;}
  }
  function apply(root=document.body){
    if(!root)return;
    if(root.nodeType===Node.TEXT_NODE){translateText(root);return;}
    if(root.nodeType===Node.ELEMENT_NODE)translateElement(root);
    const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
    while(walk.nextNode()){if(walk.currentNode.nodeType===Node.TEXT_NODE)translateText(walk.currentNode);else translateElement(walk.currentNode);}
  }
  function setLanguage(value,persist=true){
    if(!languages.includes(value))return false;
    language=value;document.documentElement.lang=value;
    if(persist)try{localStorage.setItem(key,value);}catch{}
    apply(document.body);apply(document.querySelector('title'));
    document.dispatchEvent(new CustomEvent('hwasaek:languagechange',{detail:{language:value}}));
    return true;
  }
  window.HwasaekI18n={t,apply,setLanguage,normalize,get language(){return language;},languages,names};
  document.documentElement.lang=language;
  document.addEventListener('DOMContentLoaded',()=>{
    apply(document.body);apply(document.querySelector('title'));
    const observer=new MutationObserver(records=>{
      for(const record of records){if(record.type==='characterData')translateText(record.target);else if(record.type==='attributes')translateElement(record.target);else for(const node of record.addedNodes)apply(node);}
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:translatedAttributes});
    // The app uses its native information layer; standalone pages get the same five choices.
    if(!window.HwasaekApp?.isAndroid){
      const embedded=document.getElementById('info-language');
      const select=embedded||document.createElement('select');select.className='language-select';select.setAttribute('aria-label','언어');
      languages.forEach((code,i)=>{const option=document.createElement('option');option.value=code;option.textContent=names[i];option.lang=code;option.translate=false;select.append(option);});select.value=language;
      select.addEventListener('change',()=>setLanguage(select.value));
      if(!embedded)(document.querySelector('main nav')||document.querySelector('main')).append(select);
      const fit=()=>{if(!embedded)return;const measure=document.createElement('canvas').getContext('2d');measure.font=getComputedStyle(select).font;select.style.width=Math.ceil(measure.measureText(names[languages.indexOf(language)]).width+23)+'px';};
      fit();document.fonts?.ready.then(fit);
      document.addEventListener('hwasaek:languagechange',()=>{select.value=language;fit();});
    }
  });
})();
