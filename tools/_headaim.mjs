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
const G=window.GAME, THREE_=THREE;
for (const shot of ['close','face','front','side','back']) {
  G.applyShot(shot);
  const cam=G.refs.camera, head=G.refs.playerParts.head;
  cam.updateMatrixWorld(true); head.updateMatrixWorld(true);
  const hp=new THREE.Vector3(); head.getWorldPosition(hp);
  const toCam=new THREE.Vector3().subVectors(cam.position, hp);
  // measure with a zero head rotation, in the group's parent space
  head.rotation.set(0,0,0); head.updateMatrixWorld(true);
  const fwd=new THREE.Vector3(); head.getWorldDirection(fwd);
  const a = Math.atan2(toCam.x, toCam.z) - Math.atan2(fwd.x, fwd.z);
  const yaw = Math.atan2(Math.sin(a), Math.cos(a));
  const pitch = Math.atan2(toCam.y - 0.02, Math.hypot(toCam.x,toCam.z));
  console.log(shot, 'yaw', yaw.toFixed(2), 'pitch', pitch.toFixed(2));
}
