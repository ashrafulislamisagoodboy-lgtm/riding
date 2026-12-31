import { JSDOM } from 'jsdom'; import * as THREE from 'three'; import { makeSoftCanvas } from './softcanvas.mjs';
const dom=new JSDOM('<!DOCTYPE html><html><body><canvas id="scene"></canvas><div id="boot"></div><div id="err"></div></body></html>',{pretendToBeVisual:true});
const {window}=dom; Object.defineProperty(window,'innerWidth',{value:1280,configurable:true});
Object.defineProperty(window,'innerHeight',{value:720,configurable:true});
window.HTMLCanvasElement.prototype.getContext=function(t){if(t!=='2d')return null;if(!this.__s)this.__s=makeSoftCanvas(this.width||300,this.height||150).getContext('2d');return this.__s;};
const oc=window.document.createElement.bind(window.document);
window.document.createElement=function(tag){if(String(tag).toLowerCase()==='canvas')return makeSoftCanvas(300,150);return oc(tag);};
global.window=window; global.document=window.document; Object.defineProperty(global,'navigator',{value:window.navigator,configurable:true});
global.HTMLCanvasElement=window.HTMLCanvasElement; global.requestAnimationFrame=()=>1; global.cancelAnimationFrame=()=>{};
const saved={process:global.process,Buffer:global.Buffer,require:global.require,dirname:global.__dirname};
delete global.process; delete global.require; delete global.Buffer; delete global.__dirname; delete global.__filename;
await import('./.build/game.mjs');
global.process=saved.process; global.Buffer=saved.Buffer; global.require=saved.require; global.__dirname=saved.dirname;
const G=window.GAME;
const report=(name,mesh)=>{
  if(!mesh||!mesh.geometry) return;
  const g=mesh.geometry, pos=g.attributes.position.array, idx=g.index?g.index.array:null;
  const n=idx?idx.length/3:pos.length/9;
  const tri=(t)=>idx?[idx[t*3],idx[t*3+1],idx[t*3+2]]:[t*3,t*3+1,t*3+2];
  let topCap=0, topUp=0, botCap=0, botDown=0;
  let maxY=-1e9, minY=1e9;
  for(let i=0;i<pos.length;i+=3){ maxY=Math.max(maxY,pos[i+1]); minY=Math.min(minY,pos[i+1]); }
  for(let t=0;t<n;t++){
    const [a,b,c]=tri(t);
    const ay=pos[a*3+1], by=pos[b*3+1], cy=pos[c*3+1];
    const A=new THREE.Vector3(pos[a*3],ay,pos[a*3+2]), B=new THREE.Vector3(pos[b*3],by,pos[b*3+2]), C=new THREE.Vector3(pos[c*3],cy,pos[c*3+2]);
    const nrm=new THREE.Vector3().subVectors(B,A).cross(new THREE.Vector3().subVectors(C,A));
    const isTop = Math.abs(ay-maxY)<1e-4 && Math.abs(by-maxY)<1e-4 && Math.abs(cy-maxY)<1e-4;
    const isBot = Math.abs(ay-minY)<1e-4 && Math.abs(by-minY)<1e-4 && Math.abs(cy-minY)<1e-4;
    if(isTop){ topCap++; if(nrm.y>0) topUp++; }
    if(isBot){ botCap++; if(nrm.y<0) botDown++; }
  }
  console.log(name.padEnd(10), 'topCap', topCap, 'facingUp', topUp, '| botCap', botCap, 'facingDown', botDown, '| y', minY.toFixed(3), maxY.toFixed(3));
};
const P=G.playerVisual.parts;
for (const k of Object.keys(P)) {
  const v=P[k];
  if (v && v.isMesh) report(k, v);
  else if (v && v.isGroup) v.children.forEach((c,i)=>{ if(c.isMesh) report(k+'['+i+']', c); });
}
