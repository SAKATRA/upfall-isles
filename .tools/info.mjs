// v3 dev probe: renders one frame and reports triangles, draw calls, chunk and
// texture counts for the v3 scene.
import puppeteer from 'puppeteer-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await puppeteer.launch({executablePath:EDGE,headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
const p=await b.newPage(); await p.setViewport({width:1280,height:720});
await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'load'});
await new Promise(r=>setTimeout(r,900));
console.log(await p.evaluate(()=>{
  GAME.start('bara');
  GAME.renderer.info.autoReset=false; GAME.renderer.info.reset();
  GAME.syncCamera(); GAME.renderer.render(GAME.scene, GAME.camera);
  const info=GAME.renderer.info;
  return {tris: info.render.triangles, calls: info.render.calls, geometries: info.memory.geometries, textures: info.memory.textures, chunks: GAME.world.chunkMeshes.size, units: GAME.units.length};
}));
await b.close();
