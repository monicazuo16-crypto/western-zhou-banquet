
const specs = [
 {id:'xing',en:'Xing Hou gui',label:'邢侯簋 · 观器',url:'展品3d展示模型/邢侯簋.html',pos:[-3.87,3.3,51.10],mesh:'Object_6',kind:'exhibit',range:6.5},
 {id:'kang',en:'Kang Hou gui',label:'康侯簋 · 观器',url:'展品3d展示模型/康侯簋.html',pos:[3.75,3.3,51.18],mesh:'geometry_0.021',kind:'exhibit',range:6.5},
 {id:'guo',en:'Guo Ji Zi Bai pan',label:'虢季子白盘 · 观器',url:'展品3d展示模型/虢季子白盘.html',pos:[0.08,3.0,45.88],mesh:'geometry_0',kind:'exhibit',range:6.5},
 {id:'duo',en:'Duo You ding',label:'多友鼎 · 观器',url:'展品3d展示模型/多友鼎.html',pos:[-3.83,3.3,40.95],mesh:'geometry_0.001',kind:'exhibit',range:6.5},
 {id:'invitation',en:'Receive invitation',label:'领取邀请函',url:'邀请函.html',automatic:true,pos:[-5.38804,3.67671,5.93374],range:9},
 {id:'figure-welcome',en:'Welcoming the guest',label:'以礼待宾',url:'人物展签-迎宾.html',pos:[-3.88,3.95,28.05],figures:['Group79','Group79001'],range:9},
 {id:'figure-bow',en:'Ceremonial greetings',label:'揖让之礼',url:'人物展签-揖让.html',pos:[3.31,3.95,24.02],figures:['Group79002','Group79003','Group79004'],range:9},
 {id:'figure-robe',en:'Ceremonial robe',label:'周朝衮服',url:'人物展签-衮服.html',pos:[-5.08,4.75,6.40],figures:['Group79005'],range:8},
 {id:'figure-place',en:'Finding one’s place',label:'庭中列位',url:'人物展签-列位.html',pos:[4.87,4.1,10.69],figures:['Group79006'],range:8},
 {id:'sandtable',en:'Explore the banquet table',label:'沙盘 · 宴席导览',url:'沙盘导览.html',pos:[0.0256,3.65,9.42],range:10},
 {id:'wine',en:'Wine ritual',label:'酒礼动画',url:'酒动画 透明底.html',pos:[-4.8,4.15,-9.5],range:7},
 {id:'quiz',en:'Banquet quiz',label:'答题小游戏',url:'答题小游戏.html',pos:[4.7,4.1,-23.5],range:7},
 {id:'reward',en:'Draw a royal gift',label:'器物赏赐抽卡',url:'器物赏赐抽卡.html',pos:[0,4.8,-30.7],range:7},
 {id:'guestbook',en:'Leave a note',label:'留言交流',url:'文化交流留言墙.html',pos:[-7.68,2.38,-44.5],range:9},
 {id:'memory',en:'Feast memories',label:'宴会记忆',url:'宴会记忆 透明底.html',pos:[0,5.1,-42.4],range:7}
];
const pins=document.createElement('div');pins.id='museum-hotspots';document.body.append(pins);
const tip=document.createElement('div');tip.id='museum-status';tip.innerHTML='靠近展项，点击红色互动点<br><span lang="en">Approach an exhibit and select a red hotspot.</span>';tip.hidden=true;document.body.append(tip);
const dialog=document.createElement('div');dialog.id='museum-dialog';dialog.hidden=true;dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
dialog.innerHTML='<div class="museum-panel"><div class="museum-toolbar"><span id="museum-title"></span><button class="museum-close" type="button">返回展厅 ×<small lang="en">Back to gallery</small></button></div><iframe title="展厅互动" allow="fullscreen" allowtransparency="true"></iframe></div>';
document.body.append(dialog);
const iframe=dialog.querySelector('iframe'), panel=dialog.querySelector('.museum-panel'), title=dialog.querySelector('#museum-title'), closeBtn=dialog.querySelector('.museum-close');
let active=null,lastPin=null, frame=null;
// First-to-second gallery doorway: modeled divider runs through z 36.38–37.32,
// ends at x 1.87; the open passage is to its right. Trigger slightly past
// its inner face, not when merely approaching or looking at the doorway.
const invitationGate=Object.freeze({z:36.12,minX:1.9,maxX:6.6});
let invitationShown=false,invitationClosed=false,invitationGuest='',reopenInvitation=false;
const reviewBtn=document.createElement('button');
reviewBtn.id='museum-invitation-review';reviewBtn.type='button';reviewBtn.hidden=true;
reviewBtn.setAttribute('aria-label','查看我的邀请函 / View my invitation');
reviewBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="m3 6 9 7 9-7M3 19l6-6m12 6-6-6"/></svg><span>查看邀请函<small lang="en">My invitation</small></span>';
document.body.append(reviewBtn);
function syncReview(){reviewBtn.hidden=!invitationClosed||!!active;}
reviewBtn.addEventListener('click',()=>{if(!active&&invitationClosed){const spec=specs.find(s=>s.id==='invitation');open(spec,reviewBtn,true);}});
function crossesInvitationGate(from,to){
 if(from.z<=invitationGate.z || to.z>invitationGate.z)return false;
 const t=(from.z-invitationGate.z)/(from.z-to.z);
 const x=from.x+(to.x-from.x)*t;
 return x>=invitationGate.minX&&x<=invitationGate.maxX;
}
function close(){
 if(!active)return; if(active.id==='invitation')invitationClosed=true;active=null;reopenInvitation=false;syncReview();dialog.hidden=true;dialog.classList.remove('exhibit','invitation','sandtable');iframe.removeAttribute('src');window.__museumInteractionOpen=false;panel.style.left='';panel.style.top='';if(lastPin&&!lastPin.hidden)lastPin.focus({preventScroll:true});lastPin=null;
}
function open(spec,button,revisit=false){
 if(active) close();
 if(spec.id==='invitation'){invitationShown=true;reopenInvitation=revisit&&!!invitationGuest;}
 active=spec;lastPin=button||null;syncReview();window.__museumInteractionOpen=true;window.dispatchEvent(new Event('museum:interaction-open'));
 title.textContent=spec.label+' · '+spec.en;dialog.classList.toggle('exhibit',spec.kind==='exhibit');dialog.classList.toggle('invitation',spec.id==='invitation');dialog.classList.toggle('sandtable',spec.id==='sandtable');dialog.hidden=false;
 iframe.title=spec.label+' | '+spec.en;iframe.src='./interactions/'+spec.url.split('/').map(encodeURIComponent).join('/')+(spec.id==='invitation'?'?v=20261225'+(reopenInvitation?'&revisit=1':''):(spec.id==='sandtable'||spec.kind==='exhibit'?'?v=20261225':''));
 panel.style.left='';panel.style.top='';
 closeBtn.focus({preventScroll:true});
}
window.addEventListener('message',e=>{
 if(active?.id!=='invitation'||e.source!==iframe.contentWindow||e.origin!==location.origin)return;
 if(e.data?.type==='zhou:invitation-confirmed'&&typeof e.data.name==='string'){
  const name=e.data.name.trim();if(name&&name.length<=96)invitationGuest=name;
 }
 if(e.data?.type==='zhou:invitation-accepted')close();
});
closeBtn.addEventListener('click',close);dialog.addEventListener('click',e=>{if(e.target===dialog)close()});
function escape(e){if(e.key==='Escape'&&active){e.preventDefault();close();}}
document.addEventListener('keydown',escape);
iframe.addEventListener('load',()=>{try{
 iframe.contentDocument?.addEventListener('keydown',escape);
 if(active?.id==='invitation'&&reopenInvitation&&invitationGuest)iframe.contentWindow?.postMessage({type:'zhou:invitation-reopen',name:invitationGuest},location.origin);
 }catch{}});
for(const spec of specs){
 if(spec.automatic)continue;
 const b=document.createElement('button');b.type='button';b.className='museum-pin';b.hidden=true;b.dataset.interaction=spec.id;b.setAttribute('aria-label',spec.label+' | '+spec.en);b.innerHTML='<span class="dot" aria-hidden="true"></span><span class="label"></span>';b.querySelector('.label').textContent=spec.label;const en=document.createElement('small');en.lang='en';en.textContent=spec.en;b.querySelector('.label').append(en);b.addEventListener('click',()=>open(spec,b));pins.append(b);spec.button=b;
}
function start(){
 if(frame)return;const {THREE,camera,scene}=window.__showroom;
 const world=new THREE.Vector3(), view=new THREE.Vector3(), projected=new THREE.Vector3();
 const previousPosition=camera.position.clone();
 const invitation=specs.find(s=>s.id==='invitation');
 for(const spec of specs){spec.anchor=new THREE.Vector3(...spec.pos);if(spec.mesh){const obj=scene.getObjectByName(spec.mesh);if(obj){const box=new THREE.Box3().setFromObject(obj);if(!box.isEmpty()){box.getCenter(spec.anchor);spec.anchor.y=box.max.y+.18;}}}}
 // The red label stays available, and visitors can also tap the actual cut-outs.
 // Distinguish intentional taps from drag-to-look; ignore transparent texels.
 const figureSpecs=specs.filter(s=>s.figures);
 const normalizeName=n=>String(n).replace(/[ ._]/g,'');
 const figureRoots=[];
 scene.traverse(o=>{const key=normalizeName(o.name);const spec=figureSpecs.find(s=>s.figures.includes(key));if(spec)figureRoots.push({object:o,spec});});
 const canvas=window.__showroom.renderer.domElement;
 const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),alphaCache=new WeakMap();
 function opaqueFigureHit(hit){
   const mat=Array.isArray(hit.object.material)?hit.object.material[hit.face?.materialIndex||0]:hit.object.material;
   const map=mat?.map,img=map?.image;
   if(!hit.uv||!img||!img.width||!img.height)return true;
   try{
     let cached=alphaCache.get(map);
     if(!cached||cached.image!==img){
       const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
       const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
       cached={image:img,width:c.width,height:c.height,pixels:ctx.getImageData(0,0,c.width,c.height).data};alphaCache.set(map,cached);
     }
     const uv=map.transformUv(hit.uv.clone());
     const x=Math.min(cached.width-1,Math.max(0,Math.floor(uv.x*cached.width)));
     const y=Math.min(cached.height-1,Math.max(0,Math.floor(uv.y*cached.height)));
     return cached.pixels[(y*cached.width+x)*4+3]>64;
   }catch{return true;}
 }
 let down=null;
 canvas.addEventListener('pointerdown',e=>{
   if(active||window.__museumInteractionOpen||!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0)){down=null;return;}
   down={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
 });
 canvas.addEventListener('pointermove',e=>{if(down?.id===e.pointerId&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>7)down.moved=true;});
 canvas.addEventListener('pointercancel',()=>{down=null;});
 canvas.addEventListener('pointerup',e=>{
   const begin=down;down=null;
   if(!begin||begin.id!==e.pointerId||begin.moved||Math.hypot(e.clientX-begin.x,e.clientY-begin.y)>7||active||window.__museumInteractionOpen)return;
   const rect=canvas.getBoundingClientRect();
   ndc.set((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1);
   ray.setFromCamera(ndc,camera);
   const nearby=figureRoots.filter(f=>camera.position.distanceTo(f.spec.anchor)<f.spec.range);
   const hits=ray.intersectObjects(nearby.map(f=>f.object),true);
   for(const hit of hits){
     if(!opaqueFigureHit(hit))continue;
     let node=hit.object,entry=null;
     while(node&&!entry){entry=nearby.find(f=>f.object===node);node=node.parent;}
     if(entry&&hit.distance<entry.spec.range){open(entry.spec,entry.spec.button);break;}
   }
 });
 tip.hidden=false;
 function draw(){
  frame=requestAnimationFrame(draw);camera.updateMatrixWorld();
  const entering=crossesInvitationGate(previousPosition,camera.position);
  previousPosition.copy(camera.position);
  if(!invitationShown&&!active&&!window.__museumInteractionOpen&&entering&&invitation){
   open(invitation,null);
  }
  for(const spec of specs){
   if(!spec.button)continue;
   world.copy(spec.anchor);view.copy(world).applyMatrix4(camera.matrixWorldInverse); projected.copy(world).project(camera);
   const show=!active && view.z<-.3 && camera.position.distanceTo(world)<spec.range && Math.abs(projected.x)<.94 && Math.abs(projected.y)<.90 && projected.z>=-1 && projected.z<=1;
   spec.button.hidden=!show;
   if(show){spec.button.classList.toggle('label-left',projected.x>.52);spec.button.style.left=((projected.x+1)*innerWidth/2)+'px';spec.button.style.top=((1-projected.y)*innerHeight/2)+'px';}
  }
 }
 draw();
 // Local QA hook only; normal visitors interact with projected points.
 const previewParams=new URLSearchParams(location.search); if(previewParams.has('interactionDebug')){window.__museumInteractions={specs,invitationGate,get invitationShown(){return invitationShown;},open:id=>{const s=specs.find(x=>x.id===id);if(s)open(s,s.button);},close};const preview=specs.find(s=>s.id===previewParams.get('preview'));if(preview)requestAnimationFrame(()=>open(preview,null));}
}
if(window.__showroomReady)start();else window.addEventListener('museum:ready',start,{once:true});
