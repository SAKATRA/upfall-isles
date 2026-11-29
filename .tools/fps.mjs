// v3 dev probe: measures headless frame rate and how fast GAME.time advances,
// which sets how long the headless waits must be.
import puppeteer from 'puppeteer-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await puppeteer.launch({executablePath:EDGE,headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
const p=await b.newPage(); await p.setViewport({width:1280,height:720});
await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'load'});
await new Promise(r=>setTimeout(r,800));
console.log(await p.evaluate(async()=>{
  GAME.start('bara');
  let n=0; const t0=performance.now(); const start=GAME.time;
  await new Promise(res=>{function f(){n++; if(performance.now()-t0<2000) requestAnimationFrame(f); else res();} requestAnimationFrame(f);});
  return {fps: n/((performance.now()-t0)/1000), gameSeconds: GAME.time-start};
}));
await b.close();
