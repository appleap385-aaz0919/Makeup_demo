import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const cdpPort=process.env.HWASAEK_CDP_PORT||9231; // verify-all gives each check its own browser
export const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function browserTask(task){
  const profile=await mkdtemp(path.join(tmpdir(),'hwasaek-site-'));
  const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-sandbox','--no-first-run','--no-default-browser-check','--disable-background-networking',`--remote-debugging-port=${cdpPort}`,`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
  let socket;const errors=[];
  try{
    let target;for(let i=0;i<80;i++){try{target=(await(await fetch(`http://127.0.0.1:${cdpPort}/json`)).json()).find(t=>t.type==='page');if(target)break;}catch{}await pause(250);}if(!target)throw new Error('Chrome did not start');
    socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
    let next=0;const pending=new Map();socket.addEventListener('message',event=>{const msg=JSON.parse(event.data);if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.text);if(pending.has(msg.id)){const p=pending.get(msg.id);pending.delete(msg.id);msg.error?p.reject(new Error(msg.error.message)):p.resolve(msg.result);}});
    const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout '+method));},20000);pending.set(id,{resolve:r=>{clearTimeout(timer);resolve(r);},reject:e=>{clearTimeout(timer);reject(e);}});socket.send(JSON.stringify({id,method,params}));});
    const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
    const navigate=async url=>{await send('Page.navigate',{url});for(let i=0;i<100;i++){if(await evaluate("document.readyState==='complete'"))break;await pause(100);}await evaluate('document.fonts.ready');await pause(250);};
    await send('Page.enable');await send('Runtime.enable');await task({send,evaluate,navigate,errors,pause});
  }finally{try{socket?.close();}catch{}chrome.kill();await pause(600);await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:400});}
}
