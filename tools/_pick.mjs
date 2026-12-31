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
const [shot]=process.argv.slice(2);
G.applyShot(shot);
const cam=G.refs.camera||G.camera;
cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
const px=+process.argv[3], py=+process.argv[4];
const rc=new THREE.Raycaster();
const ndc=new THREE.Vector2((px/1280)*2-1, -(py/720)*2+1);
rc.setFromCamera(ndc, cam);
const hits=rc.intersectObject(G.refs.playerGroup, true).filter(h=>h.object.visible);
const chain=(o)=>{const a=[];let c=o;while(c&&a.length<7){a.push(c.name||c.type);c=c.parent;}return a.join(' < ');};
for (const h of hits.slice(0,6)) {
  const m=h.object.material;
  const b=new THREE.Box3().setFromObject(h.object);
  console.log(h.distance.toFixed(3), m && m.color ? '#'+m.color.getHexString() : '', m && m.side===THREE.BackSide?'BACKSIDE':'', 'at', h.point.toArray().map(v=>v.toFixed(3)).join(','), 'local', h.object.worldToLocal(h.point.clone()).toArray().map(v=>v.toFixed(3)).join(','), chain(h.object),
    'bb', b.min.toArray().map(v=>v.toFixed(2)).join(','), '|', b.max.toArray().map(v=>v.toFixed(2)).join(','));
}
const all=[]; G.refs.playerGroup.traverse(o=>{ if(o.isMesh&&o.material&&o.material.side===THREE.BackSide) all.push(o); });
console.log('hulls', all.length);
