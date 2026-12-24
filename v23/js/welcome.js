// Native loading progress and introduction; no change to 3D model or interactions.
(() => {
 const home=document.getElementById('museum-welcome'),loading=document.getElementById('loading'),bar=document.getElementById('loading-bar'),server=document.getElementById('load-server-icon'),hint=document.getElementById('hint');
 const params=new URLSearchParams(location.search);
 const skip=params.has('interactionDebug')||params.get('skipWelcome')==='1';
 let entered=false;
 function resize(){const s=Math.min(innerWidth/1920,innerHeight/1080);document.documentElement.style.setProperty('--welcome-scale',s)}
 resize();window.addEventListener('resize',resize);
 // This icon follows the actual percentage filled, not a fake timer.
 function progress(){const n=parseFloat(bar.style.width)||0;server.style.left=(656+Math.max(0,Math.min(569,683*n/100-97)))+'px'}
 new MutationObserver(progress).observe(bar,{attributes:true,attributeFilter:['style']});progress();
 if(!skip){window.__museumInteractionOpen=true;hint.classList.add('hidden')}
 function ready(){
   if(skip){window.__museumInteractionOpen=false;return}
   home.hidden=false;
   home.focus({preventScroll:true});
 }
 function enter(e){
   if(e?.type==='keydown'&&!['Enter',' '].includes(e.key))return;
   if(e?.type==='keydown')e.preventDefault();
   if(home.hidden||entered||!window.__showroomReady)return;
   entered=true;home.classList.add('entering');
   window.dispatchEvent(new Event('museum:entered'));
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   setTimeout(()=>{home.hidden=true;window.__museumInteractionOpen=false;hint.classList.remove('hidden');setTimeout(()=>hint.classList.add('hidden'),9000)},reduced?0:600);
 }
 home.addEventListener('click',enter);home.addEventListener('keydown',enter);
 if(window.__showroomReady)ready();else window.addEventListener('museum:ready',ready,{once:true});
})();
