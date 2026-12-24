// Cinema exchange board: real public notes on a natural cork and wood display.
import { fetchNotes, readCache, normalize, isNote } from './guestbook-data.js?v=2';
const WIDTH=1340, HEIGHT=1480;
const BOARD={x:-7.78,y:6.30,z:-44.50,width:6.70,height:7.40};
function hash(text){let n=2166136261;for(const c of String(text))n=Math.imul(n^c.codePointAt(0),16777619);return n>>>0}
function rand(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function paperPath(c,w,h,r){
 c.beginPath();c.moveTo(0,0);
 for(let x=10;x<w-5;x+=12)c.lineTo(x,r()*5-2);
 c.lineTo(w,0);for(let y=10;y<h-5;y+=12)c.lineTo(w+r()*5-2,y);
 c.lineTo(w,h);for(let x=w-10;x>5;x-=12)c.lineTo(x,h+r()*5-2);
 c.lineTo(0,h);for(let y=h-10;y>5;y-=12)c.lineTo(r()*5-2,y);c.closePath();
}
function fineGrain(c,w,h,seed,strength=.11){
 const r=rand(seed);
 for(let i=0;i<Math.floor(w*h/27);i++){
  c.fillStyle=r()<.5?'rgba(75,41,20,'+strength+')':'rgba(255,244,218,'+strength+')';
  c.fillRect(Math.floor(r()*w),Math.floor(r()*h),1+r()*2,1+r());
 }
}
function cork(c,w,h){
 const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#79523b');g.addColorStop(.55,'#62402c');g.addColorStop(1,'#4e3426');c.fillStyle=g;c.fillRect(0,0,w,h);
 const r=rand(431);
 const colors=['#3e2b2058','#50332669','#69442e82','#a68058a0','#ac89634c','#38251c4b','#855d4099','#946d4b70'];
 for(let i=0;i<65000;i++){
  const x=r()*w,y=r()*h,rx=.6+r()*3.8,ry=.6+r()*2.9;
  c.fillStyle=colors[Math.floor(r()*colors.length)];c.beginPath();c.ellipse(x,y,rx,ry,r()*Math.PI,0,Math.PI*2);c.fill();
 }
 fineGrain(c,w,h,2012,.065);
}
function screw(c,x,y){
 const g=c.createRadialGradient(x-2,y-2,1,x,y,8);g.addColorStop(0,'#f0d7a4');g.addColorStop(.45,'#a98752');g.addColorStop(1,'#51412a');
 c.fillStyle=g;c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fill();c.strokeStyle='#4b3b25aa';c.lineWidth=1.5;c.beginPath();c.moveTo(x-3.5,y+1.6);c.lineTo(x+3.5,y-1.6);c.stroke();
}
function woodRail(c,x,y,w,h,seed=10){
 const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,'#977052');g.addColorStop(.15,'#80583c');g.addColorStop(.8,'#66412d');g.addColorStop(1,'#4b3023');
 c.save();c.shadowColor='#392a1b66';c.shadowBlur=6;c.shadowOffsetY=4;c.fillStyle=g;c.fillRect(x,y,w,h);c.shadowColor='transparent';
 const r=rand(seed);
 c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
 for(let i=0;i<Math.floor(h*1.6);i++){
  const yy=y+r()*h,amp=.5+r()*1.7,freq=.003+r()*.013,phase=r()*5;
  c.strokeStyle=r()<.55?'rgba(120,72,37,'+(r()*.15+.035)+')':'rgba(255,237,192,'+(r()*.18+.04)+')';
  c.lineWidth=.5+r()*.8;c.beginPath();
  for(let dx=0;dx<=w;dx+=12){const sy=yy+Math.sin(dx*freq+phase)*amp;if(dx===0)c.moveTo(x+dx,sy);else c.lineTo(x+dx,sy)}c.stroke();
 }
 c.restore();c.strokeStyle='#74502c66';c.lineWidth=1;c.strokeRect(x+.5,y+.5,w-1,h-1);c.restore();
}
function splitText(c,text,maxWidth,lines){
 const units=String(text).trim().replace(/\s+/g,' ').match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*\s*|[^A-Za-z0-9]/gu)||[];
 const out=[];let current='';
 const push=(word)=>{if(current.trim())out.push(current.trim());current=word.trimStart()};
 for(const unit of units){
  if(c.measureText(current+unit).width<=maxWidth){current+=unit;continue}
  if(c.measureText(unit.trim()).width<=maxWidth){push(unit);if(out.length>=lines)break}
  else{
   for(const ch of Array.from(unit)){
    if(current&&c.measureText(current+ch).width>maxWidth){push(ch);if(out.length>=lines)break}else current+=ch;
   }
   if(out.length>=lines)break;
  }
 }
 if(out.length<lines&&current.trim())out.push(current.trim());
 const joined=out.join('').replace(/\s/g,'');const src=String(text).replace(/\s/g,'');
 if(out.length&&joined.length<src.length){let s=out[out.length-1];while(s&&c.measureText(s+'…').width>maxWidth)s=Array.from(s).slice(0,-1).join('');out[out.length-1]=s+'…'}
 return out;
}
function noteDate(v){const d=new Date(v);return Number.isNaN(d.getTime())?'':d.toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'}).replace(/\//g,'.')}
function brassHook(c,x,y){
 c.save();c.lineCap='round';c.lineJoin='round';
 c.strokeStyle='#6b4c29';c.lineWidth=6;c.beginPath();c.moveTo(x,y-9);c.quadraticCurveTo(x-2,y+5,x+4,y+12);c.stroke();
 c.strokeStyle='#f0cb88';c.lineWidth=2.3;c.beginPath();c.moveTo(x-1,y-9);c.quadraticCurveTo(x-3,y+3,x+4,y+10);c.stroke();
 c.restore();
}
function note(c,n,cx,y,i){
 const seed=hash(n.id||n.text),r=rand(seed);
 const w=185+Math.round(r()*28),h=205+Math.round(r()*22),angle=(r()-.5)*.11;
 c.save();c.translate(cx,y+3);c.rotate(angle);c.translate(-w/2,0);
 paperPath(c,w,h,r);c.shadowColor='#432a1b8c';c.shadowBlur=8;c.shadowOffsetX=4;c.shadowOffsetY=6;
 const colors=[['#eee0c2','#ddc9a6'],['#e8d2ac','#d4b68e'],['#e9dfc6','#cbbd9e'],['#e2cb9a','#c5a873']];
 const color=colors[i%colors.length];const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,color[0]);g.addColorStop(1,color[1]);c.fillStyle=g;c.fill();c.shadowColor='transparent';
 c.save();c.clip();fineGrain(c,w,h,seed,.13);c.restore();
 c.beginPath();c.arc(w/2,10,5.2,0,Math.PI*2);c.fillStyle='#775a3c';c.fill();
 const len=Array.from(n.text).length, size=len<28?30:len<65?26:23, line=size*1.3;
 c.fillStyle='#352b22';c.textAlign='left';c.textBaseline='alphabetic';c.font=size+'px "KaiTi","STKaiti","SimSun",Georgia,serif';
 const maxLines=Math.floor((h-58)/line);splitText(c,n.text,w-25,maxLines).forEach((s,j)=>c.fillText(s,13,39+j*line));
 c.fillStyle='#87694c';c.font='13px Georgia,serif';c.fillText(noteDate(n.createdAt),13,h-13);
 c.strokeStyle='#a04632';c.lineWidth=1;c.strokeRect(w-27,h-29,15,15);c.font='9px "SimSun",serif';c.textAlign='center';c.fillStyle='#a04632';c.fillText('宴',w-19.5,h-18);
 c.restore();brassHook(c,cx,y+2);
}
let textureCache=null;
function boardBase(){
 if(textureCache)return textureCache;
 const b=document.createElement('canvas');b.width=WIDTH;b.height=HEIGHT;const c=b.getContext('2d',{alpha:false});
 cork(c,WIDTH,HEIGHT);
 // Four modest natural-wood rails; open spaces remain natural cork, not digital slots.
 const edge=17;c.strokeStyle='#775036';c.lineWidth=edge;c.strokeRect(edge/2,edge/2,WIDTH-edge,HEIGHT-edge);
 woodRail(c,16,16,WIDTH-32,26,91);woodRail(c,16,HEIGHT-42,WIDTH-32,26,92);
 // Pale paper sign, mounted on timber, with readable ink and a small cinnabar seal.
 woodRail(c,49,60,WIDTH-98,226,71);
 c.fillStyle='#d9c19a';c.fillRect(66,72,WIDTH-132,202);
 fineGrain(c,WIDTH,HEIGHT,781,.065);
 screw(c,78,83);screw(c,WIDTH-78,83);screw(c,78,263);screw(c,WIDTH-78,263);
 c.fillStyle='#352b22';c.textAlign='center';c.textBaseline='alphabetic';
 c.font='700 79px "Songti SC","STSong","SimSun",serif';c.fillText('四方宴语',WIDTH/2,161);
 c.fillStyle='#624b36';c.font='31px Georgia,"Times New Roman",serif';c.fillText('Banquet Traditions Around the World',WIDTH/2,210);
 c.fillStyle='#963d2a';c.lineWidth=3;c.strokeStyle='#963d2a';c.strokeRect(WIDTH-176,119,51,51);c.font='21px "KaiTi","SimSun",serif';c.fillText('宴',WIDTH-150,151);
 c.fillStyle='#5e432d';c.font='27px "Songti SC","SimSun",serif';c.fillText('分享你文化中的宴饮传统',WIDTH/2,251);
 c.fillStyle='#e4cda9';c.font='23px Georgia,serif';c.fillText('Share a feast tradition from your culture.',WIDTH/2,327);
 const rails=[373,621,869,1117];
 rails.forEach((y,i)=>{woodRail(c,40,y,WIDTH-80,38,800+i);screw(c,61,y+18);screw(c,WIDTH-61,y+18)});
 return textureCache=b;
}
function drawBoard(canvas,notes,status='loading'){
 const c=canvas.getContext('2d',{alpha:false});c.drawImage(boardBase(),0,0);
 const recent=notes.slice(-16).reverse(), rails=[373,621,869,1117];
 for(let i=0;i<recent.length;i++){
  const n=recent[i],r=rand(hash(n.id)),row=Math.floor(i/4),col=i%4;
  const cx=207+col*308+(r()-.5)*38,y=rails[row]+26;
  note(c,n,cx,y,i);
 }
 if(!recent.length){
  c.fillStyle='#d8bb91';c.textAlign='center';c.font='29px "Songti SC","SimSun",serif';c.fillText('静候四方宾客的分享',WIDTH/2,720);c.font='23px Georgia,serif';c.fillText('Awaiting traditions from our guests.',WIDTH/2,757);
 }
 c.fillStyle='#e0c599';c.textAlign='center';c.font='23px "Songti SC","SimSun",serif';c.fillText('点击互动点，分享宴饮习俗',WIDTH/2,1401);
 c.font='18px Georgia,serif';c.fillText(status==='offline'?'暂时离线 · Offline, showing last fetched notes':status==='loading'?'连接留言墙中 · Connecting to guestbook':'最新 16 条 · Latest 16 public traditions',WIDTH/2,1428);
}

export function installGuestbookBoard(scene,THREE,camera) {
  if(scene.getObjectByName('museum-guestbook-board'))return;
  const group=new THREE.Group();
  group.name='museum-guestbook-board';
  group.position.set(BOARD.x,BOARD.y,BOARD.z);
  group.rotation.y=Math.PI/2;
  const rear = new THREE.Mesh(new THREE.BoxGeometry(BOARD.width,BOARD.height,.12),new THREE.MeshBasicMaterial({color:0x69462f,toneMapped:false}));
  group.add(rear);
  const canvas=document.createElement('canvas');canvas.width=WIDTH;canvas.height=HEIGHT;
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
  const front=new THREE.Mesh(new THREE.PlaneGeometry(BOARD.width-.016,BOARD.height-.016),new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));
  front.name='guestbook-note-surface';front.position.z=.061;group.add(front);
  scene.add(group);
  let digest='', notes=readCache(), status='loading', busy=false, lastTry=0, revision=0;
  const refresh=()=>{
    const key=JSON.stringify(notes)+status;
    if(key===digest)return;digest=key;drawBoard(canvas,notes,status);texture.needsUpdate=true;
    group.userData.noteCount=notes.length;group.userData.connectionStatus=status;
  };
  const sync=async(force=false)=>{
    if(busy||(!force&&Date.now()-lastTry<19000))return;
    if(!force&&camera&&camera.position.z>-38)return;
    busy=true;lastTry=Date.now();const previousRevision=revision;
    try{const fetched=await fetchNotes();if(previousRevision===revision)notes=fetched;status='online'}
    catch{status='offline'}
    finally{busy=false;refresh()}
  };
  refresh();sync(true);
  setInterval(()=>sync(),3000);
  window.addEventListener('focus',()=>sync(true));
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.data?.type!=='zhou:guestbook-updated')return;
    // The popup sends only a note already confirmed by its successful POST.
    if(isNote(e.data.note)){revision++;notes=normalize([...notes,e.data.note]);status='online';refresh()}
    if(typeof e.data.deletedId==='string'){revision++;notes=notes.filter(n=>n.id!==e.data.deletedId);status='online';refresh()}
    sync(true)
  });
  if(document.fonts?.ready)document.fonts.ready.then(()=>{digest='';refresh()});
  if(new URLSearchParams(location.search).has('interactionDebug'))window.__museumGuestbook={group,canvas,refresh,sync,getNotes:()=>notes};
}
