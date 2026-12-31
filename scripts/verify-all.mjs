// Runs every check, several at a time: each gets its own browser port, and new ones start only
// while memory allows. Names after the command run just those: npm run verify:all -- hair share
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import os from 'node:os';
import {startStaticServer} from './static-server.mjs';
// Longest first, so the short ones fill the gaps.
const all=['ui','share','inventory','looks','real','hair','hair-ui','salon','fixes','overlay','i18n','info'];
const names=process.argv.slice(2).length?process.argv.slice(2):all;
const limit=Number(process.env.VERIFY_JOBS)||4,needMB=900;
const freePort=()=>new Promise(resolve=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>resolve(port));});});
const server=await startStaticServer(),started=Date.now(),queue=[...names],failed=[];let running=0;
await mkdir('screenshots',{recursive:true});
async function run(name){
  const port=await freePort(),t=Date.now();let log='';
  const child=spawn(process.execPath,[`scripts/verify-${name}.mjs`],{env:{...process.env,HWASAEK_CDP_PORT:String(port),HWASAEK_URL:process.env.HWASAEK_URL||server.url}});
  child.stdout.on('data',d=>{log+=d;});child.stderr.on('data',d=>{log+=d;});
  const code=await new Promise(resolve=>child.on('close',resolve));
  await writeFile(`screenshots/verify-${name}.log`,log);
  console.log(`${code?'FAIL':'ok  '} ${name} ${((Date.now()-t)/1000).toFixed(0)}s`);
  if(code){failed.push(name);console.log(log.split('\n').filter(line=>line.trim()&&!/ERROR:/.test(line)).slice(-14).join('\n'));}
}
await new Promise(resolve=>{
  const next=()=>{
    if(!queue.length&&!running){clearInterval(timer);resolve();return;}
    // One starts per tick, so each sees the memory the previous one took.
    if(queue.length&&running<limit&&(!running||os.freemem()/1048576>needMB)){running++;run(queue.shift()).catch(error=>{failed.push(String(error));}).finally(()=>{running--;next();});}
  };
  const timer=setInterval(next,2500);next();
});
await server.close();
console.log(`${names.length-failed.length}/${names.length} checks passed in ${((Date.now()-started)/1000).toFixed(0)}s`);
process.exitCode=failed.length?1:0;
