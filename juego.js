
const cv=document.getElementById('c'); let ctx=cv.getContext('2d');
function pintaEn(g,f){ const a=ctx; ctx=g; try{ f(); } finally{ ctx=a; } }   // dibuja en otro lienzo con las mismas funciones
let W=960,H=540,DPR=1,groundY=432;
let platforms=[];
const view={ox:0,oy:0,dw:960,dh:540,scale:1};
const GROUND_FRAC=0.865;
const PLAT_SINK=0.004; // pies justo sobre el borde superior del musgo
// plataformas del nuevo fondo 16:9: [x0, y(superficie), x1] en fracciones
const PLATDEF=[[0.439,0.245,0.561],[0.202,0.415,0.328],[0.672,0.425,0.798],[0.439,0.585,0.561],[0.242,0.690,0.368],[0.632,0.690,0.758]];
const TILES=1;            // una sola pantalla (sin scroll)
let WORLD_W=960, TILE_W=960;
const cam={x:0};
function computeView(){
  // El mapa SIEMPRE se ve completo: nunca se recorta. En horizontal llena la pantalla
  // (estirando un poco si la proporción no es 16:9); en vertical queda centrado.
  const dw=Math.min(W,H*2.4), dh=Math.min(H,dw/1.4);
  view.dw=dw; view.dh=dh; view.ox=(W-dw)/2; view.oy=(H-dh)/2;
  TILE_W=view.dw; WORLD_W=view.dw;   // el mundo = una pantalla
  groundY=view.oy+GROUND_FRAC*view.dh;
  platforms=[];
  for(const p of PLATDEF){
    platforms.push({x0:view.ox+p[0]*view.dw, y:view.oy+(p[1]+PLAT_SINK)*view.dh, x1:view.ox+p[2]*view.dw});
  }
}

// ---------- assets ----------
const PUDU={idle:4,run:6,jump:4,atk:6,atkup:6,atkdn:6,hurt:3,win:4,cast:4};
const TRA={idle:4,walk:10,axe:6,gaze:4,rays:4,roots:6,hit:4,stun:4,defeat:5};
const FX={beam:5,spark:4,aura:4,leaf:4,thorn:5,branch:5};
const BASE=300; // standing height sprites were scaled to
const PI={}, TI={}, FI={}, BG=new Image();
let loaded=0, total=2;
for(const s in PUDU){ total+=PUDU[s]; }
for(const s in TRA){ total+=TRA[s]; }
for(const s in FX){ total+=FX[s]; }
function L(dir,store,sets){ for(const s in sets){ store[s]=[]; for(let i=0;i<sets[s];i++){ const im=new Image(); im.onload=()=>loaded++; im.onerror=()=>loaded++; im.src=ASSETS[dir+'/'+s+'_'+i+'.webp']; store[s].push(im);} } }
L('sprites/pudu',PI,PUDU); L('sprites/trauco',TI,TRA); L('sprites/fx',FI,FX);
BG.onload=()=>loaded++; BG.onerror=()=>loaded++; BG.src=ASSETS['bg.webp'];
const AXEIMG=new Image(); AXEIMG.onload=()=>loaded++; AXEIMG.onerror=()=>loaded++; AXEIMG.src=ASSETS['sprites/trauco/axethrow.webp'];

// ---------- sonido ----------
let AC=null, master=null, noiseBuf=null, hum=null, muted=false, nextNote=0, noteI=0;
function initAudio(){ if(AC){ AC.resume(); return; } const C=window.AudioContext||window.webkitAudioContext; if(!C) return;
  AC=new C(); master=AC.createGain(); master.gain.value=muted?0:0.55; master.connect(AC.destination);
  noiseBuf=AC.createBuffer(1,AC.sampleRate,AC.sampleRate); const d=noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  const o=AC.createOscillator(), g=AC.createGain(), f=AC.createBiquadFilter(); o.type='sawtooth'; f.type='lowpass'; f.frequency.value=900; g.gain.value=0; o.connect(f); f.connect(g); g.connect(master); o.start(); hum={o,g}; }
function tone(f0,f1,dur,vol,type,delay){ const t=AC.currentTime+(delay||0), o=AC.createOscillator(), g=AC.createGain(); o.type=type||'sine';
  o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(vol,t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+dur); o.connect(g); g.connect(master); o.start(t); o.stop(t+dur+0.02); }
function noise(f0,f1,dur,vol,type){ const t=AC.currentTime, n=AC.createBufferSource(), f=AC.createBiquadFilter(), g=AC.createGain(); n.buffer=noiseBuf; f.type=type||'bandpass';
  f.frequency.setValueAtTime(f0,t); f.frequency.exponentialRampToValueAtTime(f1,t+dur); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur); n.connect(f); f.connect(g); g.connect(master); n.start(t,Math.random()*0.4,dur); }
function sfx(k){ if(!AC||muted) return;
  if(k==='swing') noise(900,3200,0.14,0.35);
  else if(k==='hit'){ tone(190,55,0.16,0.7,'triangle'); noise(2400,500,0.10,0.4); }
  else if(k==='crit'){ tone(520,1560,0.16,0.5,'square'); tone(1560,1040,0.22,0.3,'triangle',0.08); }
  else if(k==='wave'){ noise(1200,4200,0.3,0.35); tone(520,1040,0.25,0.18,'triangle'); }
  else if(k==='tink') tone(700,500,0.07,0.2,'square');
  else if(k==='jump') tone(300,560,0.12,0.18);
  else if(k==='dash') noise(500,2500,0.18,0.3);
  else if(k==='hurt') tone(420,90,0.3,0.45,'sawtooth');
  else if(k==='throw') noise(300,1400,0.3,0.4);
  else if(k==='beam'){ tone(180,900,0.5,0.25,'sawtooth'); noise(3000,1200,0.5,0.2); }
  else if(k==='rootwarn') tone(90,140,0.35,0.25,'triangle');
  else if(k==='root'){ noise(900,80,0.35,0.7,'lowpass'); tone(120,40,0.3,0.5,'triangle'); }
  else if(k==='deflect'){ tone(880,1320,0.25,0.35,'triangle'); tone(1320,1760,0.3,0.25,'sine',0.06); }
  else if(k==='alert'){ tone(990,990,0.08,0.2,'square'); tone(1320,1320,0.1,0.2,'square',0.09); }
  else if(k==='stun'){ tone(160,40,0.5,0.8,'triangle'); noise(3000,200,0.4,0.5); }
  else if(k==='win') [523,659,784,1047].forEach((f,i)=>tone(f,f,0.6,0.3,'triangle',i*0.16));
  else if(k==='lose') [392,330,262,196].forEach((f,i)=>tone(f,f,0.55,0.3,'sine',i*0.2));
  else if(SFX_EXTRA[k]) SFX_EXTRA[k](); }
function audioTick(){ if(!AC) return;
  const a=flyers[0]; let v=0;
  if(a&&state==='play'){ const d=Math.hypot(a.x-player.x,a.y-player.y)/view.dw, near=Math.max(0,1-d*1.8); v=0.03+0.16*near; hum.o.frequency.setTargetAtTime(90+240*near,AC.currentTime,0.05); }
  hum.g.gain.setTargetAtTime(muted?0:v,AC.currentTime,0.05);
  musicTick(); }
function toggleMute(){ muted=!muted; if(master) master.gain.value=muted?0:0.55; muteBtn.textContent=muted?'🔇':'🔊'; }
const muteBtn=document.createElement('button'); muteBtn.textContent='🔊'; muteBtn.setAttribute('aria-label','Sonido');
muteBtn.style.cssText='position:fixed;top:10px;right:10px;z-index:20;font-size:20px;background:rgba(0,0,0,.4);border:0;border-radius:8px;padding:4px 8px;cursor:pointer';
const menuBtn=document.createElement('button'); menuBtn.textContent='☰'; menuBtn.setAttribute('aria-label','Menú');
menuBtn.style.cssText='position:fixed;top:10px;right:56px;z-index:20;font-size:20px;color:#fff;background:rgba(0,0,0,.4);border:0;border-radius:8px;padding:4px 10px;cursor:pointer';
menuBtn.onclick=e=>{ e.preventDefault(); menuBtn.blur(); if(state==='play'||state==='level') goMenu(); }; document.body.appendChild(menuBtn);
addEventListener('keydown',e=>{ if(e.key==='Escape'&&!e.repeat){ if(state==='play'||state==='level') goMenu(); else if(state==='pause') resumeGame(); } });
muteBtn.onclick=e=>{ e.preventDefault(); initAudio(); toggleMute(); muteBtn.blur(); }; document.body.appendChild(muteBtn);
addEventListener('keydown',e=>{ if(e.key.toLowerCase()==='m'&&!e.repeat) toggleMute(); });
for(const ev of ['pointerdown','keydown','touchend']) addEventListener(ev,initAudio,{passive:true});

// ---------- progreso RPG (se guarda en este navegador) ----------
const STATS={vel:{n:'Velocidad',d:'Corres más rápido y el dash se recarga antes'},
  agi:{n:'Agilidad',d:'Saltas más alto y atacas más rápido'},
  fue:{n:'Fuerza',d:'La espada sube más la barra'},
  mag:{n:'Magia',d:'Curas antes y más barato (nivel 3: 2 corazones). Las hojas pegan más'}};
const STAT_MAX=5;
let nextStage=0;
let hero={lvl:1,xp:0,wins:0,stage:0,vel:0,agi:0,fue:0,mag:0,m0:0,m1:0,m2:0,m3:0,m4:0,m5:0,m6:0,m7:0,don:0,prologo:0,guia:0,test:0,bal:0,cam:0};
const statMax=()=>STAT_MAX;
try{ const h=JSON.parse(localStorage.getItem('pudu_hero')); if(h) for(const k in hero) if(Number.isFinite(h[k])) hero[k]=h[k]; }catch(e){}
if(hero.test){ hero.vel=hero.agi=hero.fue=hero.mag=0; hero.test=0; try{ localStorage.setItem('pudu_hero',JSON.stringify(hero)); }catch(e){} }   // limpia el antiguo modo de puntos infinitos
if(!hero.bal){ hero.vel=hero.agi=0; hero.bal=1; try{ localStorage.setItem('pudu_hero',JSON.stringify(hero)); }catch(e){} }   // velocidad y agilidad ahora cuestan 2: se devuelven los puntos
if(!hero.cam){ hero.cam=1; try{ localStorage.setItem('pudu_hero',JSON.stringify(hero)); }catch(e){} }   // partidas antiguas: 'Jugar' había quedado pegado en el Trauco
function saveHero(){ try{ localStorage.setItem('pudu_hero',JSON.stringify(hero)); }catch(e){} }
const xpNeed=()=>150+50*hero.lvl;
const COSTO={vel:2,agi:2,fue:1,mag:1};
const spent=()=>Object.keys(COSTO).reduce((s,k)=>s+hero[k]*COSTO[k],0);
const freePts=()=>Math.max(0,hero.lvl-1-spent());
function addXP(n){ let ups=0; hero.xp+=n; while(hero.xp>=xpNeed() && hero.lvl<21){ hero.xp-=xpNeed(); hero.lvl++; ups++; } saveHero(); return ups; }
// valores que dependen de los puntos (una sola fórmula para el juego y para la pantalla)
function values(h){ return { vel:1+0.035*h.vel, dashCD:Math.max(16,Math.round(40*(1-0.07*h.vel))), jump:1+0.022*h.agi,
  atkT:Math.max(10,Math.round(22-1.6*h.agi)), sword:1+0.10*h.fue, leaf:(1+0.15*h.mag)*(h.don?1.2:1),
  healT:Math.max(10,Math.round(46*(1-0.08*h.mag))), healCost:Math.max(20,60-4*h.mag), heal:h.mag>=3?2:1 }; }
function applyStats(){ const v=values(hero); PSPD*=v.vel; DASH_CD=v.dashCD; JUMPV*=v.jump; ATK_T=v.atkT; HEAL_TIME=v.healT; HEAL_COST=v.healCost; }
function refreshStats(){ PSPD=view.dw*0.0043; JUMPV=view.dh*0.0258; applyStats(); }
const gain=x=>{ const a=equilibrio; equilibrio=Math.min(EQUIL_WIN, equilibrio+x/(1+0.2*Math.min(hero.wins,5))); return equilibrio-a; };  // cada victoria: el Trauco se resiste más
// ---------- golpes críticos y números de daño ----------
const CRIT_MULT=1.8;
const critChance=pts=>0.10+0.02*pts;
function roll(pts){ return Math.random()<critChance(pts); }
const NUM={sword:['#ffffff','#3a2b10'], leaf:['#6fd0ff','#08263f'], axe:['#d9a8ff','#2a0f45'], pact:['#ffe27a','#4a3300'], crit:['#ff9a2e','#4a1200'], heal:['#7dff9c','#06361a'], hurt:['#ff5c5c','#3a0000'], ess:['#b6f5d8','#0d3326']};
function num(x,y,text,type,big){ fx.push({set:'_num',x:x+(Math.random()-0.5)*player.h*0.4,y,text,type,big:big||1,t:0,life:big>1.2?62:48,n:1}); }
function dmgNum(x,y,amount,type,crit){ const n=Math.max(1,Math.round(amount)); if(crit){ num(x,y,n+'!','crit',1.55); num(x,y-boss.h*0.24,'¡CRÍTICO!','crit',0.8); shake=Math.max(shake,14); sfx('crit'); } else num(x,y,''+n,type,type==='pact'?1.4:1); }
let back='startScreen', paused=false, pausedFrom='play';
const SCREENS=['startScreen','mapScreen','howScreen','statsScreen','endScreen'];
function show(id){ for(const k of SCREENS) document.getElementById(k).classList.toggle('hidden',k!==id); }
function openStats(from){ back=from; show('statsScreen'); renderStats(); }
function openMap(){ back='startScreen'; const list=document.getElementById('mapList');
  const names=STAGES.map((d,i)=>(i+1)+'. '+d.name).concat((STAGES.length+1)+'. El Trauco');
  list.innerHTML=names.map((n,i)=>{ const open=true; return '<button class="etapa" data-s="'+i+'"'+(open?'':' disabled')+'>'+(open?'':'🔒 ')+n+(i<STAGES.length?' <span style="color:#ffe58a">'+[1,2,4].map(b=>(hero['m'+i]&b)?'★':'☆').join('')+'</span>':'')+'</button>'; }).join(''); show('mapScreen'); }
function playStage(i){ paused=false; if(i==='sala'){ reset(); lvStart(i); } else if(i<STAGES.length){ reset(); lvStart(i); } else startGame(); }
function openHow(){ back='startScreen'; show('howScreen'); }
function goBack(){ show(back); labelMenu(); }
function goMenu(){ if(state==='play'||state==='level'){ pausedFrom=state; state='pause'; paused=true; for(const k in keys) keys[k]=false; } else if(state==='end'){ state='start'; paused=false; } else if(state==='winning') return; show('startScreen'); labelMenu(); }
function resumeGame(){ paused=false; state=pausedFrom; refreshStats(); if(state==='level') player.h=view.dh/12*1.7; else player.h=Math.round(view.dh*0.135); show(null); }
function labelMenu(){ const f=freePts();
  document.getElementById('startScreen').classList.toggle('portada',!paused);
  document.querySelector('.marca').classList.toggle('hidden',paused);
  let donde=''; if(!paused) try{ const i=Math.min(hero.stage||0,STAGES.length); donde='<small>Etapa '+(i+1)+' · '+(i<STAGES.length?STAGES[i].name:'El Trauco')+'</small>'; }catch(e){}   // STAGES se define más abajo: en la primera llamada aún no existe
  document.getElementById('startBtn').innerHTML=(paused?'Continuar':'Jugar')+donde;
  document.getElementById('restartBtn').classList.toggle('hidden',!paused);
  document.getElementById('stats1').textContent='Ecco · Nv '+hero.lvl+(f?' ('+f+' puntos)':''); }
function statText(k){ const v=values(hero), pct=x=>Math.round(x*100)+'%', seg=t=>(t/60).toFixed(2).replace('.',',')+' s';
  if(k==='vel') return 'Carrera '+pct(v.vel)+' · dash cada '+seg(v.dashCD);
  if(k==='agi') return 'Altura de salto '+pct(v.jump*v.jump)+' · un golpe cada '+seg(v.atkT);
  if(k==='fue') return 'Daño de la espada '+pct(v.sword)+' · crítico '+pct(critChance(hero.fue));
  return 'Hojas '+pct(v.leaf)+' · crítico '+pct(critChance(hero.mag))+' · curar: '+v.healCost+' de esencia, '+seg(v.healT)+', '+v.heal+(v.heal>1?' corazones':' corazón'); }
function renderStats(){ const f=freePts(), max=statMax();
  if(PI.idle&&PI.idle[0]) document.getElementById('puduImg').src=PI.idle[0].src;
  document.getElementById('lvlText').innerHTML='Nivel <b>'+hero.lvl+'</b> · Puntos: <b style="color:#ffe58a">'+f+'</b><br>Experiencia '+hero.xp+' / '+xpNeed()+
    (hero.wins?'<br><small>Victorias: '+hero.wins+' (el Trauco se resiste más)</small>':'');
  document.getElementById('xpFill').style.width=Math.min(100,hero.xp/xpNeed()*100)+'%';
  document.getElementById('statList').innerHTML=Object.keys(STATS).map(k=>'<div class="stat"><div><b>'+STATS[k].n+'</b>'+(COSTO[k]>1?' <small>(cuesta '+COSTO[k]+' puntos)</small>':'')+' <span class="pips">'+hero[k]+' / '+max+'</span><br><small>'+statText(k)+'</small></div><span class="pm">'+
    '<button data-k="'+k+'" data-d="-1" aria-label="Bajar '+STATS[k].n+'"'+(hero[k]<1?' disabled':'')+'>−</button>'+
    '<button data-k="'+k+'" data-d="1" aria-label="Subir '+STATS[k].n+'"'+(f<COSTO[k]||hero[k]>=max?' disabled':'')+'>+</button></span></div>').join(''); }
function addPoint(k,d){ if(d>0 && (freePts()<COSTO[k]||hero[k]>=statMax())) return; hero[k]=Math.max(0,hero[k]+d); saveHero(); renderStats(); }
function eraseHero(){ if(!eraseHero.armed){ eraseHero.armed=true; document.getElementById('eraseBtn').textContent='Toca otra vez para borrar'; setTimeout(()=>{ eraseHero.armed=false; document.getElementById('eraseBtn').textContent='Borrar progreso'; },3000); return; }
  eraseHero.armed=false; Object.assign(hero,{lvl:1,xp:0,wins:0,stage:0,vel:0,agi:0,fue:0,mag:0,m0:0,m1:0,m2:0,m3:0,m4:0,m5:0,m6:0,m7:0,don:0}); saveHero(); document.getElementById('eraseBtn').textContent='Borrar progreso'; renderStats(); }

// ---------- input ----------
const keys={};
addEventListener('keydown',e=>{const k=e.key.toLowerCase();
  const rep=e.repeat; keys[k]=true;
  if([' ','arrowleft','arrowright','arrowup','arrowdown'].includes(k))e.preventDefault();
  if(rep) return; // evita auto-repeat en acciones
  if(k==='j')atkPress(); if(k==='i')wavePress(); if(k==='o')sandPress(); if(k===' '||k==='w'||k==='arrowup'){ jumpKey=k; jumpPress(); }
  if(k==='k'||k==='shift')dashPress();});
addEventListener('keyup',e=>{const k=e.key.toLowerCase(); keys[k]=false; if(k===jumpKey) jumpRelease();});
// joystick flotante: aparece donde pones el pulgar, y la velocidad depende de cuánto lo empujas
let stickX=0, stickV=[0,0], aimShot=null;
// dirección de las hojas: dedo deslizado desde el botón (ángulo exacto) > rueda > flechas > al frente
function aimVec(face,onGround,touch){ let x=0,y=0;
  if(aimShot){ [x,y]=aimShot; aimShot=null; if(onGround&&y>0.35) return [x<0?-1:(x>0?1:face),0]; return [x,y]; }
  if(Math.hypot(stickV[0],stickV[1])>0.35){ x=stickV[0]; y=stickV[1]; }
  else { x=((keys.arrowright||keys.d)?1:0)-((keys.arrowleft||keys.a)?1:0); y=((keys.arrowdown||keys.s)?1:0)-((keys.arrowup||keys.w)?1:0); }
  if(!x&&!y) return [face,0];
  const a=Math.round(Math.atan2(y,x)/(Math.PI/4))*(Math.PI/4); x=Math.round(Math.cos(a)*1000)/1000; y=Math.round(Math.sin(a)*1000)/1000;
  if(onGround&&y>0){ y=0; x=x?Math.sign(x):face; }
  return [x,y]; }
const moveMag=()=>stickX?Math.abs(stickX):1;
const AIRE=1.16;   // en el aire se avanza más rápido y a fondo hacia donde apunte la rueda
(()=>{ const zone=document.getElementById('stickZone'), base=document.getElementById('stick'), knob=document.getElementById('knob'), R=44;
  let id=null, ox=0, oy=0, up=false, bajo=0, alto=0;
  const set=(k,v)=>{ keys[k]=v; };
  function move(e){ let dx=e.clientX-ox, dy=e.clientY-oy; const d=Math.hypot(dx,dy);
    if(d>R){ ox+=dx*(d-R)/d; oy+=dy*(d-R)/d; dx*=R/d; dy*=R/d; place(); }           // el aro sigue al pulgar
    knob.style.transform='translate('+dx+'px,'+dy+'px)';
    const nx=dx/R, ny=dy/R, ax=Math.abs(nx); stickV=[nx,ny];
    stickX=ax>0.15?Math.sign(nx)*Math.min(1,0.4+(ax-0.15)/0.5*0.6):0;
    set('arrowright',stickX>0); set('arrowleft',stickX<0); set('arrowup',ny<-0.6); set('arrowdown',ny>0.65);
    // empujar la rueda hacia arriba = saltar (mantener = salto alto; soltar y volver a subir = doble salto)
    const y=e.clientY;
    if(!up){ bajo=Math.max(bajo,y); if((ny<-0.36&&bajo-y>8)||(bajo-y>13&&ny<-0.08)){ up=true; alto=y; jumpKey='touch'; jumpPress(); } }
    else { alto=Math.min(alto,y); if(ny>-0.2||y-alto>16){ up=false; bajo=y; if(ny>0.35) jumpRelease(); else jumpKey=null; } } }   // girar la rueda no corta el salto; tirarla hacia abajo sí
  function place(){ const r=zone.getBoundingClientRect(); base.style.left=(ox-r.left-64)+'px'; base.style.bottom=(r.bottom-oy-64)+'px'; }
  function end(e){ if(e&&e.pointerId!==id) return; id=null; stickX=0; stickV=[0,0]; ['arrowright','arrowleft','arrowup','arrowdown'].forEach(k=>set(k,false));
    if(up){ up=false; jumpKey=null; } knob.style.transform=''; base.classList.remove('on'); base.style.left=''; base.style.bottom=''; }
  zone.addEventListener('pointerdown',e=>{ e.preventDefault(); if(id!==null) return; id=e.pointerId; zone.setPointerCapture(id); ox=e.clientX; oy=e.clientY; bajo=e.clientY; base.classList.add('on'); place(); move(e); });
  zone.addEventListener('pointermove',e=>{ if(e.pointerId===id) move(e); });
  zone.addEventListener('pointerup',end); zone.addEventListener('pointercancel',end); zone.addEventListener('lostpointercapture',end);
  addEventListener('blur',()=>end()); })();
function bindTouch(id,on,off,aim){const el=document.getElementById(id); let pid=null, x0=0, y0=0, rep=0;
  el.addEventListener('pointerdown',e=>{ e.preventDefault(); if(pid!==null) return; pid=e.pointerId; el.setPointerCapture(pid); x0=e.clientX; y0=e.clientY; el.classList.add('on');
    if(navigator.vibrate){ try{ navigator.vibrate(8); }catch(_){} } on(); if(aim) rep=setInterval(on,330); });   // mantener = seguir golpeando
  if(aim) el.addEventListener('pointermove',e=>{ if(e.pointerId!==pid) return; const dx=e.clientX-x0, dy=e.clientY-y0; if(Math.hypot(dx,dy)<22) return; aim(Math.abs(dy)>Math.abs(dx)?(dy<0?'up':'down'):(dx<0?'left':'right')); });
  const end=e=>{ if(e.pointerId!==pid) return; pid=null; clearInterval(rep); el.classList.remove('on'); off&&off(); };
  el.addEventListener('pointerup',end); el.addEventListener('pointercancel',end); el.addEventListener('lostpointercapture',end); }
// deslizar el dedo desde la espada dirige el golpe
function aimSwipe(d){
  if(inLevel()){ const p=LV.p; if(d==='left'||d==='right'){ p.face=d==='left'?-1:1; if(p.atk>0&&p.atk<10) p.atkDir='side'; }
      else if(p.atk>0&&p.atk<10&&(d==='up'||!p.on)) p.atkDir=d; }
  else if(state==='play'&&player.attacking&&player.atkT<8){ if(d==='left'||d==='right'){ player.face=d==='left'?-1:1; player.atkDir='side'; } else if(d==='up'||!player.onGround) player.atkDir=d; } }
bindTouch('t-atk',()=>atkPress(true),null,aimSwipe);
// hojas: toque = dispara según la rueda; deslizar el dedo desde el botón = las lanza hacia donde deslizas
(()=>{ const el=document.getElementById('t-wave'); let pid=null, x0=0, y0=0, ya=false;
  const lanzar=(dx,dy)=>{ ya=true; if(Math.hypot(dx,dy)>14){ trazoInicio(x0,y0); trazoPunto(x0+dx*1.6,y0+dy*1.6); } lanzarHojas(dx,dy); };
  el.addEventListener('pointerdown',e=>{ e.preventDefault(); if(pid!==null) return; pid=e.pointerId; el.setPointerCapture(pid); x0=e.clientX; y0=e.clientY; ya=false; aimShot=null; el.classList.add('on'); if(navigator.vibrate){ try{ navigator.vibrate(8); }catch(_){} } });
  el.addEventListener('pointermove',e=>{ if(e.pointerId!==pid||ya) return; const dx=e.clientX-x0, dy=e.clientY-y0; if(Math.hypot(dx,dy)>=26) lanzar(dx,dy); });   // deslizada larga: sale al tiro
  el.addEventListener('pointerup',e=>{ if(e.pointerId!==pid) return; pid=null; el.classList.remove('on'); if(!ya) lanzar(e.clientX-x0,e.clientY-y0); });
  const cancel=e=>{ if(e.pointerId!==pid) return; pid=null; el.classList.remove('on'); };
  el.addEventListener('pointercancel',cancel); el.addEventListener('lostpointercapture',cancel); })();
bindTouch('t-dash',()=>dashPress());
bindTouch('t-sand',()=>{ keys['o']=true; sandPress(); },()=>keys['o']=false);
bindTouch('t-heal',()=>keys['l']=true,()=>keys['l']=false);
addEventListener('contextmenu',e=>e.preventDefault());

// ---------- state ----------
let state='start', time=0, hitstop=0, shake=0, slowmo=0;
let GRAV=0.78,JUMPV=16,PSPD=5,ASPD=3,DSPD=1.4,VSPD=5,PGRAV=0.4;
let DASH_SPD=14, DASH_T=11, DASH_CD=26, POGO_V=15;   // se recalculan en resize según tamaño
const WAVE_COST=20, ESENCIA_SOLA=40;
let waves=[], branches=[], noEs=0;
const BUF=10; let ATK_T=22;                         // duración del golpe y memoria de botón (en cuadros)
let buf={atk:0,dash:0,wave:0,jump:0,touch:false}, runT=0, banner=null, jumpKey=null;
const ESENCIA_MAX=100, ESENCIA_PER_HIT=24; let HEAL_COST=60, HEAL_TIME=46;
const player={x:140,y:432,vx:0,vy:0,h:150,face:1,onGround:true,coyote:0,st:'idle',animT:0,attacking:false,atkT:0,atkHit:false,atkDir:'side',hurt:0,vida:5,inv:0,dropT:0,
  jumps:0,dashing:false,dashT:0,dashCD:0,dashDir:1,esencia:0,healing:false,healT:0};
let trail=[]; // estelas del dash
const boss={x:760,y:432,h:230,face:-1,phase:'idle',t:70,dur:1,poise:0,hitT:0,atype:'',jumpCD:0,vy:0,onGround:true,defT:0,moving:false,_px:760,fade:0,fadeFrame:null,retSet:null,retN:0,backoff:0,enraged:false,landX:null,leapHit:false,vx:0,walkPhase:0};
const BOSS_FOOT=0.012; // fracción de boss.h que los pies se hunden sobre las rumas
const POISE_MAX=3;
let roots=[], rootsSeq=null, flyers=[], cross=null;
let fx=[], beam=null, axeProj=null, equilibrio=0; const EQUIL_WIN=100;
let winSeq=0;

function resize(){
  DPR=Math.min(window.devicePixelRatio||1,2);
  W=window.innerWidth; H=window.innerHeight;
  cv.width=Math.round(W*DPR); cv.height=Math.round(H*DPR);
  cv.style.width=W+'px'; cv.style.height=H+'px'; ctx.setTransform(DPR,0,0,DPR,0,0);
  computeView();
  GRAV=view.dh*0.00150; JUMPV=view.dh*0.0258; PSPD=view.dw*0.0043; ASPD=view.dw*0.00306; DSPD=view.dw*0.00146; VSPD=view.dw*0.0040;
  PGRAV=GRAV*0.59; // gravedad del pudú (salto más largo, misma velocidad de salida)
  DASH_SPD=view.dw*0.01466; DASH_T=14; DASH_CD=40; POGO_V=view.dh*0.026;  // +40% distancia
  applyStats();
  player.h=Math.round(view.dh*0.135); boss.h=Math.round(view.dh*0.225);  // más pequeños = vista más lejana
  if(player.onGround && player.y>groundY-2) player.y=groundY;
  if(boss.onGround) boss.y=groundY; boss.x=Math.min(boss.x,view.ox+view.dw-80);
}
addEventListener('resize',resize); addEventListener('orientationchange',()=>setTimeout(resize,200));

function reset(){
  LV=null; resize(); sand={have:false,pile:null,wait:90,shot:null,hold:0,hinted:false}; awarded=false;
  player.x=view.ox+view.dw*0.22;player.y=groundY;player.vx=0;player.vy=0;player.face=1;player.onGround=true;player.coyote=0;player.st='idle';
  player.attacking=false;player.casting=false;player.atkT=0;player.atkHit=false;player.atkDir='side';player.vida=5;waves=[];branches=[];boss.rootIdx=0;noEs=0;boss.stage=1;runT=0;banner=null;buf={atk:0,dash:0,wave:0,jump:0,touch:false};player.jumpCut=false;player.inv=0;player.hurt=0;player.dropT=0;player.h=Math.round(view.dh*0.135);
  player.jumps=0;player.dashing=false;player.dashT=0;player.dashCD=0;player.esencia=ESENCIA_SOLA;player.healing=false;player.healT=0;trail=[];
  cam.x=0;
  boss.x=view.ox+view.dw*0.70;boss.y=groundY;boss.vy=0;boss.face=-1;boss.phase='idle';boss.t=70;boss.poise=0;boss.hitT=0;
  boss.atype='';boss.jumpCD=0;boss.onGround=true;boss.h=Math.round(view.dh*0.225);boss.defT=0;boss.enraged=false;boss.landX=null;boss.leapHit=false;boss.vx=0;boss.walkPhase=0;boss.swungHit=false;boss.sinceAtk=0;boss.sinceThrow=120;boss.jump=null;player.sup=null;
  fx=[];beam=null;roots=[];rootsSeq=null;flyers=[];cross=null;boss.axeIdx=0;axeProj=null;equilibrio=0;time=0;hitstop=0;shake=0;slowmo=0;winSeq=0;
}
function doJump(){ if(inLevel()) return false; const released=jumpKey===null;
  if(player.onGround||player.coyote>0){ sfx('jump'); player.vy=-JUMPV; player.onGround=false; player.coyote=0; player.jumps=1; }
  else if(player.jumps<2){ sfx('jump2'); player.vy=-JUMPV*0.9; player.jumps=2; spawnPuff(player.x,player.y); }
  else return false;
  player.jumpAge=0; player.jumpCut=released; return true; }
function jumpPress(){ if(inLevel()) return lvPress('jump'); if(state!=='play'||player.healing) return; if(!doJump()) buf.jump=BUF; }
function jumpRelease(){ if(inLevel()){ jumpKey=null; return lvPress('release'); } jumpKey=null; player.jumpCut=true; }
// dirección del ataque: arriba/abajo SOLO si se pide (en celular, solo en el aire)
function aimDir(touch){
  if(keys['arrowup']||keys['w']) return 'up';
  if((keys['arrowdown']||keys['s']) && !player.onGround) return 'down';
  const dx=boss.x-player.x, dy=(boss.y-boss.h*0.45)-(player.y-player.h*0.5);
  if(touch && !player.onGround && Math.abs(dy)>Math.abs(dx)*1.2 && Math.abs(dy)<boss.h*1.6) return dy<0?'up':'down';
  return 'side';
}
function faceForAttack(range){
  if(keys['arrowleft']||keys['a']) player.face=-1;
  else if(keys['arrowright']||keys['d']) player.face=1;
  else { const dx=boss.x-player.x; if(Math.abs(dx)<range && Math.abs(dx)>4) player.face=Math.sign(dx); }
}
function atkPress(touch){ if(inLevel()) return lvPress('atk',touch); if(state!=='play'||player.healing) return;
  if(player.attacking||player.casting||player.dashing){ buf.atk=BUF; buf.touch=touch; return; }
  buf.atk=0;
  player.attacking=true;player.atkT=0;player.atkHit=false; sfx('swing');
  player.atkDir=aimDir(touch); faceForAttack(boss.h*1.4); }
// ---------- onda de hojas (ataque a distancia) ----------
function wavePress(touch){ if(inLevel()) return lvPress('wave',touch); if(state!=='play'||player.healing) return;
  if(player.attacking||player.casting||player.dashing||player.hurt>0){ buf.wave=BUF; buf.touch=touch; return; }
  buf.wave=0;
  if(player.esencia<WAVE_COST){ sfx('tink'); noEs=40; return; }
  player.esencia-=WAVE_COST; player.casting=true; player.castT=0; if(aimShot||Math.hypot(stickV[0],stickV[1])>0.35||keys.arrowup||keys.w||keys.arrowdown||keys.s){ player.castDir=aimVec(player.face,player.onGround,touch); if(Math.abs(player.castDir[0])>0.1) player.face=Math.sign(player.castDir[0]); } else { const d=aimDir(touch); faceForAttack(view.dw); player.castDir=d==='up'?[0,-1]:(d==='down'?[0,1]:[player.face,0]); } sfx('swing'); }
function shootWave(){ const [dx,dy]=player.castDir, v=view.dw*0.0105;
  waves.push({x:player.x+dx*player.h*0.6, y:player.y-player.h*(0.5-dy*0.45), vx:dx*v, vy:dy*v, t:0, life:62}); sfx('wave'); }
function updateWaves(){
  for(const w of waves){ w.t++; w.x+=w.vx; w.y+=w.vy;
    const cy=boss.y-boss.h*0.45;
    if(boss.phase!=='defeat' && Math.abs(w.x-boss.x)<boss.h*0.34+player.h*0.2 && Math.abs(w.y-cy)<boss.h*0.45+player.h*0.3){
      w.dead=true; if(boss.phase==='count') breakCount(); const stun=boss.phase==='stun', open=stun||boss.phase==='recover';
      { const crit=roll(hero.mag); dmgNum(boss.x,boss.y-boss.h*0.8,gain((stun?10:(open?7:3))*values(hero).leaf*(crit?CRIT_MULT:1)),'leaf',crit); }   // en la ventana rinde más
      boss.hitT=10; shake=7; hitstop=4; sfx('hit'); spawnFX('spark',boss.x,cy,20,{scale:boss.h*0.7}); maybeEnrage(); if(equilibrio>=EQUIL_WIN) winGame(); break; }
    if(w.t>=w.life||w.x<view.ox||w.x>view.ox+view.dw||w.y<view.oy) w.dead=true;
  }
  waves=waves.filter(w=>!w.dead);
}
function drawWaves(){
  for(const w of waves){ const idx=w.t<5?0:(w.t<10?1:(w.life-w.t<10?3:((w.t>>2)%2?1:2)));
    const im=frameOf(FI.leaf,idx), ref=FI.leaf[2]; if(!im||!im.naturalWidth||!ref.naturalHeight) continue;
    const k=player.h*1.15/ref.naturalHeight, iw=im.naturalWidth*k, ih=im.naturalHeight*k;
    ctx.save(); ctx.translate(w.x,w.y); ctx.rotate(Math.atan2(w.vy,w.vx)); ctx.drawImage(im,-iw/2,-ih/2,iw,ih); ctx.restore(); }
}
function dashPress(){ if(inLevel()) return lvPress('dash'); if(state!=='play'||player.healing) return;
  if(player.dashing||player.dashCD>0||player.hurt>0){ buf.dash=BUF; return; }
  buf.dash=0;
  sfx('dash'); player.dashing=true;player.dashT=DASH_T;player.dashCD=DASH_CD;
  let d=0; if(keys['arrowleft']||keys['a'])d=-1; else if(keys['arrowright']||keys['d'])d=1;
  player.dashDir=d||player.face; player.face=player.dashDir;
  player.inv=Math.max(player.inv,DASH_T+3); player.attacking=false; player.casting=false; }
function spawnPuff(x,y){ fx.push({set:'_puff',x,y:y-player.h*0.1,t:0,life:14,n:1}); }

// ---------- draw anim (feet-anchored, horizontally centered) ----------
function drawAnim(im,cx,footY,standH,face){
  if(!im||!im.complete||!im.naturalWidth)return;
  const s=standH/BASE, w=im.naturalWidth*s, h=im.naturalHeight*s;
  ctx.save();ctx.translate(cx,0);ctx.scale(face,1);ctx.drawImage(im,-w/2,footY-h,w,h);ctx.restore();
}
function frameOf(arr,idx){ return arr[Math.max(0,Math.min(arr.length-1,idx|0))]; }

// ---------- FX ----------
function spawnFX(set,x,y,life,opt){ fx.push(Object.assign({set,x,y,t:0,life,n:FX[set]},opt||{})); }
function updateFX(){ for(const f of fx){ f.t++; } fx=fx.filter(f=>f.t<f.life); }
function drawFX(){
  for(const f of fx){
    if(f.set==='_num'){ const pop=f.t<8?0.6+f.t*0.09:(f.t<14?1.32-(f.t-8)*0.053:1), size=Math.max(15,player.h*0.27)*f.big*pop, rise=player.h*0.75*(1-Math.pow(1-f.t/f.life,2)), c=NUM[f.type];
      ctx.save(); ctx.font='900 '+Math.round(size)+'px Trebuchet MS, sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineJoin='round'; ctx.lineWidth=Math.max(3,size*0.2);
      if(f.t>f.life-10) ctx.globalAlpha=(f.life-f.t)/10; ctx.strokeStyle=c[1]; ctx.fillStyle=c[0]; ctx.strokeText(f.text,f.x,f.y-rise); ctx.fillText(f.text,f.x,f.y-rise); ctx.restore(); continue; }
    if(f.set==='_txt'){ ctx.save(); ctx.font='bold 13px Trebuchet MS'; ctx.textAlign='center'; ctx.lineWidth=3; ctx.strokeStyle='#1c2620'; ctx.fillStyle='#d6dccf';
      ctx.strokeText(f.text,f.x,f.y-f.t*0.6); ctx.fillText(f.text,f.x,f.y-f.t*0.6); ctx.restore(); continue; }
    if(f.set==='_puff'){ const p=f.t/f.life, r=player.h*(0.15+p*0.35);
      ctx.save();ctx.globalAlpha=(1-p)*0.5;ctx.strokeStyle='#eaf3e0';ctx.lineWidth=3;
      ctx.beginPath();ctx.ellipse(f.x,f.y,r,r*0.5,0,0,7);ctx.stroke();ctx.restore(); continue; }
    const arr=FI[f.set]; if(!arr) continue; const idx=Math.floor(f.t/f.life*f.n); const im=frameOf(arr,idx);
    if(!im||!im.naturalWidth) continue;
    const ref=(FI[f.set]&&FI[f.set][0]&&FI[f.set][0].naturalHeight)||im.naturalHeight;
    if(f.set==='spark'){ const base=(f.scale||boss.h*0.5); const s=base/ref,w=im.naturalWidth*s,h=im.naturalHeight*s;
      ctx.save();ctx.globalAlpha=1-f.t/f.life*0.3;ctx.drawImage(im,f.x-w/2,f.y-h/2,w,h);ctx.restore(); }
    else if(f.set==='thorn'){ drawThorn([1,2,3,3,2,4][Math.min(5,Math.floor(f.t/f.life*6))], f.x, groundY, f.scale); }
    else if(f.set==='aura'){ const base=(f.scale||player.h*1.5); const s=base/ref,w=im.naturalWidth*s,h=im.naturalHeight*s;
      ctx.save();ctx.globalAlpha=0.9;ctx.drawImage(im,f.x-w/2,f.y-h/2,w,h);ctx.restore(); }
  }
}
function drawTrail(){
  for(const t of trail){ if(!t.im) continue;
    ctx.save(); ctx.globalAlpha=t.a; ctx.globalCompositeOperation='lighter';
    drawAnim(t.im, t.x, t.y, t.h, t.face); ctx.restore(); }
}
function drawBeam(){
  if(!beam) return;
  const arr=FI.beam; const prog=beam.t/beam.life;
  // frames: 0 charge,1 full,2 full,4 dissipate ; pick good frames
  let idx = prog<0.2?0 : prog<0.75?1 : 4;
  const im=frameOf(arr,idx); if(!im||!im.naturalWidth) return;
  const ey=beam.y; const len=beam.len; const h=beam.h;
  const s=h/im.naturalHeight; const w=im.naturalWidth*s;
  ctx.save(); ctx.translate(beam.x,ey); ctx.scale(beam.face,1);
  // stretch width to reach len
  const scaleX=len/w;
  ctx.drawImage(im,0,-h/2,w*scaleX,h);
  ctx.restore();
}

// ---------- player ----------
function decayTrail(){ for(const t of trail){ t.a-=0.07; } trail=trail.filter(t=>t.a>0); }
function updatePlayer(){
  runT++;
  if(player.esencia<ESENCIA_SOLA) player.esencia=Math.min(ESENCIA_SOLA,player.esencia+0.16);   // igual que en las etapas
  // botones apretados un poco antes: se ejecutan apenas se pueda
  if(buf.atk>0){ buf.atk--; if(!player.attacking&&!player.casting&&!player.dashing) atkPress(buf.touch); }
  if(buf.wave>0){ buf.wave--; if(!player.attacking&&!player.casting&&!player.dashing&&player.hurt<=0) wavePress(buf.touch); }
  if(buf.dash>0){ buf.dash--; if(!player.dashing&&player.dashCD<=0&&player.hurt<=0) dashPress(); }
  if(buf.jump>0){ buf.jump--; if(!player.healing && doJump()) buf.jump=0; }
  player.jumpAge=(player.jumpAge||0)+1;
  if(player.jumpCut && player.jumpAge>=6){ if(player.vy<0 && !player.dashing) player.vy*=0.45; player.jumpCut=false; }
  // --- curación con esencia (canalización) ---
  if(player.healing){
    player.vx=0;
    if(!keys['l']||player.vida>=5||player.esencia<HEAL_COST||!player.onGround||player.hurt>0){ player.healing=false; player.healT=0; }
    else { player.healT++;
      if(player.healT>=HEAL_TIME){ { const v0=player.vida; player.vida=Math.min(5,player.vida+(hero.mag>=3?2:1)); const n=player.vida-v0; num(player.x,player.y-player.h,'+'+n+(n>1?' corazones':' corazón'),'heal',1.15); } player.esencia-=HEAL_COST; player.healing=false; player.healT=0;
        spawnFX('aura',player.x,player.y-player.h*0.5,34,{scale:player.h*1.15}); } }
  } else if(keys['l'] && player.onGround && player.vida<5 && player.esencia>=HEAL_COST && !player.attacking && !player.dashing && player.hurt<=0 && Math.abs(player.vx)<1.2){
    player.healing=true; player.healT=0;
  }
  // --- dash (anula movimiento normal; invencible) ---
  if(player.dashing){
    player.dashT--; player.vy=0; player.x += player.dashDir*DASH_SPD;
    player.x=Math.max(view.ox+40,Math.min(view.ox+view.dw-40,player.x));
    trail.push({x:player.x,y:player.y,h:player.h,face:player.dashDir,im:frameOf(PI.run,Math.floor(player.animT/3)%6),a:0.55});
    if(player.dashCD>0)player.dashCD--;
    if(player.inv>0)player.inv--;
    player.animT++; player.st='dash'; decayTrail();
    if(player.dashT<=0){ player.dashing=false; player.vx=player.dashDir*PSPD*0.55; }
    return;
  }
  if(player.dashCD>0)player.dashCD--;

  let dir=0;
  if(player.hurt<=0 && !player.healing){
    if(keys['arrowleft']||keys['a']) dir=-1;
    if(keys['arrowright']||keys['d']) dir=1;
  }
  const targ=dir*moveMag()*PSPD*((player.attacking||player.casting)&&player.onGround?0.7:1);   // en la arena del Trauco sin impulso extra en el aire
  player.vx += (targ-player.vx)*(player.hurt>0?0.12:0.35);
  if(Math.abs(player.vx)<0.15) player.vx=0;
  player.x += player.vx;
  let moving = Math.abs(player.vx)>0.6;
  if(dir!==0 && !player.attacking && !player.casting) player.face=dir;
  player.x=Math.max(view.ox+40,Math.min(view.ox+view.dw-40,player.x));
  if((keys['arrowdown']||keys['s']) && player.onGround && player.y<groundY-2 && !player.attacking && !player.casting){ player.dropT=14; player.vy=1.5; player.onGround=false; }
  if(player.dropT>0) player.dropT--;
  const prevFoot=player.y;
  { const techo=view.oy+player.h*1.12+view.dh*0.012; if(player.vy<0){ const d=Math.max(0,player.y-techo); player.vy=Math.max(player.vy,-Math.sqrt(2*PGRAV*d)); } }   // el salto se redondea antes del borde
  player.vy+=PGRAV; player.y+=player.vy; player.onGround=false;
  if(player.y>=groundY){ if(player.vy>H*0.022) spawnPuff(player.x,groundY); player.y=groundY;player.vy=0;player.onGround=true;player.dropT=0;}
  if(player.vy>=0 && player.dropT<=0){
    for(const p of platforms){ if(player.x>p.x0-4&&player.x<p.x1+4&&prevFoot<=p.y+8&&player.y>=p.y){player.y=p.y;player.vy=0;player.onGround=true;break;} }
  }
  if(player.onGround){ player.coyote=8; player.jumps=0; } else if(player.coyote>0) player.coyote--;
  if(player.attacking){ player.atkT++;
    // ventana de golpe durante el BARRIDO (no un instante): conecta cuando el filo cruza al jefe
    if(player.atkT>=3 && player.atkT<=Math.min(15,ATK_T-2) && !player.atkHit){ if(tryHit()) player.atkHit=true; }
    if(player.atkT>=ATK_T){ player.attacking=false; } }
  if(player.casting){ player.castT++; if(player.castT===5) shootWave(); if(player.castT>20) player.casting=false; if(player.hurt>0) player.casting=false; }
  if(player.inv>0)player.inv--; if(player.hurt>0)player.hurt--;
  player.animT++; decayTrail();
  // state
  if(player.healing) player.st='heal';
  else if(player.hurt>0) player.st='hurt';
  else if(player.attacking) player.st='atk';
  else if(player.casting) player.st='cast';
  else if(!player.onGround) player.st='jump';
  else if(moving) player.st='run';
  else player.st='idle';
}
function playerFrame(){
  if(player.st==='dash'){ return frameOf(PI.run, Math.floor(player.animT/3)%6); }
  if(player.st==='heal'){ return frameOf(PI.idle, 0); }
  if(player.st==='hurt'){ return frameOf(PI.hurt, 1); }
  if(player.st==='atk'){ const set=player.atkDir==='up'?PI.atkup:(player.atkDir==='down'?PI.atkdn:PI.atk); return frameOf(set, Math.floor(player.atkT*6/ATK_T)); }
  if(player.st==='cast'){ const t=player.castT; return frameOf(PI.cast, t<2?0:(t<5?1:(t<15?2:3))); }
  if(player.st==='jump'){ // cuadro según la fase del arco (sin parpadeo)
    const v=player.vy, J=JUMPV;
    let idx = v<-J*0.4 ? 0 : (v<0 ? 1 : (v<J*0.4 ? 2 : 3));
    return frameOf(PI.jump, idx); }
  if(player.st==='run'){ return frameOf(PI.run, Math.floor(player.animT/5)%6); }
  return frameOf(PI.idle, Math.floor(player.animT/22)%4);
}
// corte de espada visible en la dirección del ataque (mecánica general)
// desplazamiento del pudú hacia donde ataca (lunge), para comunicar la dirección
function atkLunge(){
  if(!player.attacking) return {x:0,y:0};
  const k=Math.sin(Math.min(1,player.atkT/14)*Math.PI)*player.h*0.14;
  const d=player.atkDir;
  if(d==='up') return {x:0,y:-k};
  if(d==='down') return {x:0,y:k};
  return {x:player.face*k,y:0};
}
function drawPlayerSlash(){
  if(!player.attacking) return;
  const p=player.atkT/42; if(p>0.95) return;
  const dir=player.atkDir, sgn=player.face;
  // pivote (mano) y ángulo base hacia donde ataca
  let base, px, py;
  if(dir==='up'){ base=-Math.PI/2; px=player.x+player.face*player.h*0.05; py=player.y-player.h*0.58; }
  else if(dir==='down'){ base=Math.PI/2; px=player.x+player.face*player.h*0.05; py=player.y-player.h*0.34; }
  else { base=player.face>0?0:Math.PI; px=player.x+player.face*player.h*0.12; py=player.y-player.h*0.52; }
  // 3 poses: preparación (alza) -> corte rápido -> remate
  let ang, al, swinging=false;
  if(p<0.28){ const t=p/0.28; ang=base - sgn*(1.0+0.3*t); al=0.45+0.3*t; }
  else if(p<0.55){ const t=(p-0.28)/0.27, e=1-(1-t)*(1-t); ang=base - sgn*1.3 + sgn*1.95*e; al=1; swinging=true; }
  else { const t=Math.min(1,(p-0.55)/0.4); ang=base + sgn*(0.65-0.12*t); al=Math.max(0,1-t); }
  const L=player.h*0.82;
  // estela sólo durante el corte
  if(swinging){ ctx.save(); ctx.translate(px,py); ctx.globalCompositeOperation='lighter'; ctx.lineCap='round';
    ctx.globalAlpha=0.5; ctx.strokeStyle='#e7c892'; ctx.lineWidth=player.h*0.10;
    ctx.beginPath(); ctx.arc(0,0,L*0.85, Math.min(ang,ang-sgn*0.6), Math.max(ang,ang-sgn*0.6)); ctx.stroke(); ctx.restore(); }
  // ESPADA de madera visible
  ctx.save(); ctx.globalAlpha=al; drawSword(px,py,ang,L); ctx.restore();
}
function drawSword(px,py,ang,L){
  ctx.save(); ctx.translate(px,py); ctx.rotate(ang);
  // mango de madera + pomo
  ctx.fillStyle='#5a3f22'; ctx.fillRect(-L*0.17,-L*0.034,L*0.16,L*0.068);
  ctx.fillStyle='#3c2a16'; ctx.beginPath(); ctx.arc(-L*0.17,0,L*0.042,0,7); ctx.fill();
  // guarda (envoltura de cuerda/cuero)
  ctx.fillStyle='#8a6a3a'; ctx.strokeStyle='#5a4322'; ctx.lineWidth=Math.max(1,L*0.01);
  ctx.fillRect(-L*0.02,-L*0.085,L*0.05,L*0.17); ctx.strokeRect(-L*0.02,-L*0.085,L*0.05,L*0.17);
  // HOJA DE MADERA (misma espada de madera del pudú)
  const bl=L*0.94, g=ctx.createLinearGradient(0,-L*0.06,0,L*0.06);
  g.addColorStop(0,'#9c6f3c'); g.addColorStop(0.45,'#d8b57a'); g.addColorStop(0.55,'#c99e5f'); g.addColorStop(1,'#8a5f32');
  ctx.fillStyle=g; ctx.strokeStyle='#4a331a'; ctx.lineWidth=Math.max(1.3,L*0.016); ctx.lineJoin='round';
  ctx.beginPath(); ctx.moveTo(L*0.03,-L*0.06); ctx.lineTo(bl*0.82,-L*0.038); ctx.lineTo(bl,0); ctx.lineTo(bl*0.82,L*0.038); ctx.lineTo(L*0.03,L*0.06); ctx.closePath(); ctx.fill(); ctx.stroke();
  // veta de madera (línea central tenue)
  ctx.globalAlpha=0.5; ctx.strokeStyle='#e7c892'; ctx.lineWidth=Math.max(1,L*0.012);
  ctx.beginPath(); ctx.moveTo(L*0.08,-L*0.012); ctx.lineTo(bl*0.88,-L*0.006); ctx.stroke();
  ctx.restore();
}
function tryHit(){
  const dir=player.atkDir;
  // hitbox EN LA DIRECCIÓN del ataque, al alcance de la espada
  let hx,hy;
  if(dir==='up'){ hx=player.x+player.face*player.h*0.08; hy=player.y-player.h*1.08; }
  else if(dir==='down'){ hx=player.x; hy=player.y+player.h*0.42; }
  else { hx=player.x+player.face*player.h*0.82; hy=player.y-player.h*0.5; }
  // POGO sobre peligro aunque no conecte con el jefe (una sola vez: exige ir cayendo)
  if(dir==='down' && !player.onGround && player.vy>-2 && roots.some(r=>r.t>r.warn && Math.abs(player.x-r.x)<boss.h*0.4 && player.y+player.h*0.3>r.y-boss.h*0.6)){
    player.vy=-POGO_V; player.jumpCut=false; player.jumps=1; hitstop=3; spawnFX('spark', player.x, player.y+player.h*0.14, 9,{scale:player.h*0.5}); }
  const cx=boss.x, cy=boss.y-boss.h*0.45;
  const overlap = Math.abs(cx-hx)<boss.h*0.60 && Math.abs(cy-hy)<boss.h*0.78;
  if(!overlap) return false;
  if(boss.phase==='count') breakCount();
  const hittable = (boss.phase==='recover'||boss.phase==='stun');
  if(hittable){ const stun=boss.phase==='stun';
    { const crit=roll(hero.fue); dmgNum(cx,boss.y-boss.h*0.8,gain((stun?13:10)*(1+0.10*hero.fue)*(crit?CRIT_MULT:1)),'sword',crit); }
    boss.hitT=14; shake=11; hitstop=7; sfx('hit');
    spawnFX('spark', cx, cy, 24, {scale:boss.h*0.9});
    spawnFX('spark', (hx+cx)/2, (hy+cy)/2, 18, {scale:boss.h*0.55});
    boss.vx += Math.sign(boss.x-player.x)*3.2;  // retroceso suave (impulso, no salto)
    player.esencia=Math.min(ESENCIA_MAX, player.esencia+ESENCIA_PER_HIT);
    if(!stun){ boss.poise++;
      if(boss.poise>=POISE_MAX){ boss.poise=0; boss.phase='stun'; boss.t=120; boss.dur=120; }
      else { boss.phase='recover'; boss.t=Math.max(boss.t,24); } }
    maybeEnrage();
    if(equilibrio>=EQUIL_WIN) winGame();
  } else { // golpe fuera de ventana: destello y algo de esencia, sin equilibrio
    spawnFX('spark', hx, hy, 10, {scale:player.h*0.55});
    player.esencia=Math.min(ESENCIA_MAX, player.esencia+4); shake=3; hitstop=2; sfx('tink');
    fx.push({set:'_txt',text:'bloqueado',x:hx,y:hy,t:0,life:30,n:1});
  }
  if(dir==='down' && !player.onGround){ player.vy=-POGO_V; player.jumpCut=false; player.jumps=1; hitstop=3; } // pogo al conectar
  return true;
}
function say(text,color,t){ banner={text,color,t:t||110}; }
function maybeEnrage(){ const st=equilibrio>=70?3:(equilibrio>=35?2:1);
  if(st>(boss.stage||1) && equilibrio<EQUIL_WIN){ boss.stage=st; shake=14; sfx('alert'); spawnFX('aura',boss.x,boss.y-boss.h*0.5,42,{scale:boss.h*1.25});
    if(st===2){ boss.axeIdx=1; boss.rootIdx=1; say('El Trauco se inquieta…','#ffe58a'); }
    else { boss.enraged=true; say('¡El Trauco enfurece!','#ff9a80'); } } }
function hurtPlayer(){ if(player.inv>0||state!=='play')return; sfx('hurt');player.vida--; num(player.x,player.y-player.h,'-1 hoja','hurt',1.1);player.inv=80;player.hurt=22;player.casting=false;player.healing=false;player.healT=0;player.dashing=false;{ const lejos=Math.sign(player.x-boss.x)||-player.face; player.vx=lejos*PSPD*1.5; player.face=-lejos; } shake=10; if(player.vida<=0)loseGame(); }
function onGroundLevel(){ return player.onGround && player.y>=groundY-4; }
// los ataques nunca salen de la pantalla
const dentroX=x=>Math.max(view.ox+boss.h*0.34,Math.min(view.ox+view.dw-boss.h*0.34,x));
const dentroY=y=>Math.max(view.oy+boss.h*0.34,Math.min(view.oy+view.dh-boss.h*0.3,y));
// ---------- hacha boomerang ----------
function throwAxe(){ sfx('throw');
  const ox=boss.x+boss.face*boss.h*0.34, oy=boss.y-boss.h*0.52;
  const dir=Math.sign(player.x-ox)||boss.face;
  const reach=Math.min(Math.abs(player.x-ox)+W*0.22, W*0.72);
  const fy=Math.min(groundY-player.h*0.4, player.y-player.h*0.4);
  axeProj={phase:'out', t:0, dur:46, ox, oy, fx:dentroX(ox+dir*reach), fy, ax:ox, ay:oy,
           ang:0, spin:dir*0.52, dir, hit:false, trail:[], arc:Math.min(boss.h*0.55,Math.max(0,(oy+fy)/2-view.oy-boss.h*0.34))};
  boss.face=dir; shake=5;
}
function updateAxeProj(){
  if(!axeProj) return; const A=axeProj; A.t++; A.ang+=A.spin;
  const p=Math.min(1,A.t/A.dur);
  if(A.phase==='out'){
    const e=1-(1-p)*(1-p);                       // ease-out (desacelera al alejarse)
    A.ax=A.ox+(A.fx-A.ox)*e;
    A.ay=A.oy+(A.fy-A.oy)*e - Math.sin(p*Math.PI)*A.arc;   // arco hacia arriba
    if(p>=1){ A.phase='back'; A.t=0; A.hit=false; }
  } else {
    const hx=boss.x+boss.face*boss.h*0.30, hy=boss.y-boss.h*0.52;  // vuelve a la mano ACTUAL
    const e=p*p;                                  // ease-in (acelera al volver)
    A.ax=A.fx+(hx-A.fx)*e;
    A.ay=A.fy+(hy-A.fy)*e + Math.sin(p*Math.PI)*A.arc*0.55;        // curva por debajo -> bucle elíptico
    if(p>=1){ axeProj=null; return; }
  }
  A.ax=dentroX(A.ax); A.ay=dentroY(A.ay);
  A.trail.push({x:A.ax,y:A.ay,ang:A.ang}); if(A.trail.length>7) A.trail.shift();
  if(!A.hit && player.inv<=0 && state==='play'){
    const dx=player.x-A.ax, dy=(player.y-player.h*0.45)-A.ay, R=player.h*0.40+boss.h*0.14;
    if(dx*dx+dy*dy<R*R){ A.hit=true; hurtPlayer(); }
  }
}
function drawAxeProj(){
  if(!axeProj||!AXEIMG.complete||!AXEIMG.naturalWidth) return;
  const A=axeProj, sz=boss.h*0.60, s=sz/AXEIMG.naturalWidth, w=AXEIMG.naturalWidth*s, h=AXEIMG.naturalHeight*s;
  for(let i=0;i<A.trail.length;i++){ const tr=A.trail[i], al=(i+1)/A.trail.length*0.30;
    ctx.save(); ctx.globalAlpha=al; ctx.translate(tr.x,tr.y); ctx.rotate(tr.ang); ctx.drawImage(AXEIMG,-w/2,-h/2,w,h); ctx.restore(); }
  ctx.save(); ctx.translate(A.ax,A.ay); ctx.rotate(A.ang); ctx.drawImage(AXEIMG,-w/2,-h/2,w,h); ctx.restore();
}

// ---------- ramas: 3 brotes seguidos que persiguen al pudú, en suelo o plataforma ----------
function addRoot(){ sfx('rootwarn'); const sup=player.sup||null; const y=sup?sup.y:groundY;
  let x=player.x+player.vx*14; if(sup) x=Math.max(sup.x0,Math.min(sup.x1,x)); x=dentroX(x);
  roots.push({x,y,t:0,warn:34,hit:false}); }
function updateRoots(){
  if(rootsSeq){ if(--rootsSeq.wait<=0){ addRoot(); rootsSeq.wait=26; if(--rootsSeq.left<=0) rootsSeq=null; } }
  for(const r of roots){ r.t++;
    if(r.t===r.warn){ shake=Math.max(shake,7); sfx('root'); }
    if(r.t>r.warn && r.t<r.warn+22 && !r.hit && player.inv<=0 && Math.abs(player.x-r.x)<boss.h*0.30 && player.y>r.y-boss.h*0.50 && player.y<r.y+8){ r.hit=true; hurtPlayer(); } }
  roots=roots.filter(r=>r.t<r.warn+32);
}
function drawThorn(idx,x,y,h3){ const im=frameOf(FI.thorn,idx), ref=FI.thorn[3]; if(!im||!im.naturalWidth||!ref.naturalHeight) return;
  const k=h3/ref.naturalHeight, w=im.naturalWidth*k, h=im.naturalHeight*k; ctx.drawImage(im,x-w/2,y+h3*0.06-h,w,h); }
function drawRoots(){
  for(const r of roots){ const H3=boss.h*0.85;
    if(r.t<r.warn){ const q=r.t/r.warn, rw=boss.h*0.32;   // aviso: el suelo se agrieta y brilla
      glowDot(r.x,r.y,rw*(0.5+0.7*q),'130,255,90');
      drawThorn(0,r.x+((r.t>>1)%2?1.5:-1.5)*q,r.y,H3*(0.45+0.55*q)); }
    else { const a=r.t-r.warn; const idx=a<3?1:(a<6?2:(a<20?3:(a<25?2:4))); drawThorn(idx,r.x,r.y,H3); } }
}
// ---------- ramas espinosas que salen de los árboles de los lados ----------
function addBranch(side,delay){ branches.push({side,t:-delay,warn:46,y:0,len:0,hit:false}); }
function startBranches(){ const side=player.x<view.ox+view.dw/2?1:-1; addBranch(side,0); addBranch(-side,boss.enraged?34:48); }
function branchImgH(){ return boss.h*0.72; }
function branchLen(b,a){ const full=b.len; return a<4?full*0.45:(a<7?full*0.70:(a<10?full*0.90:(a<30?full:(a<36?full*0.70:full*0.45)))); }
function updateBranches(){
  for(const b of branches){ b.t++;
    if(b.t<1) continue;
    if(b.t===1){ const edge=b.side>0?view.ox:view.ox+view.dw;   // fija altura y alcance donde está el pudú
      b.y=Math.min(groundY-branchImgH()*0.45, player.y-player.h*0.5);
      b.len=Math.max(branchImgH()*3.9, Math.min(view.dw*0.6, Math.abs(player.x-edge)+boss.h*0.6)); sfx('rootwarn'); }
    const a=b.t-b.warn;
    if(a===0){ sfx('root'); shake=Math.max(shake,8); }
    if(a>0 && a<32 && !b.hit && player.inv<=0 && state==='play'){
      const d=b.side>0?player.x-view.ox:view.ox+view.dw-player.x;
      if(d<branchLen(b,a)*0.93 && Math.abs(player.y-player.h*0.5-b.y)<branchImgH()*0.14+player.h*0.34){ b.hit=true; hurtPlayer(); } } }
  branches=branches.filter(b=>b.t<b.warn+40);
}
function drawBranches(){
  for(const b of branches){ if(b.t<1) continue; const a=b.t-b.warn, h=branchImgH(), edge=b.side>0?view.ox:view.ox+view.dw;
    let idx, w;
    if(a<0){ const q=b.t/b.warn; idx=0; w=h*1.7*Math.min(1,0.35+q);
      ctx.save(); ctx.strokeStyle=`rgba(190,255,110,${(0.25+0.6*q).toFixed(2)})`; ctx.lineWidth=2+2*q; ctx.setLineDash([12,10]);
      ctx.beginPath(); ctx.moveTo(edge,b.y); ctx.lineTo(edge+b.side*b.len*0.93,b.y); ctx.stroke(); ctx.restore();
      glowDot(edge+b.side*w*0.4,b.y,h*0.6,'130,255,90'); }
    else { idx=a<4?0:(a<7?1:(a<10?2:(a<30?3:(a<36?4:0)))); w=branchLen(b,a); }
    const im=frameOf(FI.branch,idx); if(!im||!im.naturalWidth) continue;
    const shakeY=a<0?((b.t>>1)%2?2:-2):0;
    ctx.save(); ctx.translate(edge,b.y+shakeY); ctx.scale(b.side,1); ctx.drawImage(im,0,-h*0.55,w,h); ctx.restore(); }
}
// ---------- hacha en cruz: 4 hachas desde las esquinas, cruzan donde estaba el pudú ----------
function startCross(){ sfx('alert'); cross={t:0,warn:62,tx:player.x,ty:player.y-player.h*0.5,axes:null}; }
function updateCross(){
  if(!cross) return; const C=cross; C.t++;
  if(C.t===C.warn){ sfx('throw'); const x0=view.ox, x1=view.ox+view.dw, y0=view.oy, y1=view.oy+view.dh, v=view.dw*0.0085;
    C.axes=[[x0,y0],[x1,y0],[x0,y1],[x1,y1]].map(c=>{ const px=dentroX(c[0]), py=dentroY(c[1]), dx=C.tx-px, dy=C.ty-py, d=Math.hypot(dx,dy)||1, ux=dx/d, uy=dy/d;
      // recorre hasta chocar con el borde contrario y ahí desaparece
      const sale=Math.min(Math.abs(ux)>0.01?(dentroX(ux>0?x1:x0)-px)/ux:1e9, Math.abs(uy)>0.01?(dentroY(uy>0?y1:y0)-py)/uy:1e9);
      return {x:px,y:py,vx:ux*v,vy:uy*v,ang:0,left:Math.max(d,sale)}; }); shake=8; }
  if(C.axes){ for(const a of C.axes){ a.x+=a.vx; a.y+=a.vy; a.ang+=0.45; a.left-=Math.hypot(a.vx,a.vy);
      if(a.left<=0 && !a.fin){ a.fin=1; spawnPuff(a.x,a.y); }
      if(a.left>0 && player.inv<=0 && Math.hypot(player.x-a.x,player.y-player.h*0.5-a.y)<boss.h*0.14+player.h*0.28) hurtPlayer(); }
    if(C.axes.every(a=>a.left<=0)) cross=null; }
}
function drawAxeAt(x,y,ang,sz){ if(!AXEIMG.complete||!AXEIMG.naturalWidth) return;
  const w=sz, h=AXEIMG.naturalHeight*sz/AXEIMG.naturalWidth; ctx.save(); ctx.translate(x,y); ctx.rotate(ang); ctx.drawImage(AXEIMG,-w/2,-h/2,w,h); ctx.restore(); }
function drawCross(){
  if(!cross) return; const C=cross;
  if(!C.axes){ const q=C.t/C.warn;   // aviso sin líneas: las hachas cobran vida en las esquinas y un aro se cierra donde van a cruzarse
    for(const c of [[view.ox,view.oy],[view.ox+view.dw,view.oy],[view.ox,view.oy+view.dh],[view.ox+view.dw,view.oy+view.dh]]){ const x=dentroX(c[0]), y=dentroY(c[1]); glowDot(x,y,boss.h*(0.2+0.3*q),'255,200,60'); drawAxeAt(x,y,time*0.3*q,boss.h*0.4); }
    ctx.save(); ctx.strokeStyle='rgba(255,214,70,'+(0.3+0.6*q).toFixed(2)+')'; ctx.lineWidth=2+3*q; ctx.beginPath(); ctx.arc(C.tx,C.ty,player.h*(0.35+1.1*(1-q)),0,7); ctx.stroke(); ctx.restore(); glowDot(C.tx,C.ty,player.h*0.7*q,'255,190,50'); }
  else for(const a of C.axes){ if(a.left<=0) continue; glowDot(a.x,a.y,boss.h*0.34,'255,200,60'); drawAxeAt(a.x,a.y,a.ang,boss.h*0.42); }
}
function glowDot(x,y,r,rgb){ ctx.save(); ctx.globalCompositeOperation='lighter'; const g=ctx.createRadialGradient(x,y,r*0.1,x,y,r);
  g.addColorStop(0,`rgba(${rgb},0.75)`); g.addColorStop(1,`rgba(${rgb},0)`); ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,r,0,7); ctx.fill(); ctx.restore(); }
// ---------- hacha embrujada (teledirigida): si le pega al Trauco, lo aturde ----------
function throwHoming(){ sfx('throw'); const v=view.dw*0.0050;
  flyers.push({x:boss.x+boss.face*boss.h*0.3, y:boss.y-boss.h*0.9, vx:boss.face*v*0.3, vy:-v, v, t:0, life:360, ang:0, back:false, armed:false, near:false, dodge:0, decided:false, trail:[]}); }
function stunBossWithAxe(x,y){ sfx('stun');
  dmgNum(boss.x,boss.y-boss.h*0.8,gain(15),'axe',false); boss.hitT=14; shake=18; hitstop=10; boss.poise=0;
  spawnFX('spark',x,y,22,{scale:boss.h*0.9}); spawnFX('aura',boss.x,boss.y-boss.h*0.5,36,{scale:boss.h*1.1});
  boss.jump=null; boss.vx=0; setPhase('stun',230); maybeEnrage(); if(equilibrio>=EQUIL_WIN) winGame();
}
function dodgeAxe(a){ // salta lejos del hacha
  let side=a.x<boss.x?1:-1; if(boss.x+side*view.dw*0.25>view.ox+view.dw-90||boss.x+side*view.dw*0.25<view.ox+90) side=-side;
  const x1=Math.max(view.ox+90,Math.min(view.ox+view.dw-90,boss.x+side*view.dw*0.25));
  boss.jump={x0:boss.x,y0:boss.y,x1,y1:groundY,t:0,dur:30,arc:view.dh*0.18,dodge:true}; boss.jumpCD=50; setPhase('jump',999); }
function updateFlyers(){
  for(const a of flyers){ a.t++; a.ang+=0.42;
    const tx=a.back?boss.x:player.x, ty=a.back?boss.y-boss.h*0.45:player.y-player.h*0.5;
    let dir=Math.atan2(a.vy,a.vx); let d=Math.atan2(ty-a.y,tx-a.x)-dir; d=Math.atan2(Math.sin(d),Math.cos(d));
    const turn=a.back?0.25:0.032; if(a.t>16) dir+=Math.max(-turn,Math.min(turn,d));   // rápida pero de giro amplio
    const v=a.back?a.v*2.0:a.v; a.vx=Math.cos(dir)*v; a.vy=Math.sin(dir)*v; a.x+=a.vx; a.y+=a.vy;
    if(a.x!==dentroX(a.x)){ a.x=dentroX(a.x); a.vx=-a.vx; } if(a.y!==dentroY(a.y)){ a.y=dentroY(a.y); a.vy=-a.vy; }
    a.trail.push({x:a.x,y:a.y}); if(a.trail.length>16) a.trail.shift();
    const dp=Math.hypot(a.x-player.x,a.y-(player.y-player.h*0.5));
    if(!a.back && player.attacking && player.atkT>=2 && player.atkT<=18 && dp<player.h*1.25){
      a.back=true; a.armed=true; a.dodge=0; a.life=a.t+200; hitstop=8; shake=10; slowmo=36; sfx('deflect'); spawnFX('spark',a.x,a.y,16,{scale:player.h*1.3}); continue; }
    if(!a.back && player.inv<=0 && state==='play' && dp<boss.h*0.10+player.h*0.28){ a.dead=true; hurtPlayer(); }
    // se activa cuando la esquivaste: pasó rozándote y se aleja
    if(!a.back && !a.armed){ if(dp<player.h*1.6) a.near=true; else if(a.near && dp>player.h*1.9 && player.inv<=0){ a.armed=true; sfx('deflect'); } else if(a.near && dp>player.h*1.9) a.near=false; }
    const db=Math.hypot(boss.x-a.x,boss.y-boss.h*0.45-a.y);
    // a veces la esquiva (nunca si se la devolviste con la espada)
    if(a.armed && !a.back && !a.decided && boss.phase==='channel' && db<boss.h*2.2 && (boss.x-a.x)*a.vx+(boss.y-boss.h*0.45-a.y)*a.vy>0){
      a.decided=true; if(Math.random()<(boss.enraged?0.5:0.33)){ a.dodge=12; sfx('alert'); } }
    if(a.dodge>0 && --a.dodge===0 && boss.phase==='channel') dodgeAxe(a);
    const jumping=boss.phase==='jump' && boss.jump && boss.jump.dodge;
    if((a.armed||a.back) && !jumping && boss.phase!=='stun' && state==='play' && db<boss.h*0.34){ a.dead=true; stunBossWithAxe(a.x,a.y); }
    if(a.t>=a.life){ a.dead=true; spawnPuff(a.x,a.y); }
  }
  flyers=flyers.filter(a=>!a.dead);
  if(boss.phase==='channel' && !flyers.length) setPhase('recover',46), boss.retSet=null;
}
function drawFlyers(){
  for(const a of flyers){ if(a.life-a.t<80 && (a.t>>3)%2) continue;
    const rgb=(a.armed||a.back)?'120,255,160':'150,90,255';
    a.trail.forEach((q,i)=>{ if(i%2===0) glowDot(q.x,q.y,boss.h*0.03+boss.h*0.07*i/16,rgb); });
    glowDot(a.x,a.y,boss.h*0.40,rgb); drawAxeAt(a.x,a.y,a.ang,boss.h*0.46);
    ctx.save(); ctx.strokeStyle=`rgb(${rgb})`; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(a.x,a.y,boss.h*0.20+3*Math.sin(time*0.3),0,7); ctx.stroke(); ctx.restore();
    if(a.dodge>0){ ctx.save(); ctx.font='bold '+Math.round(boss.h*0.3)+'px serif'; ctx.textAlign='center'; ctx.fillStyle='#ffe58a'; ctx.strokeStyle='#3a2a00'; ctx.lineWidth=4;
      ctx.strokeText('!',boss.x,boss.y-boss.h*1.08); ctx.fillText('!',boss.x,boss.y-boss.h*1.08); ctx.restore(); } }
}
const axeBusy=()=>!!(axeProj||cross||flyers.length);

// ---------- boss AI ----------
function setPhase(ph,dur){ boss.phase=ph; boss.t=dur; boss.dur=dur; }
// transición suave: cruza desde el último frame de ataque hacia la nueva pose
function settleTo(ph,dur){ boss.fadeFrame=bossFrame(); boss.fade=16; boss.retSet=null; setPhase(ph,dur); }
// vuelta a reposo: baja el arma recorriendo en reversa los cuadros de preparación, luego idle
function recoverFrom(set,n){ boss.fadeFrame=bossFrame(); boss.fade=16; boss.retSet=set; boss.retN=n; setPhase('recover',46); }
// cerebro del Trauco: evalúa la situación y elige la mejor acción (con algo de azar)
function supportOf(x,y){ for(const p of platforms){ if(Math.abs(y-p.y)<6&&x>p.x0-6&&x<p.x1+6) return p; } return null; }
function startJump(sup){
  const m=boss.h*0.12;
  let x1, y1;
  if(sup){ x1=Math.max(sup.x0+m,Math.min(sup.x1-m, player.x+(boss.x<player.x?-1:1)*boss.h*0.35)); y1=sup.y; }
  else { x1=player.x+(boss.x<player.x?-1:1)*boss.h*0.7; y1=groundY; }
  x1=Math.max(view.ox+70,Math.min(view.ox+view.dw-70,x1));
  const d=Math.hypot(x1-boss.x,y1-boss.y);
  boss.jump={x0:boss.x,y0:boss.y,x1,y1,t:0,dur:Math.round(Math.max(30,Math.min(54,24+d/view.dw*60))),arc:view.dh*0.10};
  boss.face=Math.sign(x1-boss.x)||boss.face; setPhase('jump',999);
}
function decide(){
  const dist=player.x-boss.x, adist=Math.abs(dist);
  const onLevel=Math.abs(player.y-boss.y)<boss.h*0.4;
  const near=boss.h*0.9, ground=boss.y>=groundY-4;
  let opts=[];
  if(onLevel && adist<near){ opts.push(['axe',8]); opts.push(['backoff',2]); }      // CERCA: hachazo
  else { opts.push(['axethrow',5]); opts.push(['roots',3]); opts.push(['approach',3]);  // LEJOS: habilidades
         if(ground && player.y>=groundY-4){ opts.push(['gaze',2]); if(boss.enraged) opts.push(['leap',2]); } }
  if(axeBusy()||rootsSeq||roots.length||branches.length) opts=opts.filter(o=>o[0]!=='axethrow'&&o[0]!=='roots');
  if(!opts.length) opts=[['approach',1]];
  let tot=opts.reduce((s,o)=>s+o[1],0), r=Math.random()*tot, pick=opts[0][0];
  for(const o of opts){ r-=o[1]; if(r<=0){pick=o[0];break;} }
  // cada pocos segundos lanza sí o sí un hacha, rotando los 3 patrones
  if((boss.sinceThrow||0)>250 && !axeBusy() && !(onLevel&&adist<near)) pick='axethrow';
  // si lleva mucho peleando pegado, salta lejos para poder usar las hachas
  if((boss.sinceThrow||0)>330 && !axeBusy() && onLevel && adist<near){
    if(player.y>=groundY-4 && boss.y>=groundY-4){
      const side=player.x<view.ox+view.dw/2?1:-1, x1=Math.max(view.ox+90,Math.min(view.ox+view.dw-90,player.x+side*view.dw*0.40));
      boss.jump={x0:boss.x,y0:boss.y,x1,y1:groundY,t:0,dur:36,arc:view.dh*0.16}; boss.jumpCD=60; setPhase('jump',999); return; }
    pick='axethrow'; }
  if(pick==='axethrow'){ boss.sinceThrow=0; pick=boss.stage>1?['axethrow','cross','homing'][(boss.axeIdx||0)%3]:'axethrow'; boss.axeIdx=(boss.axeIdx||0)+1; }
  if(pick!=='approach'&&pick!=='backoff') boss.sinceAtk=0;
  switch(pick){
    case 'axe': setPhase('axe_wind',48); break;
    case 'axethrow': setPhase('axethrow_wind',60); break;
    case 'cross': setPhase('cross_wind',68); break;
    case 'homing': setPhase('homing_wind',72); break;
    case 'approach': setPhase('approach',70); break;
    case 'gaze': setPhase('gaze_wind',68); break;
    case 'roots': setPhase('roots_wind',74); break;
    case 'backoff': boss.backoff=20; setPhase('idle',26); break;
    case 'leap': boss.landX=player.x; boss.leapHit=false; boss.vy=-view.dh*0.02635; setPhase('leap',84); break;
  }
}
function parry(x){ sfx('deflect'); hitstop=12; slowmo=30; shake=16; player.inv=Math.max(player.inv,30);
  player.esencia=Math.min(ESENCIA_MAX,player.esencia+25); num(player.x,player.y-player.h,'+25 esencia','ess',0.8); player.vx=-player.face*PSPD*1.4; boss.vx=player.face*3;
  spawnFX('spark',x,boss.y-boss.h*0.45,24,{scale:boss.h*0.8}); setPhase('stun',120); say('¡Choque de armas!','#aef7c0',70); }
let sand={have:false,pile:null,wait:90,shot:null,hold:0,hinted:false}, awarded=false;
const nearBoss=()=>Math.abs(player.x-boss.x)<boss.h*0.95 && Math.abs(player.y-boss.y)<boss.h*0.5;
function sandPress(){ if(state!=='play'||player.healing||player.hurt>0) return;
  if(sand.have && !sand.shot){ sand.have=false; faceForAttack(view.dw);
    const dx=boss.x-player.x, dy=(boss.y-boss.h*0.5)-(player.y-player.h*0.6), T=26;
    const aimed=Math.sign(dx)===player.face && Math.abs(dx)<view.dw*0.45;
    sand.shot={x:player.x,y:player.y-player.h*0.6,t:0,g:GRAV*0.6, vx:aimed?dx/T:player.face*view.dw*0.011, vy:aimed?dy/T-GRAV*0.6*(T+1)/2:-view.dh*0.008};
    sfx('throw'); } }
function startCount(){ boss.jump=null; boss.vx=0; rootsSeq=null; flyers=[]; cross=null; axeProj=null; beam=null; boss.atype='';
  setPhase('count',360); sand.hold=0; sfx('alert'); say('¡Se queda contando los granos! Acércate y mantén ARENA','#f2dc9a',150); }
function breakCount(){ setPhase('idle',20); sand.hold=0; say('El golpe lo sacó del trance','#ff9a80',80); }
function updateSand(){
  // aparece un montoncito de arena
  if(!sand.have && !sand.pile && !sand.shot && boss.phase!=='count' && --sand.wait<=0){
    const spots=[{x:view.ox+view.dw*0.12,y:groundY},{x:view.ox+view.dw*0.50,y:groundY},{x:view.ox+view.dw*0.88,y:groundY}]
      .concat(platforms.map(p=>({x:(p.x0+p.x1)/2,y:p.y})));
    const far=spots.filter(q=>Math.hypot(q.x-player.x,q.y-player.y)>view.dw*0.2);
    sand.pile=far[Math.floor(Math.random()*far.length)];
    if(!sand.hinted){ sand.hinted=true; say('Junta la arena brillante: al Trauco le fascina contarla','#f2dc9a',170); } }
  const q=sand.pile;
  if(q && Math.abs(player.x-q.x)<player.h*0.5 && Math.abs(player.y-q.y)<player.h*0.5){ sand.pile=null; sand.have=true; sfx('jump'); spawnPuff(q.x,q.y); }
  const g=sand.shot;
  if(g){ g.t++; g.x+=g.vx; g.vy+=g.g; g.y+=g.vy;
    if(Math.abs(g.x-boss.x)<boss.h*0.4 && Math.abs(g.y-(boss.y-boss.h*0.5))<boss.h*0.6){
      sand.shot=null; sand.wait=420;
      if(boss.phase==='stun'||boss.phase==='jump'||boss.phase==='leap'){ spawnPuff(g.x,g.y); sand.wait=180; say('No la vio: tírasela cuando esté quieto','#d6dccf',80); }
      else startCount(); }
    else if(g.t>90||g.y>groundY||g.x<view.ox||g.x>view.ox+view.dw){ sand.shot=null; sand.wait=150; spawnPuff(g.x,Math.min(g.y,groundY)); } }
  // renovar el pacto
  if(boss.phase==='count' && keys['o'] && nearBoss() && player.onGround && player.hurt<=0 && !player.attacking && !player.casting){
    player.vx=0; sand.hold++;
    if(sand.hold>=60){ sand.hold=0; dmgNum(boss.x,boss.y-boss.h*0.8,gain(22),'pact',false); player.esencia=Math.min(ESENCIA_MAX,player.esencia+30); num(player.x,player.y-player.h,'+30 esencia','ess',0.8); sfx('win'); shake=10;
      spawnFX('aura',boss.x,boss.y-boss.h*0.5,50,{scale:boss.h*1.4}); spawnFX('aura',player.x,player.y-player.h*0.5,40,{scale:player.h*1.3});
      setPhase('recover',30); say('✦ Pacto renovado ✦','#aef7c0',90); maybeEnrage(); if(equilibrio>=EQUIL_WIN) winGame(); }
  } else if(sand.hold>0) sand.hold=Math.max(0,sand.hold-3);
}
function drawSandPile(x,y,r){ ctx.save(); ctx.fillStyle='#e8cf87'; ctx.strokeStyle='#7a5f2a'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(x-r,y); ctx.quadraticCurveTo(x,y-r*1.25,x+r,y); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
function drawSand(){
  const q=sand.pile;
  if(q){ const r=player.h*0.28; glowDot(q.x,q.y-r*0.4,r*(2+0.3*Math.sin(time*0.12)),'255,220,120'); drawSandPile(q.x,q.y,r);
    ctx.fillStyle='#fff6cc'; for(let i=0;i<3;i++){ const a=(time*0.04+i*2.1)%6.28; ctx.fillRect(q.x+Math.cos(a)*r, q.y-r-Math.abs(Math.sin(a))*r, 3,3); } }
  const g=sand.shot; if(g){ ctx.fillStyle='#f3dd9c'; for(let i=0;i<14;i++){ ctx.fillRect(g.x-g.vx*(i%5)*0.5+Math.sin(i*7+g.t)*9, g.y-g.vy*(i%5)*0.5+Math.cos(i*5+g.t)*9, 4,4); } }
  if(boss.phase==='count'){ const n=1+Math.floor((1-boss.t/boss.dur)*37);
    drawSandPile(boss.x+boss.face*boss.h*0.42,boss.y,boss.h*0.14);
    ctx.save(); ctx.strokeStyle='#8af0b4'; ctx.lineWidth=3; ctx.beginPath(); ctx.ellipse(boss.x,boss.y,boss.h*0.55,boss.h*0.11,0,0,7); ctx.stroke();
    ctx.font='bold '+Math.round(boss.h*0.17)+'px Trebuchet MS'; ctx.textAlign='center'; ctx.lineWidth=4; ctx.strokeStyle='#2a2008'; ctx.fillStyle='#f2dc9a';
    const t=n+'… '+(n+1)+'…'; ctx.strokeText(t,boss.x,boss.y-boss.h*1.06); ctx.fillText(t,boss.x,boss.y-boss.h*1.06);
    if(sand.hold>0){ const w=boss.h*0.9; ctx.fillStyle='#163a2a'; ctx.fillRect(boss.x-w/2,boss.y-boss.h*1.32,w,10); ctx.fillStyle='#8af0b4'; ctx.fillRect(boss.x-w/2,boss.y-boss.h*1.32,w*sand.hold/60,10); }
    ctx.restore(); }
}
function updateBoss(){
  if(boss.hitT>0)boss.hitT--; if(boss.jumpCD>0)boss.jumpCD--; if(boss.fade>0)boss.fade--;
  if(boss.phase==='defeat'){ boss.defT++; boss.moving=false; return; }
  boss._px=boss.x;
  const pMoving=Math.abs(player.vx)>0.6;
  boss.t -= (boss.enraged?1.82:1.456)*(1+0.05*Math.min(hero.wins,5));  // velocidad de cadencia (+40% y +30%)
  boss.sinceAtk=(boss.sinceAtk||0)+1; // cuánto lleva sin atacar (anti-quedarse-quieto)
  // giro con zona muerta: evita que gire como loco cuando el pudú queda justo encima
  if(player.x < boss.x-44) boss.face=-1; else if(player.x > boss.x+44) boss.face=1;
  const ENR=boss.enraged?1.15:1;    // (el 20% más lento de movimiento ya está en ASPD/DSPD)
  boss.sinceThrow=(boss.sinceThrow||0)+1;
  if(boss.phase==='jump'){
    const J=boss.jump; J.t++; const q=Math.min(1,J.t/J.dur);
    boss.x=J.x0+(J.x1-J.x0)*q; boss.y=J.y0+(J.y1-J.y0)*q - Math.min(J.arc,Math.max(0,(J.y0+J.y1)/2-(view.oy+boss.h*1.12)))*4*q*(1-q); boss.onGround=false; boss.vy=0; boss.vx=0;
    if(q>=1){ boss.y=J.y1; boss.onGround=true; boss.jumpCD=45; spawnPuff(boss.x,boss.y); if(flyers.some(a=>!a.back)) setPhase('channel',999); else setPhase('idle',14); }
  } else {
    const bPrev=boss.y; boss.vy+=GRAV; boss.y+=boss.vy; boss.onGround=false;
    if(boss.y>=groundY){boss.y=groundY;boss.vy=0;boss.onGround=true;}
    for(const p of platforms){ if(boss.phase!=='leap'&&boss.vy>=0&&boss.x>p.x0-6&&boss.x<p.x1+6&&bPrev<=p.y+8&&boss.y>=p.y){boss.y=p.y;boss.vy=0;boss.onGround=true;break;} }
  }
  if(player.onGround) player.sup=supportOf(player.x,player.y);
  const bsup=boss.onGround?supportOf(boss.x,boss.y):null;
  // si el pudú está en otro nivel, el Trauco salta hasta allá
  if(boss.onGround && boss.jumpCD<=0 && player.onGround && (boss.phase==='idle'||boss.phase==='approach')){
    const psup=player.sup||null;
    const key=q=>q?q.x0+':'+q.y:'suelo';
    if(key(psup)!==key(bsup)) startJump(psup);
  }
  const dist=player.x-boss.x, adist=Math.abs(dist), reach=boss.h*0.65;
  let bvx=0; // velocidad horizontal deseada (se suaviza más abajo)
  switch(boss.phase){
    case 'idle':
      if(boss.backoff>0){ boss.backoff--; bvx=-Math.sign(dist)*DSPD*1.7; } // crea espacio
      else if(adist>reach) bvx=Math.sign(dist)*DSPD*2.1*ENR;               // persigue
      else bvx=Math.sin(time*0.045)*DSPD*1.2;                              // nunca queda clavado: tantea
      if(boss.t<=0 || boss.sinceAtk>150 || (boss.sinceThrow>250&&!axeBusy())) decide();
      break;
    case 'approach':
      if(adist>reach) bvx=Math.sign(dist)*ASPD*1.6*ENR;
      if(adist<=boss.h*0.8 && Math.abs(player.y-boss.y)<boss.h*0.4) setPhase('axe_wind',48);
      else if(boss.t<=0) decide();
      break;
    case 'axe_wind': if(boss.t<=0){ boss.swungHit=false; setPhase('axe_swing',34); } break;
    case 'axethrow_wind': if(boss.t<=0){ throwAxe(); recoverFrom(TI.axe,4); } break;
    case 'cross_wind': if(boss.t<=0){ startCross(); if(boss.stage>2) rootsSeq={left:1,wait:42}; recoverFrom(TI.axe,4); } break;
    case 'homing_wind': if(boss.t<=0){ throwHoming(); setPhase('channel',999); } break;
    case 'channel': break;
    case 'axe_swing':
      if(!boss.swungHit && boss.t<=boss.dur-8){ boss.swungHit=true; const sx=boss.x+boss.face*boss.h*0.4;   // impacto temprano = esquivable con dash
        spawnFX('spark',sx,boss.y-boss.h*0.25,14,{scale:boss.h*0.4});
        if(Math.abs(player.y-boss.y)<boss.h*0.4 && Math.abs(player.x-sx)<boss.h*0.55){
          if(player.attacking && player.atkT<=16 && player.atkDir==='side' && player.face===(Math.sign(boss.x-player.x)||player.face)) parry(sx);
          else hurtPlayer(); } }
      if(boss.t<=0){ recoverFrom(TI.axe,4); } break;
    case 'gaze_wind':
      if(boss.t<=0){ const ey=groundY-player.h*0.45;
        beam={t:0,life:40,x:boss.x+boss.face*boss.h*0.18,y:ey,face:boss.face,len:W*0.6,h:boss.h*0.33,hit:false};
        sfx('beam'); boss.atype='gaze'; setPhase('attack',46);
      } break;
    case 'roots_wind':
      if(boss.t<=0){ if(boss.stage>2){ rootsSeq={left:3,wait:0}; addBranch(player.x<view.ox+view.dw/2?1:-1,45); }   // fase 3: combinado
        else if(boss.stage<2 || (boss.rootIdx||0)%2===0) rootsSeq={left:3,wait:0}; else startBranches(); boss.rootIdx=(boss.rootIdx||0)+1; boss.atype='roots'; setPhase('attack',80); } break;
    case 'leap':
      if(!boss.onGround){ boss.landX=player.x; const dx=boss.landX-boss.x; boss.x += Math.max(-ASPD*2.4, Math.min(ASPD*2.4, dx*0.18)); }
      else if(!boss.leapHit && (boss.dur-boss.t)>8){ boss.leapHit=true; shake=18; hitstop=5;
        spawnFX('thorn', boss.x, groundY, 26, {scale:boss.h*0.95}); spawnFX('spark', boss.x, groundY-10, 14, {scale:boss.h*0.7});
        if(onGroundLevel() && Math.abs(player.x-boss.x)<boss.h*0.95) hurtPlayer();
        recoverFrom(TI.axe,4); }
      else if(boss.t<=0){ recoverFrom(TI.axe,4); }
      break;
    case 'attack':
      if(boss.t<=0){ const at=boss.atype; boss.atype='';
        if(at==='gaze') recoverFrom(TI.gaze,4); else if(at==='roots') recoverFrom(TI.roots,6); else recoverFrom(TI.idle,4); } break;
    case 'recover': if(boss.t<=0){ setPhase('idle',40); } break;
    case 'stun': if(boss.t<=0){ settleTo('idle',40); } break;
    case 'count': if(boss.t<=0){ setPhase('idle',30); } break;
  }
  if(boss.phase.endsWith('_wind')||boss.phase==='channel') boss.vx*=0.75;
  if(boss.phase==='count'){ boss.vx=0; bvx=0; }
  // velocidad suave (acelera/desacelera) para un movimiento fluido
  boss.vx += (bvx - boss.vx)*0.14; if(Math.abs(boss.vx)<0.04) boss.vx=0;
  boss.x += boss.vx;
  if(boss.onGround && boss.phase!=='jump'){ const p=supportOf(boss.x-boss.vx,boss.y); if(p) boss.x=Math.max(p.x0,Math.min(p.x1,boss.x)); }
  boss.walkPhase += Math.abs(boss.vx)*0.10;   // el paso avanza con lo que camina (no patina)
  boss.x=Math.max(view.ox+70,Math.min(view.ox+view.dw-70,boss.x));
  boss.moving = Math.abs(boss.x-boss._px) > 0.3;
  // beam update + damage
  if(beam){ beam.t++;
    if(beam.t>8 && beam.t<32 && !beam.hit){
      const bx0=beam.x, bx1=beam.x+beam.face*beam.len;
      const lo=Math.min(bx0,bx1),hi=Math.max(bx0,bx1);
      if(onGroundLevel() && player.x>lo && player.x<hi && Math.abs((groundY-player.h*0.45)-beam.y)<player.h*0.6){ beam.hit=true; hurtPlayer(); }
    }
    if(beam.t>=beam.life) beam=null;
  }
}
function windFrame(set,n){ const q=1-boss.t/boss.dur; if(q<0.22) return TI.idle[0]; return frameOf(set, Math.min(n-1,Math.floor((q-0.22)/0.45*n))); }
function bossFrame(){
  const ph=boss.phase;
  if(ph==='count') return TI.idle[0];
  if(boss.hitT>0 && ph!=='defeat') return frameOf(TI.hit, Math.floor((14-boss.hitT)/4));
  if(ph==='defeat') return frameOf(TI.defeat, Math.min(4,Math.floor(boss.defT/12)));
  if(ph==='idle') return boss.moving ? frameOf(TI.walk, Math.floor(boss.walkPhase)%10) : frameOf(TI.idle, Math.floor(time/17)%4);
  if(ph==='recover'){
    if(boss.moving) return frameOf(TI.walk, Math.floor(boss.walkPhase)%10);
    const p = 1 - boss.t/boss.dur; // 0..1
    if(boss.retSet && p<0.55){ const k=Math.round((boss.retN-1)*(1 - p/0.55)); return frameOf(boss.retSet, Math.max(0,Math.min(boss.retN-1,k))); }
    return frameOf(TI.idle, Math.floor(time/8)%4);
  }
  if(ph==='channel') return TI.gaze[2];
  if(ph==='stun') return frameOf(TI.stun, Math.floor(time/8)%4);
  if(ph==='approach') return frameOf(TI.walk, Math.floor(boss.walkPhase)%10);
  if(ph==='jump') return frameOf(TI.walk, 3);
  if(ph==='leap') return boss.onGround ? TI.axe[5] : frameOf(TI.axe, 3);
  if(ph==='axe_wind') return frameOf(TI.axe, Math.min(3,Math.floor((1-boss.t/boss.dur)*4)));
  if(ph==='axethrow_wind'||ph==='cross_wind'||ph==='homing_wind') return windFrame(TI.axe,4);
  if(ph==='axe_swing') return boss.t>8?TI.axe[4]:TI.axe[5];
  if(ph==='gaze_wind') return windFrame(TI.gaze,4);
  if(ph==='roots_wind') return windFrame(TI.roots,4);
  if(ph==='attack'){ if(boss.atype==='gaze') return frameOf(TI.rays,Math.min(3,Math.floor((1-boss.t/boss.dur)*4)));
                     if(boss.atype==='roots') return TI.roots[5]; return TI.idle[0]; }
  return TI.idle[0];
}
// dibuja el cuadro más cercano (sin transparencia/ghosting)
function drawAnimBlend(arr, fidx, cx, footY, standH, face){
  const n=arr.length; const idx=((Math.round(fidx)%n)+n)%n;
  drawAnim(arr[idx],cx,footY,standH,face);
}
function drawBoss(){
  const sx=shake>0?(Math.random()-.5)*8:0;
  const f=bossFrame();
  const footY=boss.y + boss.h*BOSS_FOOT;
  // animaciones cíclicas mezcladas (caminar / idle) = movimiento más fluido
  const ph=boss.phase;
  let blended=false;
  const openNow=(ph==='recover'||ph==='stun');
  ctx.save(); if(openNow){ ctx.shadowColor='#ffe36a'; ctx.shadowBlur=(14+8*Math.sin(time*0.25))*DPR; }
  if(boss.hitT<=0){
    if((ph==='idle'||ph==='recover'||ph==='approach') && boss.moving){ drawAnimBlend(TI.walk, boss.walkPhase, boss.x+sx, footY, boss.h, boss.face); blended=true; }
    else if(ph==='idle' || ph==='recover'){ drawAnimBlend(TI.idle, time/17, boss.x+sx, footY, boss.h, boss.face); blended=true; }
    else if(ph==='axe_wind'){ drawAnimBlend(TI.axe, (1-boss.t/boss.dur)*3, boss.x+sx, footY, boss.h, boss.face); blended=true; }
    else if(ph==='axe_swing'){ drawAnimBlend(TI.axe, 3+(1-boss.t/boss.dur)*2, boss.x+sx, footY, boss.h, boss.face); blended=true; }
  }
  const open=(ph==='recover'||ph==='stun');
  if(open){ ctx.save(); ctx.strokeStyle='#ffe36a'; ctx.lineWidth=3; ctx.beginPath();
    ctx.ellipse(boss.x,boss.y,boss.h*(0.40+0.04*Math.sin(time*0.25)),boss.h*0.09,0,0,7); ctx.stroke(); ctx.restore(); }
  if(!blended){ let sy=1; if(ph.endsWith('_wind')){ const q=1-boss.t/boss.dur; if(q<0.34) sy=1-0.09*Math.sin(Math.PI*q/0.34); }
    if(ph==='count') sy=0.86+0.015*Math.sin(time*0.2);
    ctx.save(); ctx.translate(boss.x+sx,footY); ctx.scale(2-sy,sy); drawAnim(f,0,0,boss.h,boss.face); ctx.restore(); }
  ctx.restore();
  if(boss.enraged){ ctx.save(); ctx.globalCompositeOperation='lighter'; const gy=boss.y-boss.h*0.5, rad=boss.h*0.72;
    const a=0.12+0.08*Math.sin(time*0.15); const gr=ctx.createRadialGradient(boss.x+sx,gy,rad*0.2,boss.x+sx,gy,rad);
    gr.addColorStop(0,`rgba(255,90,64,${a})`); gr.addColorStop(1,'rgba(255,90,64,0)');
    ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(boss.x+sx,gy,rad,0,7); ctx.fill(); ctx.restore(); }
  // (se eliminó el fundido fantasma que hacía ver dos Traucos superpuestos)
  if(boss.hitT>0){ ctx.save();ctx.globalAlpha=boss.hitT/22*0.7;ctx.globalCompositeOperation='lighter';drawAnim(f,boss.x+sx,footY,boss.h,boss.face);ctx.restore(); }
  // poise pips (progress toward stun) above boss when not stunned
  if((boss.phase==='recover'||boss.phase==='idle'||boss.phase==='approach') && boss.poise>0){
    const n=POISE_MAX, pw=14, tot=n*pw, x0=boss.x+sx-tot/2;
    for(let i=0;i<n;i++){ ctx.fillStyle=i<boss.poise?'#ffe58a':'rgba(255,255,255,0.25)';
      ctx.beginPath();ctx.arc(x0+i*pw+pw/2, boss.y-boss.h-16, 4,0,7);ctx.fill(); } }
  // --- AVISOS DE ATAQUE: brillo de carga sobre el Trauco (diegético) + señal mínima de posición ---
  const cyG=boss.y-boss.h*0.45;
  const glow=(r,g,bl)=>{ const prog=1-boss.t/boss.dur, rad=boss.h*(0.45+0.32*prog);
    ctx.save(); ctx.globalCompositeOperation='lighter';
    const gr=ctx.createRadialGradient(boss.x,cyG,rad*0.12,boss.x,cyG,rad);
    gr.addColorStop(0,`rgba(${r},${g},${bl},${(0.20+0.33*prog).toFixed(2)})`); gr.addColorStop(1,`rgba(${r},${g},${bl},0)`);
    ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(boss.x,cyG,rad,0,7); ctx.fill(); ctx.restore(); };
  if(boss.phase==='axe_wind') glow(255,196,96);
  else if(boss.phase==='axethrow_wind') glow(255,170,80);
  else if(boss.phase==='cross_wind') glow(255,214,70);
  else if(boss.phase==='homing_wind') glow(165,100,255);
  else if(boss.phase==='gaze_wind'){ glow(255,110,88);
    const prog=1-boss.t/boss.dur, ey=groundY-player.h*0.45, x0=boss.x+boss.face*boss.h*0.18, x1=x0+boss.face*W*0.6;
    ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=0.08+0.22*prog; ctx.strokeStyle='#ff9b6b'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(x0,ey); ctx.lineTo(x1,ey); ctx.stroke(); ctx.restore(); }
  else if(boss.phase==='roots_wind') glow(120,210,92);
  else if(boss.phase==='leap') glow(255,110,88);
  // salto-golpe: sombra de aterrizaje
  if(boss.phase==='leap' && boss.landX!=null){ ctx.save(); ctx.globalAlpha=0.25+0.3*Math.sin(time*0.6);
    ctx.fillStyle='rgba(255,120,90,0.55)'; ctx.beginPath(); ctx.ellipse(boss.landX,groundY+6,64,12,0,0,7); ctx.fill(); ctx.restore(); }
}

// ---------- background ----------
function drawBackground(){
  // rellena las franjas (fuera del fondo) con tono bosque oscuro — vista "de más lejos"
  ctx.fillStyle='#0a1310'; ctx.fillRect(0,0,W,H);
  if(BG.complete&&BG.naturalWidth){ ctx.drawImage(BG,view.ox,view.oy,view.dw,view.dh); }
  if(H>W){ ctx.fillStyle='#cfe8c0'; ctx.font='16px serif'; ctx.textAlign='center';
    ctx.fillText('Gira el celular para jugar en grande',W/2,Math.max(90,view.oy-24)); ctx.textAlign='left'; }
}

// ---------- HUD ----------
function drawHUD(){
  if(banner && state==='play'){ ctx.save(); ctx.font='bold '+Math.round(Math.max(18,view.dh*0.045))+'px Trebuchet MS'; ctx.textAlign='center'; ctx.lineWidth=5;
    ctx.strokeStyle='#101a14'; ctx.fillStyle=banner.color; ctx.strokeText(banner.text,W/2,view.oy+view.dh*0.21); ctx.fillText(banner.text,W/2,view.oy+view.dh*0.21); ctx.restore(); }
  hudTrauco(); hudEcco();
  if(sand.have) pastilla(70,58,'arena','Arena lista');
  if(noEs>0){ noEs--; ctx.save(); ctx.fillStyle='#ffd27a'; ctx.strokeStyle='#1a1006'; ctx.lineWidth=3; ctx.font='bold 12px Trebuchet MS'; ctx.strokeText('Sin energía: golpea con la espada',70,92); ctx.fillText('Sin energía: golpea con la espada',70,92); ctx.restore(); }
  // canalización de curación
  if(player.healing){ const p=player.healT/HEAL_TIME;
    ctx.fillStyle='rgba(0,0,0,0.5)';ctx.fillRect(W/2-52,H*0.2-10,104,14);
    ctx.fillStyle='#8af0b4';ctx.fillRect(W/2-50,H*0.2-8,100*p,10);
    ctx.fillStyle='#eafff2';ctx.font='bold 12px Trebuchet MS';ctx.textAlign='center';ctx.fillText('Curando…',W/2,H*0.2-16); ctx.textAlign='left'; }
  ctx.textAlign='left';
  // viñeta de furia (fase 2)
  if(boss.enraged && state==='play'){ const g=ctx.createRadialGradient(W/2,H/2,H*0.3,W/2,H/2,H*0.75);
    g.addColorStop(0,'rgba(0,0,0,0)'); g.addColorStop(1,'rgba(150,30,20,'+(0.14+0.05*Math.sin(time*0.12))+')');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H); }
}
// avisos sobre el jefe (en coordenadas de mundo)
function drawBossLabels(){
  if(boss.phase==='stun'){ ctx.fillStyle='#ffe58a';ctx.font='bold 20px Trebuchet MS';ctx.textAlign='center';ctx.fillText('¡ATURDIDO! Golpéalo ✦',boss.x,boss.y-boss.h-26); }
  else if(boss.phase==='recover'){ ctx.fillStyle='#cfe8a0';ctx.font='bold 16px Trebuchet MS';ctx.textAlign='center';ctx.fillText('¡Pégale!',boss.x,boss.y-boss.h-26); }
  ctx.textAlign='left';
}

// ---------- end ----------
function winGame(){ sfx('win'); state='winning'; boss.phase='defeat'; boss.defT=0; beam=null; roots=[]; rootsSeq=null; branches=[]; waves=[]; flyers=[]; cross=null; axeProj=null; winSeq=0;
  spawnFX('aura', boss.x, boss.y-boss.h*0.5, 90, {scale:boss.h*1.3}); }
function resultHTML(){ const sec=Math.round(runT/60), fmt=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  const medal=(player.vida>=4&&sec<=90)?'🥇 Oro':(player.vida>=2?'🥈 Plata':'🥉 Bronce');
  let best=null; try{ best=+localStorage.getItem('pudu_best')||null; if((!best||sec<best)) localStorage.setItem('pudu_best',sec); }catch(e){}
  return '<br><br><b style="font-size:1.3em;color:#ffe58a">'+medal+'</b><br>Tiempo '+fmt(sec)+' · Corazones '+player.vida+' de 5'+
    (best?(sec<best?'<br>¡Nuevo récord! Antes: '+fmt(best):'<br>Tu récord: '+fmt(best)):'')+
    '<br><span style="font-size:.85em">Oro: 4 corazones o más en 1:30</span>'; }
function award(win){ if(awarded) return ''; awarded=true;
  const xp=Math.round(equilibrio)+(win?60+player.vida*8:0); if(win){ hero.wins++; hero.stage=0; } const ups=addXP(xp); labelMenu();
  return '<br><br>+'+xp+' de experiencia'+(ups?' · <b style="color:#ffe58a">¡Subiste a nivel '+hero.lvl+'!</b>':' · Nivel '+hero.lvl)+
    (win?'<br><span style="font-size:.85em">La próxima vez el Trauco se resistirá más.</span>':''); }
function showWin(){ state='end'; document.getElementById('againBtn').textContent='Jugar de nuevo';
  document.getElementById('endTitle').textContent='Equilibrio restaurado';
  document.getElementById('endTitle').style.color='#9fe6a8';
  document.getElementById('endText').innerHTML='El Trauco vuelve a su lado de bosque. El pacto se renueva y la vegetación revive.<br><br>Ecco es el guardián que Chiloé esperaba. 🌿'+resultHTML()+award(true);
  document.getElementById('endScreen').classList.remove('hidden'); }
function loseGame(){ sfx('lose'); state='end'; document.getElementById('againBtn').textContent='Jugar de nuevo';
  document.getElementById('endTitle').textContent='El bosque se apaga';
  document.getElementById('endTitle').style.color='#e88a7a';
  document.getElementById('endText').innerHTML='Ecco cae y el desequilibrio avanza… pero un guardián nunca se rinde.<br><br>Inténtalo otra vez.'+award(false);
  document.getElementById('endScreen').classList.remove('hidden'); }
function startGame(){ paused=false; reset(); state='play';
  show(null); }
document.getElementById('againBtn').onclick=()=>{ const b=document.getElementById('againBtn');
  if(b.textContent==='Jugar de nuevo') startGame(); else { b.textContent='Jugar de nuevo'; irEtapa(nextStage); } };
const on=(id,f)=>document.getElementById(id).onclick=f;
on('startBtn',()=>paused?resumeGame():irEtapa(Math.min(hero.stage||0,STAGES.length)));
on('mapBtn',openMap); on('salaBtn',()=>playStage('sala')); on('mapOk',goBack);
on('mapList',e=>{ const t=e.target.dataset||{}; if(t.s!==undefined) irEtapa(+t.s); });
on('restartBtn',()=>{ paused=false; if(pausedFrom==='level') playStage(LV.n); else startGame(); });
on('stats1',()=>openStats('startScreen'));
on('stats2',()=>openStats('endScreen'));
on('menuBtn2',goMenu);
on('howBtn',openHow); on('howOk',goBack); on('statsOk',goBack);
on('eraseBtn',eraseHero);
on('statsReset',()=>{ hero.vel=hero.agi=hero.fue=hero.mag=0; saveHero(); renderStats(); });
on('statList',e=>{ const t=e.target.dataset||{}; if(t.k) addPoint(t.k,+t.d); });
labelMenu();

// ---------- loop ----------
const STEP=1000/60; let lastT=null, acc=0;
function tick(){ toquePaso();
  time++;
  computeView();
  if(shake>0)shake--;
  audioTick();
  if(state==='level'){ if(hitstop>0) hitstop--; else lvTick(); return; }
  if(hitstop>0){ hitstop--; } else if(slowmo>0 && --slowmo%3!==0){ } else {
    if(state==='play'){ updatePlayer(); updateBoss(); updateAxeProj(); updateSand(); updateRoots(); updateBranches(); updateWaves(); updateCross(); updateFlyers(); updateFX(); }
    else if(state==='winning'){ updateBoss(); updateFX(); player.animT++; winSeq++;
      if(winSeq>90) showWin(); }
  }
  if(banner && --banner.t<=0) banner=null;
}
function draw(){
  menuBtn.style.display=(state==='play'||state==='level')?'':'none';
  { const v=(state==='play'||state==='level'||state==='winning')?'':'none', el=document.getElementById('touch'); if(el.style.display!==v) el.style.display=v; }
  const lvl=state==='level'||(state==='pause'&&pausedFrom==='level')||(state==='end'&&!!LV&&LV.done);
  document.getElementById('t-sand').style.display=lvl?'none':'';
  if(lvl){ lvDraw(); drawTrazo(); return; }
  // cámara horizontal: sigue al pudú (suave)
  const camTarget=Math.max(0,Math.min(Math.max(0,WORLD_W-W), player.x-W/2));
  cam.x += (camTarget-cam.x)*0.14;
  if(Math.abs(cam.x-camTarget)<0.5) cam.x=camTarget;
  if(state==='start'){ drawPortada(); return; }
  ctx.save(); ctx.translate(-Math.round(cam.x),0);
  drawBackground();
  if(state==='play'||state==='winning'||state==='end'){
    lightRays(2); drawBeam(); drawFX(); drawBoss(); drawBossLabels(); drawRoots(); drawBranches(); drawAxeProj(); drawCross(); drawFlyers(); ambient(2,0);
    drawSand(); drawTrail(); drawWaves();
    // player
    if(state==='winning'){ drawAnim(frameOf(PI.win,Math.min(3,Math.floor(winSeq/18))), player.x, player.y, player.h, player.face); }
    else { let pa=1; if(state==='play'&&player.inv>0) pa=0.55+0.35*Math.sin(time*0.45);
      let ph=player.h; if(player.st==='idle'||player.st==='heal') ph=player.h*(1+0.018*Math.sin(time*0.09)); // respiración sutil
      ctx.save(); ctx.globalAlpha=pa; drawAnim(playerFrame(), player.x, player.y, ph, player.face); ctx.restore(); }
  }
  ctx.restore();
  if(state==='play'||state==='winning'||state==='end') drawHUD();
  drawTrazo();
}
function loop(now){
  if(now===undefined||lastT===null){ tick(); draw(); }
  else { acc+=Math.min(100,now-lastT); let n=0; while(acc>=STEP-2){ tick(); acc-=STEP; n++; } if(n) draw(); }
  if(now!==undefined) lastT=now;
  requestAnimationFrame(loop);
}
let _bootStart=0, _booted=false;
function boot(){ resize();
  if(!_bootStart) _bootStart=Date.now();
  const timedOut = (Date.now()-_bootStart) > 45000;   // arranca igual si algún asset se cuelga
  if(!_booted && (loaded>=total || timedOut)){ _booted=true;
    document.getElementById('loading').classList.add('hidden'); document.getElementById('startScreen').classList.remove('hidden'); labelMenu(); loop(); }
  else if(!_booted){ document.getElementById('loading').textContent='Cargando el bosque… '+Math.round(Math.min(100,loaded/total*100))+'%'; setTimeout(boot,80); }
}

;

// ====================================================================
//  ETAPAS PREVIAS AL JEFE  (todo en unidades de "casilla")
// ====================================================================
const LVI={}; const LVBG=[null,null,null];
const LV_SPRITES={climb:6,treeL:1,treeR:1,vines:1,fern:1,log:1,ground:1,ledge:1,plank:1,spikes:1,logroll:4,mushroom:2,totem:2,frog:4,guina:4,chucao:4,spider:4,cap:1,dirt:1,post:2,board:4,rope:1,stake:7,fire:6,lbase:1,lhandle:1,sign:1,arch:1,brujo:6,brujob:18,soga:8,coo:4,basilisco:4};
const lvAsset=p=>(typeof ASSETS!=='undefined'&&ASSETS[p])?ASSETS[p]:null;
(function(){ if(typeof ASSETS==='undefined') return;
  for(const s in LV_SPRITES){ LVI[s]=[]; for(let i=0;i<LV_SPRITES[s];i++){ const src=lvAsset('sprites/lv/'+s+'_'+i+'.webp'); if(!src) continue; const im=new Image(); im.src=src; LVI[s][i]=im; } }
  for(let i=0;i<3;i++){ const src=lvAsset('sprites/lv/back_'+i+'.webp'); if(src){ LVBG[i]=new Image(); LVBG[i].src=src; } } })();
const lvim=(s,i)=>{ const a=LVI[s]; const im=a&&a[i||0]; if(!(im&&im.complete&&im.naturalWidth)) return null; return (s==='dirt'||s==='cap')&&LV&&LV.def.costa?arenaTex(im,s):im; };

// ---------- construcción de mapas ----------
function newMap(w,h){ const m={w,h,g:[],tag:{},levers:[],totems:[],signs:[],foes:[],seeds:[],movers:[],spawners:[],checks:[],flores:[],arenas:[],sogas:[],par:120,order:null,start:[2,h-3],exit:null};
  for(let y=0;y<h;y++) m.g.push(new Array(w).fill('.'));
  m.fill=(x,y,fw,fh,c,id)=>{ for(let j=y;j<y+fh;j++) for(let i=x;i<x+fw;i++) if(i>=0&&i<w&&j>=0&&j<h){ m.g[j][i]=c; if(id) m.tag[i+','+j]=id; } };
  m.lever=(x,y,id,o)=>m.levers.push(Object.assign({x,y,id},o||{}));
  m.sign=(x,y,text)=>m.signs.push({x,y,text});
  m.foe=(type,x,y,o)=>m.foes.push(Object.assign({type,x,y},o||{}));
  m.seed=(...p)=>{ for(const q of p) m.seeds.push({x:q[0],y:q[1]}); };
  m.flor=(...p)=>{ for(const q of p) m.flores.push({x:q[0],y:q[1]}); };
  m.soga=(x,y,len,amp,period,phase)=>m.sogas.push({x,y,len,amp,period,phase:phase||0});
  return m; }

const STAGES=[
{ name:'El Sendero del Bosque', sub:'Etapa 1 · aprende a moverte y a mirar antes de saltar', back:0, build(){
  const m=newMap(234,14), G=11; m.par=110;
  m.start=[2,G];
  m.fill(0,G,23,3,'#'); m.sign(5,G,'Mantén SALTO para llegar más alto. Se puede saltar dos veces.');
  m.seed([10,8],[11,7],[12,7],[13,8]);
  m.fill(16,9,3,1,'='); m.seed([17,8]);
  m.fill(23,13,3,1,'^');
  m.fill(26,G,25,3,'#'); m.foe('frog',33,G); m.sign(28,G,'Golpea en el aire hacia abajo y rebotarás sobre los bichos.');
  m.fill(38,G-1,3,1,'^'); m.seed([39,7]);
  m.fill(44,G-2,3,2,'#'); m.seed([45,7]);
  // acertijo 1: la puerta se abre con una palanca que está muy alta
  m.fill(51,G,20,3,'#'); m.fill(54,G-1,1,1,'m'); m.fill(57,4,8,1,'='); m.seed([58,3],[59,3]);
  m.lever(62,4,'a'); m.fill(68,0,1,G,'D','a'); m.sign(50,G,'La puerta está cerrada. ¿Y esa palanca allá arriba?');
  m.checks.push({x:72,y:G});
  m.fill(71,G,13,3,'#'); m.foe('guina',79,G,{a:73,b:83});
  m.fill(84,13,8,1,'^'); m.fill(84,G,8,1,'c'); m.sign(82,G,'Las tablas viejas se caen. No te detengas.'); m.seed([86,9],[88,9],[90,9]);
  // acertijo 2: puente que dura poco
  m.fill(92,G,10,3,'#'); 
  m.lever(98,G,'b',{time:250}); m.sign(94,G,'El puente del Trauco dura muy poco. ¡Corre y usa el dash!');
  m.fill(102,13,16,1,'^'); m.fill(102,G,16,1,'B','b'); m.seed([106,9],[110,9],[114,9]);
  m.fill(118,G,22,3,'#'); m.foe('frog',125,G); m.foe('chucao',129,7); m.seed([122,8],[123,7],[124,8]);
  // tramo 4: estacas con ritmo (se presentan sobre suelo firme)
  m.checks.push({x:137,y:G});
  m.fill(140,G,30,3,'#'); m.sign(141,G,'Las estacas suben y bajan. Mira el ritmo y pasa cuando se escondan.');
  m.fill(144,G-1,2,1,'T'); m.fill(150,G-1,2,1,'T'); m.fill(156,G-1,3,1,'T'); m.seed([147,9],[153,9],[157,7]);
  m.fill(163,G-1,1,1,'m'); m.fill(166,3,3,1,'='); m.flor([167,2]);
  // tramo 5: balsa sobre las estacas
  m.fill(170,13,16,1,'^'); m.movers.push({x0:171,x1:182,y:G,w:3,period:300}); m.seed([175,8],[178,8],[181,8]);
  // tramo 6: emboscada
  m.fill(186,G,48,3,'#'); m.checks.push({x:187,y:G}); m.sign(190,G,'El bosque se defiende: vence a TODOS los bichos para abrir el paso.');
  m.foe('frog',196,G,{g:'amb1'}); m.foe('guina',201,G,{a:193,b:207,g:'amb1'}); m.foe('chucao',200,7,{g:'amb1'});
  m.fill(210,0,1,G,'D','amb1'); m.arenas.push('amb1');
  // final: todo junto
  m.fill(214,G-1,2,1,'T'); m.fill(219,G-1,1,1,'m'); m.fill(222,3,3,1,'='); m.flor([223,2]); m.seed([217,8],[222,7]);
  m.flor([45,4]);
  m.foe('basilisco',78,G,{a:75,b:82}); m.foe('coo',123,6); m.foe('basilisco',160,G,{a:159,b:162}); m.foe('coo',205,6,{g:'amb1'});
  m.exit={x:229,y:G};
  return m; } },
{ name:'La Subida de los Alerces', sub:'Etapa 2 · troncos rodando', back:1, build(){
  const m=newMap(24,92); m.par=170;
  m.fill(0,0,1,92,'#'); m.fill(23,0,1,92,'#');
  const F=[87,82,77,72,67,62,57,52,47,42,37,32,27,22,17,12];
  m.fill(1,87,22,5,'#'); m.start=[3,87];
  m.sign(6,87,'Sube por las enredaderas (mantén ↑ o el botón de salto) y salta al llegar. Los troncos se saltan o se rompen.');
  for(let i=1;i<F.length;i++){ const y=F[i], right=i%2===1;
    if(right) m.fill(1,y,18,1,'#'); else m.fill(5,y,18,1,'#');
    m.fill(right?21:2, y-2, 1, F[i-1]-y+2, 'H'); }           // enredadera en cada hueco
  m.spawners.push({x:2.5,y:41,dir:1,every:250,first:60},{x:2.5,y:11,dir:1,every:230,first:120});
  m.seed([10,85],[11,85],[8,80],[14,80],[12,75],[9,70],[15,65],[7,60],[13,55],[11,50],[12,45]);
  m.foe('frog',12,77); m.foe('guina',11,62,{a:6,b:18}); m.foe('frog',9,47);
  // acertijo 3: rojo y azul se turnan; cada piso pide volver a tirar la palanca
  m.fill(1,67,4,1,'r'); m.lever(15,72,'sw',{toggle:true}); m.sign(17,72,'Rojo y azul se turnan: la palanca cambia cuál está firme.');
  m.fill(19,62,4,1,'u'); m.lever(7,67,'sw',{toggle:true});
  m.fill(19,52,4,1,'r'); m.lever(6,57,'sw',{toggle:true}); m.sign(14,57,'Piensa qué color necesitas antes de tirar la palanca.');
  m.fill(1,47,4,1,'u'); m.lever(8,52,'sw',{toggle:true});
  // la copa: estacas con ritmo y los guardianes del alerce
  m.checks.push({x:8,y:72},{x:12,y:52},{x:8,y:32});
  m.sign(6,42,'Falta la copa. Aquí arriba las estacas suben y bajan.');
  m.fill(9,36,2,1,'T'); m.fill(14,36,2,1,'T'); m.seed([11,35],[17,35]);
  m.foe('guina',12,32,{a:9,b:16}); m.foe('frog',7,32);
  m.fill(12,26,2,1,'T'); m.foe('chucao',10,24); m.seed([8,25],[17,25]);
  m.fill(15,21,2,1,'T'); m.fill(9,21,2,1,'T'); m.seed([7,20]);
  m.foe('guina',11,17,{a:8,b:14}); m.foe('frog',15,17); m.seed([11,15],[13,15]);
  m.flor([22,74],[22,40],[22,20]);
  m.foe('coo',14,69); m.foe('coo',9,44); m.foe('luz',12,58); m.foe('basilisco',11,52,{a:8,b:17}); m.foe('luz',14,29);
  m.exit={x:16,y:12}; m.sign(8,12,'¡Arriba! Desde aquí se ve el pantano.');
  return m; } },
{ name:'El Pantano de los Tótems', sub:'Etapa 3 · piensa antes de golpear', back:2, build(){
  const m=newMap(242,14), G=11; m.par=160;
  m.start=[2,G]; m.fill(0,G,12,3,'#'); m.fill(0,13,242,1,'~'); m.fill(0,G,12,3,'#');
  m.sign(5,G,'El agua del pantano no perdona. Fíjate cómo se mueven las balsas.');
  m.movers.push({x0:13,x1:18,y:G,w:3,period:300},{x0:22,x1:27,y:G-1,w:3,period:300,phase:150});
  m.seed([17,8],[24,7]);
  m.fill(31,G,12,3,'#'); m.foe('frog',37,G); m.foe('chucao',35,7);
  m.fill(43,G,3,1,'c'); m.fill(48,G-1,3,1,'c'); m.fill(53,G,3,1,'c'); m.seed([49,8]);
  // acertijo 4: tótems en orden
  m.fill(58,G,30,3,'#'); m.checks.push({x:59,y:G});
  m.sign(62,G,'Canta el chucao: "Primero la LUNA, luego el AGUA, al final la HOJA". Golpea los tótems en ese orden.');
  m.totems.push({x:68,y:G,sym:'hoja'},{x:73,y:G,sym:'luna'},{x:78,y:G,sym:'agua'});
  m.order=['luna','agua','hoja']; m.fill(84,0,1,G,'D','seq');
  // acertijo 5: palanca tras la reja (solo la alcanzan las hojas)
  m.fill(88,G,4,3,'#'); 
  m.fill(92,G,18,3,'#'); m.fill(102,0,1,G,'D','g'); m.fill(98,6,1,5,'G','g'); m.fill(99,6,3,1,'#'); m.lever(100,G,'g');
  m.sign(94,G,'La palanca está tras una reja. Las hojas (I) sí pasan y la palanca baja la reja.');
  m.foe('guina',107,G,{a:104,b:109});
  m.movers.push({x0:112,x1:112,y:G,y1:6,w:3,period:320});
  m.fill(117,6,6,1,'='); m.seed([118,5],[120,5],[122,5]); m.foe('chucao',126,5);
  m.movers.push({x0:125,x1:133,y:8,w:3,period:340});
  m.fill(138,G,23,3,'#'); m.foe('frog',142,G); m.checks.push({x:139,y:G});
  // estacas con ritmo sobre el pantano
  m.sign(145,G,'El pantano muerde: espera a que las estacas se escondan.');
  m.fill(148,G-1,2,1,'T'); m.fill(153,G-1,2,1,'T'); m.fill(157,G-1,2,1,'T'); m.seed([151,9],[155,9]);
  // dos balsas cortas y desfasadas
  m.movers.push({x0:162,x1:168,y:G,w:2,period:240},{x0:173,x1:180,y:G-1,w:2,period:260,phase:120}); m.seed([170,7],[177,7]);
  // última emboscada
  m.fill(184,G,32,3,'#'); m.checks.push({x:185,y:G}); m.sign(188,G,'Los guardianes del pantano: vence a todos para pasar.');
  m.foe('frog',194,G,{g:'amb3'}); m.foe('guina',200,G,{a:191,b:208,g:'amb3'}); m.foe('frog',206,G,{g:'amb3'}); m.foe('chucao',199,7,{g:'amb3'});
  m.fill(212,0,1,G,'D','amb3'); m.arenas.push('amb3');
  // tablas sobre el agua
  m.fill(218,G,3,1,'c'); m.fill(224,G-1,3,1,'c'); m.seed([219,8],[222,7]);
  m.fill(230,G,12,3,'#'); m.exit={x:237,y:G};
  m.flor([24,4],[119,2],[225,4]);
  m.foe('luz',65,7); m.foe('coo',96,5); m.foe('basilisco',144,G,{a:141,b:146}); m.foe('luz',176,6); m.foe('coo',202,5,{g:'amb3'});
  return m; } },
{ name:'El Barranco de las Sogas', sub:'Etapa 4 · puras sogas y brujería', back:1, build(){
  const m=newMap(186,14), G=10; m.par=200; m.start=[2,G];
  m.fill(0,13,186,1,'~');
  m.fill(0,G,9,3,'#'); m.sign(4,G,'Salta hacia una soga para agarrarte y vuelve a saltar para lanzarte.');
  m.soga(12,2,6.5,0.55,170); m.soga(20,2,6.5,0.6,170,85); m.soga(28,2,6.5,0.6,170);
  m.seed([12,8],[16,6],[20,8],[24,6],[28,8]);
  m.fill(34,G,7,3,'#'); m.checks.push({x:35,y:G}); m.foe('coo',38,5);
  m.soga(45,2,6.5,0.65,150); m.soga(54,1,7.5,0.6,190,60); m.soga(62,2,6.5,0.65,140,30);
  m.seed([50,6],[58,6]); m.flor([54,2]);
  m.fill(68,G,8,3,'#'); m.checks.push({x:69,y:G}); m.foe('basilisco',73,G,{a:71,b:75}); m.sign(71,G,'Magia de brujos: las piedras con runas aparecen y se deshacen. Míralas antes de saltar.');
  m.fill(79,G,3,1,'z'); m.fill(84,G-1,3,1,'z'); m.fill(89,G-2,3,1,'z'); m.seed([80,8],[85,7],[90,6]); m.foe('luz',87,4);
  m.fill(95,G,8,3,'#'); m.checks.push({x:96,y:G}); m.foe('coo',100,5);
  m.soga(106,2,6.5,0.7,150); m.soga(115,2,6.5,0.7,150,75); m.fill(120,G-1,2,1,'='); m.soga(126,1,7,0.75,165,20);
  m.seed([110,5],[121,7]); m.flor([120,2]); m.foe('luz',117,5);
  m.fill(132,G,4,3,'#'); m.soga(139,2,6,0.6,140); m.fill(144,G-1,3,1,'z'); m.seed([139,8],[145,7]); m.flor([139,1]);
  m.fill(150,G,36,3,'#'); m.checks.push({x:151,y:G}); m.sign(153,G,'La cueva del brujo. Devuélvele la mala luz con la espada y golpéalo cuando caiga.');
  m.foe('brujo',172,G,{a:157,b:176,g:'amb4'}); m.foe('luz',170,6,{g:'amb4x',summon:true}); m.foe('luz',164,6,{g:'amb4x',summon:true});
  for(const f of m.foes) if(f.summon) f.hidden=true;
  m.fill(180,0,1,G,'D','amb4'); m.arenas.push('amb4');
  m.exit={x:183,y:G};
  return m; } }
];

;

// ====================================================================
//  VIDA DEL ESCENARIO: capas de fondo, clima, mecanismos animados
// ====================================================================
const VC={}, rnd=(a,b)=>a+Math.random()*(b-a), ease=k=>k<0?0:(k>1?1:k*k*(3-2*k));
function lvTint(name,color,alpha){ const key=name+color+alpha, im=lvim(name,0); if(!im) return null; if(VC[key]) return VC[key];
  const c=document.createElement('canvas'); c.width=im.naturalWidth; c.height=im.naturalHeight; const g=c.getContext('2d'); g.drawImage(im,0,0);
  g.globalCompositeOperation='source-atop'; g.globalAlpha=alpha; g.fillStyle=color; g.fillRect(0,0,c.width,c.height); return VC[key]=c; }
function softBlob(rgb){ const key='blob'+rgb; if(VC[key]) return VC[key]; const c=document.createElement('canvas'); c.width=c.height=128; const g=c.getContext('2d');
  const gr=g.createRadialGradient(64,64,4,64,64,64); gr.addColorStop(0,'rgba('+rgb+',1)'); gr.addColorStop(1,'rgba('+rgb+',0)'); g.fillStyle=gr; g.fillRect(0,0,128,128); return VC[key]=c; }
const MOOD=[ {tint:'#5d7a80',fog:'225,235,225',ray:'255,214,150',leaf:['#d9a441','#b8c94a','#7fae3c'],fly:'255,230,140'},
             {tint:'#40604f',fog:'200,225,210',ray:'255,244,190',leaf:['#8cc04a','#c9d65a','#5f9a36'],fly:'200,255,150'},
             {tint:'#1f4a52',fog:'150,215,205',ray:'170,240,255',leaf:['#5f8f6a','#86a96a','#3f6f52'],fly:'170,255,200'} ];

// ---------- clima que flota en pantalla (también en la pelea del jefe) ----------
let motes=[];
function ambient(mood,drift){ const M=MOOD[mood], x0=view.ox, y0=view.oy, w=view.dw, h=view.dh, u=h/400;
  if(!motes.length) for(let i=0;i<34;i++) motes.push({leaf:i<14,x:Math.random(),y:Math.random(),p:rnd(0,6.3),s:rnd(0.6,1.3),c:i%3});
  ctx.save();
  for(const m of motes){ if(mood===3&&(m.leaf||m.s>0.85)) continue;
    if(m.leaf){ m.y+=0.0009*m.s; m.x+=0.0003*Math.sin(time*0.02+m.p)-0.0002-drift; }
    else { m.x+=0.00035*Math.sin(time*0.013*m.s+m.p)-drift*0.6; m.y+=0.0004*Math.cos(time*0.017+m.p*2); }
    m.x=(m.x%1+1)%1; m.y=(m.y%1+1)%1;
    const x=x0+m.x*w, y=y0+m.y*h;
    if(m.leaf){ ctx.save(); ctx.translate(x,y); ctx.rotate(Math.sin(time*0.03*m.s+m.p)*1.2); ctx.scale(1,0.35+0.65*Math.abs(Math.sin(time*0.045+m.p))); ctx.globalAlpha=0.85; ctx.fillStyle=M.leaf[m.c]; ctx.beginPath(); ctx.ellipse(0,0,6*u*m.s,3.2*u*m.s,0,0,7); ctx.fill(); ctx.restore(); }
    else { const a=(0.35+0.65*Math.max(0,Math.sin(time*0.04*m.s+m.p)))*0.55; ctx.globalAlpha=a; const r=8*u*m.s; ctx.drawImage(softBlob(M.fly),x-r,y-r,r*2,r*2); ctx.fillStyle='rgb('+M.fly+')'; ctx.fillRect(x-u,y-u,2.2*u,2.2*u); } }
  ctx.restore(); }
function lightRays(mood){ const M=MOOD[mood], w=view.dw, h=view.dh; ctx.save(); ctx.globalCompositeOperation='lighter';
  for(let i=0;i<4;i++){ const x=view.ox+w*(0.12+i*0.25)+Math.sin(time*0.006+i*2)*w*0.04, a=0.05+0.035*Math.sin(time*0.017+i*1.7), wd=w*(0.035+0.012*(i%2));
    const g=ctx.createLinearGradient(0,view.oy,0,view.oy+h*0.95); g.addColorStop(0,'rgba('+M.ray+','+(a*1.6).toFixed(3)+')'); g.addColorStop(1,'rgba('+M.ray+',0)'); ctx.fillStyle=g;
    for(let q=0;q<6;q++){ const e=wd*(q/6)*0.8, f=1-q/7; ctx.globalAlpha=0.17; ctx.beginPath(); ctx.moveTo(x-wd*0.4+e,view.oy); ctx.lineTo(x+wd*1.4-e,view.oy); ctx.lineTo(x-w*0.12+wd*3-e*2,view.oy+h); ctx.lineTo(x-w*0.12-wd*0.8+e*2,view.oy+h); ctx.fill(); } ctx.globalAlpha=1; }
  ctx.restore(); }
function fogBand(mood,yf,hf,speed,alpha,scroll){ const im=softBlob(MOOD[mood].fog), w=view.dw, step=w*0.45; ctx.save(); ctx.globalAlpha=alpha;
  const off=((time*speed+scroll)%step+step)%step;
  for(let k=-1;k<4;k++) ctx.drawImage(im,view.ox+k*step-off,view.oy+view.dh*(yf+0.02*Math.sin(time*0.01+k)),step*1.6,view.dh*hf);
  ctx.restore(); }

// ---------- fondo en capas ----------
function lvBackdrop(T){ if(LV.def.costa){ costaFondo(T); return; } const m=LV.m, mood=LV.def.back, cx=LV.cam.x, cy=LV.cam.y, vw=view.dw/T, vh=view.dh/T, tall=m.h>vh*1.5;
  const bg=LVBG[mood]&&LVBG[mood].complete&&LVBG[mood].naturalWidth?LVBG[mood]:BG, qx=m.w>vw?cx/(m.w-vw):0, qy=m.h>vh?cy/(m.h-vh):0, z=1.05+0.012*Math.sin(time*0.004);
  if(bg.naturalWidth){ if(bg.naturalHeight>bg.naturalWidth){ const bw=view.dw*z, bh=bw*bg.naturalHeight/bg.naturalWidth; /* en los mapas bajos (pocas casillas de alto) el fondo vertical casi no se mueve al saltar */
      const sobra=bh-view.dh, yb=tall?sobra*qy:Math.max(0,Math.min(sobra,sobra*0.6+(cy-(m.h-vh))*T*0.12)); ctx.drawImage(bg,view.ox-(bw-view.dw)/2,view.oy-yb,bw,bh); }
    else { const bh=view.dh*1.08*z, bw=Math.max(view.dw*1.35,bh*bg.naturalWidth/bg.naturalHeight); ctx.drawImage(bg,view.ox-(bw-view.dw)*qx,view.oy-view.dh*0.05-(bh-view.dh*1.08)/2,bw,bh); } }
  lightRays(mood);
  fogBand(mood,0.5,0.42,0.25,0.22,cx*T*0.15);
  // árboles a media distancia
  const L=(tall?lvTint:troncoNiebla)('treeL',MOOD[mood].tint,0.62), R=lvTint('treeR',MOOD[mood].tint,0.62);
  if(L&&R){ if(!tall){ const th=view.dh*1.18, tw=th*L.width/L.height, gap=tw*2.3, off=cx*T*0.45;
      for(let k=Math.floor((off-tw)/gap);k*gap-off<view.dw+tw;k++){ const x=view.ox+k*gap-off, y=view.oy-view.dh*(0.03+0.07*Math.abs(Math.sin(k*2.3))); if(k&1){ ctx.save(); ctx.translate(x+tw,y); ctx.scale(-1,1); ctx.drawImage(L,0,0,tw,th); ctx.restore(); } else ctx.drawImage(L,x,y,tw,th); } }
    else { const th=view.dh*1.25, tw=th*L.width/L.height, off=cy*T*0.45, st=th*0.86;
      for(let k=Math.floor(off/st)-1;k*st-off<view.dh;k++){ ctx.drawImage(L,view.ox-tw*0.3,view.oy+k*st-off,tw,th); ctx.drawImage(R,view.ox+view.dw-tw*0.7,view.oy+k*st-off+st*0.5,tw,th); } } }
  fogBand(mood,0.72,0.4,-0.4,0.2,cx*T*0.5);
  // ramas colgando que se mecen
  const V=lvTint('vines',MOOD[mood].tint,0.3);
  if(V){ const w=view.dw*0.62, h=w*V.height/V.width, gap=w*1.35, off=cx*T*0.75;
    for(let k=Math.floor((off-w)/gap);k*gap-off<view.dw;k++){ ctx.save(); ctx.translate(view.ox+k*gap-off,view.oy-h*0.12-Math.min(h,cy*T*0.2)); ctx.transform(1,0,Math.sin(time*0.018+k)*0.035,1,0,0); if(k&1){ ctx.translate(w,0); ctx.scale(-1,1); } ctx.drawImage(V,0,0,w,h); ctx.restore(); } }
}
function lvForeground(T){ const F=lvTint('fern','#06140e',0.6); if(!F) return; const h=view.dh*0.17, w=h*F.width/F.height, gap=view.dw*0.55, off=LV.cam.x*T*1.3;
  const low=LV.m.h-(LV.cam.y+view.dh/T); if(low>3) return;
  for(let k=Math.floor((off-w)/gap);k*gap-off<view.dw+w;k++){ ctx.save(); ctx.translate(view.ox+k*gap-off+w/2,view.oy+view.dh+h*0.18+low*T); ctx.rotate(Math.sin(time*0.025+k*1.9)*0.035); if(k&1) ctx.scale(-1,1); ctx.drawImage(F,-w/2,-h,w,h); ctx.restore(); } }

// ---------- partículas del mundo ----------
function puff(x,y,n,color,o){ o=o||{}; for(let i=0;i<n;i++) LV.parts.push({x:x+rnd(-0.2,0.2),y:y+rnd(-0.08,0.08),vx:rnd(-1,1)*(o.vx??0.04),vy:rnd(o.up??-0.05,o.dn??0.005),g:o.g??0.001,r:rnd(0.05,0.13)*(o.r??1),c:color,t:0,life:rnd(18,34)*(o.life??1)}); if(LV.parts.length>260) LV.parts.splice(0,LV.parts.length-260); }
function lvParts(){ for(const q of LV.parts){ q.t++; q.x+=q.vx; q.y+=q.vy; q.vy+=q.g; q.vx*=0.95; } LV.parts=LV.parts.filter(q=>q.t<q.life); }
function lvDrawParts(X,Y,T){ ctx.save(); for(const q of LV.parts){ const k=1-q.t/q.life; ctx.globalAlpha=Math.min(1,k*1.4); ctx.fillStyle=q.c; ctx.beginPath(); ctx.arc(X(q.x),Y(q.y),q.r*T*(0.4+k*0.6),0,7); ctx.fill(); } ctx.restore(); }

// ---------- eventos: polvo, puertas, paneo de cámara ----------
function lvEvents(){ const p=LV.p;
  for(const id in LV.flags){ if(!!LV.flags[id]!==!!LV.prev[id]){ LV.prev[id]=LV.flags[id]; LV.flagT[id]=LV.t; } }
  if(p.on&&!LV.wasOn&&LV.fall>0.14){ puff(p.x,p.y,10,'rgba(225,215,180,0.8)',{vx:0.09,up:-0.035}); LV.squash=10; sfx('land'); }
  if(p.on&&Math.abs(p.vx)>0.06&&LV.t%11===0) sfx('step'), puff(p.x-p.face*0.3,p.y,2,'rgba(220,210,175,0.6)',{vx:0.02,up:-0.02});
  if(p.jumps===2&&LV.wasJumps<2) puff(p.x,p.y,14,'rgba(190,255,190,0.85)',{vx:0.11,up:-0.02,dn:0.03,g:0});
  if(p.dash>0&&LV.t%3===0) LV.ghosts.push({x:p.x,y:p.y,face:p.face,im:frameOf(PI.run,Math.floor(p.anim/3)%6),t:0});
  LV.wasOn=p.on; LV.wasJumps=p.jumps; LV.fall=p.vy;
  if(LV.squash>0) LV.squash--;
  for(const g of LV.ghosts) g.t++; LV.ghosts=LV.ghosts.filter(g=>g.t<14);
  for(const c of LV.m.checks) if(c.on&&LV.t%5===0) puff(c.x+0.5,c.y-0.4,1,Math.random()<0.5?'#ffd25a':'#ff7b2a',{vx:0.008,up:-0.04,dn:-0.015,g:-0.0006,r:0.8,life:1.4});
  for(const o of LV.logs) if(!o.air&&LV.t%9===0) puff(o.x-o.dir*0.4,o.y,1,'rgba(200,170,120,0.7)',{vx:0.02,up:-0.02});
  lvParts(); }
function lvStartPan(id){ const m=LV.m; for(const k in m.tag){ if(m.tag[k]!==id) continue; const [x,y]=k.split(',').map(Number), c=m.g[y][x]; if(c==='D'||c==='B'){ let n=0,sx=0,sy=0; for(const k2 in m.tag) if(m.tag[k2]===id){ const [a,b]=k2.split(',').map(Number); sx+=a; sy+=b; n++; }
      LV.pan={x:sx/n+0.5,y:sy/n+0.5,t:0}; return; } } }
function lvPanStep(){ const P=LV.pan; P.t++; const T=lvT(), vw=view.dw/T, vh=view.dh/T;
  const clampX=v=>Math.max(0,Math.min(LV.m.w-vw,v)), clampY=v=>Math.max(0,Math.min(LV.m.h-vh,v));
  if(P.t===1){ P.from={x:LV.cam.x,y:LV.cam.y}; P.to={x:clampX(P.x-vw/2),y:clampY(P.y-vh/2)}; }
  const k=P.t<35?ease(P.t/35):(P.t<95?1:ease(1-(P.t-95)/30));
  LV.cam.x=P.from.x+(P.to.x-P.from.x)*k; LV.cam.y=P.from.y+(P.to.y-P.from.y)*k;
  LV.t++; for(const id in LV.flags) if(!!LV.flags[id]!==!!LV.prev[id]){ LV.prev[id]=LV.flags[id]; LV.flagT[id]=LV.t; }
  if(LV.t%4===0) puff(P.x+rnd(-1,1),P.y+rnd(-1,1.5),3,'rgba(255,235,160,0.9)',{vx:0.02,up:-0.03,g:0});
  lvParts(); if(P.t>=125) LV.pan=null; }

// ---------- palanca ----------
function lvDrawLever(l,x,y,T){ if(l.id==='marea') return caracolaPalanca(l,x,y,T); const on=!!LV.flags[l.id], goal=on?0.72:-0.72;
  if(l.ang===undefined){ l.ang=goal; l.av=0; } l.av=(l.av+(goal-l.ang)*0.09)*0.82; l.ang+=l.av;       // resorte: se pasa y vuelve
  if(Math.abs(l.av)>0.09&&time%2===0) puff(l.x+0.5+Math.sin(l.ang)*0.9,l.y-1.2,2,'#ffe58a',{vx:0.07,up:-0.07,g:0.004,r:0.7});
  const B=lvim('lbase',0), H1=lvim('lhandle',0), px=x+T*0.5, bw=T*1.12, bh=B?bw*B.naturalHeight/B.naturalWidth:T*0.7, by=y+T*0.12-bh, py=by+bh*0.3, len=T*0.92;
  const tx=px+Math.sin(l.ang)*len*0.82, ty=py-Math.cos(l.ang)*len*0.82;
  ctx.save(); ctx.globalAlpha=0.45; glowDot(tx,ty,T*(0.32+0.04*Math.sin(time*0.08)),on?'255,215,110':'120,255,160'); ctx.restore();
  if(B) ctx.drawImage(B,px-bw/2,by,bw,bh); else lvBox(x+T*0.15,y-T*0.3,T*0.7,T*0.3,'#6b5a3c','#2a2015');
  if(H1){ const w=len*H1.naturalWidth/H1.naturalHeight; ctx.save(); ctx.translate(px,py); ctx.rotate(l.ang); ctx.drawImage(H1,-w/2,-len*0.93,w,len); ctx.restore(); }
  if(B){ ctx.drawImage(B,0,B.naturalHeight*0.56,B.naturalWidth,B.naturalHeight*0.44,px-bw/2,by+bh*0.56,bw,bh*0.44); }  // el frente tapa la punta del mango
  if(Math.abs(LV.p.x-l.x-0.5)<2&&Math.abs(LV.p.y-l.y)<1.2){ ctx.fillStyle='rgba(255,240,170,0.95)'; ctx.font='bold '+Math.round(T*0.36)+'px Trebuchet MS'; ctx.textAlign='center'; ctx.fillText('¡Golpea!',px,y-T*1.85+Math.sin(time*0.12)*T*0.08); ctx.textAlign='left'; } }

// ---------- fogatas y letreros ----------
function lvDrawCheck(c,x,y,T){ if(c.on&&c.at===undefined) c.at=LV.t; if(!c.on) c.at=undefined;
  const w=T*1.25, age=c.on?LV.t-c.at:999;
  if(c.on){ const fl=1+0.12*Math.sin(time*0.21)+0.07*Math.sin(time*0.53+c.x); ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=0.55; glowDot(x,y-T*0.45,T*0.95*fl,'255,150,60'); ctx.globalAlpha=1; ctx.restore(); }
  const n=c.on?1+[0,1,2,3,4,2,1,3][Math.floor(LV.t/5+c.x)%8]:0, im=lvim('fire',n)||lvim('fire',0);
  if(!im){ lvBox(x-T*0.4,y-T*0.15,T*0.8,T*0.15,'#5a3f22'); return; }
  const k=w/240, h=im.naturalHeight*k, iw=im.naturalWidth*k, pop=age<24?Math.sin(age/24*Math.PI)*0.22:0, br=c.on?Math.sin(time*0.37)*0.025:0;
  ctx.drawImage(im,x-iw*(1+pop*0.4)/2,y+T*0.14-h*(1+pop+br),iw*(1+pop*0.4),h*(1+pop+br));
  if(c.on&&age<3) puff(c.x+0.5,c.y-0.6,14,'#ffc24a',{vx:0.11,up:-0.11,g:0.004}); }
function lvDrawSign(sg,x,y,T){ const im=lvim('sign',0); if(!im) return; const h=T*1.1, w=h*im.naturalWidth/im.naturalHeight, near=Math.abs(LV.p.x-sg.x-0.5)<2&&Math.abs(LV.p.y-sg.y)<1.5;
  if(near) glowDot(x,y-h*0.66,T*0.85,'255,225,140');
  ctx.save(); ctx.translate(x,y+T*0.12); ctx.rotate(near?Math.sin(time*0.12)*0.045:0); ctx.drawImage(im,-w/2,-h,w,h); ctx.restore(); }

// ---------- puentes (tablas y cuerdas) ----------
function lvDrawPlank(x,y,T,i,rot,alpha){ const im=lvim('board',lvMod(i*3+(i>>2),4)); ctx.save(); ctx.globalAlpha=alpha; ctx.translate(x+T/2,y+T*0.14); ctx.rotate(rot); if(lvRnd(i,7)>0.5) ctx.scale(-1,1);
  if(im){ const w=T*1.04, h=w*im.naturalHeight/im.naturalWidth; ctx.drawImage(im,-w/2,-T*0.2,w,h); } else lvBox(-T/2,-T*0.14,T-1,T*0.3,'#8b6236','#4a3017'); ctx.restore(); }
// cuerda trenzada siguiendo una curva
function lvRope(pts,h,dark){ const im=lvim('rope',0); let u=0;
  for(let k=0;k+1<pts.length;k++){ const [x0,y0]=pts[k], [x1,y1]=pts[k+1], len=Math.hypot(x1-x0,y1-y0); if(len<0.5) continue;
    ctx.save(); ctx.translate(x0,y0); ctx.rotate(Math.atan2(y1-y0,x1-x0));
    if(im){ const sc=im.naturalHeight/h, sw=Math.min(len*sc,im.naturalWidth); if(u+sw>im.naturalWidth) u=0; ctx.drawImage(im,u,0,sw,im.naturalHeight,-0.6,-h/2,len+1.4,h); u+=sw; }
    else lvBox(0,-h/4,len+1,h/2,'#a98755');
    if(dark){ ctx.fillStyle='rgba(20,12,6,0.45)'; ctx.fillRect(-0.4,-h*0.36,len+1,h*0.72); }
    ctx.restore(); } }
function lvKnot(x,y,r){ ctx.save(); ctx.fillStyle='#a87a3c'; ctx.strokeStyle='#3a240f'; ctx.lineWidth=Math.max(1,r*0.3); ctx.beginPath(); ctx.ellipse(x,y,r,r*0.82,0,0,7); ctx.fill(); ctx.stroke();
  ctx.strokeStyle='#e2bb74'; ctx.beginPath(); ctx.moveTo(x-r*0.6,y+r*0.1); ctx.quadraticCurveTo(x,y-r*0.7,x+r*0.6,y-r*0.05); ctx.stroke(); ctx.restore(); }
// física del puente: resorte amortiguado que se hunde bajo el pudú y rebota
const LVBR=new WeakMap();
function lvBridgeSim(m,i,j,n,load,fall){
  let all=LVBR.get(m); if(!all) LVBR.set(m,all={}); const N=n*3; let b=all[i+','+j];
  if(!b) b=all[i+','+j]={y:new Array(N+1).fill(0),v:new Array(N+1).fill(0),t:LV.t,on:false,fall:0};
  let steps=Math.min(4,Math.max(0,LV.t-b.t)); b.t=LV.t;
  if(load>=0&&!b.on){ const c=Math.round(load*N); for(let k=1;k<N;k++) b.v[k]+=Math.max(0,1-Math.abs(k-c)/4)*Math.min(0.05,0.012+b.fall*0.18); }
  b.on=load>=0; b.fall=fall;
  while(steps--){ const y=b.y.slice();
    for(let k=1;k<N;k++){ const f=k/N, goal=Math.sin(Math.PI*f)*0.08+(load>=0?Math.max(0,1-Math.abs(f-load)*2.4)*0.13*Math.min(1,Math.sin(Math.PI*load)+0.35):0);
      b.v[k]+=(goal-y[k])*0.05+((y[k-1]+y[k+1])/2-y[k])*0.22; b.v[k]*=0.9; b.y[k]=y[k]+b.v[k]; } }
  return f=>{ const q=Math.max(0,Math.min(N,f*N)), k=Math.min(N-1,Math.floor(q)), d=q-k; return b.y[k]*(1-d)+b.y[k+1]*d+Math.sin(time*0.035+f*6+j)*0.01*Math.sin(Math.PI*f); }; }
// postes rústicos: tronco torcido, corteza, punta astillada y amarras
function lvTrunk(x0,y0,x1,y1,w,seed){ const N=9, L=[], R=[];
  for(let k=0;k<=N;k++){ const f=k/N, x=x0+(x1-x0)*f+(lvRnd(seed,k*3)-0.5)*w*0.45, y=y0+(y1-y0)*f, hw=w*(0.5+(lvRnd(seed,k*3+1)-0.5)*0.34+(lvRnd(seed,k*3+2)>0.86?0.16:0));
    L.push([x-hw,y]); R.push([x+hw,y+(lvRnd(seed,k+40)-0.5)*w*0.3]); }
  const g=ctx.createLinearGradient(x0-w*0.6,0,x0+w*0.6,0); g.addColorStop(0,'#2a1b0e'); g.addColorStop(0.38,'#6e5133'); g.addColorStop(0.62,'#584028'); g.addColorStop(1,'#1d1209');
  ctx.save(); ctx.beginPath(); ctx.moveTo(L[0][0],L[0][1]);
  for(let q=1;q<=4;q++) ctx.lineTo(L[0][0]+(R[0][0]-L[0][0])*q/5,y0+(q%2?-1:0.4)*w*(0.15+lvRnd(seed,q+60)*0.4));   // astillas
  for(const q of R) ctx.lineTo(q[0],q[1]); for(let k=N;k>=0;k--) ctx.lineTo(L[k][0],L[k][1]); ctx.closePath();
  ctx.fillStyle=g; ctx.fill(); ctx.strokeStyle='#160d05'; ctx.lineWidth=Math.max(1.5,w*0.09); ctx.stroke(); ctx.clip();
  ctx.lineWidth=Math.max(1,w*0.07); for(let k=0;k<16;k++){ const f=lvRnd(seed,k+80), x=x0+(x1-x0)*f+(lvRnd(seed,k+100)-0.5)*w*0.8, y=y0+(y1-y0)*f, l=w*(0.5+lvRnd(seed,k+120)*1.2);
    ctx.strokeStyle=k%3?'rgba(20,11,4,0.75)':'rgba(190,155,105,0.4)'; ctx.beginPath(); ctx.moveTo(x,y); ctx.quadraticCurveTo(x+w*0.12,y+l*0.5,x-w*0.04,y+l); ctx.stroke(); }
  const ky=y0+(y1-y0)*(0.25+lvRnd(seed,7)*0.4), kx=x0+(x1-x0)*0.4; ctx.fillStyle='#2b1a0b'; ctx.beginPath(); ctx.ellipse(kx,ky,w*0.13,w*0.22,0.3,0,7); ctx.fill(); ctx.strokeStyle='rgba(200,165,110,0.5)'; ctx.beginPath(); ctx.ellipse(kx,ky,w*0.21,w*0.33,0.3,0,7); ctx.stroke();
  ctx.fillStyle='rgba(92,128,52,0.85)'; for(let k=0;k<5;k++){ const f=lvRnd(seed,k+140); ctx.beginPath(); ctx.ellipse(x0+(x1-x0)*f-w*0.42,y0+(y1-y0)*f,w*0.18,w*(0.14+lvRnd(seed,k+150)*0.3),0,0,7); ctx.fill(); }
  ctx.restore(); }
function lvLash(x,y,w,T){ ctx.save(); ctx.lineCap='round'; for(let k=0;k<3;k++){ ctx.strokeStyle='#3a250f'; ctx.lineWidth=T*0.075; ctx.beginPath(); ctx.moveTo(x-w*0.6,y+k*T*0.065); ctx.quadraticCurveTo(x,y+k*T*0.065+T*0.05,x+w*0.6,y+k*T*0.065-T*0.03); ctx.stroke();
    ctx.strokeStyle='#a8844e'; ctx.lineWidth=T*0.04; ctx.stroke(); } ctx.restore(); }
function lvPost(side,x,foot,T){ const s=Math.round(x/Math.max(1,T))*7+side*13, lean=(side?1:-1)*T*(0.05+lvRnd(s,3)*0.09);
  lvTrunk(x+lean,foot-T*(1.2+lvRnd(s,5)*0.28),x,foot+T*0.06,T*0.3,s); lvLash(x+lean*0.75,foot-T*0.98,T*0.28,T); lvLash(x,foot-T*0.2,T*0.32,T); }
function lvDrawBridges(X,Y,T,i0,i1,j0,j1){ const m=LV.m, p=LV.p; LV.dip=0;
  for(let j=j0;j<=j1;j++) for(let i=0;i<m.w;i++){ const c=m.g[j][i]; if((c!=='c'&&c!=='B')||m.g[j][i-1]===c) continue;
    let n=1; while(m.g[j][i+n]===c) n++; if(i>i1+1||i+n<i0-1){ i+=n-1; continue; }
    const id=c==='B'?lvTag(i,j):null, on=c==='c'||!!LV.flags[id], since=id&&LV.flagT[id]!==undefined?LV.t-LV.flagT[id]:999;
    const load=on&&p.on&&p.y>j-0.3&&p.y<j+0.3&&p.x>i&&p.x<i+n?(p.x-i)/n:-1;
    const dip=lvBridgeSim(m,i,j,n,load,p.on?0:Math.max(0,p.vy));
    if(load>=0) LV.dip=dip(load);
    const N=n*3, k=on?ease(since/(n*3+10)):0, curve=(off,mul)=>{ const pts=[]; for(let s=0;s<=Math.ceil(N*k);s++){ const f=Math.min(k,s/N); pts.push([X(i+f*n),Y(j)+off*T+dip(f)*T*mul]); } return pts; };
    const ax=X(i)-T*0.42, bx=X(i+n)+T*0.42, rail=f=>Y(j)-T*0.95+Math.sin(Math.PI*f)*T*0.52+dip(f)*T*1.2;
    if(on&&k>0.01){ // cuerdas colgantes bajo los tablones, baranda y amarras
      lvRope(curve(0.22,1),T*0.09,true);
      for(let s=1;s<n*0.75;s++){ const f=s/(n*0.75); if(f>k) break; const x=X(i+f*n), top=rail(f), foot=Y(j)+T*0.14+dip(f)*T, sw=Math.sin(time*0.05+s)*T*0.02+(lvRnd(s,j)-0.5)*T*0.12;
        lvRope([[x,top],[x+sw*0.6,(top+foot)/2],[x+sw*0.2,foot]],T*0.06,true); }
      const pts=[]; for(let q=0;q<=n*3;q++){ const f=q/(n*3); if(f>k&&q) break; pts.push([ax+(bx-ax)*f,rail(f)]); } lvRope(pts,T*0.1); }
    if(lvChar(i-1,j)!=='#') lvStilts(ax,Y(j)+T*0.08,Y(m.h-1)+T*0.25,T,i);
    if(lvChar(i+n,j)!=='#') lvStilts(bx,Y(j)+T*0.08,Y(m.h-1)+T*0.25,T,i+n);
    lvPost(0,ax,Y(j)+T*0.12,T); lvPost(1,bx,Y(j)+T*0.12,T);
    if(on&&k>0.01){ lvKnot(ax,Y(j)-T*0.94,T*0.09); if(k>0.97) lvKnot(bx,Y(j)-T*0.94,T*0.09); }
    if(!on){ ctx.save(); ctx.strokeStyle='rgba(255,230,160,0.6)'; ctx.lineWidth=2; ctx.setLineDash([5,6]); ctx.lineDashOffset=-time*0.4; ctx.beginPath(); ctx.moveTo(X(i),Y(j)+T*0.1); ctx.lineTo(X(i+n),Y(j)+T*0.1); ctx.stroke(); ctx.restore(); }
    for(let s=0;s<n;s++){ const x=X(i+s), f=(s+0.5)/n, y=Y(j)+dip(f)*T, slope=Math.atan(dip((s+1)/n)-dip(s/n));
      if(!on){ const u=since-s*2; if(c==='B'&&since<60&&u>=0) lvDrawPlank(x,y+u*u*T*0.006,T,i+s,u*0.05*(s&1?1:-1),Math.max(0,1-u/34)); continue; }
      if(c==='B'){ const u=since-s*4; if(u<0) continue; const d=Math.min(1,u/12), drop=(1-d*d)*T*2.4, bounce=u>12&&u<24?-Math.sin((u-12)/12*Math.PI)*T*0.14:0;
        if(u===12&&!LV.pan) puff(i+s+0.5,j+0.2,3,'rgba(210,180,130,0.8)'); const left=LV.timers[id], shk=left!==undefined&&left<70?Math.sin(time*1.4+s*2):0;
        lvDrawPlank(x,y-drop+bounce+shk*T*0.035,T,i+s,slope+(1-d)*(s&1?0.5:-0.5)+shk*0.07,1); }
      else { const q=LV.crumb[(i+s)+','+j]; if(q&&q.t>36){ const u=q.t-36; if(u<50) lvDrawPlank(x,y+u*u*T*0.005,T,i+s,u*0.07*(s&1?1:-1),Math.max(0,1-u/50)); if(u===1) puff(i+s+0.5,j+0.2,8,'#a9855a',{vx:0.08,g:0.006,up:-0.04}); continue; }
        const sh=q?Math.sin(q.t*1.8)*T*0.04:0; lvDrawPlank(x+sh,y+(q?q.t*T*0.003:0),T,i+s,slope+(q?Math.sin(q.t*0.9)*0.06:0),1); } }
    i+=n-1; } }

// ---------- puertas y bloques de color ----------
function lvDrawDoor(i,j,x,y,T){ const id=lvTag(i,j), open=!!LV.flags[id], since=LV.flagT[id]===undefined?999:LV.t-LV.flagT[id];
  if(open&&since>75) return; let top=j; while(top>0&&lvChar(i,top-1)==='D') top--; let bot=j; while(lvChar(i,bot+1)==='D') bot++;
  if(open&&since%5===0&&since<70&&j===bot) puff(i+0.5,bot+1,3,'rgba(190,170,130,0.85)',{vx:0.09,up:-0.02});
  if(j!==Math.max(top,Math.max(0,Math.floor(LV.cam.y)-1))) return;   // se dibuja entera una sola vez
  const n=bot-top+1, y0=y-(j-top)*T, H1=n*T, slide=open?ease(since/70)*H1:0, sh=open?Math.sin(since*2.1)*T*0.05:0;
  ctx.save(); ctx.beginPath(); ctx.rect(x-T,y0,T*3,H1+1); ctx.clip(); ctx.translate(sh,slide);
  for(let q=0;q<3;q++){ const cx=x+T*(0.2+q*0.3), w=T*(q===1?0.42:0.34), pts=[]; for(let k=0;k<=n*2;k++) pts.push([cx+(lvRnd(k+q*7,i)-0.5)*T*0.14,y0+k*T/2]);
    for(const [col,wd,dx] of [['#1c1006',1,0],['#5b3d1f',0.82,0],['#80592c',0.42,-0.12],['rgba(215,170,100,0.45)',0.09,-0.27]]){ ctx.strokeStyle=col; ctx.lineWidth=w*wd; ctx.lineJoin='round'; ctx.beginPath(); pts.forEach(([px,py],k)=>k?ctx.lineTo(px+dx*w,py):ctx.moveTo(px+dx*w,py-T*0.1)); ctx.stroke(); }
    ctx.strokeStyle='rgba(25,13,5,0.7)'; ctx.lineWidth=1.5; for(let k=1;k<n*2;k+=2){ const [px,py]=pts[k]; ctx.beginPath(); ctx.moveTo(px+(lvRnd(q,k)-0.5)*w*0.5,py-T*0.2); ctx.lineTo(px+(lvRnd(k,q)-0.5)*w*0.4,py+T*0.18); ctx.stroke(); } }
  for(let k=0;k<n;k+=2){ const yy=y0+T*(k+0.7); lvRope([[x-T*0.04,yy],[x+T*0.5,yy+T*0.12],[x+T*1.04,yy-T*0.02]],T*0.13);
    ctx.fillStyle='#66801f'; for(let m2=0;m2<4;m2++){ ctx.beginPath(); ctx.ellipse(x+T*(0.1+lvRnd(k,m2)*0.8),yy-T*0.13+lvRnd(m2,k)*T*0.06,T*0.12,T*0.06,(lvRnd(m2,i)-0.5),0,7); ctx.fill(); } }
  const gl=0.6+0.4*Math.sin(time*0.06), my=y0+H1-T*1.6;
  ctx.fillStyle='#4f4a3c'; ctx.strokeStyle='#1c1810'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(x+T*0.5,my,T*0.36,0,7); ctx.fill(); ctx.stroke(); lvSym('hoja',x+T*0.5,my,T*0.17,'rgba(170,255,150,'+gl.toFixed(2)+')');
  ctx.restore(); }
function lvDrawBlock(c,i,j,x,y,T){ const solid=lvSolid(i,j), rune=c==='r'?'#ff8c5e':'#6fd0ff', since=LV.flagT.sw===undefined?99:LV.t-LV.flagT.sw, k=ease(since/14);
  const s=solid?0.55+0.45*k+Math.sin(Math.min(1,since/22)*Math.PI)*0.14:1-0.45*k, h=T*0.5;
  const path=()=>{ const P=[], sm=i*17+j*5; for(let q=0;q<11;q++){ const a=q/11*6.283+(lvRnd(sm,q)-0.5)*0.34, k=1/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))), rr=h*Math.min(1.09,k)*(0.86+lvRnd(q,sm)*0.27); P.push([Math.cos(a)*rr,Math.max(-h*1.02,Math.sin(a)*rr)]); } ctx.beginPath(); P.forEach((v,q)=>{ const b=P[(q+1)%11]; q?0:ctx.moveTo((P[10][0]+v[0])/2,(P[10][1]+v[1])/2); ctx.quadraticCurveTo(v[0],v[1],(v[0]+b[0])/2,(v[1]+b[1])/2); }); ctx.closePath(); return; const r=T*0.16; ctx.moveTo(-h+r,-h); ctx.lineTo(h-r*0.8,-h+1); ctx.quadraticCurveTo(h,-h,h-1,-h+r); ctx.lineTo(h,h-r); ctx.quadraticCurveTo(h,h,h-r,h-1); ctx.lineTo(-h+r*1.2,h); ctx.quadraticCurveTo(-h,h,-h+1,h-r); ctx.lineTo(-h,-h+r); ctx.quadraticCurveTo(-h,-h,-h+r,-h); ctx.closePath(); };
  const sym=()=>{ ctx.beginPath(); if(c==='r'){ ctx.moveTo(0,-T*0.24); ctx.lineTo(T*0.18,0); ctx.lineTo(0,T*0.24); ctx.lineTo(-T*0.18,0); ctx.closePath(); } else { ctx.arc(0,0,T*0.19,0.4,5.9); ctx.moveTo(0,0); ctx.arc(0,0,T*0.07,0,6.3); } ctx.stroke(); };
  ctx.save(); ctx.translate(x+T/2,y+T/2); ctx.scale(s,s); ctx.lineCap='round'; ctx.lineJoin='round';
  if(solid){ const g=ctx.createLinearGradient(-h,-h,h,h); g.addColorStop(0,'#928a72'); g.addColorStop(0.5,'#665f4e'); g.addColorStop(1,'#3b362b'); path(); ctx.fillStyle=g; ctx.fill(); ctx.strokeStyle='#1b170f'; ctx.lineWidth=2; ctx.stroke();
    ctx.strokeStyle='rgba(225,215,180,0.4)'; ctx.lineWidth=T*0.05; ctx.beginPath(); ctx.moveTo(-h+T*0.1,h-T*0.2); ctx.lineTo(-h+T*0.1,-h+T*0.1); ctx.lineTo(h-T*0.2,-h+T*0.1); ctx.stroke();
    ctx.strokeStyle='rgba(20,15,8,0.55)'; ctx.lineWidth=1.3; ctx.beginPath(); ctx.moveTo((lvRnd(i,j)-0.5)*h,-h); ctx.lineTo((lvRnd(j,i)-0.5)*h*1.4,-h*0.45); ctx.lineTo(h*(0.4+lvRnd(i,3)*0.5),-h*0.3); ctx.stroke();
    ctx.strokeStyle='#221a10'; ctx.lineWidth=T*0.13; sym(); ctx.strokeStyle=rune; ctx.lineWidth=T*0.055; ctx.globalAlpha=0.75+0.25*Math.sin(time*0.07+i); sym(); ctx.globalAlpha=1;
    if(lvRnd(i*3,j)>0.5){ ctx.fillStyle='#6b8424'; ctx.beginPath(); ctx.ellipse(-h*0.35,-h+1,h*0.55,T*0.08,0,0,7); ctx.fill(); } }
  else { ctx.strokeStyle=rune; ctx.globalAlpha=0.55; ctx.lineWidth=2; ctx.setLineDash([5,6]); ctx.lineDashOffset=-time*0.3; path(); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth=T*0.045; sym(); }
  ctx.restore(); }

// ---------- enredadera gruesa que se mece ----------
function lvDrawVine(j,x,y,T){ const bend=v=>Math.sin(v*1.3+time*0.022)*T*0.07, cx=v=>x+T*0.5+bend(v);
  ctx.lineCap='round';
  for(const ph of [0,Math.PI]){ const pts=[]; for(let k=0;k<=6;k++){ const v=j+k/6; pts.push([cx(v)+Math.sin(v*Math.PI*2+ph)*T*0.11,y+T*k/6]); }
    for(const [col,w] of [['#1e1a0a',0.17],['#5d4a22',0.12],['#8d7436',0.04]]){ ctx.strokeStyle=col; ctx.lineWidth=T*w; ctx.beginPath(); pts.forEach(([px,py],k)=>k?ctx.lineTo(px,py):ctx.moveTo(px,py-1)); ctx.stroke(); } }
  for(let q=0;q<4;q++){ const r=lvRnd(j,q+Math.floor(x/T+LV.cam.x+0.5)), dy=(q+0.5)/4, sd=q%2?1:-1, len=T*(0.24+r*0.18);
    ctx.save(); ctx.translate(cx(j+dy)+sd*T*0.08,y+T*dy); ctx.rotate(sd*(0.25+r*0.6)+Math.sin(time*0.04+j+dy*5)*0.18); ctx.fillStyle=['#4e7423','#6e9430','#8fb03e'][q%3]; ctx.strokeStyle='#1f3312'; ctx.lineWidth=1.2;
    ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(sd*len*0.45,-len*0.45,sd*len,len*0.12); ctx.quadraticCurveTo(sd*len*0.5,len*0.42,0,0); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(sd*len*0.75,len*0.1); ctx.stroke(); ctx.restore(); } }

// ---------- agua con oleaje ----------
function lvDrawWater(i,j,x,y,T){ const surf=lvChar(i,j-1)!=='~', w=k=>Math.sin(time*0.06+(i+k)*2.1)*T*0.07;
  const g=ctx.createLinearGradient(0,y,0,y+T); g.addColorStop(0,'rgba(60,160,165,0.85)'); g.addColorStop(1,'rgba(10,50,66,0.95)'); ctx.fillStyle=g;
  ctx.beginPath(); ctx.moveTo(x,y+(surf?T*0.22+w(0):0)); if(surf) ctx.quadraticCurveTo(x+T/2,y+T*0.22+w(0.5)*1.5,x+T+1,y+T*0.22+w(1)); else ctx.lineTo(x+T+1,y); ctx.lineTo(x+T+1,y+T+1); ctx.lineTo(x,y+T+1); ctx.fill();
  if(surf){ ctx.strokeStyle='rgba(215,255,245,0.75)'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x,y+T*0.22+w(0)); ctx.quadraticCurveTo(x+T/2,y+T*0.22+w(0.5)*1.5,x+T+1,y+T*0.22+w(1)); ctx.stroke();
    ctx.fillStyle='rgba(190,255,235,0.45)'; ctx.fillRect(x+((time*0.5+i*13)%T),y+T*0.45+w(0)*0.5,T*0.26,2); } }

// ---------- portal ----------
// Portal: arco de piedra y raíces; adentro un remolino de estrellas y runas que despiertan al acercarse
const PORTAL_H=3.6, ENTER_END=132;
function lvPortalGeo(X,Y,T){ const e=LV.m.exit, x=X(e.x+0.5), y=Y(e.y)+2, k=PORTAL_H*T/520;
  return {x,y,k,cy:y-212*k, P:(ix,iy)=>[x+(ix-230)*k, y+(iy-510)*k]}; }
function lvRune(n,x,y,s){ const R=[[[0,-1,0,1],[0,-1,.7,-.4],[0,0,.7,-.5]],[[-.6,-1,-.6,1],[-.6,-1,.6,0],[.6,0,-.6,1]],[[0,-1,0,1],[-.7,-.5,0,0],[.7,-.5,0,0]],
    [[-.6,1,0,-1],[0,-1,.6,1],[-.35,.25,.35,.25]],[[-.5,-1,.5,-.3],[.5,-.3,-.5,.3],[-.5,.3,.5,1]],[[0,-1,.7,0],[.7,0,0,1],[0,1,-.7,0],[-.7,0,0,-1]]][n%6];
  ctx.beginPath(); for(const l of R){ ctx.moveTo(x+l[0]*s,y+l[1]*s); ctx.lineTo(x+l[2]*s,y+l[3]*s); } ctx.stroke(); }
const RUNES=[[84,432],[82,370],[84,310],[104,196],[158,116],[230,86],[304,116],[357,196],[377,310],[379,370],[377,432]];
function lvDrawPortal(X,Y,T){ const G=lvPortalGeo(X,Y,T), k=G.k, x=G.x, cy=G.cy, et=LV.enter?LV.enter.t:0;
  const near=ease(1-(Math.abs(LV.p.x-LV.m.exit.x-0.5)-1)/7), pw=LV.enter?1+ease((et-60)/40)*0.6:near;
  ctx.save();
  ctx.globalCompositeOperation='lighter'; const R=T*2.6; ctx.globalAlpha=0.14+0.2*Math.min(1.3,pw)+0.03*Math.sin(time*0.05); ctx.drawImage(softBlob('60,190,200'),x-R,cy-R,R*2,R*2); ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over';
  // interior
  ctx.save(); ctx.beginPath(); const [lx,by]=G.P(112,500), [rx]=G.P(348,500), [,my]=G.P(230,285); ctx.moveTo(lx,by); ctx.lineTo(lx,my); ctx.ellipse(x,my,118*k,185*k,0,Math.PI,Math.PI*2); ctx.lineTo(rx,by); ctx.closePath(); ctx.clip();
  const g=ctx.createRadialGradient(x,cy,2,x,cy,230*k); g.addColorStop(0,'#2a9aa6'); g.addColorStop(0.45,'#173a68'); g.addColorStop(1,'#080a22'); ctx.fillStyle=g; ctx.fillRect(lx-2,my-200*k,rx-lx+4,by-my+210*k);
  ctx.globalCompositeOperation='lighter';
  const spin=time*(0.012+0.02*pw);
  for(let a=0;a<3;a++) for(let s=1;s<15;s++){ const r=s*11*k, an=a*2.094+spin+s*0.42, br=(14+s*1.6)*k; ctx.globalAlpha=0.3*(1-s/16); ctx.drawImage(softBlob(a===1?'150,110,255':'80,220,210'),x+Math.cos(an)*r*0.75-br,cy+Math.sin(an)*r-br,br*2,br*2); }
  ctx.fillStyle='#e8fff6'; for(let i=0;i<22;i++){ const q=(time*(0.0025+0.0015*(i%3))*(1+pw)+i/22)%1, an=i*2.4+spin*0.6+q*3, r=(1-q)*190*k; ctx.globalAlpha=Math.sin(q*Math.PI)*0.9; ctx.beginPath(); ctx.arc(x+Math.cos(an)*r*0.62,cy+Math.sin(an)*r,(1+i%3*0.6)*k*1.6,0,7); ctx.fill(); }
  // anillo de runas girando
  ctx.strokeStyle='#8ff0dc'; ctx.lineWidth=Math.max(1,2.4*k); ctx.lineCap='round'; ctx.globalAlpha=0.2+0.45*Math.min(1,pw);
  for(let i=0;i<8;i++){ const an=i/8*Math.PI*2-time*0.008; lvRune(i,x+Math.cos(an)*62*k,cy+Math.sin(an)*92*k,8*k); }
  const cr=(34+6*Math.sin(time*0.08)+26*pw)*k; ctx.globalAlpha=0.55+0.3*Math.min(1,pw); ctx.drawImage(softBlob('200,255,235'),x-cr,cy-cr*1.3,cr*2,cr*2.6);
  ctx.restore();
  const [ax,ay]=G.P(0,0);
  if(!lvImg('arch',0,ax,ay,460*k,520*k)){ ctx.strokeStyle='#6d7468'; ctx.lineWidth=60*k; ctx.beginPath(); ctx.ellipse(x,my,148*k,203*k,0,Math.PI,Math.PI*2); ctx.stroke(); }
  // runas talladas: se encienden de abajo hacia arriba
  const lit=LV.enter?1:near;
  ctx.lineCap='round'; ctx.lineJoin='round';
  RUNES.forEach((r,i)=>{ const [px,py]=G.P(r[0],r[1]), order=Math.abs(i-5), on=ease(lit*7-(5-order)), pulse=0.8+0.2*Math.sin(time*0.09-(5-order)*0.9), s=11*k;
    ctx.strokeStyle='rgba(12,26,24,0.75)'; ctx.lineWidth=Math.max(2,5.5*k); lvRune(i,px,py,s);
    if(on>0.01){ ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=on*pulse*0.7; ctx.drawImage(softBlob('70,255,215'),px-s*2.6,py-s*2.6,s*5.2,s*5.2); ctx.globalAlpha=on*pulse; ctx.strokeStyle='#c8fff0'; ctx.lineWidth=Math.max(1,2.6*k); lvRune(i,px,py,s); ctx.globalCompositeOperation='source-over'; ctx.globalAlpha=1; } });
  // piedritas flotando y neblina al pie
  for(let i=0;i<5;i++){ const side=i%2?1:-1, [px,py]=G.P(230+side*(196+(i%3)*16),150+i*62); const fy=py+Math.sin(time*0.035+i*1.9)*7*k*(1+pw), r=(7+i%3*3)*k;
    ctx.save(); ctx.translate(px,fy); ctx.rotate(Math.sin(time*0.02+i)*0.5); ctx.fillStyle='#4f5a4c'; ctx.beginPath(); ctx.moveTo(-r,0); ctx.lineTo(-r*0.3,-r*0.9); ctx.lineTo(r*0.8,-r*0.5); ctx.lineTo(r,r*0.3); ctx.lineTo(0,r*0.8); ctx.closePath(); ctx.fill(); ctx.fillStyle='#86967a'; ctx.beginPath(); ctx.moveTo(-r*0.8,-r*0.1); ctx.lineTo(-r*0.3,-r*0.8); ctx.lineTo(r*0.7,-r*0.45); ctx.lineTo(0,-r*0.2); ctx.closePath(); ctx.fill(); ctx.restore(); }
  ctx.globalCompositeOperation='lighter';
  for(let i=0;i<6;i++){ const [px,py]=G.P(90+i*56+Math.sin(time*0.015+i*2)*22,496); ctx.globalAlpha=0.16+0.08*Math.sin(time*0.04+i); ctx.drawImage(softBlob('150,235,225'),px-60*k,py-20*k,120*k,40*k); }
  ctx.restore(); }

// Entrada del pudú: camina al umbral, se eleva, se vuelve luz y se va en chispas hacia el centro
function lvSilhouette(im){ const key='sil'+im.src.length+im.src.slice(-40); if(VC[key]) return VC[key];
  const c=document.createElement('canvas'); c.width=im.naturalWidth; c.height=im.naturalHeight; const g=c.getContext('2d'); g.drawImage(im,0,0);
  const d=g.getImageData(0,0,c.width,c.height).data, pts=[], st=Math.max(3,Math.round(c.height/22));
  for(let y=st>>1;y<c.height;y+=st) for(let x=st>>1;x<c.width;x+=st) if(d[(y*c.width+x)*4+3]>160) pts.push([x,y]);
  g.globalCompositeOperation='source-atop'; const gr=g.createLinearGradient(0,0,0,c.height); gr.addColorStop(0,'#ffffff'); gr.addColorStop(1,'#a8ffe2'); g.fillStyle=gr; g.fillRect(0,0,c.width,c.height);
  c.complete=true; c.naturalWidth=c.width; c.naturalHeight=c.height; return VC[key]={c,pts}; }
function lvDrawEnter(X,Y,T){ const E=LV.enter, t=E.t, p=LV.p, G=lvPortalGeo(X,Y,T), H=T*1.7;
  const lift=ease((t-34)/32)*T*0.55+(t>34?Math.sin(t*0.11)*T*0.05*ease((t-34)/20):0), px=X(p.x), py=Y(p.y)+2-lift;
  const walking=t<34, im=walking?(E.d>0.15?frameOf(PI.run,Math.floor(t/5)%6):frameOf(PI.idle,0)):frameOf(PI.jump,1);
  if(!im||!im.naturalWidth) return;
  const white=ease((t-60)/24), gone=ease((t-84)/14), S=lvSilhouette(im);
  ctx.save();
  if(!walking){ const a=ease((t-34)/30)*(1-gone); ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=a*0.4; const R=H*(0.72+0.15*white); ctx.drawImage(softBlob('110,255,215'),px-R,py-H*0.5-R,R*2,R*2);
    ctx.fillStyle='#dffff2'; for(let i=0;i<14;i++){ const q=((t*0.02+i/14)%1), an=i*2.3+t*0.07; ctx.globalAlpha=Math.sin(q*Math.PI)*a; ctx.beginPath(); ctx.arc(px+Math.cos(an)*H*0.55*(1-q*0.4),py+Math.sin(an*2)*T*0.08-q*H,T*0.035,0,7); ctx.fill(); }
    ctx.globalCompositeOperation='source-over'; }
  if(gone<1){ ctx.globalAlpha=1-white; if(white<1) drawAnim(im,px,py,H,p.face); ctx.globalAlpha=white*(1-gone); if(white>0) drawAnim(S.c,px,py,H,p.face); }
  // chispas: nacen de la silueta y se enroscan hacia el centro
  if(t>=82){ const s=H/BASE, w=im.naturalWidth*s, h=im.naturalHeight*s; ctx.globalCompositeOperation='source-over';
    S.pts.forEach((q,i)=>{ const sx=px+(q[0]*s-w/2)*p.face, sy=py-h+q[1]*s, delay=lvRnd(i,3)*14, u=(t-82-delay)/28; if(u>=1) return; const m=u<0?0:u*u*(3-2*u);
      const dx=sx-G.x, dy=sy-G.cy, r=Math.hypot(dx,dy)*(1-m)+Math.sin(m*Math.PI)*T*0.35, an=Math.atan2(dy,dx)+m*(3.2+lvRnd(i,7)*1.6), rad=T*(0.024+0.022*lvRnd(i,11))*(1-m*0.5);
      ctx.globalAlpha=u<0?ease((t-82)/6):1-m*0.3; ctx.fillStyle=i%4?'#bfffe8':'#fff6b0'; const x=G.x+Math.cos(an)*r, y=G.cy+Math.sin(an)*r;
      ctx.beginPath(); ctx.arc(x,y,rad,0,7); ctx.fill(); if(i%9===0){ const ga=ctx.globalAlpha; ctx.globalAlpha=ga*0.35; ctx.drawImage(softBlob('90,255,210'),x-rad*5,y-rad*5,rad*10,rad*10); ctx.globalAlpha=ga; } }); }
  // destello final
  if(t>=106){ const u=Math.min(1,(t-106)/24), R=T*(0.4+u*3.2); ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=Math.sin(Math.min(1,u*1.15)*Math.PI)*0.9; ctx.drawImage(softBlob('190,255,230'),G.x-R*0.7,G.cy-R*0.7,R*1.4,R*1.4);
    ctx.globalAlpha=(1-u)*0.8; ctx.strokeStyle='#d6fff2'; ctx.lineWidth=T*0.08*(1-u)+1; ctx.beginPath(); ctx.ellipse(G.x,G.cy,R*0.75,R,0,0,7); ctx.stroke(); }
  ctx.restore(); }

// ---------- terreno continuo (suelo y plataformas) ----------
const lvRnd=(a,b)=>{ const s=Math.sin(a*127.1+b*311.7)*43758.5453; return s-Math.floor(s); };
const lvMod=(a,n)=>((a%n)+n)%n;
function lvEdgePath(x,y,T,i,j,L,R,y0,y1,out){ // contorno de una casilla con los costados libres irregulares
  const e=(side,k)=>T*(out-0.02-lvRnd(i*3+side,j*5+k)*0.14);
  ctx.beginPath(); ctx.moveTo(L?x-e(0,0):x,y+y0);
  ctx.lineTo(R?x+T+e(1,0):x+T+0.8,y+y0);
  if(R) for(let k=1;k<4;k++) ctx.lineTo(x+T+e(1,k),y+y0+(y1-y0)*k/4);
  ctx.lineTo(R?x+T+e(1,4):x+T+0.8,y+y1); ctx.lineTo(L?x-e(0,4):x,y+y1);
  if(L) for(let k=3;k>0;k--) ctx.lineTo(x-e(0,k),y+y0+(y1-y0)*k/4);
  ctx.closePath(); }
function lvDrawTerrain(X,Y,T,i0,i1,j0,j1){
  const m=LV.m, D=lvim('dirt',0), C=lvim('cap',0), solid=(i,j)=>lvChar(i,j)==='#';
  const thin=(i,j)=>j<m.h-1&&solid(i,j)&&!solid(i,j-1)&&!solid(i,j+1), plat=(i,j)=>lvChar(i,j)==='='||thin(i,j);
  // 1) tierra: la textura sigue la posición del mapa, no la casilla
  for(let j=Math.max(0,j0-1);j<=j1;j++) for(let i=i0;i<=i1;i++){ if(!solid(i,j)||thin(i,j)) continue;
    const x=X(i), y=Y(j), L=i>0&&!solid(i-1,j), R=i<m.w-1&&!solid(i+1,j), top=j>0&&!solid(i,j-1);
    ctx.save(); if(L||R){ lvCliffPath(x,y,T,i,j,L,R,top?0.1:0,1.02,0); ctx.clip(); }
    const ka=L?-2:0, kb=R?2:0;   // el talud sobresale: se pinta también sobre las casillas vecinas
    if(D) for(let q=ka;q<=kb;q++) ctx.drawImage(D,lvMod(i+q,8)*128,lvMod(j,3)*128,128,128,x+q*T,y+(top?T*0.1:0),T+0.8,T*(top?0.9:1)+0.8);
    else lvBox(x,y,T+1,T+1,'#4a3522');
    let d=0; if(m.h>20){ while(d<5&&solid(i,j-1-d)) d++; } else d=j-(m.h-4); if(d>1){ ctx.fillStyle='rgba(6,4,8,'+Math.min(0.4,(d-1)*0.1)+')'; ctx.fillRect(x+ka*T,y,(kb-ka+1)*T+0.8,T+0.8); }
    ctx.restore(); }
  // 2) pasto y musgo sobre la superficie
  if(C) for(let j=Math.max(1,j0-1);j<=j1;j++) for(let i=i0;i<=i1;i++){ if(!solid(i,j)||thin(i,j)||(solid(i,j-1)&&!(m.h<=20&&j===m.h-3&&(LV.def.costa||m.start[1]===m.h-3)))) continue; if(LV.def.costa&&j>=11){ dibBolones(i,j,X(i),Y(j),T); continue; }   // el pasto del suelo sigue por delante de los escalones
    const x=X(i), y=Y(j), L=i>0&&!solid(i-1,j), R=i<m.w-1&&!solid(i+1,j), deep=solid(i,j+1)?1.7:1.0;
    const el=L?0.2:0, er=R?0.2:0, sw=(1+el+er)*128, sh=(0.55+deep)*128;
    ctx.save(); if(L||R){ lvCliffPath(x,y,T,i,j,L,R,-0.6,deep,0.17); ctx.clip(); }
    ctx.drawImage(C,64+lvMod(i,8)*128-el*128,0,sw,sh, x-el*T,y-T*0.55,(1+el+er)*T+0.8,(0.55+deep)*T);
    ctx.restore(); }
  for(let j=Math.max(0,j0-1);j<=j1;j++) for(let i=i0;i<=i1;i++){ if(!solid(i,j)||thin(i,j)) continue;
    if(i>0&&!solid(i-1,j)) lvCliffRocks(X(i),Y(j),T,i,j,-1,j>0&&!solid(i,j-1));
    if(i<m.w-1&&!solid(i+1,j)) lvCliffRocks(X(i+1),Y(j),T,i,j,1,j>0&&!solid(i,j-1)); }
  // 3) plataformas flotantes: cada una con su propia forma
  for(let j=j0;j<=j1;j++) for(let i=0;i<=i1;i++){ if(!plat(i,j)||(i>0&&plat(i-1,j))) continue;
    let n=1; while(i+n<m.w&&plat(i+n,j)) n++; if(i+n<i0) continue;
    const c=lvLedge(i,j,n,T); if(c) ctx.drawImage(c,X(i)-T*0.25,Y(j)-T*0.6,c.width/c.k,c.height/c.k); } }
const LVLEDGE={};
function lvLedge(i,j,n,T){
  const D=lvim('dirt',0), C=lvim('cap',0); if(!D||!C) return null;
  const k=Math.min(2,window.devicePixelRatio||1), key=[i,j,n,Math.round(T*k),LV.def.costa?1:0].join(); if(LVLEDGE[key]) return LVLEDGE[key];
  const c=document.createElement('canvas'), W0=(n+0.5)*T, H0=T*2.1; c.width=Math.ceil(W0*k); c.height=Math.ceil(H0*k); c.k=k;
  const g=c.getContext('2d'); g.scale(k,k); const x0=T*0.25, y0=T*0.6, w=n*T, pts=[], N=n*3;
  for(let s=0;s<=N;s++){ const f=s/N, belly=Math.pow(Math.sin(Math.PI*f),0.5); pts.push([x0+f*w, y0+T*(0.48+belly*(0.3+lvRnd(i+s,j)*0.45))]); }
  g.beginPath(); g.moveTo(x0-T*0.16,y0-T*0.6); g.lineTo(x0+w+T*0.16,y0-T*0.6); g.lineTo(x0+w+T*0.14,y0+T*0.12);
  g.lineTo(pts[N][0],pts[N][1]); for(let s=N-1;s>0;s--) g.quadraticCurveTo(pts[s][0],pts[s][1],(pts[s][0]+pts[s-1][0])/2,(pts[s][1]+pts[s-1][1])/2); g.lineTo(pts[0][0],pts[0][1]); g.lineTo(x0-T*0.14,y0+T*0.12); g.closePath();
  g.save(); g.clip();
  const off=lvMod(i*5+j*3,8), row=lvMod(j,2);
  for(let s=-1;s<=n;s++) g.drawImage(D,lvMod(off+s,8)*128,row*128,128,256, x0+s*T,y0+T*0.08,T+0.8,T*2);
  const sh=g.createLinearGradient(0,y0+T*0.25,0,y0+T*1.05); sh.addColorStop(0,'rgba(5,3,2,0)'); sh.addColorStop(1,'rgba(5,3,2,0.7)'); g.fillStyle=sh; g.fillRect(0,y0+T*0.25,W0,T*1.5);
  for(let s=-0.16;s<n+0.15;s+=0.5){ const a=Math.max(-0.16,s), wd=Math.min(0.5,n+0.16-a); g.drawImage(C,64+lvMod(off+a,8)*128,0,wd*128,158, x0+a*T,y0-T*0.55,wd*T+0.8,T*158/128); }
  g.restore();
  g.strokeStyle='#5a3d22'; g.lineCap='round';
  for(let r=0;r<n+1;r++){ const s=1+Math.floor(lvRnd(i+r,j+9)*(N-1)), p=pts[s], len=T*(0.2+lvRnd(r,i)*0.4), dx=(lvRnd(j,r)-0.5)*T*0.35;
    g.lineWidth=Math.max(1,T*0.045); g.beginPath(); g.moveTo(p[0],p[1]-T*0.08); g.quadraticCurveTo(p[0]+dx,p[1]+len*0.5,p[0]+dx*0.4,p[1]+len); g.stroke(); }
  return (LVLEDGE[key]=c); }

// ---------- trampas: estacas desordenadas ----------
const LVSPK={};
function lvDrawPop(i,j,x,y,T){ const st=lvSpikeState(i,LV.t), c=(LV.t+Math.floor(i/5)*50)%SPIKE_P;
  const rise=st===2?Math.min(1,(c-108)/6,(SPIKE_P-c)/8+0.2):(st===1?0.2+Math.sin(c*1.4)*0.04:0.04);
  ctx.fillStyle='#160d06'; ctx.beginPath(); ctx.ellipse(x+T*0.5,y+T*0.97,T*0.56,T*0.11,0,0,7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(x-T*0.6,y-T,T*2.2,T*2); ctx.clip(); ctx.translate(0,(1-rise)*T*1.05); lvSpikes(i,j,x,y,T); ctx.restore();
  if(st===1&&LV.t%5===0) puff(i+0.5,j+0.95,1,'rgba(200,170,120,0.8)',{vx:0.03,up:-0.02}); }
function lvDrawFlor(x,y,T,seed){ const bob=Math.sin(time*0.05+seed)*T*0.09; ctx.save(); ctx.translate(x,y+bob);
  ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=0.45; ctx.drawImage(softBlob('255,90,120'),-T*0.8,-T*0.8,T*1.6,T*1.6); ctx.globalCompositeOperation='source-over'; ctx.globalAlpha=1;
  ctx.strokeStyle='#3f6b23'; ctx.lineWidth=T*0.07; ctx.beginPath(); ctx.moveTo(T*0.18,-T*0.46); ctx.quadraticCurveTo(-T*0.02,-T*0.42,0,-T*0.26); ctx.stroke();
  ctx.fillStyle='#5c9a31'; ctx.beginPath(); ctx.ellipse(T*0.27,-T*0.42,T*0.17,T*0.08,0.4,0,7); ctx.fill();
  for(const [dx,a,col] of [[-0.15,0.32,'#b3123a'],[0.15,-0.32,'#c81a44'],[0,0,'#ee2f57']]){ ctx.save(); ctx.translate(dx*T*0.5,-T*0.27); ctx.rotate(a+Math.sin(time*0.04+seed)*0.06); ctx.fillStyle=col; ctx.strokeStyle='#5c0a20'; ctx.lineWidth=1.2;
    ctx.beginPath(); ctx.moveTo(0,0); ctx.bezierCurveTo(T*0.2,T*0.08,T*0.14,T*0.42,T*0.2,T*0.56); ctx.quadraticCurveTo(0,T*0.5,-T*0.2,T*0.56); ctx.bezierCurveTo(-T*0.14,T*0.42,-T*0.2,T*0.08,0,0); ctx.fill(); ctx.stroke(); ctx.restore(); }
  ctx.strokeStyle='rgba(255,190,200,0.8)'; ctx.lineWidth=T*0.03; ctx.beginPath(); ctx.moveTo(-T*0.05,-T*0.16); ctx.quadraticCurveTo(-T*0.09,T*0.02,-T*0.07,T*0.16); ctx.stroke(); ctx.restore(); }
function lvSpikes(i,j,x,y,T){
  const k=Math.min(2,window.devicePixelRatio||1), key=[i,j,Math.round(T*k)].join(); let c=LVSPK[key];
  if(!c){ for(let v=0;v<7;v++) if(!lvim('stake',v)) return;
    c=document.createElement('canvas'); c.width=Math.ceil(T*1.8*k); c.height=Math.ceil(T*1.6*k); const g=c.getContext('2d'); g.scale(k,k);
    const list=[]; for(let q=0;q<5;q++){ const r=n=>lvRnd(i*7+q*13+n,j*3+q+n*5), back=q<2;
      list.push({v:Math.floor(r(1)*7), x:0.4+(back?0.25+q*0.5:0.08+(q-2)*0.36)+(r(2)-0.5)*0.22, h:0.45+Math.pow(r(3),1.5)*0.78+(back?0.08:0), a:(r(4)-0.5)*0.95, f:r(5)>0.5, back}); }
    for(const s of list){ const im=lvim('stake',s.v), h=T*s.h, w=h*im.naturalWidth/im.naturalHeight*1.05; g.save(); g.translate(s.x*T,T*1.5); g.rotate(s.a); if(s.f) g.scale(-1,1);
      g.filter=s.back?'brightness(0.62)':'none'; g.drawImage(im,-w/2,-h,w,h+T*0.04); g.restore(); }
    // montículo de tierra irregular que sujeta las estacas
    const bx=T*0.36, bw=T*1.08; g.beginPath(); g.moveTo(bx,T*1.52); for(let q=1;q<9;q++) g.lineTo(bx+bw*q/9+(lvRnd(i+q,j)-0.5)*T*0.08, T*(1.5-0.04-lvRnd(i*3+q,j+2)*0.13)); g.lineTo(bx+bw,T*1.52); g.closePath(); g.fillStyle='#33210f'; g.fill();
    c.k=k; LVSPK[key]=c; }
  ctx.drawImage(c,x-T*0.4,y+T*1.03-T*1.5,c.width/c.k,c.height/c.k); }

// ---------- reja de troncos: las hojas pasan entre los barrotes; baja con la palanca ----------
function lvDrawGrate(i,j,x,y,T){
  if(lvChar(i,j-1)==='G') return; let n=1; while(lvChar(i,j+n)==='G') n++;
  const id=lvTag(i,j), since=LV.flagT[id]===undefined?999:LV.t-LV.flagT[id], k=LV.flags[id]?ease(Math.min(1,since/55)):0;
  const h=n*T, drop=k*(h-T*0.14), shake=k>0&&k<1?Math.sin(LV.t*1.7)*T*0.03:0;
  ctx.save(); ctx.beginPath(); ctx.rect(x-T,y-T,T*3,h+T); ctx.clip(); ctx.translate(shake,drop);
  for(let q=0;q<3;q++){ const cx=x+T*(0.18+q*0.32), w=T*(0.15+lvRnd(i,q)*0.04), top=y-T*(0.12+lvRnd(q,j)*0.22);
    const g=ctx.createLinearGradient(cx-w/2,0,cx+w/2,0); g.addColorStop(0,'#3a2310'); g.addColorStop(0.4,'#9a6b36'); g.addColorStop(1,'#2a180a');
    ctx.fillStyle=g; ctx.strokeStyle='#1d1006'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.moveTo(cx-w/2,y+h); ctx.lineTo(cx-w/2,top+T*0.18); ctx.lineTo(cx+(lvRnd(q,i)-0.5)*w*0.6,top-T*0.1); ctx.lineTo(cx+w/2,top+T*0.2); ctx.lineTo(cx+w/2,y+h); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle='rgba(30,16,6,0.6)'; for(let s=0;s<n*2;s++){ const gy=y+s*T*0.5+lvRnd(s,q)*T*0.3; ctx.beginPath(); ctx.moveTo(cx-w*0.25,gy); ctx.lineTo(cx-w*0.15,gy+T*0.22); ctx.stroke(); } }
  for(const f of [0.12,0.52,0.9]){ const yy=y+h*f; lvRope([[x+T*0.04,yy],[x+T*0.5,yy+T*0.05],[x+T*0.96,yy]],T*0.13); for(let q=0;q<3;q++) lvKnot(x+T*(0.18+q*0.32),yy+T*0.02,T*0.085); }
  ctx.restore(); }

// ---------- barrancos: borde de roca irregular ----------
// cuánto se mete (+) o sobresale (-) el borde, en casillas, según la altura del mapa (continuo entre casillas)
function lvProfile(i,side,wy){ const n=(v,k)=>{ const a=Math.floor(v), f=v-a, u=f*f*(3-2*f); return lvRnd(a+k,i*7+side*3)*(1-u)+lvRnd(a+1+k,i*7+side*3)*u; };
  const tall=LV.m.h>20; let s=Math.floor(Math.min(wy,LV.m.h-0.01)); while(s>0&&lvChar(i,s-1)==='#') s--;
  if(!tall&&lvChar(i+side,LV.m.h-2)!=='#'){ let gap=1; while(gap<12&&lvChar(i+side*(gap+1),s)!=='#') gap++;
    const d=Math.max(0,wy-s-0.12), slope=0.45+lvRnd(i*13+side,5)*0.75, max=Math.min(2.4,gap*0.42)*(0.6+lvRnd(i,side+8)*0.4);
    return -Math.max(0,Math.min(max,slope*d+(0.3*(n(wy*1.7,11)-0.5)+0.14*(n(wy*4.1,23)-0.5))*Math.min(1,d*1.5))); }
  if(!tall&&lvChar(i+side,s)!=='#'){ const d=Math.max(0,wy-s-0.1); return -Math.min(1.25,Math.max(0,d*(0.26+lvRnd(i*11+side,7)*0.3)+(0.62*(n(wy*1.5,11)-0.42)+0.24*(n(wy*3.7,29)-0.5))*Math.min(1,d*1.6))); }   // escalón: talud suave, más ancho abajo
  const taper=tall?0:Math.min(0.42,Math.max(0,wy-s-0.3)*0.19);
  return Math.min(0.92,(-0.08+0.55*n(wy*1.8,0)+0.3*(n(wy*4.3,31)-0.5)+taper)*(tall?0.45:1)); }
function lvCliffPath(x,y,T,i,j,L,R,a,b,out){ const N=8, top=j>0&&lvChar(i,j-1)!=='#';
  const off=(side,f)=>{ const lip=top?Math.max(0,1-Math.max(0,f-0.05)/0.45):0; return (lvProfile(i,side,j+f)*(1-lip)-0.1*lip-out)*T; };
  ctx.beginPath();
  for(let k=0;k<=N;k++){ const f=a+(b-a)*k/N, px=R?x+T-off(1,f):x+T+0.8; k?ctx.lineTo(px,y+f*T):ctx.moveTo(px,y+f*T); }
  for(let k=N;k>=0;k--){ const f=a+(b-a)*k/N; ctx.lineTo(L?x+off(-1,f):x,y+f*T); }
  ctx.closePath(); }
function lvCliffRocks(ex,y,T,i,j,side,top){
  const step=LV.m.h<=20&&lvChar(i,LV.m.h-2)==='#'&&lvChar(i+side,LV.m.h-2)==='#';
  const edge=f=>ex-side*lvProfile(i,side,j+f)*T, rock=(cx,cy,r,seed)=>{ if(lvim('rocaA',0)) return piedraYa(cx,cy,r*1.15,r,seed,true); const g=ctx.createLinearGradient(cx-r,cy-r,cx+r*0.5,cy+r); g.addColorStop(0,'#8d8468'); g.addColorStop(0.45,'#5a503d'); g.addColorStop(1,'#241c12');
      ctx.fillStyle=g; ctx.strokeStyle='#17100a'; ctx.lineWidth=Math.max(1,T*0.03); ctx.beginPath();
      for(let q=0;q<7;q++){ const an=q/7*6.283+lvRnd(seed,q)*0.5, rr=r*(0.72+lvRnd(q,seed)*0.5), px=cx+Math.cos(an)*rr*0.85, py=cy+Math.sin(an)*rr; q?ctx.lineTo(px,py):ctx.moveTo(px,py); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle='rgba(215,200,160,0.35)'; ctx.beginPath(); ctx.moveTo(cx-r*0.5,cy-r*0.2); ctx.lineTo(cx-r*0.1,cy-r*0.55); ctx.lineTo(cx+r*0.4,cy-r*0.35); ctx.stroke();
      if(lvRnd(seed,9)>0.45){ ctx.fillStyle='#6f8a26'; ctx.beginPath(); ctx.ellipse(cx-r*0.1,cy-r*0.62,r*0.55,r*0.22,-0.2,0,7); ctx.fill(); ctx.fillStyle='#98ad3a'; ctx.beginPath(); ctx.ellipse(cx-r*0.25,cy-r*0.68,r*0.28,r*0.12,-0.2,0,7); ctx.fill(); } };
  // sombra del canto
  ctx.strokeStyle='rgba(10,6,3,0.45)'; ctx.lineJoin='round'; for(const w of (step?[0.07]:[0.3,0.14])){ ctx.lineWidth=T*w; ctx.beginPath(); for(let k=0;k<=6;k++){ const f=(top?0.45:0)+(1-(top?0.45:0))*k/6, px=edge(f)-side*T*w*0.45; k?ctx.lineTo(px,y+f*T):ctx.moveTo(px,y+f*T); } ctx.stroke(); }
  // rocas encajadas en el canto, de distinto tamaño
  for(let q=0;q<(step?2:3);q++){ const f=(top?0.55:0.05)+q*(top?0.19:0.33)+lvRnd(i+q,j*3+side)*0.16, r=T*(0.11+lvRnd(j+q*5,i+side)*lvRnd(q,i+j)*(step?0.5:0.34));
    rock(edge(f)-side*r*0.3, y+f*T, r, i*31+j*7+q+side); }
  // raíces colgando hacia el vacío
  if(!step&&lvRnd(i*3+side,j)>0.45){ const f=top?0.6:0.2+lvRnd(j,i)*0.5, px=edge(f)-side*T*0.12, len=T*(0.45+lvRnd(j+side,i)*0.6), sw=Math.sin(time*0.025+i+j)*T*0.03;
    ctx.strokeStyle='#6a4726'; ctx.lineCap='round'; for(const [dx,l,w] of [[0.2,1,0.06],[0.34,0.6,0.035]]){ ctx.lineWidth=T*w; ctx.beginPath(); ctx.moveTo(px,y+f*T); ctx.quadraticCurveTo(px+side*T*dx*1.3,y+f*T+len*l*0.25,px+side*T*dx*0.7+sw,y+f*T+len*l); ctx.stroke(); } }
  // mata de pasto que cae por la orilla
  if(top&&lvim('colga',0)) return dibColga(ex,y,T,i,j,side);
  if(top){ for(let q=0;q<7;q++){ const bx=ex-side*T*(0.22-q*0.055), h=T*(0.22+lvRnd(i+q,side+4)*0.38), sw=Math.sin(time*0.035+q+i)*T*0.025;
      ctx.strokeStyle=['#566f1c','#7d9428','#9db035'][q%3]; ctx.lineCap='round'; ctx.lineWidth=T*0.055; ctx.beginPath(); ctx.moveTo(bx,y+T*0.03); ctx.quadraticCurveTo(bx+side*T*0.2,y-T*0.02,bx+side*T*0.2+sw,y+h); ctx.stroke(); } } }

// ---------- pilotes de palafito: sostienen los puentes sobre el agua ----------
function lvStilts(x,top,water,T,seed){
  let np=0; const pole=(x0,x1,w)=>lvTrunk(x0,top,x1,water+T*0.3,w*1.35,seed*5+(np++));
  const h=water-top, a=x-T*0.26, b=x+T*0.26, a1=x-T*0.42, b1=x+T*0.42;
  pole(x+(lvRnd(seed,1)-0.5)*T*0.1,x+(lvRnd(seed,2)-0.5)*T*0.2,T*0.13);
  pole(a,a1,T*0.2); pole(b,b1,T*0.2);
  for(let y=top+T*0.3;y+T*0.5<water;y+=T*0.95){ const f=(y-top)/h, f2=Math.min(1,(y+T*0.75-top)/h), L=v=>a+(a1-a)*v, R=v=>b+(b1-b)*v;
    lvRope([[L(f),y],[R(f2),top+h*f2]],T*0.08,true); lvRope([[R(f),y],[L(f2),top+h*f2]],T*0.08,true); lvLash(L(f),y-T*0.06,T*0.24,T); lvLash(R(f),y-T*0.06,T*0.24,T); }
  // tablón de apoyo bajo el poste
  lvBox(x-T*0.5,top-T*0.02,T,T*0.16,'#6b4a26','#1d1006'); ctx.fillStyle='rgba(255,220,150,0.3)'; ctx.fillRect(x-T*0.47,top+T*0.01,T*0.94,T*0.035);
  // verdín y ondas en la línea de agua
  for(const px of [a1,b1]){ ctx.fillStyle='#4f7a34'; ctx.beginPath(); ctx.ellipse(px,water-T*0.05,T*0.16,T*0.09,0,0,7); ctx.fill();
    ctx.strokeStyle='rgba(215,255,245,0.7)'; ctx.lineWidth=1.5; for(let q=0;q<2;q++){ const u=((time*0.012+q*0.5+px*0.01)%1+1)%1; ctx.globalAlpha=1-u; ctx.beginPath(); ctx.ellipse(px,water+T*0.02,T*(0.16+u*0.45),T*(0.04+u*0.07),0,0,7); ctx.stroke(); } ctx.globalAlpha=1; } }

// ---------- pantano: agua corrida por delante de los barrancos, con espuma en la orilla ----------
function lvDrawWaterBand(X,Y,T,i0,i1){ const m=LV.m, j=m.h-1; if(!LV.hasWater) return;
  const wy=k=>Y(j)+T*0.22+Math.sin(time*0.05+k*1.3)*T*0.05+Math.sin(time*0.031-k*0.7)*T*0.03, x0=view.ox-2, x1=view.ox+view.dw+2, step=T/2;
  const k0=(x0-X(0))/T, pts=[]; for(let x=x0;x<x1+step;x+=step) pts.push([x,wy((x-X(0))/T)]);
  const g=ctx.createLinearGradient(0,Y(j)+T*0.15,0,Y(j)+T*1.1); g.addColorStop(0,'rgba(64,150,152,0.72)'); g.addColorStop(0.35,'rgba(30,96,108,0.92)'); g.addColorStop(1,'rgba(8,38,52,1)');
  ctx.fillStyle=g; ctx.beginPath(); pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y):ctx.moveTo(x,y)); ctx.lineTo(x1,view.oy+view.dh+2); ctx.lineTo(x0,view.oy+view.dh+2); ctx.fill();
  ctx.strokeStyle='rgba(190,235,225,0.55)'; ctx.lineWidth=2; ctx.beginPath(); pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y):ctx.moveTo(x,y)); ctx.stroke();
  ctx.fillStyle='rgba(180,240,225,0.3)'; for(let k=Math.floor(k0);k*T+X(0)<x1;k++) ctx.fillRect(X(k)+((time*0.4+k*17)%T),Y(j)+T*(0.45+lvRnd(k,2)*0.4),T*(0.2+lvRnd(k,5)*0.3),2);
  for(let i=i0;i<=i1;i++){ if(lvChar(i,j-1)!=='#') continue; for(const side of [-1,1]){ if(i+side<0||i+side>=m.w||lvChar(i+side,j-1)==='#') continue;
      const sx=X(side<0?i:i+1)-side*lvProfile(i,side,j+0.22)*T, sy=wy((sx-X(0))/T);
      for(let q=0;q<5;q++){ const u=((time*0.01+q*0.2+i*0.13)%1+1)%1; ctx.fillStyle='rgba(225,250,240,'+(0.75*(1-u)).toFixed(2)+')'; ctx.beginPath(); ctx.ellipse(sx+side*(u*T*0.45-T*0.06),sy+T*0.02+(q%2)*T*0.04,T*(0.11-u*0.05),T*0.045,0,0,7); ctx.fill(); } } } }

;

// ====================================================================
//  MOTOR DE ETAPAS (plataformas con cámara, acertijos, bichos)
// ====================================================================
let LV=null;
const lvHW=0.32, lvPH=1.35, lvG=0.026, lvJV=0.421;
const inLevel=()=>state==='level';
const lvT=()=>view.dh/12;                                   // tamaño de casilla en pantalla

function lvStart(n){
  const def=n==='sala'?SALA:STAGES[n], m=def.build();
  LV={n,def,m,t:0,cam:{x:0,y:0},flags:{},timers:{},seq:0,fx:[],logs:[],shots:[],got:0,flor:0,kills:0,parts:[],orbs:[],bolt:null,wind:0,ghosts:[],prev:{},flagT:{},fall:0,wasOn:true,wasJumps:0,squash:0,pan:null,enter:null,hitsTaken:0,done:false,msg:null,msgT:0,signT:0,
      check:{x:m.start[0],y:m.start[1]},crumb:{}};
  LV.hasWater=LV.m.g[LV.m.h-1].includes('~');
  marInicia();
  LV.p=lvNewPlayer(m.start[0],m.start[1]);
  for(const f of m.foes){ if(f.noct) f.summon=f.hidden=true; lvInitFoe(f); if(f.hidden) f.dead=true; }
  for(const k in keys) keys[k]=false;
  player.vida=5; player.esencia=80; player.inv=0; player.h=view.dh/12*1.7;
  paused=false; state='level'; show(null); resize();
  lvSay(def.name,200); lvCam(true);
}
function lvNewPlayer(x,y){ return {x,y,vx:0,vy:0,face:1,on:true,coyote:0,jumps:0,jbuf:0,dash:0,dashCD:0,atk:0,atkDir:'side',hit:new Set(),cast:0,hurt:0,drop:0,climb:false,anim:0,airDash:true,safe:{x,y},heal:0,cut:false,jage:0,soga:null,fly:0}; }
function lvSay(text,t){ LV.msg=text; LV.msgT=t||150; }

// ---------- mundo ----------
const lvChar=(x,y)=>{ const m=LV.m; if(x<0||x>=m.w) return '#'; if(y>=m.h) return '.'; if(y<0) return m.g[0][x]==='.'?'.':m.g[0][x]; return m.g[y][x]; };
const lvTag=(x,y)=>LV.m.tag[x+','+y];
function lvSolid(x,y){ const c=lvChar(x,y);
  if(c==='#') return true;
  if(c==='G') return !LV.flags[lvTag(Math.floor(x),Math.floor(y))];
  if(c==='D') return !LV.flags[lvTag(x,y)];
  if(c==='r') return !LV.flags.sw;
  if(c==='u') return !!LV.flags.sw;
  return false; }
function lvOneWay(x,y){ const c=lvChar(x,y); if(c==='=') return true;
  if(c==='c') { const k=LV.crumb[x+','+y]; return !(k&&k.t>36); }
  if(c==='B') return !!LV.flags[lvTag(x,y)];
  if(c==='z') return lvMagicState(x,LV.t)<2;
  if(c==='L') return LV.noche>0.5;   // camino de luna
  if(c==='S') return LV.noche<0.5;   // roca de sol
  return false; }
// estacas que suben y bajan: escondidas, asomadas (aviso) y arriba
const SPIKE_P=165;
function lvSpikeState(i,t){ const c=(t+Math.floor(i/5)*50)%SPIKE_P; return c<82?0:(c<108?1:2); }
function lvMoverPos(mv,t){ const q=((t+(mv.phase||0))%mv.period)/mv.period, k=q<0.5?q*2:2-q*2, e=k*k*(3-2*k);
  const r={x:mv.x0+(mv.x1-mv.x0)*e, y:mv.y+((mv.y1===undefined?mv.y:mv.y1)-mv.y)*e}; return mv.flota?botePos(mv,r):r; }
function lvBoxSolid(x,y){ // ¿la caja del pudú (pies en y) toca algo sólido?
  const x0=Math.floor(x-lvHW), x1=Math.floor(x+lvHW), y0=Math.floor(y-lvPH), y1=Math.floor(y-0.001);
  for(let j=y0;j<=y1;j++) for(let i=x0;i<=x1;i++) if(lvSolid(i,j)) return true;
  return false; }

// ---------- entrada ----------
// en el celular no hay flechas arriba/abajo: el golpe apunta solo
function lvAim(){ const p=LV.p, c=[];
  for(const f of LV.m.foes) if(!f.dead) c.push([f.px,f.py-0.4]);
  for(const o of LV.logs) c.push([o.x,o.y-0.45]);
  for(const o of LV.m.blancos||[]) c.push([o.x,o.poste?o.y-1:o.y]);
  for(const [x,y] of c){ const dx=Math.abs(x-p.x), dy=y-(p.y-0.8); if(dx<1.1&&dy<-0.9&&dy>-2.8) return 'up'; if(dx<1&&dy>0.6&&dy<2.2&&!p.on) return 'down'; }
  return null; }
function lvPress(k,touch){ const p=LV.p; if(p.hurt>0) return;
  if(k==='jump') p.jbuf=8;
  else if(k==='release') p.cut=true;
  else if(k==='atk'){ if(p.atk>0&&p.atk<ATK_T-6) return; p.atk=1; p.hit=new Set(); p.atkDir=(keys.arrowup||keys.w)?'up':((keys.arrowdown||keys.s)&&!p.on?'down':((touch&&lvAim())||'side')); p.atkBuf=0; sfx('swing'); }
  else if(k==='dash'){ if(p.dashCD<=0&&p.airDash){ const d=(keys.arrowleft||keys.a)?-1:((keys.arrowright||keys.d)?1:p.face); p.face=d; p.dash=14; p.dashCD=DASH_CD; if(!p.on) p.airDash=false; p.climb=false; sfx('dash'); } }
  else if(k==='wave'){ if(p.cast>0){ p.cola={aim:aimShot,touch}; aimShot=null; return; } if(player.esencia<WAVE_COST){ sfx('tink'); lvSay('Falta esencia (se recupera sola)',70); return; }
    player.esencia-=WAVE_COST; p.cast=1; p.castDir=aimVec(p.face,p.on,touch); if(touch&&p.castDir[1]===0&&lvAim()==='up'&&Math.hypot(stickV[0],stickV[1])<=0.35) p.castDir=[0,-1]; if(Math.abs(p.castDir[0])>0.1) p.face=Math.sign(p.castDir[0]); sfx('swing'); } }

// ---------- movimiento del pudú (determinista: también lo usa la prueba automática) ----------
function lvMove(p,dir,up,down){
  const nada=esCosta()&&LV.nada, run=(nada?(hero.don?0.092:NADA_V):(esCosta()&&p.y>12.5?0.08:0.105))*values(hero).vel, jv=lvJV*values(hero).jump;
  p.anim++;
  if(p.soga!==null){ lvSogaHang(p,dir,up,down); return; }
  // plataformas móviles: me lleva la que piso
  if(p.ride!==undefined){ const mv=LV.m.movers[p.ride], a=lvMoverPos(mv,LV.t-1), b=lvMoverPos(mv,LV.t); const nx=p.x+(b.x-a.x); if(!lvBoxSolid(nx,p.y)) p.x=nx; p.y=b.y; }
  // enredaderas
  const onVine=[-0.9,-0.2,0.5].some(d=>lvChar(Math.floor(p.x),Math.floor(p.y+d))==='H');
  if(p.vcd>0) p.vcd--;
  if(onVine&&!(p.vcd>0)&&(up||(down&&!p.on))&&p.dash<=0) p.climb=true;
  if(!onVine) p.climb=false;
  if(p.climb){ p.vx=0; p.vy=up?-0.085:(down?0.085:0); p.airDash=true; p.jumps=0; p.coyote=6; p.x+=(Math.floor(p.x)+0.5-p.x)*0.2;
    // arriba del todo: sale solo de un brinco hacia la plataforma. De lado (sin subir ni bajar): brinca hacia ese lado
    const col=Math.floor(p.x), top=up&&lvChar(col,Math.floor(p.y-0.35))!=='H'&&lvChar(col,Math.floor(p.y-1.35))!=='H', side=dir&&!up&&!down&&moveMag()>0.6;
    if(top||side){ let d=dir?Math.sign(dir):0; const piso=(i,j)=>(lvSolid(i,j)||lvOneWay(i,j))&&!lvSolid(i,j-1);   // solo suelos, no las paredes
      for(let k=1;!d&&k<=5;k++) for(let r=0;r<=3;r++){ const j=Math.floor(p.y)+r; if(piso(col-k,j)) d=-1; else if(piso(col+k,j)) d=1; }
      p.climb=false; p.vcd=24; p.vx=(d||p.face)*0.12; p.vy=-jv*(top?0.8:0.7); p.face=d||p.face; p.fly=1; p.jumps=1; p.coyote=0; p.jage=0; p.cut=false; if(!p.ghost) sfx('jump'); } }
  if(p.jbuf>0){ p.jbuf--;
    if(nada&&!p.climb) marBrazada(p,jv);
    else if(p.on||p.coyote>0||p.climb){ p.vy=-jv; p.jumps=1; p.on=false; p.coyote=0; p.jbuf=0; p.climb=false; p.jage=0; p.ride=undefined; sfx('jump'); }
    else if(p.jumps<2){ p.vy=-jv*0.9; p.jumps=2; p.jbuf=0; p.jage=0; if(!p.ghost) sfx('jump2'); } }
  p.jage++;
  if(p.cut&&p.jage>=6){ if(p.vy<0) p.vy*=0.45; p.cut=false; }
  if(p.dashCD>0) p.dashCD--;
  if(p.dash>0){ p.dash--; p.vx=p.face*0.32; p.vy=0; }
  else if(!p.climb){ const aire=!p.on, target=dir*(aire?AIRE:moveMag())*run*(p.atk>0&&p.on?0.75:1); if(p.hurt>0) p.vx*=0.9; else if(!(p.fly&&dir*p.vx>=0)) p.vx+=(target-p.vx)*(aire?0.6:0.35); if(Math.abs(p.vx)<0.005) p.vx=0; if(dir&&!p.atk&&p.hurt<=0) p.face=Math.sign(dir);
    if(nada) marNada(p,up,down); else p.vy=Math.min(0.46,p.vy+lvG*(LV.alza||1)); }
  // si hay techo encima, el salto se redondea antes de tocarlo; si solo roza una esquina, la esquiva
  if(p.vy<0&&!p.climb&&p.soga===null){ let d=0; while(d<3.6&&!lvBoxSolid(p.x,p.y-d-0.1)) d+=0.1;
    if(d<3.6){ let libre=false; for(const o of [0.08,-0.08,0.16,-0.16,0.24,-0.24]) if(!lvBoxSolid(p.x+o,p.y)&&!lvBoxSolid(p.x+o,p.y-d-0.6)){ if(d<0.5){ p.x+=o; libre=true; } break; }
      if(!libre) p.vy=Math.max(p.vy,-Math.sqrt(2*lvG*d)); } }
  // eje X
  let nx=p.x+p.vx;
  if(lvBoxSolid(nx,p.y)){ const s=Math.sign(p.vx); let k=0; while(k++<20 && !lvBoxSolid(p.x+s*0.02,p.y)) p.x+=s*0.02; p.vx=0; p.dash=0; } else p.x=nx;
  // eje Y
  const wasY=p.y; let ny=p.y+p.vy; p.on=false; p.ride=undefined;
  if(p.vy>=0){
    for(let j=Math.floor(wasY-0.001);j<=Math.floor(ny);j++){ if(j<wasY-0.02) continue;
      let hit=false; for(let i=Math.floor(p.x-lvHW);i<=Math.floor(p.x+lvHW);i++){ if(lvSolid(i,j)||(lvOneWay(i,j)&&p.drop<=0)){ hit=true; const c=lvChar(i,j); if(c==='c'&&!p.ghost){ const k=i+','+j; if(!LV.crumb[k]) LV.crumb[k]={t:0}; } } }
      if(hit&&ny>=j){ ny=j; p.vy=0; p.on=true; break; } }
    if(!p.on) LV.m.movers.forEach((mv,i)=>{ if(mv.skin&&LV.noche<0.5) return; const q=lvMoverPos(mv,LV.t); if(p.x>q.x-lvHW&&p.x<q.x+mv.w+lvHW&&wasY<=q.y+0.18&&ny>=q.y-0.02&&p.drop<=0){ ny=q.y; p.vy=0; p.on=true; p.ride=i; } });
  } else if(lvBoxSolid(p.x,ny)){ ny=Math.floor(ny-lvPH)+1+lvPH+0.001; p.vy=0; }
  p.y=ny; if(p.drop>0) p.drop--;
  if(p.on||p.climb||p.dash>0) p.fly=0;
  lvSogaGrab(p);
  if(down&&p.on&&!p.climb&&lvOneWay(Math.floor(p.x),Math.floor(p.y+0.01))){ p.drop=12; p.on=false; p.y+=0.05; }
  if(p.on){ p.coyote=8; p.jumps=0; p.airDash=true; } else if(p.coyote>0) p.coyote--;
  { const i=Math.floor(p.x); if(p.vy>=0 && (lvChar(i,Math.floor(p.y-0.15))==='m'||lvChar(i,Math.floor(p.y+0.05))==='m')){ p.vy=-lvJV*1.62; p.jumps=1; p.airDash=true; p.cut=false; p.on=false; LV.bounce={x:i,t:12}; if(!p.ghost) sfx('jump'); } }
}

// ---------- daño / reaparición ----------
function lvHurt(back,de){ const p=LV.p; if(!back && (player.inv>0||p.dash>0)) return;
  player.vida--; LV.hitsTaken++; sfx('hurt'); shake=10; lvNum(p.x,p.y-1.7,'-1 corazón','hurt'); player.inv=80;
  if(player.vida<=0){ player.vida=5; if(LV.pin){ LV.pin.burb=[]; LV.pin.peces=[]; LV.pin.chorros=[]; LV.pin.cad=0; if(LV.pin.st!=='espera'&&LV.pin.st!=='paz') pinVa(LV.pin,'danza'); LV.ola=null; } LV.aire=AIRE_MAX; lvRespawn(LV.check); LV.logs=[]; LV.orbs=[]; lvSay('Vuelves a la última fogata',120); return; }
  if(back){ sfx('splash'); lvRespawn(p.safe); } else { const lejos=de===undefined||Math.abs(p.x-de)<0.05?-p.face:Math.sign(p.x-de); p.hurt=16; p.vy=-0.13; p.vx=lejos*0.1; p.face=-lejos; p.fly=0; p.climb=false; p.atk=0; if(p.soga!==null){ p.slast=p.soga; p.scd=34; p.soga=null; } } }
function lvRespawn(q){ const p=LV.p; LV.temp=null; Object.assign(p,{x:q.x,y:q.y,vx:0,vy:0,soga:null,fly:0,dash:0,atk:0,cast:0,hurt:0,climb:false,ride:undefined,on:true}); LV.crumb={}; lvCam(true); }

// ---------- números ----------
function lvNum(x,y,text,type,big){ LV.fx.push({x,y,text,type,big:big||1,t:0,life:big>1.2?60:46}); }

// ---------- bichos ----------
const FOE={frog:{hp:20,w:0.9,h:0.8,xp:6}, guina:{hp:35,w:1.3,h:0.9,xp:12}, chucao:{hp:15,w:0.8,h:0.7,xp:8}, spider:{hp:20,w:0.9,h:0.8,xp:8}};
function lvInitFoe(f){ const d=FOE[f.type]; const hp=f.type==='brujo'?d.hp:Math.round(d.hp*([1,1.3,1.6,1.6][LV.n|0]||1.8)); Object.assign(f,{hp:hp,max:hp,x0:f.x+0.5,y0:f.y,px:f.x+0.5,py:f.y,vx:0,vy:0,dir:-1,t:Math.floor(Math.random()*60),flash:0,dead:false});
  if(f.type==='brujo') lvInitMagic(f); else lvInitBicho(f); }
function lvDamageFoe(f,base,type,pts){ if(f.type==='brujo'&&lvBrLejos(f)){ sfx('tink'); if(f.st==='hide') lvNum(f.px,f.py-2,'¡Escapa hecho luz!','pact',0.7); return; }
  puff(f.px,f.py-0.4,8,'#fff2c0',{vx:0.11,up:-0.08,g:0.005}); const crit=roll(pts), d=Math.round(base*(crit?CRIT_MULT:1)*(f.type==='brujo'&&!lvBrAbierto(f)?0.5:1));   // el macuñ lo protege hasta que queda mareado
   f.hp-=d; f.flash=12; if(f.hp<=0) sfx('die'); if(f.type!=='brujo') lvGolpeBicho(f); sfx(crit?'crit':'hit'); hitstop=crit?6:3; shake=crit?12:5;
  lvNum(f.px,f.py-FOE[f.type].h-0.4,d+(crit?'!':''),crit?'crit':type,crit?1.45:1); if(crit) lvNum(f.px,f.py-FOE[f.type].h-1,'¡CRÍTICO!','crit',0.75);
  if(f.type!=='brujo') f.px+=(f.px<LV.p.x?-1:1)*0.25;
  if(f.hp<=0){ f.dead=true; LV.kills++; player.esencia=Math.min(100,player.esencia+15); lvNum(f.px,f.py-0.3,'+'+FOE[f.type].xp+' exp','ess',0.8); } }

// ---------- golpe de espada ----------
function lvSwordBox(){ const p=LV.p;
  if(p.atkDir==='up') return [p.x-0.9,p.y-3,p.x+0.9,p.y-1];
  if(p.atkDir==='down') return [p.x-0.8,p.y-0.3,p.x+0.8,p.y+1.2];
  return p.face>0?[p.x,p.y-1.6,p.x+1.8,p.y+0.1]:[p.x-1.8,p.y-1.6,p.x,p.y+0.1]; }
const lvOver=(a,x0,y0,x1,y1)=>a[0]<x1&&a[2]>x0&&a[1]<y1&&a[3]>y0;
function lvPogo(){ const p=LV.p; if(p.atkDir==='down'&&!p.on){ p.vy=-lvJV*0.95; p.jumps=1; p.airDash=true; p.cut=false; } }
function lvPull(l){ if(l.cd>0) return; l.cd=30; sfx('deflect'); shake=6;
  if(l.id==='marea'){ LV.flags.marea=!LV.flags.marea; for(const q of LV.m.levers) if(q.id==='marea') q.cd=30; sfx('caracola'); lvSay(LV.def.costa.modo==='luna'?(LV.flags.marea?'Sale la Luna: se dibuja su camino':'Vuelve el Sol: las rocas se secan'):(LV.flags.marea?'La marea sube…':'La marea baja…'),110); }
  else if(l.toggle) LV.flags[l.id]=!LV.flags[l.id];
  else if(l.time){ LV.flags[l.id]=true; LV.timers[l.id]=l.time; lvSay('¡El puente aparece! ¡Corre!',80); }
  else { LV.flags[l.id]=true; lvSay('Se abrió algo…',90); lvStartPan(l.id); } }
function lvTotem(t){ if(LV.flags.seq||t.cd>0) return; t.cd=30; const need=LV.m.order[LV.seq];
  if(t.sym===need){ t.lit=true; LV.seq++; sfx('deflect'); lvNum(t.x+0.5,t.y-2,LV.seq+' de 3','pact');
    if(LV.seq>=LV.m.order.length){ LV.flags.seq=true; sfx('win'); lvSay('¡El pantano escucha! La puerta se abre.',140); lvStartPan('seq'); } }
  else { LV.seq=0; for(const q of LV.m.totems) q.lit=false; sfx('hurt'); lvSay('Ese no era. Vuelve a leer el canto del chucao.',130); } }
function lvSwordStep(){ const p=LV.p; if(p.atk<=0) return; p.atk++;
  if(p.atk>=ATK_T){ p.atk=0; return; }
  if(p.atk<3||p.atk>Math.min(15,ATK_T-2)) return;
  const box=lvSwordBox();
  LV.m.foes.forEach((f,i)=>{ const d=FOE[f.type]; if(f.dead||p.hit.has('f'+i)||!lvOver(box,f.px-d.w/2,f.py-d.h,f.px+d.w/2,f.py)) return; p.hit.add('f'+i); lvDamageFoe(f,10*(1+0.10*hero.fue),'sword',hero.fue); player.esencia=Math.min(100,player.esencia+8); lvPogo(); });
  salaEspada(box,p.hit);
  LV.logs.forEach(o=>{ if(p.hit.has(o)||!lvOver(box,o.x-0.45,o.y-0.9,o.x+0.45,o.y)) return; p.hit.add(o); o.hp-=10*(1+0.10*hero.fue); sfx('hit'); lvNum(o.x,o.y-1.2,''+Math.round(10*(1+0.10*hero.fue)),'sword'); if(o.hp<=0) o.dead=true; lvPogo(); });
  LV.m.levers.forEach((l,i)=>{ if(!p.hit.has('l'+i)&&lvOver(box,l.x,l.y-1,l.x+1,l.y)){ p.hit.add('l'+i); lvPull(l); } });
  LV.m.totems.forEach((t,i)=>{ if(!p.hit.has('t'+i)&&lvOver(box,t.x,t.y-1.6,t.x+1,t.y)){ p.hit.add('t'+i); lvTotem(t); } });
  if(p.atkDir==='down'&&!p.on&&!p.hit.has('spk')){ const j=Math.floor(p.y+0.6), i=Math.floor(p.x); if(lvChar(i,j)==='^'||(lvChar(i,j)==='T'&&lvSpikeState(i,LV.t)===2)){ p.hit.add('spk'); lvPogo(); sfx('tink'); } } }

// ---------- ciclo ----------
function lvTick(){
  if(!LV||LV.done) return;
  if(LV.pan){ lvPanStep(); return; }
  LV.t++; const p=LV.p;
  if(LV.enter){ const e=LV.m.exit, E=LV.enter; E.t++; const m=ease(E.t/34), tx=E.x0+(e.x+0.5-E.x0)*m; E.d=Math.abs(e.x+0.5-E.x0); if(E.d>0.15&&E.t<34) p.face=e.x+0.5>E.x0?1:-1; p.x=tx; p.y=E.y0+(e.y-E.y0)*ease(E.t/22); p.vx=0; p.vy=0; if(E.t===40) sfx('tink'); if(E.t===104) sfx('win'); lvParts(); if(E.t>=ENTER_END) lvWin(); return; }
  if(player.inv>0) player.inv--; if(p.hurt>0) p.hurt--;
  if(LV.n==='sala'){ player.esencia=100; }
  if(player.esencia<ESENCIA_SOLA) player.esencia=Math.min(ESENCIA_SOLA,player.esencia+0.16);   // vuelve sola hasta dos tiros
  const dir=((keys.arrowright||keys.d)?1:0)-((keys.arrowleft||keys.a)?1:0), up=!!(keys.arrowup||keys.w||jumpKey==='touch'), down=!!(keys.arrowdown||keys.s);
  marPaso();
  lvMove(p,dir,up,down);
  // curar
  if(keys.l&&p.on&&player.vida<5&&player.esencia>=HEAL_COST&&!dir){ if(++p.heal>=HEAL_TIME){ p.heal=0; const v=player.vida; player.vida=Math.min(5,v+(hero.mag>=3?2:1)); player.esencia-=HEAL_COST; lvNum(p.x,p.y-1.8,'+'+(player.vida-v)+(player.vida-v>1?' corazones':' corazón'),'heal',1.15); } } else p.heal=0;
  lvSwordStep();
  lvStormStep(); lvOrbStep();
  if(p.cast>0){ p.cast++; if(p.cast===5){ const [dx,dy]=p.castDir; LV.shots.push({x:p.x+dx*0.6,y:p.y-0.8+dy*0.8,vx:dx*0.26,vy:dy*0.26,t:0}); sfx('wave'); } if(p.cast>15){ p.cast=0; const c=p.cola; if(c){ p.cola=null; aimShot=c.aim; lvPress('wave',c.touch); } } }
  for(const s of LV.shots){ s.t++; s.x+=s.vx; s.y+=s.vy; const box=[s.x-0.4,s.y-0.6,s.x+0.4,s.y+0.6];
    for(const f of LV.m.foes){ const d=FOE[f.type]; if(!f.dead&&!s.dead&&lvOver(box,f.px-d.w/2,f.py-d.h,f.px+d.w/2,f.py)){ s.dead=true; lvDamageFoe(f,7*values(hero).leaf,'leaf',hero.mag); } }
    salaHoja(s,box);
    for(const l of LV.m.levers) if(!s.dead&&lvOver(box,l.x,l.y-1,l.x+1,l.y)){ s.dead=true; lvPull(l); }
    const c=lvChar(Math.floor(s.x),Math.floor(s.y)); if(s.t>55||(c!=='G'&&lvSolid(Math.floor(s.x),Math.floor(s.y)))) s.dead=true; }
  LV.shots=LV.shots.filter(s=>!s.dead);
  for(const l of LV.m.levers) if(l.cd>0) l.cd--;
  for(const t of LV.m.totems) if(t.cd>0) t.cd--;
  for(const id in LV.timers){ if(--LV.timers[id]<=0){ delete LV.timers[id]; LV.flags[id]=false; } }
  // tablas que caen
  for(const k in LV.crumb){ const c=LV.crumb[k]; c.t++; if(c.t>200) delete LV.crumb[k]; }
  // que un bloque que aparece no atrape al pudú
  if(lvBoxSolid(p.x,p.y)){ let k=0; while(k++<60&&lvBoxSolid(p.x,p.y)) p.y-=0.1; }
  // peligros
  const cx=Math.floor(p.x), cy=Math.floor(p.y-0.15);
  if(lvChar(cx,cy)==='~'||p.y>LV.m.h+0.5) lvHurt(true);
  else if(lvChar(cx,cy)==='^'||(lvChar(cx,cy)==='T'&&lvSpikeState(cx,LV.t)===2)) lvHurt(true);
  if(LV.bounce&&--LV.bounce.t<=0) LV.bounce=null;
  // suelo seguro para reaparecer
  if(p.on&&p.ride===undefined&&p.hurt<=0){ const j=Math.floor(p.y+0.01); const ok=[-1,0,1].every(d=>{ const i=Math.floor(p.x)+d, c=lvChar(i,j); return (c==='#'||c==='=')&&lvChar(i,j-1)!=='^'&&lvChar(i,j-1)!=='T'; }); if(ok) p.safe={x:p.x,y:p.y}; }
  // bichos
  for(const f of LV.m.foes){ if(f.dead) continue; lvFoeStep(f); const d=FOE[f.type];
    if(player.inv<=0&&p.dash<=0&&!(f.type==='brujo'&&lvBrSinDano(f))&&!LV_CANSADO[f.st]&&lvOver([p.x-lvHW,p.y-lvPH,p.x+lvHW,p.y],f.px-d.w/2*0.8,f.py-d.h*0.8,f.px+d.w/2*0.8,f.py)) lvHurt(false,f.px); }
  // troncos
  for(const s of LV.m.spawners){ if(LV.t>=s.first&&(LV.t-s.first)%s.every===0) LV.logs.push({x:s.x,y:s.y,vx:s.dir*0.065,vy:0,hp:20,a:0,dir:s.dir}); }
  for(const o of LV.logs){ o.age=(o.age||0)+1; if(o.age>1250) o.dead=true;   // se deshacen, para que no se amontonen
    o.a+=o.vx*2.4; o.vy=Math.min(0.3,o.vy+0.016); let ny=o.y+o.vy, on=false;
    const j=Math.floor(ny); if(lvSolid(Math.floor(o.x),j)||lvOneWay(Math.floor(o.x),j)){ if(o.y<=j+0.05){ ny=j; if(o.air){ o.dir=o.x>LV.m.w/2?-1:1; } o.vy=0; on=true; } }
    o.air=!on; o.y=ny; if(on) o.vx=o.dir*0.065*(1+0.0); else o.vx*=0.9;
    const nx=o.x+o.vx; if(lvSolid(Math.floor(nx+Math.sign(o.vx)*0.42),Math.floor(o.y-0.4))){ o.dir=-o.dir; o.vx=-o.vx; } else o.x=nx;
    if(o.y>LV.m.h-4.9&&(o.x<2||o.x>LV.m.w-2)) o.dead=true; if(o.y>LV.m.h) o.dead=true;
    if(player.inv<=0&&p.dash<=0&&Math.abs(p.x-o.x)<0.62&&p.y>o.y-0.75&&p.y-lvPH<o.y) lvHurt(false,o.x); }
  LV.logs=LV.logs.filter(o=>!o.dead);
  // emboscadas: la puerta se abre cuando no queda ningún guardián
  for(const id of LV.m.arenas) if(!LV.flags[id]&&!LV.m.foes.some(f=>f.g===id&&!f.dead)){ LV.flags[id]=true; lvSay('¡El paso se abre!',110); lvStartPan(id); }
  // flores de copihue (escondidas)
  for(const s of LV.m.flores) if(!s.got&&Math.abs(s.x+0.5-p.x)<0.8&&Math.abs(s.y+0.5-(p.y-0.7))<1.1){ s.got=true; LV.flor++; puff(s.x+0.5,s.y+0.5,18,'#ff6f8a',{vx:0.12,up:-0.08,dn:0.04,g:0}); sfx('win'); lvNum(s.x+0.5,s.y,'¡Copihue '+LV.flor+'/'+LV.m.flores.length+'!','pact',0.9); }
  // semillas, fogatas, salida
  for(const s of LV.m.seeds) if(!s.got&&Math.abs(s.x+0.5-p.x)<0.7&&Math.abs(s.y+0.5-(p.y-0.7))<1){ s.got=true; LV.got++; puff(s.x+0.5,s.y+0.5,10,'#ffe58a',{vx:0.09,up:-0.06,dn:0.04,g:0}); player.esencia=Math.min(100,player.esencia+6); sfx('tink'); lvNum(s.x+0.5,s.y,'+1','pact',0.8); }
  for(const c of LV.m.checks) if(!c.on&&Math.abs(c.x+0.5-p.x)<1&&Math.abs(c.y-p.y)<1.2){ c.on=true; LV.check={x:c.x+0.5,y:c.y}; sfx('win'); lvNum(c.x+0.5,c.y-2,'Fogata encendida','heal',0.9); }
  const e=LV.m.exit; if(Math.abs(e.x+0.5-p.x)<0.9&&(Math.abs(e.y-p.y)<1.4||LV.nada&&p.y<e.y)){ LV.enter={t:0,x0:p.x,y0:p.y,d:1}; LV.squash=0; player.inv=0; sfx('win'); }
  lvEvents();
  for(const f of LV.fx) f.t++; LV.fx=LV.fx.filter(f=>f.t<f.life);
  if(LV.msgT>0) LV.msgT--;
  lvCam(false);
}
function lvWin(){ LV.done=true; sfx('win'); state='end';
  const seeds=LV.m.seeds.length, xp=40+LV.got*4+LV.m.foes.reduce((s,f)=>s+(f.dead&&!f.summon?FOE[f.type].xp:0),0)+(LV.hitsTaken===0?30:0);
  const sec0=Math.round(LV.t/60), won=(LV.flor>=LV.m.flores.length?1:0)|(LV.hitsTaken<=2?2:0)|(sec0<=LV.m.par?4:0); hero['m'+LV.n]=(hero['m'+LV.n]|0)|won;
  const stars=[['las 3 flores de copihue ('+LV.flor+'/'+LV.m.flores.length+')',1],['máximo 2 golpes ('+LV.hitsTaken+')',2],['menos de '+Math.floor(LV.m.par/60)+':'+String(LV.m.par%60).padStart(2,'0'),4]].map(([t,bit])=>'<span style="color:'+(won&bit?'#ffe58a':'#8b968c')+'">'+(won&bit?'★':'☆')+' '+t+'</span>').join('<br>');
  const ups=addXP(xp); if((hero.stage||0)===LV.n) hero.stage=LV.n+1; saveHero(); labelMenu();
  const sec=Math.round(LV.t/60);
  document.getElementById('endTitle').textContent='Etapa superada'; document.getElementById('endTitle').style.color='#9fe6a8';
  document.getElementById('endText').innerHTML=LV.def.name+'<br>Semillas '+LV.got+' de '+seeds+' · Bichos '+LV.kills+' de '+LV.m.foes.filter(f=>!f.summon).length+' · Tiempo '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+(LV.hitsTaken===0?'<br><b style="color:#ffe58a">¡Sin un rasguño! +30</b>':'')+
    '<br>'+stars+'<br>+'+xp+' de experiencia'+(ups?' · <b style="color:#ffe58a">¡Subiste a nivel '+hero.lvl+'!</b>':' · Nivel '+hero.lvl);
  nextStage=LV.n+1;
  document.getElementById('againBtn').textContent=nextStage<STAGES.length?'Siguiente etapa':'Enfrentar al Trauco';
  show('endScreen'); }

// ---------- cámara ----------
function lvCam(snap){ const T=lvT(), vw=view.dw/T, vh=view.dh/T, p=LV.p;
  let x=p.x+p.face*1.5-vw/2, y=p.y-vh*0.62;
  if(LV.pin&&LV.pin.st!=='espera') x=p.x*0.62+LV.pin.x*0.38-vw/2;
  x=Math.max(0,Math.min(LV.m.w-vw,x)); if(LV.m.w<vw) x=(LV.m.w-vw)/2;
  y=Math.max(0,Math.min(LV.m.h-vh,y));
  if(snap){ LV.cam.x=x; LV.cam.y=y; } else { LV.cam.x+=(x-LV.cam.x)*0.09; LV.cam.y+=(y-LV.cam.y)*0.09; } }

// ====================================================================
//  DIBUJO
// ====================================================================
function lvImg(s,i,x,y,w,h){ const im=lvim(s,i); if(!im) return false; ctx.drawImage(im,x,y,w,h); return true; }
function lvBox(x,y,w,h,fill,line){ ctx.fillStyle=fill; ctx.fillRect(x,y,w,h); if(line){ ctx.strokeStyle=line; ctx.lineWidth=2; ctx.strokeRect(x+1,y+1,w-2,h-2); } }
function lvMedal(x,y,r,lit){ const g=ctx.createRadialGradient(x-r*0.3,y-r*0.3,1,x,y,r); g.addColorStop(0,'#8a6838'); g.addColorStop(1,'#3b2712'); ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,r,0,7); ctx.fill();
  ctx.strokeStyle='#1c1006'; ctx.lineWidth=2.5; ctx.stroke(); ctx.strokeStyle=lit?'#aef7a0':'#b39a66'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.arc(x,y,r*0.76,0,7); ctx.stroke(); }
function lvSym(sym,x,y,r,col){ ctx.save(); ctx.fillStyle=col; ctx.strokeStyle=col; ctx.lineWidth=Math.max(2,r*0.22); ctx.lineCap='round';
  if(sym==='luna'){ ctx.beginPath(); ctx.arc(x,y,r,0.55,5.4); ctx.quadraticCurveTo(x-r*0.1,y,x+r*0.85,y+r*0.52); ctx.fill(); }
  else if(sym==='hoja'){ ctx.beginPath(); ctx.moveTo(x-r,y+r); ctx.quadraticCurveTo(x-r,y-r,x+r,y-r); ctx.quadraticCurveTo(x+r,y+r,x-r,y+r); ctx.fill(); }
  else { for(const d of [-0.45,0.45]){ ctx.beginPath(); ctx.moveTo(x-r,y+d*r); ctx.bezierCurveTo(x-r*0.4,y+d*r-r*0.55,x+r*0.3,y+d*r+r*0.55,x+r,y+d*r); ctx.stroke(); } }
  ctx.restore(); }
function lvTile(c,i,j,x,y,T){
  if(c==='#'||c==='='){}   // el terreno lo dibuja lvDrawTerrain
  else if(c==='z') lvDrawMagic(i,j,x,y,T);
  else if(c==='L'||c==='S') dibLuz(c,i,j,x,y,T);
  else if(c==='c'||c==='B'){}   // los puentes se dibujan aparte
  else if(c==='^') lvSpikes(i,j,x,y,T);
  else if(c==='T') lvDrawPop(i,j,x,y,T);
  else if(c==='~'){}   // el agua se dibuja corrida, después del terreno
  else if(c==='H') lvDrawVine(j,x,y,T);
  else if(c==='D') lvDrawDoor(i,j,x,y,T);
  else if(c==='G') lvDrawGrate(i,j,x,y,T);
  else if(c==='r'||c==='u') lvDrawBlock(c,i,j,x,y,T);
  else if(c==='m'){ const bt=LV.bounce&&LV.bounce.x===i?LV.bounce.t:0, sq=bt>7, im=lvim('mushroom',sq?1:0), ref=lvim('mushroom',0), st=bt&&!sq?1+Math.sin(bt*1.3)*0.22*bt/7:1+Math.sin(time*0.05+i)*0.025;
    if(im&&ref){ const k=T*1.6/ref.naturalWidth, w=im.naturalWidth*k/st, h=im.naturalHeight*k*st; ctx.drawImage(im,x+T/2-w/2,y+T*1.04-h,w,h); }
    else { ctx.fillStyle='#c8432f'; ctx.beginPath(); ctx.ellipse(x+T/2,y+T*(sq?0.65:0.4),T*0.7,T*(sq?0.2:0.42),0,Math.PI,0); ctx.fill(); } }
}
// imagen apoyada en el suelo, sin deformar
function lvStand(name,i,cx,footY,refW){ const im=lvim(name,i), ref=lvim(name,0); if(!im||!ref) return false; const k=refW/ref.naturalWidth; ctx.drawImage(im,cx-im.naturalWidth*k/2,footY-im.naturalHeight*k,im.naturalWidth*k,im.naturalHeight*k); return true; }
function lvPlayerImg(){ const p=LV.p;
  if(p.dash>0) return frameOf(PI.run,Math.floor(p.anim/3)%6);
  if(p.hurt>0) return frameOf(PI.hurt,1);
  if(p.atk>0) return frameOf(p.atkDir==='up'?PI.atkup:(p.atkDir==='down'?PI.atkdn:PI.atk),Math.floor(p.atk*6/ATK_T));
  if(p.cast>0) return frameOf(PI.cast,p.cast<2?0:(p.cast<5?1:(p.cast<12?2:3)));
  if(p.climb){ const c=lvim('climb',((Math.floor(p.y*4.5)%6)+6)%6); return c||frameOf(PI.jump,1+(Math.floor(p.y*3)&1)); }
  if(!p.on) return frameOf(PI.jump,p.vy<-0.15?0:(p.vy<0?1:(p.vy<0.15?2:3)));
  if(Math.abs(p.vx)>0.03) return frameOf(PI.run,Math.floor(p.anim/5)%6);
  return frameOf(PI.idle,Math.floor(p.anim/22)%4); }
function lvDraw(){
  if(!LV) return; const T=lvT(), m=LV.m, p=LV.p, cx=LV.cam.x, cy=LV.cam.y;
  const sh=shake>0?(Math.random()-.5)*6:0;
  const X=x=>view.ox+(x-cx)*T+sh, Y=y=>view.oy+(y-cy)*T;
  ctx.fillStyle='#0a1310'; ctx.fillRect(0,0,W,H);
  ctx.save(); ctx.beginPath(); ctx.rect(view.ox,view.oy,view.dw,view.dh); ctx.clip();
  lvBackdrop(T); orillaLejana(T);
  pinFondo(X,Y,T);
  if(LV.def.storm){ const g=ctx.createLinearGradient(0,view.oy,0,view.oy+view.dh); g.addColorStop(0,'rgba(6,10,30,0.72)'); g.addColorStop(0.55,'rgba(16,26,52,0.55)'); g.addColorStop(1,'rgba(10,24,34,0.35)'); ctx.fillStyle=g; ctx.fillRect(view.ox,view.oy,view.dw,view.dh); }
  // casillas visibles
  const i0=Math.max(0,Math.floor(cx)-4), i1=Math.min(m.w-1,Math.ceil(cx+view.dw/T)+1), j0=Math.max(0,Math.floor(cy)-1), j1=Math.min(m.h-1,Math.ceil(cy+view.dh/T)+1);
  paredesLejos(X,Y,T,j0,j1); lvDrawTerrain(X,Y,T,i0,i1,j0,j1);
  for(let j=j0;j<=j1;j++) for(let i=i0;i<=i1;i++){ const c=m.g[j][i]; if(c!=='.') lvTile(c,i,j,X(i),Y(j),T); }
  if(LV.def.costa){ costaAdorno(X,Y,T,i0,i1); costaFilo(X,Y,T,i0,i1); }
  lvDrawBridges(X,Y,T,i0,i1,j0,j1);
  lvDrawWaterBand(X,Y,T,i0,i1);
  lvDrawSogas(X,Y,T);
  // letreros
  for(const s of m.signs) lvDrawSign(s,X(s.x+0.5),Y(s.y),T);
  // fogatas
  if(LV.def.costa) for(const c of m.checks) dibManga(c,X,Y,T);
  for(const c of m.checks) lvDrawCheck(c,X(c.x+0.5),Y(c.y),T);
  // palancas y tótems
  for(const l of m.levers){ const x=X(l.x), y=Y(l.y); lvDrawLever(l,x,y,T);
    if(l.time&&LV.timers[l.id]){ lvBox(x,y-T*1.45,T,6,'#222'); lvBox(x,y-T*1.45,T*LV.timers[l.id]/l.time,6,'#ffe36a'); } }
  for(const t of m.totems){ const x=X(t.x+0.5), y=Y(t.y), lit=t.lit||LV.flags.seq; if(lit){ glowDot(x,y-T,T*(1.3+0.15*Math.sin(time*0.09)),'130,255,120'); if(time%9===0) puff(t.x+0.5,t.y-1,1,'#c8ffb0',{vx:0.02,up:-0.035,g:0}); }
    if(t.cd>0){ ctx.strokeStyle='rgba(220,255,200,'+(t.cd/30)+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(x,y-T,T*(0.4+(30-t.cd)*0.05),0,7); ctx.stroke(); }
    if(!lvStand('totem',lit?1:0,x,y+T*0.05,T*1.25)) lvBox(x-T*0.45,y-T*1.7,T*0.9,T*1.7,'#76807a','#333d36');
    lvMedal(x,y-T*2.41,T*0.4,lit); lvSym(t.sym,x,y-T*2.41+Math.sin(time*0.05+t.x)*0,T*0.22,lit?'#baffaa':'#f0ead2'); }
  // balsas
  for(const mv of m.movers){ const q=lvMoverPos(mv,LV.t); if(mv.flota){ dibBote(q,mv,X,Y,T); continue; } if(mv.skin){ dibCaleuche(q,mv,X,Y,T); continue; } if(!lvImg('log',0,X(q.x)-T*0.15,Y(q.y)-T*0.42+Math.sin(time*0.08+mv.x0)*T*0.04,mv.w*T+T*0.3,T*1.05)) lvBox(X(q.x),Y(q.y),mv.w*T,T*0.4,'#8b6236','#4a3017'); }
  // semillas
  for(const s of m.seeds){ if(s.got) continue; const x=X(s.x+0.5), y=Y(s.y+0.5)+Math.sin(time*0.08+s.x)*T*0.08; glowDot(x,y,T*0.55,'255,220,110'); ctx.fillStyle='#ffd964'; ctx.strokeStyle='#8a6414'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(x,y,T*0.16*(0.25+0.75*Math.abs(Math.cos(time*0.07+s.x))),T*0.21,0.5,0,7); ctx.fill(); ctx.stroke(); }
  for(const s of m.flores) if(!s.got) lvDrawFlor(X(s.x+0.5),Y(s.y+0.5),T,s.x);
  lvDrawPortal(X,Y,T);
  // troncos
  for(const o of LV.logs){ const x=X(o.x), y=Y(o.y)-T*0.45; ctx.save(); if(o.age>1190&&(o.age>>2)%2) ctx.globalAlpha=0.4; ctx.translate(x,y); ctx.rotate(o.a);
    if(!lvImg('logroll',0,-T*0.5,-T*0.5,T,T)){ ctx.fillStyle='#8a5f32'; ctx.beginPath(); ctx.arc(0,0,T*0.45,0,7); ctx.fill(); }
    ctx.restore(); }
  for(const f of m.foes) if(!f.dead) lvDrawFoe(f,X,Y,T);
  salaDibuja(X,Y,T);
  // ondas
  for(const s of LV.shots){ const im=frameOf(FI.leaf,(s.t>>2)%2?1:2); if(!im||!im.naturalWidth) continue; const k=T*1.6/im.naturalHeight; ctx.save(); ctx.translate(X(s.x),Y(s.y)); ctx.rotate(Math.atan2(s.vy,s.vx)); ctx.drawImage(im,-im.naturalWidth*k/2,-im.naturalHeight*k/2,im.naturalWidth*k,im.naturalHeight*k); ctx.restore(); }
  // estela del dash
  for(const g of LV.ghosts){ ctx.save(); ctx.globalAlpha=0.4*(1-g.t/14); drawAnim(g.im,X(g.x),Y(g.y)+2,T*1.7,g.face); ctx.restore(); }
  // pudú (se aplasta al caer; la entrada al portal la dibuja lvDrawEnter)
  if(LV.def.costa&&!LV.enter) costaHalo(X,Y,T);
  if(LV.enter) lvDrawEnter(X,Y,T); else
  if(p.soga===null){ ctx.save(); if(player.inv>0&&(player.inv>>3)%2) ctx.globalAlpha=0.7; const px=X(p.x), py=Y(p.y)+2+(LV.dip||0)*T, k=LV.squash/10;
    ctx.translate(px,py);
    if(k>0) ctx.scale(1+0.2*k,1-0.17*k); else if(!p.on&&!p.climb) ctx.scale(1-Math.min(0.07,Math.abs(p.vy)*0.2),1+Math.min(0.1,Math.abs(p.vy)*0.26));
    drawAnim(lvPlayerImg(),0,0,T*1.7,p.face); ctx.restore(); }
  if(p.soga!==null&&!LV.enter) lvDrawSogaPudu(X,Y,T);
  if(LV.def.costa){ costaMar(X,Y,T); costaNoche(X,Y,T); dibViento(X,Y,T); pinFrente(X,Y,T); }
  lvDrawParts(X,Y,T);
  ambient(LV.def.back,(p.vx||0)*0.004);
  lvDrawStorm(X,Y,T);
  lvDrawTemp(X,Y,T);
  lvDrawOrbs(X,Y,T);

  // números
  for(const f of LV.fx){ const pop=f.t<8?0.6+f.t*0.09:(f.t<14?1.32-(f.t-8)*0.053:1), size=Math.max(14,T*0.48)*f.big*pop, x=X(f.x), y=Y(f.y)-T*1.1*(1-Math.pow(1-f.t/f.life,2)), c=NUM[f.type];
    ctx.save(); ctx.font='900 '+Math.round(size)+'px Trebuchet MS, sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineJoin='round'; ctx.lineWidth=Math.max(3,size*0.2); ctx.strokeStyle=c[1]; ctx.fillStyle=c[0]; ctx.strokeText(f.text,x,y); ctx.fillText(f.text,x,y); ctx.restore(); }
  ctx.restore();
  guiaPaso(); if(LV.def.costa) costaHUD(T,X,Y);
  lvHUD(T,X,Y);
}
function lvWrap(text,max){ const words=text.split(' '), lines=['']; for(const w of words){ const t=(lines[lines.length-1]+' '+w).trim(); if(ctx.measureText(t).width>max&&lines[lines.length-1]) lines.push(w); else lines[lines.length-1]=t; } return lines; }
function lvPanel(text,y,col){ ctx.font='bold '+Math.round(Math.max(13,view.dh*0.026))+'px Trebuchet MS'; ctx.textAlign='center'; const lines=lvWrap(text,Math.min(W*0.8,620)), lh=Math.max(18,view.dh*0.035);
  const w=Math.max(...lines.map(l=>ctx.measureText(l).width))+28; { const h=lines.length*lh+12; ctx.save(); ctx.fillStyle='rgba(8,18,14,0.82)'; ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(W/2-w/2,y,w,h,12); else ctx.rect(W/2-w/2,y,w,h); ctx.fill(); ctx.strokeStyle='rgba(217,164,65,0.75)'; ctx.lineWidth=1.4; ctx.stroke(); ctx.restore(); } ctx.fillStyle=col||'#f3efe0'; lines.forEach((l,k)=>ctx.fillText(l,W/2,y+6+lh*(k+0.75))); ctx.textAlign='left'; }
function lvHUD(){
  hudEcco();
  if(!enSala()){ const w=pastilla(70,58,'semilla',LV.got+'/'+LV.m.seeds.length); pastilla(76+w,58,'flor',LV.flor+'/'+LV.m.flores.length); }
  // el nombre de la etapa se presenta al entrar y se retira
  if(LV.t<260){ const a=Math.min(1,LV.t/20,(260-LV.t)/40); ctx.save(); ctx.globalAlpha=Math.max(0,a); ctx.textAlign='center'; ctx.font='italic bold 17px Georgia, serif'; ctx.lineWidth=4; ctx.strokeStyle='#08140e'; ctx.fillStyle='#ffe9b0'; ctx.strokeText(LV.def.sub,W/2,view.oy+82); ctx.fillText(LV.def.sub,W/2,view.oy+82); ctx.restore(); }
  const s=LV.m.signs.find(s=>Math.abs(s.x+0.5-LV.p.x)<2&&Math.abs(s.y-LV.p.y)<1.5);
  if(s) lvPanel(s.text,view.oy+94,'#ffe9b0'); else if(LV.msgT>0&&!(LV.msg===LV.def.name)) lvPanel(LV.msg,view.oy+94);
}

;

// ====================================================================
//  SOGAS, TEMPORAL DE CHILOÉ, BRUJERÍA Y CRIATURAS NUEVAS
// ====================================================================
Object.assign(FOE,{brujo:{hp:620,w:1.4,h:2.3,xp:60}, coo:{hp:18,w:0.9,h:0.8,xp:9}, basilisco:{hp:30,w:1.1,h:0.9,xp:11}, luz:{hp:8,w:0.6,h:0.6,xp:4}});

// ---------- sogas ----------
const lvSogaAng=(s,t)=>s.amp*Math.sin(Math.PI*2*(t+s.phase)/s.period);
function lvSogaGrab(p){ const m=LV.m; if(p.scd>0) p.scd--;
  if(p.on||p.climb||p.dash>0||p.hurt>0||p.soga!==null||p.drop>0) return;
  for(let i=0;i<m.sogas.length;i++){ const s=m.sogas[i]; if(p.scd>0&&p.slast===i) continue; const a=lvSogaAng(s,LV.t), ux=Math.sin(a), uy=Math.cos(a), hx=p.x-s.x, hy=p.y-1.1-s.y, d=hx*ux+hy*uy;
    if(d<s.len*0.5||d>s.len+0.6||Math.abs(hx*uy-hy*ux)>0.6) continue; sfx('rope'); p.soga=i; p.sr=Math.min(d,s.len); p.trepo=false; p.sm=0; p.fly=0; p.vx=0; p.vy=0; p.jumps=0; p.cut=false; p.airDash=true; p.jbuf=0; sfx('tink'); return; } }
// punto de agarre (x de las manos) de cada cuadro; la altura es igual en todos
const SOGA_MX=[149,148,148,145,144,148,148,143], SOGA_MY=76;
function lvDrawSogaPudu(X,Y,T){ const p=LV.p, s=LV.m.sogas[p.soga], a=lvSogaAng(s,LV.t), b=a*(0.85+0.15*p.sr/s.len), w=a-lvSogaAng(s,LV.t-1);
  let f; if(p.sm<0) f=4+lvMod(Math.floor((p.sfase||0)),4); else if(p.sm>0) f=4+lvMod(-Math.floor(p.anim/4),4); else { const v=w*p.face*60; f=v>0.45?2:(v>0.2?1:(v<-0.3?3:0)); }
  const im=lvim('soga',f)||lvim('soga',0); if(!im||!im.naturalWidth) return;
  const k=T*1.7/BASE; ctx.save(); if(player.inv>0&&(player.inv>>2)%2) ctx.globalAlpha=0.55; ctx.translate(X(s.x+Math.sin(b)*p.sr),Y(s.y+Math.cos(b)*p.sr)); ctx.rotate(-b*0.85); ctx.scale(p.face,1);
  ctx.drawImage(im,-SOGA_MX[f]*k,-SOGA_MY*k,im.naturalWidth*k,im.naturalHeight*k); ctx.restore(); }
function lvSogaHang(p,dir,up,down){ const s=LV.m.sogas[p.soga], a=lvSogaAng(s,LV.t), w=a-lvSogaAng(s,LV.t-1);
  p.x=s.x+Math.sin(a)*p.sr; p.y=s.y+Math.cos(a)*p.sr+1.1; p.vx=0; p.vy=0; p.on=false; p.coyote=0; if(dir) p.face=Math.sign(dir); p.atk=p.atk||0;
  // arriba trepa, abajo desliza. Para saltar: botón de salto, o subir la rueda inclinada hacia un lado
  const toque=jumpKey==='touch'||jumpKey==='w'||jumpKey==='arrowup';
  if(p.jbuf>0&&toque&&!dir) p.jbuf=0;
  p.sm=0; if(!p.jbuf&&up&&!down){ const r=p.sr; p.sr=Math.max(Math.min(1.1,s.len),p.sr-0.075); p.sm=p.sr<r?-1:0; p.trepo=true; }
  else if(down&&!up){ const r=p.sr; p.sr=Math.min(s.len,p.sr+0.11); p.sm=p.sr>r?1:0; p.trepo=true; }
  else if(!p.trepo) p.sr=Math.min(s.len,p.sr+0.03);
  if(p.sm){ p.sfase=(p.sfase||0)-p.sm*0.13; if(p.anim%10===0) sfx('climb'); }
  if(p.jbuf>0){ const d=dir?Math.sign(dir):(Math.abs(w)>0.004?Math.sign(w):p.face), tv=Math.abs(w*p.sr);
    p.face=d; p.vx=d*Math.min(0.26,Math.max(0.163,tv*1.3)); p.vy=-lvJV*values(hero).jump*0.95; p.slast=p.soga; p.scd=34; p.soga=null; p.jumps=1; p.fly=1; p.jbuf=0; p.jage=0; p.cut=false; p.airDash=true; sfx('jump'); } }

// ---------- plataformas conjuradas: aparecen y se desvanecen ----------
function lvMagicState(x,t){ const c=(t+Math.floor(x/4)*80)%240; return c<150?0:(c<190?1:2); }   // 0 firme, 1 parpadea, 2 no está

// ---------- temporal ----------
const GUST=520;
function lvStormStep(){ const st=LV.def.storm, p=LV.p;
  if(LV.temp&&!LV.m.foes.some(f=>f.type==='brujo'&&!f.dead&&(f.st==='storm'||f.st==='barrido'))) LV.temp=null;   // si lo interrumpen, se corta
  if(!st) return;
  LV.wind=0; if(st.wind){ const c=LV.t%GUST, dir=Math.floor(LV.t/GUST)%2?1:-1;
    if(c===GUST-200) lvSay('¡Viene una racha de viento! '+(dir>0?'→→':'←←'),60);
    if(c>GUST-130){ const k=Math.min(1,(c-(GUST-130))/30,(GUST-c)/30); LV.wind=dir*k;
      if(p.soga===null&&!p.climb&&p.dash<=0){ const nx=p.x+LV.wind*(p.on?0.016:0.028); if(!lvBoxSolid(nx,p.y)) p.x=nx; } } }
  if(st.bolt){ if(LV.t%330===200){ const n=Math.floor(LV.t/330), x=p.x+((n*37)%7-3)*0.8+p.face*1.2;
      for(let j=Math.max(0,Math.floor(p.y)-3);j<LV.m.h;j++){ const i=Math.floor(x); if(lvChar(i,j)==='#'||lvChar(i,j)==='='){ LV.bolt={x,y:j,t:0}; break; } } }
    const b=LV.bolt; if(b){ b.t++; if(b.t===80){ shake=14; sfx('crit'); if(Math.abs(p.x-b.x)<0.8&&Math.abs(p.y-b.y)<1.6) lvHurt(false);
          for(const f of LV.m.foes) if(!f.dead&&Math.abs(f.px-b.x)<1.3&&f.py>b.y-4&&f.py<b.y+0.5){ if(f.type==='brujo'&&!lvBrLejos(f)){ f.st='stun'; f.k=0; } lvDamageFoe(f,15,'pact',0); }
          puff(b.x,b.y,22,'#dff4ff',{vx:0.16,up:-0.14,g:0.008}); } if(b.t>100) LV.bolt=null; } } }

// la tempestad del brujo: cortinas de rayos en toda la pantalla. Cada tanda cae donde antes estaba el hueco
const TEMP_SEP=2.4, TEMP_R=0.68, TEMP_INI=45;
function lvTempStart(fase){ LV.temp={k:0,n:-1,w:0,x0:LV.p.x,aviso:[0,62,56,48][fase],tandas:[0,2,3,4][fase]}; lvSay('«¡Que venga el temporal!» ¡Sal de las chispas!',110); sfx('thunderFar'); }
const BAR_SEP=1.6, BAR_R=0.85, BAR_AVISO=50, BAR_SALVO=3.4;
function lvBarridoStart(f,fase){ const p=LV.p, izq=f.a+0.5, der=f.b+0.5, d=p.x<(izq+der)/2?1:-1;   // parte del lado donde estás y te corre al otro
  const desde=d>0?izq:der, hasta=d>0?der-BAR_SALVO:izq+BAR_SALVO, xs=[]; for(let x=desde;(hasta-x)*d>=0;x+=BAR_SEP*d) xs.push(x);
  LV.temp={barrido:true,k:0,d,xs,cada:[0,19,17,15.5][fase],ult:-99,refugio:(d>0?der:izq)-d*BAR_SALVO*0.5};
  lvSay('«¡Corre, Ecco, corre!» ¡Arranca hacia '+(d>0?'la derecha →':'la izquierda ←')+'!',130); sfx('thunderFar'); }
const lvBarridoCae=(t,i)=>TEMP_INI+Math.round(i*t.cada)+BAR_AVISO;
function lvBarridoStep(p){ const t=LV.temp; t.k++;
  t.xs.forEach((x,i)=>{ const c=lvBarridoCae(t,i); if(t.k===c){ shake=8; t.ult=t.k; sfx('zap'); if(Math.abs(p.x-x)<BAR_R) lvHurt(false,x-t.d); } });
  if(t.k>lvBarridoCae(t,t.xs.length-1)+30){ LV.temp=null; return true; } return false; }
function lvDrawBarrido(X,Y,T,t,y0,h){ const w=view.dw, x0=view.ox; let flash=0;
  // el rincón a salvo
  const rx=X(t.refugio), ry=lvRayoSuelo(t.refugio,Y); if(ry!==null){ const R=T*BAR_SALVO*0.4, pulso=0.6+0.4*Math.sin(time*0.2); glowDot(rx,ry,R,'170,255,120'); ctx.strokeStyle='rgba(200,255,150,'+pulso+')'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.ellipse(rx,ry,R,R*0.2,0,0,7); ctx.stroke(); }
  t.xs.forEach((wx,i)=>{ const c=lvBarridoCae(t,i), d=t.k-c, x=X(wx); if(d>=0&&d<6) flash=Math.max(flash,1-d/6); if(x<x0-T*2||x>x0+w+T*2) return; const sem=Math.floor(wx*7)+i*13;
    if(d<0&&d>=-BAR_AVISO) lvDrawAviso(x,y0,T,1+d/BAR_AVISO,sem,lvRayoSuelo(wx,Y),t.k);
    else if(d>=0&&d<20) lvDrawRayo(x,wx,y0,h,T,Y,d,sem,i); });
  if(flash>0){ ctx.fillStyle='rgba(225,238,255,'+0.18*flash+')'; ctx.fillRect(x0,y0,w,h); } }
function lvTempStep(p){ const T=LV.temp; if(!T) return true;   // true = terminó
  if(T.barrido) return lvBarridoStep(p);
  if(++T.k<TEMP_INI) return false;
  if(T.n<0||T.w>T.aviso+24){ T.n++; T.w=0; if(T.n>=T.tandas){ LV.temp=null; return true; } const base=T.x0+(T.n%2)*TEMP_SEP/2, c=Math.round((p.x-base)/TEMP_SEP); T.xs=[]; for(let q=-9;q<=9;q++) T.xs.push(base+(c+q)*TEMP_SEP); sfx('tink'); }
  if(++T.w===T.aviso){ shake=16; sfx('thunder'); if(T.xs.some(x=>Math.abs(p.x-x)<TEMP_R)) lvHurt(false); }
  return false; }
function lvRayoSuelo(wx,Y){ for(let j=Math.max(0,Math.floor(LV.p.y)-4);j<LV.m.h;j++){ const c=lvChar(Math.floor(wx),j); if(c==='#'||c==='=') return Y(j); } return null; }
// dónde va a caer: la nube se carga arriba, baja un hilo de luz y el suelo empieza a chisporrotear
function lvDrawAviso(x,y0,T,k,sem,gy,w){ const tic=Math.floor(w/(k>0.7?3:5)), zig=(pts,a,l)=>{ ctx.strokeStyle='rgba(120,160,255,'+a*0.45+')'; ctx.lineWidth=l*3; ctx.beginPath(); pts.forEach(([u,v],i)=>i?ctx.lineTo(u,v):ctx.moveTo(u,v)); ctx.stroke(); ctx.strokeStyle='rgba(235,244,255,'+a+')'; ctx.lineWidth=l; ctx.stroke(); };
  if(gy===null) return; ctx.save(); ctx.lineCap='round';
  // solo el suelo se carga: la marca mide justo lo que golpea y lo de en medio queda limpio
  const R=T*TEMP_R; ctx.fillStyle='rgba(18,24,54,'+(0.35+0.35*k)+')'; ctx.beginPath(); ctx.ellipse(x,gy,R,R*0.24,0,0,7); ctx.fill();
  glowDot(x,gy,R*(0.45+0.55*k),'140,180,255');
  const aro=[]; for(let i=0;i<=18;i++){ const an=i*Math.PI/9, m=1+(lvRnd(i%18,sem+tic+4)-0.5)*0.3; aro.push([x+Math.cos(an)*R*m,gy+Math.sin(an)*R*0.24*m]); } zig(aro,0.45+0.55*k,1.6);
  for(let i=0;i<5;i++){ let u=x+(lvRnd(i,sem+tic)-0.5)*R*1.6, v=gy; const p=[[u,v]]; for(let j=1;j<=3;j++){ u+=(lvRnd(i+j*9,sem+tic)-0.5)*T*0.3; v-=T*(0.07+0.34*k)*(0.4+0.6*lvRnd(i*3+j,tic)); p.push([u,v]); } zig(p,0.4+0.6*k,1.1); }
  // motas de carga que suben
  ctx.fillStyle='rgba(215,232,255,'+(0.5+0.5*k)+')'; for(let i=0;i<6;i++){ const u=(lvRnd(i,sem)+w*0.02*(1+lvRnd(i,sem+2)))%1; ctx.beginPath(); ctx.arc(x+(lvRnd(i,sem+1)-0.5)*R*1.5,gy-u*T*(0.6+1.6*k),Math.max(1,T*0.045*(1-u)),0,7); ctx.fill(); }
  ctx.restore(); }
function lvDrawRayo(x,wx,y0,h,T,Y,d,sem,num){ const f=(d>5&&d<8)?0.35:1-d/20, t={w:d*2}; ctx.lineCap='round'; ctx.lineJoin='miter';
      // cada rayo es distinto: tramos cortos, quiebres bruscos y ramas
      const pts=[[x+(lvRnd(1,sem)-0.5)*T*1.6,y0-6]]; let yy=y0, q=2; const suelo=lvRayoSuelo(wx,Y), fin=suelo===null?y0+h:suelo; while(yy<fin){ yy=Math.min(fin,yy+h*(0.035+lvRnd(q,sem+1)*0.075)); const lejos=Math.max(0,1-(yy-y0)/(h*0.5)); pts.push([x+(yy>=fin?0:1)*(lvRnd(q,sem+(t.w>>3))-0.5)*T*(0.9+lejos*0.9),yy]); q++; }
      const path=l=>{ ctx.beginPath(); ctx.moveTo(l[0][0],l[0][1]); for(const [a,b] of l) ctx.lineTo(a,b); ctx.stroke(); };
      const ramas=[]; for(let r=2;r<pts.length-2;r+=3+(num%2)){ let [a,b]=pts[r]; const lado=lvRnd(r,sem+5)<0.5?-1:1, l=[[a,b]]; for(let u=0;u<3;u++){ a+=lado*T*(0.25+lvRnd(r*4+u,sem)*0.45); b+=T*(0.15+lvRnd(r*5+u,sem)*0.6); l.push([a,b]); } ramas.push(l); }
      ctx.strokeStyle='rgba(120,160,255,'+f*0.16+')'; ctx.lineWidth=T*0.85; path(pts); ctx.strokeStyle='rgba(150,190,255,'+f*0.4+')'; ctx.lineWidth=T*0.34; path(pts);
      ctx.strokeStyle='rgba(215,232,255,'+f*0.85+')'; ctx.lineWidth=Math.max(1.5,T*0.055); ramas.forEach(path);
      ctx.strokeStyle='rgba(255,255,255,'+f+')'; ctx.lineWidth=Math.max(2,T*(0.09+lvRnd(3,sem)*0.09)); path(pts);
      // golpe contra el suelo
      const gy=lvRayoSuelo(wx,Y);
      if(gy!==null){ const rad=T*(0.35+d*0.05), g=ctx.createRadialGradient(x,gy,0,x,gy,rad); g.addColorStop(0,'rgba(255,255,255,'+f+')'); g.addColorStop(1,'rgba(140,180,255,0)'); ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,gy,rad,0,7); ctx.fill(); } }
function lvDrawTemp(X,Y,T){ const t=LV.temp; if(!t) return; const w=view.dw, h=view.dh, x0=view.ox, y0=view.oy, q=Math.min(1,t.k/TEMP_INI);
  ctx.fillStyle='rgba(3,6,20,'+(0.38*q)+')'; ctx.fillRect(x0,y0,w,h);
  ctx.strokeStyle='rgba(200,225,255,0.5)'; ctx.lineWidth=2; ctx.beginPath(); for(let k=0;k<150*q;k++){ const u=(lvRnd(k,31)+time*0.045*(0.8+lvRnd(k,32)*0.4))%1, x=x0+((lvRnd(k,33)*1.5*w+u*0.5*h)%(w*1.3))-w*0.15, y=y0+u*h*1.15-h*0.08; ctx.moveTo(x,y); ctx.lineTo(x+h*0.045,y+h*0.09); } ctx.stroke();
  if(t.k<TEMP_INI){ if((t.k>16&&t.k<20)||(t.k>30&&t.k<33)){ ctx.fillStyle='rgba(210,230,255,0.28)'; ctx.fillRect(x0,y0,w,h); } }
  if(t.barrido){ lvDrawBarrido(X,Y,T,t,y0,h); return; }
  if(t.k<TEMP_INI||!t.xs) return;
  t.xs.forEach((wx,num)=>{ const x=X(wx); if(x<x0-T*2||x>x0+w+T*2) return; const sem=Math.floor(wx*7)+t.n*13;
    if(t.w<t.aviso){ lvDrawAviso(x,y0,T,t.w/t.aviso,sem,lvRayoSuelo(wx,Y),t.w); }
    else if(t.w<t.aviso+20) lvDrawRayo(x,wx,y0,h,T,Y,t.w-t.aviso,sem,num); });
  if(t.w>=t.aviso&&t.w<t.aviso+8){ ctx.fillStyle='rgba(225,238,255,'+(0.4*(1-(t.w-t.aviso)/8))+')'; ctx.fillRect(x0,y0,w,h); } }

// ---------- brujería: bolas de mala luz (la espada se las devuelve al brujo) ----------
function lvOrbStep(){ const p=LV.p, box=p.atk>2&&p.atk<16?lvSwordBox():null, br=LV.m.foes.find(f=>f.type==='brujo'&&!f.dead&&f.st!=='wait');
  for(const o of LV.orbs){ if(o.wait>0){ o.wait--; continue; } o.t++; o.x+=o.vx; o.y+=o.vy;
    if(o.vuelta){ if(!br){ o.dead=true; continue; } const dx=br.px-o.x, dy=br.py-1.5-o.y, d=Math.hypot(dx,dy)||1; o.vx=dx/d*0.27; o.vy=dy/d*0.27;
      if(d<0.8){ o.dead=true; puff(o.x,o.y,14,'#eaff9c',{vx:0.13}); if(!lvBrLejos(br)){ br.refl=(br.refl||0)+1; lvDamageFoe(br,10,'pact',0); if(br.refl>=3&&!lvBrAbierto(br)&&!br.dead){ br.refl=0; lvBrujoGo(br,'stun'); lvSay('¡Cayó mareado!',80); } } } continue; }
    if(box&&!o.onda&&br&&lvOver(box,o.x-0.35,o.y-0.35,o.x+0.35,o.y+0.35)){ o.vuelta=true; o.t=0; hitstop=3; sfx('deflect'); puff(o.x,o.y,8,'#ffffd0',{vx:0.1}); continue; }
    if((box&&lvOver(box,o.x-0.3,o.y-0.3,o.x+0.3,o.y+0.3))||LV.shots.some(s=>Math.abs(s.x-o.x)<0.6&&Math.abs(s.y-o.y)<0.7)){ o.dead=true; puff(o.x,o.y,10,'#d8ff7a',{vx:0.1}); sfx('deflect'); player.esencia=Math.min(100,player.esencia+4); continue; }
    if(o.t>220||lvSolid(Math.floor(o.x),Math.floor(o.y))){ o.dead=true; puff(o.x,o.y,6,'#b6e05a'); continue; }
    if(player.inv<=0&&p.dash<=0&&Math.abs(o.x-p.x)<(o.onda?0.45:0.55)&&o.y>p.y-lvPH-0.2&&o.y<p.y+0.1){ o.dead=true; lvHurt(false,o.x-o.vx*6); } }
  LV.orbs=LV.orbs.filter(o=>!o.dead); }

// ---------- criaturas y brujo ----------
function lvInitMagic(f){ Object.assign(f,{st:f.type==='brujo'?'wait':'idle',k:0,cd:60,n:0});
  if(f.type==='basilisco'){ f.a=(f.a===undefined?f.x-3:f.a)+0.5; f.b=(f.b===undefined?f.x+3:f.b)+0.5; }
  if(f.type==='brujo'){ f.a=f.a===undefined?f.x-12:f.a; f.b=f.b===undefined?f.x+10:f.b; } }
// ====================================================================
//  DIBUJO
// ====================================================================
function lvDrawSogas(X,Y,T){ const m=LV.m;
  for(const s of m.sogas){ const a=lvSogaAng(s,LV.t), x=X(s.x), y=Y(s.y), pts=[]; if(x<view.ox-T*8||x>view.ox+view.dw+T*8) continue;
    for(let k=0;k<=8;k++){ const f=k/8, b=a*(0.85+0.15*f); pts.push([x+Math.sin(b)*s.len*T*f, y+Math.cos(b)*s.len*T*f]); }
    // la soga cuelga de una rama gruesa que baja desde la copa: nada flota
    lvTrunk(x-T*2.1,view.oy-T*1.5,x-T*1.3,y+T*0.02,T*0.5,Math.floor(s.x)); lvTrunk(x+T*2.3,view.oy-T*1.5,x+T*1.35,y-T*0.04,T*0.34,Math.floor(s.x)+9);
    ctx.save(); ctx.lineCap='round'; ctx.strokeStyle='#2a1a0b'; ctx.lineWidth=T*0.52; ctx.beginPath(); ctx.moveTo(x-T*1.6,y-T*0.1); ctx.quadraticCurveTo(x,y+T*0.18,x+T*1.6,y-T*0.14); ctx.stroke();
    ctx.strokeStyle='#4f3820'; ctx.lineWidth=T*0.38; ctx.stroke(); ctx.strokeStyle='#5f8a34'; ctx.lineWidth=T*0.12; ctx.setLineDash([T*0.3,T*0.18]); ctx.beginPath(); ctx.moveTo(x-T*1.55,y-T*0.24); ctx.quadraticCurveTo(x,y+T*0.02,x+T*1.55,y-T*0.3); ctx.stroke(); ctx.restore();
    lvRope(pts,T*0.17); lvLash(x,y-T*0.1,T*0.5,T); const e=pts[8]; lvKnot(e[0],e[1],T*0.17); lvKnot(pts[6][0],pts[6][1],T*0.11);
    ctx.strokeStyle='#8c6a3a'; ctx.lineWidth=1.5; for(const d of [-0.2,0,0.22]){ ctx.beginPath(); ctx.moveTo(e[0],e[1]); ctx.lineTo(e[0]+d*T+Math.sin(a)*T*0.1,e[1]+T*0.42); ctx.stroke(); } }
  for(const f of m.foes) if(f.type==='brujo'&&f.dead) lvBrujoImg(5,X(f.px),Y(f.y0)+2,T,f.dir,1); }
function lvBrujoImg(i,x,y,T,dir,s){ const im=lvim('brujo',i), ref=lvim('brujo',0); ctx.save(); ctx.translate(x,y); ctx.scale(dir||1,1);
  if(im&&ref){ const k=T*3*s/ref.naturalHeight; ctx.drawImage(im,-im.naturalWidth*k/2,-im.naturalHeight*k,im.naturalWidth*k,im.naturalHeight*k); } else lvBox(-T*0.5,-T*2,T,T*2,'#3b2a18'); ctx.restore(); }
function lvDrawMagic(i,j,x,y,T){ const st=lvMagicState(i,LV.t), first=lvChar(i-1,j)!=='z'; const a=st===0?1:(st===1?((LV.t>>2)%2?0.95:0.45):0.16);
  if(st<2) glowDot(x+T*0.5,y+T*0.2,T*0.9,'170,255,90'); ctx.save(); ctx.globalAlpha=a; const g=ctx.createLinearGradient(0,y,0,y+T*0.8); g.addColorStop(0,'#e7ffb0'); g.addColorStop(0.25,'#5f8f3a'); g.addColorStop(1,'#17301c');
  ctx.fillStyle=g; ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+T,y); ctx.lineTo(x+T*0.94,y+T*(0.5+lvRnd(i,4)*0.3)); ctx.lineTo(x+T*0.5,y+T*(0.65+lvRnd(i,9)*0.35)); ctx.lineTo(x+T*0.06,y+T*(0.45+lvRnd(i,11)*0.3)); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.save(); ctx.globalAlpha=Math.max(0.3,a); ctx.strokeStyle='#eaff9c'; ctx.lineWidth=2; lvRune(lvMod(i,4),x+T*0.5,y+T*0.34,T*0.19); ctx.stroke(); ctx.restore();
  if(st===0&&(time+i*13)%40===0) puff(i+0.5,j+0.4,1,'#dcff8a',{vx:0.01,up:0.005,dn:0.03,g:0}); }
// lluvia inclinada, hojas al viento, aviso y rayos
function lvDrawStorm(X,Y,T){ const st=LV.def.storm; if(!st) return; const w=view.dw, h=view.dh, x0=view.ox, y0=view.oy, wind=LV.wind||0;
  ctx.save(); ctx.fillStyle='rgba(8,18,34,'+(0.07+0.07*Math.abs(wind))+')'; ctx.fillRect(x0,y0,w,h);
  const slant=0.22+wind*0.55;
  for(const [n,len,sp,al,lw] of [[110,0.05,0.022,0.28,1],[50,0.09,0.034,0.45,1.6]]){ ctx.strokeStyle='rgba(190,220,255,'+al+')'; ctx.lineWidth=lw; ctx.beginPath();
    for(let k=0;k<n;k++){ const u=(lvRnd(k,n)+time*sp*(0.85+lvRnd(k,7)*0.3))%1, x=x0+(((lvRnd(k,3)*1.6-0.3)*w+u*slant*h-LV.cam.x*T)%(w*1.3)+w*1.3)%(w*1.3)-w*0.15, y=y0+u*h*1.15-h*0.08; ctx.moveTo(x,y); ctx.lineTo(x+slant*len*h,y+len*h); } ctx.stroke(); }
  if(wind){ ctx.strokeStyle='rgba(225,240,255,'+(0.3*Math.abs(wind))+')'; ctx.lineWidth=2; for(let k=0;k<9;k++){ const u=(lvRnd(k,21)+time*0.02*(1+lvRnd(k,22)))%1, x=x0+(wind>0?u:1-u)*w*1.3-w*0.15, y=y0+lvRnd(k,23)*h; ctx.beginPath(); ctx.moveTo(x,y); ctx.quadraticCurveTo(x-Math.sign(wind)*T*1.5,y-T*0.3,x-Math.sign(wind)*T*3,y+T*0.1); ctx.stroke();
        ctx.fillStyle='rgba(170,150,70,'+Math.abs(wind)+')'; ctx.beginPath(); ctx.ellipse(x,y+Math.sin(time*0.2+k)*T*0.4,T*0.13,T*0.07,time*0.2+k,0,7); ctx.fill(); } }
  const b=LV.bolt; if(b){ const x=X(b.x), y=Y(b.y);
    if(b.t<80){ const k=b.t/80; ctx.strokeStyle='rgba(255,244,150,'+(0.45+0.5*k)+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.ellipse(x,y,T*(1.4-k*0.6),T*(0.3-k*0.12),0,0,7); ctx.stroke();
      ctx.lineWidth=1.5; for(let q=0;q<4;q++){ const a=lvRnd(q,b.t>>2)*2-1, sx=x+a*T*0.7; ctx.beginPath(); ctx.moveTo(sx,y); ctx.lineTo(sx+(lvRnd(q,b.t)-0.5)*T*0.3,y-T*(0.2+k*0.5*lvRnd(q,3))); ctx.stroke(); } }
    else { const f=1-(b.t-80)/20; ctx.fillStyle='rgba(215,235,255,'+(0.45*f*f)+')'; ctx.fillRect(x0,y0,w,h); ctx.lineCap='round';
      const path=()=>{ ctx.beginPath(); let px=x+T*0.8; ctx.moveTo(px,y0-4); for(let q=1;q<9;q++){ px=x+(lvRnd(q,b.y+Math.floor(b.x))-0.5)*T*1.4*(1-q/9); ctx.lineTo(px,y0+(y-y0)*q/9); } ctx.lineTo(x,y); ctx.stroke(); };
      ctx.strokeStyle='rgba(120,170,255,'+f*0.6+')'; ctx.lineWidth=T*0.4; path(); ctx.strokeStyle='rgba(255,255,255,'+f+')'; ctx.lineWidth=T*0.11; path(); } }
  ctx.restore(); }
function lvDrawOrbs(X,Y,T){ for(const o of LV.orbs){ const x=X(o.x), y=Y(o.y);
    if(o.lluvia){ const yy=Y(o.piso), q=(Math.floor(time/5)&1); ctx.strokeStyle='rgba(225,255,110,'+(q?0.95:0.55)+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.ellipse(x,yy,T*0.5,T*0.12,0,0,7); ctx.stroke(); if(o.wait>0){ ctx.strokeStyle='rgba(225,255,110,0.35)'; ctx.setLineDash([4,14]); ctx.beginPath(); ctx.moveTo(x,yy); ctx.lineTo(x,yy-T*7); ctx.stroke(); ctx.setLineDash([]); continue; } }
    if(o.onda){ ctx.fillStyle='rgba(225,255,130,0.9)'; ctx.beginPath(); ctx.moveTo(x-T*0.5,y+T*0.34); ctx.quadraticCurveTo(x+Math.sign(o.vx)*T*0.1,y-T*0.55,x+T*0.5,y+T*0.34); ctx.fill(); }
    glowDot(x,y,T*0.75,'170,255,90'); glowDot(x,y,T*0.32,'250,255,210'); glowDot(x-o.vx*T*4,y-o.vy*T*4,T*0.28,'140,220,80'); } }

;

// ====================================================================
//  CRIATURAS: cada una avisa, ataca y queda un momento indefensa
// ====================================================================
const lvPiso=(x,y)=>{ const i=Math.floor(x), j=Math.floor(y+0.1); return (lvSolid(i,j)||lvOneWay(i,j))&&!lvSolid(i,j-1); };
const lvCl=(v,a,b)=>Math.max(a,Math.min(b,v));
const BICHO_VOZ={frog:{crouch:'croak',tongueW:'croak'},guina:{wind:'growl'},chucao:{alert:'chirp'},coo:{rise:'hoot'},basilisco:{aim:'screech'},luz:{alert:'wisp'}};
function lvEst(f,st){ f.st=st; f.k=0; const v=BICHO_VOZ[f.type]; if(v&&v[st]&&Math.abs(f.px-LV.p.x)<10) sfx(v[st]); }
// camina sin salirse de su zona ni del suelo
function lvCaminar(f,v){ const nx=f.px+v; if(nx<f.a||nx>f.b||!lvPiso(nx+Math.sign(v)*0.35,f.y0)) return false; f.px=nx; return true; }
// hasta dónde puede caer de un salto: el punto con suelo más cercano al que quiere llegar
function lvDestino(f,x){ let d=f.px; const s=Math.sign(x-f.px); for(let q=0;q<=Math.abs(x-f.px);q+=0.25){ const c=f.px+s*q; if(c<f.a||c>f.b) break; if(lvPiso(c,f.y0)) d=c; } return d; }
function lvSaltoBicho(f,tx,dur,g){ f.vx=(tx-f.px)/dur; f.vy=-g*(dur-1)/2; f.gr=g; f.dur=dur; }
function lvVolar(f){ f.py+=f.vy; f.vy+=f.gr; f.px+=f.vx; if(f.k>=f.dur){ f.py=f.y0; f.vy=0; f.vx=0; return true; } return false; }
const lvBez=(a,c,b,q)=>(1-q)*(1-q)*a+2*(1-q)*q*c+q*q*b;
function lvPolvo(x,y,n){ puff(x,y-0.05,n,'#c9b48a',{vx:0.09,up:-0.035,dn:0.01,g:0.002}); }
const LV_AVISO={crouch:1,tongueW:1,wind:1,alert:1,shake:1,rise:1,aim:1,charge:1};
const LV_CANSADO={rest:1,land:1,tired:1};

function lvInitBicho(f){ Object.assign(f,{st:'idle',k:0,cd:40+Math.floor(Math.random()*40),vx:0,vy:0,gr:0,dur:0,ang:0,hurtT:0,n:0});
  const r=f.type==='guina'||f.type==='basilisco'?3.5:3;
  if(f.type==='guina'||f.type==='basilisco'||f.type==='jaiba'){ f.a=(f.a===undefined?f.x-r:f.a)+0.5; f.b=(f.b===undefined?f.x+r:f.b)+0.5; }
  else { f.a=f.x0-3.5; f.b=f.x0+3.5; } }

const BICHO={
  frog(f,p,dx,dy){ const cerca=Math.abs(dx)<7&&Math.abs(dy)<3;
    if(f.st==='idle'){ if(cerca) f.dir=dx<0?-1:1;
      if(f.cd<=0){ if(cerca&&Math.abs(dy)<1&&Math.abs(dx)>1.3&&Math.abs(dx)<3.4&&f.n%2) lvEst(f,'tongueW'); else lvEst(f,'crouch'); f.n++; } }
    else if(f.st==='crouch'){ if(f.k>13){ let t=cerca?p.x:f.x0+(f.n%2?1.8:-1.8); t=lvDestino(f,lvCl(t,f.px-3.2,f.px+3.2)); f.dir=t<f.px?-1:1; lvSaltoBicho(f,t,28,0.019); lvEst(f,'air'); lvPolvo(f.px,f.y0,5); } }
    else if(f.st==='air'){ if(lvVolar(f)){ lvEst(f,'land'); lvPolvo(f.px,f.y0,8); } }
    else if(f.st==='land'){ if(f.k>16){ lvEst(f,'idle'); f.cd=cerca?20:55; } }
    else if(f.st==='tongueW'){ f.dir=f.k<8?(dx<0?-1:1):f.dir; if(f.k>18){ lvEst(f,'tongue'); sfx('swing'); } }
    else if(f.st==='tongue'){ const L=3.1*Math.sin(Math.min(1,f.k/16)*Math.PI), m=dx*f.dir; if(m>0&&m<L+0.3&&Math.abs(p.y-f.py)<0.9) lvHurt(false,f.px); if(f.k>=16){ lvEst(f,'rest'); } }
    else if(f.st==='rest'){ if(f.k>30){ lvEst(f,'idle'); f.cd=25; } } },

  guina(f,p,dx,dy){ const ve=Math.abs(dx)<7.5&&Math.abs(dy)<2.2;
    if(f.st==='idle'){ if(ve&&f.cd<=0){ lvEst(f,'stalk'); return; } if(!lvCaminar(f,f.dir*0.038)) f.dir=-f.dir; }
    else if(f.st==='stalk'){ f.dir=dx<0?-1:1; if(!ve) return lvEst(f,'idle'); if(Math.abs(dx)<4.3||!lvCaminar(f,f.dir*0.065)) lvEst(f,'wind'); }
    else if(f.st==='wind'){ f.dir=f.k<14?(dx<0?-1:1):f.dir; if(f.k>24){ const t=lvDestino(f,lvCl(p.x+f.dir*1.1,f.px-5,f.px+5)); lvSaltoBicho(f,t,27,0.013); lvEst(f,'air'); sfx('dash'); lvPolvo(f.px,f.y0,7); } }
    else if(f.st==='air'){ if(lvVolar(f)){ lvEst(f,'skid'); f.vx=f.dir*0.11; lvPolvo(f.px,f.y0,9); } }
    else if(f.st==='skid'){ if(!lvCaminar(f,f.vx)) f.vx=0; f.vx*=0.82; if(f.k%3===0&&f.k<10) lvPolvo(f.px,f.y0,2); if(f.k>13) lvEst(f,'rest'); }
    else if(f.st==='rest'){ if(f.k>34){ f.dir=dx<0?-1:1; lvEst(f,'idle'); f.cd=18; } } },

  chucao(f,p,dx,dy){
    if(f.st==='idle'){ const gx=f.x0+Math.sin(f.t*0.031)*2.6, gy=f.y0+Math.sin(f.t*0.062)*0.55; f.dir=gx<f.px?-1:1; f.px+=(gx-f.px)*0.09; f.py+=(gy-f.py)*0.09;
      if(f.cd<=0&&Math.abs(dx)<6&&dy>-1&&dy<6) lvEst(f,'alert'); }
    else if(f.st==='alert'){ f.dir=dx<0?-1:1; f.py-=0.03*(1-f.k/22); if(f.k>21){ f.sx=f.px; f.sy=f.py; f.tx=p.x; f.ty=p.y-0.5; f.ex=p.x+(p.x-f.px)*0.8; f.ey=f.y0; f.dir=f.ex<f.px?-1:1; lvEst(f,'dive'); sfx('tink'); } }
    else if(f.st==='dive'){ const q=Math.min(1,f.k/38), ox=f.px; f.px=lvBez(f.sx,2*f.tx-(f.sx+f.ex)/2,f.ex,q); f.py=lvBez(f.sy,2*f.ty-(f.sy+f.ey)/2,f.ey,q); f.ang=lvCl(((2*f.ty-(f.sy+f.ey)/2)-f.sy)*(1-2*q)*0.22,-0.7,0.7); if(f.px!==ox) f.dir=f.px<ox?-1:1; if(q>=1){ f.ang=0; lvEst(f,'back'); } }
    else { const gy=f.y0+Math.sin(f.t*0.062)*0.55; f.dir=f.x0<f.px?-1:1; f.px+=lvCl(f.x0-f.px,-0.07,0.07); f.py+=(gy-f.py)*0.06; if(Math.abs(f.px-f.x0)<0.3&&f.k>24){ lvEst(f,'idle'); f.cd=45; } } },

  spider(f,p,dx,dy){ const largo=f.len||3;
    if(f.st==='idle'){ f.px+=(f.x0+Math.sin(f.t*0.04)*0.25-f.px)*0.1; f.py+=(f.y0+Math.sin(f.t*0.07)*0.15-f.py)*0.08; f.dir=dx<0?-1:1; if(f.cd<=0&&Math.abs(dx)<3.2&&p.y>f.y0&&p.y<f.y0+7) lvEst(f,'shake'); }
    else if(f.st==='shake'){ if(f.k>18){ f.vy=0.04; lvEst(f,'drop'); sfx('dash'); } }
    else if(f.st==='drop'){ f.vy=Math.min(0.3,f.vy+0.025); f.py+=f.vy; const fin=Math.min(f.y0+largo+1,Math.max(f.y0+1,p.y)); if(f.py>=fin){ f.py=fin; f.n=dx<0?-1:1; lvEst(f,'swing'); } }
    else if(f.st==='swing'){ const q=f.k/54; f.px=f.x0+f.n*Math.sin(q*Math.PI*2)*2.1*(1-q*0.35); f.py+=Math.sin(q*Math.PI*4)*0.012; f.ang=(f.px-f.x0)*-0.18; if(f.k>=54){ f.ang=0; lvEst(f,'climb'); } }
    else { f.px+=(f.x0-f.px)*0.12; f.py-=0.055; if(f.py<=f.y0){ f.py=f.y0; lvEst(f,'idle'); f.cd=40; } } },

  coo(f,p,dx,dy){
    if(f.st==='idle'){ const gx=f.x0+Math.sin(f.t*0.028)*1.8; f.px+=(gx-f.px)*0.07; f.py+=(f.y0+Math.sin(f.t*0.09)*0.28-f.py)*0.09; f.dir=dx<0?-1:1;
      if(f.cd<=0&&Math.abs(dx)<6.5&&p.y>f.y0&&p.y<f.y0+7){ lvEst(f,'rise'); f.n=f.hp<f.max*0.6?2:1; } }
    else if(f.st==='rise'){ f.dir=dx<0?-1:1; f.py-=0.035*(1-f.k/24); if(f.k===2) sfx('tink'); if(f.k>23){ f.sx=f.px; f.sy=f.py; f.tx=p.x; f.ty=p.y-0.5; f.ex=p.x+f.dir*4; f.ey=Math.min(f.y0,p.y-3); lvEst(f,'swoop'); sfx('dash'); } }
    else if(f.st==='swoop'){ const q=Math.min(1,f.k/40), ox=f.px, oy=f.py; f.px=lvBez(f.sx,2*f.tx-(f.sx+f.ex)/2,f.ex,q); f.py=lvBez(f.sy,2*f.ty-(f.sy+f.ey)/2,f.ey,q); f.ang=lvCl(Math.atan2(f.py-oy,Math.abs(f.px-ox)+0.01)*0.55,-0.6,0.6);
      if(q>=1){ f.ang=0; if(--f.n>0){ lvEst(f,'rise'); } else lvEst(f,'back'); } }
    else { f.dir=f.x0<f.px?-1:1; f.px+=lvCl(f.x0-f.px,-0.08,0.08); f.py+=(f.y0-f.py)*0.05; if(Math.abs(f.px-f.x0)<0.4){ lvEst(f,'idle'); f.cd=55; } } },

  basilisco(f,p,dx,dy){ const ve=Math.abs(dx)<6.5&&Math.abs(dy)<1.8;
    if(f.st==='idle'){ if(!lvCaminar(f,f.dir*0.04)) f.dir=-f.dir; if(ve&&f.cd<=0){ f.dir=dx<0?-1:1; lvEst(f,'aim'); sfx('tink'); } }
    else if(f.st==='aim'){ f.dir=f.k<16?(dx<0?-1:1):f.dir; if(f.k%7===0) lvPolvo(f.px-f.dir*0.4,f.y0,3); if(f.k>27){ f.n++; if(Math.abs(dx)<2.6&&f.n%2){ lvSaltoBicho(f,lvDestino(f,p.x),26,0.017); lvEst(f,'air'); sfx('jump'); } else { lvEst(f,'charge'); sfx('dash'); } } }
    else if(f.st==='charge'){ if(f.k%4===0) lvPolvo(f.px-f.dir*0.5,f.y0,3); if(!lvCaminar(f,f.dir*0.165)||f.k>46){ lvEst(f,'tired'); lvPolvo(f.px,f.y0,8); } }
    else if(f.st==='air'){ if(lvVolar(f)){ lvEst(f,'tired'); lvPolvo(f.px,f.y0,9); } }
    else if(f.st==='tired'){ if(f.k>42){ lvEst(f,'idle'); f.cd=30; } } },

  luz(f,p,dx,dy){ const ey=(p.y-0.7)-(f.py-0.3), d=Math.hypot(dx,ey)||1;
    if(f.st==='idle'){ if(d<9){ const a=f.t*0.055; f.px+=lvCl((p.x+Math.cos(a)*2.4-f.px)*0.03,-0.06,0.06); f.py+=lvCl((p.y-1.6+Math.sin(a)*1.1-f.py)*0.03,-0.06,0.06); if(f.cd<=0) lvEst(f,'alert'); }
        else { f.px+=(f.x0-f.px)*0.02; f.py+=(f.y0+Math.sin(f.t*0.05)*0.3-f.py)*0.03; } }
    else if(f.st==='alert'){ f.px+=Math.sin(f.k*1.9)*0.02; if(f.k>24){ f.vx=dx/d*0.15; f.vy=ey/d*0.15; lvEst(f,'dive'); sfx('wave'); } }
    else { f.px+=f.vx; f.py+=f.vy; f.vx*=0.965; f.vy*=0.965; if(f.k>34){ lvEst(f,'idle'); f.cd=75; } } }
};

function lvFoeStep(f){ f.t++; f.k++; if(f.flash>0) f.flash--; if(f.cd>0) f.cd--; if(f.hurtT>0) f.hurtT--; const p=LV.p;
  if(f.type==='brujo') return lvBrujo(f,p,p.x-f.px);
  BICHO[f.type](f,p,p.x-f.px,p.y-f.py); }
// un golpe a tiempo corta el aviso
function lvGolpeBicho(f){ f.hurtT=10; if(f.st==='wind'||f.st==='crouch'||f.st==='tongueW'||f.st==='aim'){ lvEst(f,f.type==='basilisco'?'tired':'rest'); if(f.type==='frog'||f.type==='guina') f.py=f.y0; } }

// ---------- dibujo ----------
const BICHO_W={frog:1.65,guina:2.15,chucao:1.5,spider:1.5,coo:1.6,basilisco:1.75};
function lvCuadro(f){ const s=f.st, t=f.t;
  switch(f.type){
    case 'frog': return s==='air'?(f.vy<0?1:2):((s==='crouch'||s==='land'||s==='tongueW')?3:0);
    case 'guina': return s==='air'?1:(s==='wind'?3:(s==='rest'||s==='skid'?0:Math.floor(t/(s==='stalk'?5:8))%4));
    case 'chucao': return s==='dive'?(f.k<20?0:3):[0,1,2,1][Math.floor(t/(s==='alert'?3:4))%4];
    case 'spider': return s==='idle'?Math.floor(t/11)%4:(s==='shake'||s==='swing'?Math.floor(t/3)%4:Math.floor(t/5)%4);
    case 'jaiba': return s==='tired'||s==='rest'?3:(s==='aim'||s==='air'?2:Math.floor(t/(s==='charge'?4:8))%2);
    case 'gaviota': return s==='swoop'?(f.k<26?3:2):[0,1,2,1][Math.floor(t/(s==='rise'?4:7))%4];
    case 'medusa': return s==='tired'?3:[0,1,2,1][Math.floor(t/14)%4];
    case 'coo': return s==='swoop'?(f.k<26?3:2):[0,1,2,1][Math.floor(t/(s==='rise'?4:6))%4];
    case 'basilisco': return s==='air'?3:(s==='charge'?2+(Math.floor(t/4)&1):(s==='aim'?2:(s==='tired'?0:Math.floor(t/8)%2))); }
  return 0; }
function lvDrawFoe(f,X,Y,T){ if(f.type==='brujo') return lvDrawBrujo(f,X,Y,T);
  const d=FOE[f.type], x=X(f.px), y=Y(f.py), s=f.st, k=f.k; ctx.save();
  if(f.type==='luz'){ const a=s==='alert'?1+k*0.03:1, r=T*(0.3+0.05*Math.sin(time*0.2))*a; glowDot(x,y-T*0.3,r*3,s==='alert'?'255,200,90':'170,255,120'); glowDot(x,y-T*0.3,r*1.4,'250,255,200');
    for(let q=1;q<5;q++) glowDot(x-(s==='dive'?f.vx*q*T*3:Math.sin(time*0.09+q)*T*0.12),y-T*0.3+(s==='dive'?-f.vy*q*T*3:q*T*0.17),r*(1-q*0.18),'150,230,120'); ctx.restore(); return; }
  const volador=f.type==='gaviota'||f.type==='medusa'||f.type==='chucao'||f.type==='coo'||f.type==='spider';
  if(f.type==='spider'){ ctx.strokeStyle='rgba(215,230,222,0.75)'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(X(f.x0),Y(f.y0-1.6)); ctx.lineTo(x,y-d.h*T*0.6); ctx.stroke(); }
  if(!volador){ const h=Math.max(0,f.y0-f.py); ctx.fillStyle='rgba(0,0,0,'+Math.max(0.08,0.32-h*0.08)+')'; ctx.beginPath(); ctx.ellipse(x,Y(f.y0)+1,T*d.w*0.5*Math.max(0.5,1-h*0.14),T*0.1,0,0,7); ctx.fill(); }
  // cuerpo elástico: se agacha al avisar, se estira al saltar, se aplasta al caer
  let sx=1, sy=1, ox=0, ang=f.ang||0;
  if(s==='crouch'||s==='wind'){ const q=Math.min(1,k/10); sx=1+0.16*q; sy=1-0.2*q; if(s==='wind') ox=Math.sin(k*1.5)*T*0.05*q; }
  else if(s==='air'){ const v=Math.min(1,Math.abs(f.vy)*4); sx=1-0.1*v; sy=1+0.14*v; ang=f.vy*(f.type==='frog'?0.9:1.6); }
  else if(s==='land'||(s==='skid'&&k<8)){ const q=Math.max(0,1-k/10); sx=1+0.22*q; sy=1-0.24*q; }
  else if(s==='rest'||s==='tired'){ const q=Math.sin(k*0.28); sx=1+0.035*q; sy=1-0.05*q; }
  else if(s==='charge'){ ang=0.12; sy=1+0.04*Math.sin(k*1.6); }
  else if(s==='aim'){ ox=Math.sin(k*1.7)*T*0.04; ang=0.1*Math.min(1,k/12); }
  else if(s==='tongueW'){ sx=1+0.1*Math.min(1,k/14); sy=1+0.08*Math.min(1,k/14); }
  else if(s==='shake') ox=Math.sin(k*2.3)*T*0.07;
  else if(s==='stalk'){ sy=0.9+0.02*Math.sin(f.t*0.4); sx=1.05; }
  else if(!volador){ sy=1+0.025*Math.sin(f.t*0.13); }
  const im=lvim(f.type,lvCuadro(f)), ref=lvim(f.type,0), W0=BICHO_W[f.type]*T;
  ctx.save(); ctx.translate(x+ox,y); ctx.scale(f.dir||1,1);
  if(ang){ ctx.translate(0,-d.h*T*0.45); ctx.rotate(ang); ctx.translate(0,d.h*T*0.45); }
  ctx.scale(sx,sy);
  if(f.hurtT>0) ctx.translate(-T*0.12*(f.hurtT/10),0);
  if(f.flash>0&&(f.flash>>1)%2){ ctx.shadowColor='#fff'; ctx.shadowBlur=18; }
  if(im&&ref){ const q=W0/ref.naturalWidth; ctx.drawImage(im,-im.naturalWidth*q/2,-im.naturalHeight*q,im.naturalWidth*q,im.naturalHeight*q); }
  else if(DIB[f.type]) DIB[f.type](f,T);
  else { ctx.fillStyle='#8a6a42'; ctx.beginPath(); ctx.ellipse(0,-d.h*T*0.5,d.w*T*0.5,d.h*T*0.45,0,0,7); ctx.fill(); }
  ctx.restore();
  if(s==='tongue'){ const L=3.1*Math.sin(Math.min(1,k/16)*Math.PI), mx=x+f.dir*T*0.5, my=y-T*0.45; ctx.lineCap='round'; ctx.strokeStyle='#8a2436'; ctx.lineWidth=T*0.18; ctx.beginPath(); ctx.moveTo(mx,my); ctx.quadraticCurveTo(mx+f.dir*L*T*0.5,my+Math.sin(k)*T*0.1,mx+f.dir*L*T,my); ctx.stroke(); ctx.strokeStyle='#e0637a'; ctx.lineWidth=T*0.1; ctx.stroke(); ctx.fillStyle='#e0637a'; ctx.beginPath(); ctx.arc(mx+f.dir*L*T,my,T*0.15,0,7); ctx.fill(); }
  if(f.type==='basilisco'&&(s==='aim'||s==='charge')) glowDot(x+f.dir*T*0.62,y-T*0.95,T*(s==='aim'?0.18+k*0.012:0.3),'255,90,50');
  if(LV_AVISO[s]&&s!=='charge'){ const by=y-d.h*T-T*0.75-Math.abs(Math.sin(k*0.3))*T*0.12; ctx.font='bold '+Math.round(T*0.62)+'px Trebuchet MS'; ctx.textAlign='center'; ctx.lineWidth=4; ctx.strokeStyle='#2a1408'; ctx.strokeText('!',x,by); ctx.fillStyle='#ffd34a'; ctx.fillText('!',x,by); ctx.textAlign='left'; }
  else if(LV_CANSADO[s]&&s!=='land') for(let q=0;q<2;q++){ const a=time*0.12+q*3.1; ctx.fillStyle='rgba(190,225,255,0.85)'; ctx.beginPath(); ctx.ellipse(x+f.dir*T*0.3+Math.cos(a)*T*0.3,y-d.h*T-T*0.1+Math.sin(a)*T*0.08,T*0.06,T*0.09,0,0,7); ctx.fill(); }
  ctx.restore();
  if(f.hp<f.max){ const w=d.w*T; lvBox(x-w/2,y-d.h*T-10,w,5,'#3a1a1a'); lvBox(x-w/2,y-d.h*T-10,w*Math.max(0,f.hp/f.max),5,'#e86a4a'); } }

;

// ====================================================================
//  EL BRUJO DE LA MAYORÍA: mini jefe con 18 cuadros y tres fases
// ====================================================================
const BR_ANCLA=[[171,297],[168,290],[180,286],[177,298],[179,297],[186,302],[176,321],[173,325],[196,319],[196,315],[177,320],[175,321],[162,243],[161,228],[162,229],[160,227],[157,249],[140,241]];
const BR_RONDA=[null,['cast','dive','storm','ring','barrido','blink','sweep'],['storm','ring','dive','barrido','sweep','cast','rain','blink'],['storm','barrido','rain','blink','sweep','ring','dive','cast']];
const lvBrFase=f=>f.hp<f.max*0.3?3:(f.hp<f.max*0.65?2:1);
const lvBrLejos=f=>f.st==='wait'||f.st==='intro'||f.st==='hide'||f.st==='blink';
const lvBrSinDano=f=>lvBrLejos(f)||(f.st==='sweep'&&f.k<=Math.round(BR_SW*[1,1,0.82,0.7][lvBrFase(f)]))||f.st==='stun'||f.st==='getup'||f.st==='tired';   // tocarlo así no hiere
const lvBrAbierto=f=>f.st==='stun'||f.st==='getup'||f.st==='tired';                 // recibe el daño completo
const BR_VOZ={intro:'laugh',storm:'laugh',barrido:'laugh',cast:'spell',ring:'spell',rain:'spell'};
function lvBrujoGo(f,st){ f.st=st; f.k=0; if(BR_VOZ[st]) sfx(BR_VOZ[st]); }
function lvHumo(x,y,n){ puff(x,y,n,'#3f5a2a',{vx:0.11,up:-0.07,dn:0.07,g:0}); puff(x,y,Math.ceil(n/2),'#c9e86a',{vx:0.08,up:-0.08,g:0.002}); }
// se da vuelta solo si el pudú está claramente al otro lado, y no dos veces seguidas
function lvBrMira(f,dx){ if(f.giro>0) return; const d=dx<0?-1:1; if(d!==f.dir&&Math.abs(dx)>1.3){ f.dir=d; f.giro=45; } }
const BR_SW=48;   // duración del aviso de la embestida
// viaje mágico: se recoge en una luz, la luz cruza hasta el destino y vuelve a tomar forma (se ve a dónde va)
function lvBrViaje(f,k,x1,y1,t1,t2,t3){ if(k<=1||!f.v0) f.v0={x:f.px,y:f.py};
  if(k<=t1){ f.esc=1-k/t1; return; }
  if(k<=t2){ const q=ease((k-t1)/(t2-t1)); f.px=f.v0.x+(x1-f.v0.x)*q; f.py=f.v0.y+(y1-f.v0.y)*q-Math.sin(q*Math.PI)*0.9; f.esc=0; puff(f.px,f.py-1.5,2,'#dcff8a',{vx:0.015,up:-0.02,dn:0.02,g:0}); if(k===t2){ f.px=x1; f.py=y1; lvHumo(x1,y1-1.3,12); sfx('tink'); } return; }
  const q=Math.min(1,(k-t2)/(t3-t2)); f.px=x1; f.py=y1; f.esc=q+Math.sin(q*Math.PI)*0.12; }
function lvBola(x,y,ang,v,extra){ LV.orbs.push(Object.assign({x,y,vx:Math.cos(ang)*v,vy:Math.sin(ang)*v,t:0},extra)); }
function lvBrujo(f,p,dx){ const G=f.y0, hi=G-1.6, fase=lvBrFase(f), r=[1,1,0.82,0.7][fase], cl=x=>lvCl(x,f.a+0.5,f.b+0.5);
  if(f.fase===undefined){ f.fase=1; f.n=0; f.refl=0; }
  if(!f.dir) f.dir=-1; if(f.giro>0) f.giro--; f.esc=1;
  if(f.st!=='wait'&&fase>f.fase){ f.fase=fase; f.n=0; shake=10; sfx('wave'); lvHumo(f.px,f.py-1.2,22); lvSay(fase===2?'«¡Ahora verás lo que sabe la Mayoría!»':'«¡Que caiga la mala luz!»',130);
    const l=LV.m.foes.find(q=>q.type==='luz'&&q.summon&&q.dead); if(l) Object.assign(l,{dead:false,hp:l.max,px:f.px,py:f.py-1,st:'idle',k:0,cd:60}); }
  if(f.st==='wait'){ f.py=hi+Math.sin(f.t*0.05)*0.2; lvBrMira(f,dx); if(p.x>f.a-1){ lvBrujoGo(f,'intro'); sfx('wave'); lvSay('Un brujo de la Mayoría te corta el paso. ¡Devuélvele la mala luz con la espada!',210); } return; }
  if(f.st==='intro'){ lvBrMira(f,dx); f.py+=(hi-0.5-f.py)*0.04; if(f.k>75) lvBrujoGo(f,'float'); return; }
  if(f.st==='float'){ lvBrMira(f,dx); let lado=f.px<p.x-1.5?-1:(f.px>p.x+1.5?1:(f.lado||1)); if(p.x+lado*4<f.a+0.5||p.x+lado*4>f.b+0.5) lado=-lado; f.lado=lado;
    f.px+=lvCl((cl(p.x+lado*4.2)-f.px)*0.06,-0.13,0.13); f.py+=(hi+Math.sin(f.t*0.09)*0.2-f.py)*0.08;
    if(f.k>30*r){ const ronda=BR_RONDA[fase], a=ronda[f.n++%ronda.length]; lvBrujoGo(f,a);
      if(a==='sweep'){ f.tx=p.x<(f.a+f.b)/2+0.5?f.b+0.5:f.a+0.5; f.ex=f.tx>p.x?f.a+0.5:f.b+0.5; } } }
  else if(f.st==='cast'){ if(f.k<30) lvBrMira(f,dx); f.py+=(hi-f.py)*0.07; if(f.k===8) sfx('tink');
    if(f.k===32||(fase>1&&f.k===54)){ const bx=f.px+f.dir*1.2, by=f.py-1.6, ang=Math.atan2(p.y-0.7-by,p.x-bx); for(const d of (fase>1?[-0.5,-0.25,0,0.25,0.5]:[-0.3,0,0.3])) lvBola(bx,by,ang+d,0.1+fase*0.008); sfx('wave'); }
    if(f.k>(fase>1?74:54)) lvBrujoGo(f,'float'); }
  else if(f.st==='ring'){ if(f.k<30) lvBrMira(f,dx); f.py+=(G-2.6-f.py)*0.07; if(f.k===2) sfx('tink');
    if(f.k===36||(fase>2&&f.k===58)){ const hueco=Math.atan2(p.y-0.7-(f.py-1.6),p.x-f.px)+(f.k===36?0.55:-0.55); for(let q=0;q<12;q++){ const a=q*Math.PI/6+(f.k===58?0.26:0); if(Math.abs(Math.atan2(Math.sin(a-hueco),Math.cos(a-hueco)))<0.45) continue; lvBola(f.px,f.py-1.6,a,0.075); } shake=8; sfx('wave'); }
    if(f.k>(fase>2?84:64)) lvBrujoGo(f,'float'); }
  else if(f.st==='blink'){ if(f.k===1){ sfx('dash'); let x=p.x-p.face*3.2; if(x<f.a+0.5||x>f.b+0.5) x=p.x+p.face*3.2; f.tx=cl(x); }
    lvBrViaje(f,f.k,f.tx,hi,10,24,34);
    if(f.k>=34){ f.dir=p.x<f.px?-1:1; f.giro=30; lvBrujoGo(f,'cast'); f.k=14; } }
  else if(f.st==='dive'){ const prep=Math.round(36*r);
    if(f.k<=prep){ f.dir=dx<0?-1:1; f.py+=(G-3.6-f.py)*0.11; f.tx=cl(p.x); if(f.k===1) sfx('tink'); if(f.k===prep){ f.sx=f.px; f.sy=f.py; sfx('dash'); } }
    else { const q=Math.min(1,(f.k-prep)/19); f.dir=f.tx<f.sx?-1:1; f.px=f.sx+(f.tx-f.sx)*q; f.py=f.sy+(G-f.sy)*q*q;
      if(q>=1){ shake=12; sfx('crit'); lvPolvo(f.px,G,16); lvHumo(f.px,G-0.2,10); if(fase>1) for(const s of [-1,1]) lvBola(f.px+s*0.7,G-0.32,s>0?0:Math.PI,0.095,{onda:true}); lvBrujoGo(f,'stun'); } } }
  else if(f.st==='stun'){ f.py+=(G-f.py)*0.25; if(f.k>[0,82,70,60][fase]) lvBrujoGo(f,'getup'); }
  else if(f.st==='getup'){ f.py+=(G-f.py)*0.2; if(f.k>26){ lvBrujoGo(f,'hide'); f.tx=p.x<(f.a+f.b)/2+0.5?f.b-0.5:f.a+1.5; sfx('dash'); lvHumo(f.px,f.py-0.8,12); } }
  else if(f.st==='hide'){ lvBrViaje(f,f.k,f.tx,hi,10,26,36); if(f.k>=36){ f.dir=p.x<f.px?-1:1; f.giro=30; lvBrujoGo(f,'float'); } }
  else if(f.st==='sweep'){ const prep=Math.round(BR_SW*r);
    if(f.k<=prep){ const t1=Math.round(prep*0.2), t2=Math.round(prep*0.55); if(f.k>t1) f.dir=f.ex<f.tx?-1:1; lvBrViaje(f,f.k,f.tx,G-0.15,t1,t2,Math.round(prep*0.8)); if(f.k===prep) sfx('dash'); }
    else { const v=0.17+fase*0.012; f.px+=f.dir*v; if(f.k%4===0) lvPolvo(f.px,G,3); if((f.ex-f.px)*f.dir<=0){ f.px=f.ex; lvBrujoGo(f,'tired'); f.dur=34; } } }
  else if(f.st==='rain'){ if(f.k<20) lvBrMira(f,dx); f.py+=(G-3-f.py)*0.07; if(f.k===2) sfx('wave');
    if(f.k===22){ const xs=[0,-2.1,2.1,-4.2,4.2,-1,3.1,-3.1]; for(let q=0;q<(fase>2?8:6);q++){ const x=cl(p.x+xs[q]); lvBola(x,G-8.5,Math.PI/2,0.19,{wait:26+q*9,lluvia:true,piso:G}); } }
    if(f.k>(fase>2?118:100)){ lvBrujoGo(f,'tired'); f.dur=55; } }
  else if(f.st==='storm'){ if(f.k<40) lvBrMira(f,dx); f.px+=lvCl(((f.a+f.b)/2+0.5-f.px)*0.05,-0.12,0.12); f.py+=(G-2.9+Math.sin(f.t*0.07)*0.15-f.py)*0.07;
    if(f.k===1) lvTempStart(fase);
    if(p.x<f.a-1){ LV.temp=null; lvBrujoGo(f,'float'); } else if(lvTempStep(p)){ lvBrujoGo(f,'tired'); f.dur=70; } }
  else if(f.st==='barrido'){ if(f.k<40) lvBrMira(f,dx); f.px+=lvCl(((f.a+f.b)/2+0.5-f.px)*0.05,-0.12,0.12); f.py+=(G-2.9+Math.sin(f.t*0.07)*0.15-f.py)*0.07;
    if(f.k===1) lvBarridoStart(f,fase);
    if(p.x<f.a-1){ LV.temp=null; lvBrujoGo(f,'float'); } else if(lvTempStep(p)){ lvBrujoGo(f,'tired'); f.dur=70; } }
  else if(f.st==='tired'){ f.py+=(G-f.py)*0.09; if(f.k>f.dur) lvBrujoGo(f,'float'); } }

// ---------- dibujo ----------
function lvBrujoCuadro(f){ const s=f.st, k=f.k, t=f.t;
  if(s==='wait'||s==='float'||s==='hide') return Math.floor(t/7)%6;
  if(s==='intro') return Math.floor(k/4)%6;
  if(s==='blink') return k<17?6:11;
  if(s==='cast'){ const v=k>48&&lvBrFase(f)>1?k-22:k; return v<10?6:(v<24?7:(v<32?8:(v<38?9:(v<46?10:11)))); }
  if(s==='ring') return k<18?6:(k<36?7:(k<46?8:(k<58?11:7)));
  if(s==='rain') return k<22?6:7+0*k;
  if(s==='barrido') return LV.temp&&LV.temp.k-LV.temp.ult<10?9:7;
  if(s==='storm'){ const t=LV.temp; return t&&t.w>=t.aviso&&t.w<t.aviso+16?9:7; }
  if(s==='dive'){ const prep=Math.round(36*[1,1,0.82,0.7][lvBrFase(f)]); return k<=prep?12:(k<prep+7?13:14); }
  if(s==='sweep') return k<=Math.round(BR_SW*[1,1,0.82,0.7][lvBrFase(f)])?12:13;
  if(s==='stun') return k<14?15:(Math.floor(k/22)%3===2?16:15);
  if(s==='getup') return k<13?16:17;
  if(s==='tired') return 17;
  return 0; }
function lvDrawBrujo(f,X,Y,T){ const x=X(f.px), y=Y(f.py), s=f.st, k=f.k, G=f.y0, fase=lvBrFase(f), i=lvBrujoCuadro(f), a=BR_ANCLA[i];
  const suelo=s==='stun'||s==='getup'||s==='tired'&&Math.abs(f.py-G)<0.3, r=[1,1,0.82,0.7][fase];
  // sombra y avisos en el piso
  if(!(f.esc<0.3)){ const h=Math.max(0,G-f.py); ctx.fillStyle='rgba(0,0,0,'+Math.max(0.1,0.36-h*0.07)+')'; ctx.beginPath(); ctx.ellipse(x,Y(G)+1,T*0.85*Math.max(0.45,1-h*0.14),T*0.14,0,0,7); ctx.fill(); }
  ctx.save(); ctx.lineWidth=3; ctx.strokeStyle='rgba(225,255,110,0.9)';
  if(s==='dive'&&k<=36*r){ const q=k/(36*r), px=X(f.tx), py=Y(G); ctx.beginPath(); ctx.ellipse(px,py,T*(1.8-q*1.1),T*(0.36-q*0.2),0,0,7); ctx.stroke(); ctx.setLineDash([8,8]); ctx.beginPath(); ctx.moveTo(x,y-T); ctx.lineTo(px,py); ctx.stroke(); ctx.setLineDash([]); }
  if(s==='sweep'&&k<=BR_SW*r){ const d=f.ex<f.tx?-1:1, yy=Y(G)-T*0.5; for(let q=1;q<9;q++){ const cx=X(f.tx+(f.ex-f.tx)*q/9), al=(Math.floor(k/5)+9-q)%3===0?1:0.4; ctx.strokeStyle='rgba(255,190,70,'+al+')'; ctx.beginPath(); ctx.moveTo(cx-d*T*0.22,yy-T*0.3); ctx.lineTo(cx+d*T*0.12,yy); ctx.lineTo(cx-d*T*0.22,yy+T*0.3); ctx.stroke(); } }
  ctx.restore();
  // aura
  if(!suelo) glowDot(x,y-T*1.7,T*(1.4+0.14*Math.sin(time*0.11)+(fase-1)*0.18)+(s==='cast'||s==='ring'||s==='rain'||s==='storm'||s==='barrido'?T*Math.min(k,40)*0.004:0),fase===3?'255,190,60':'170,255,90');
  if(s==='ring'&&k<36) for(let q=0;q<10;q++){ const an=q*0.628+k*0.09, d=T*(2.6-k*0.055); glowDot(x+Math.cos(an)*d,y-T*1.7+Math.sin(an)*d*0.8,T*0.2,'220,255,140'); }
  // cuerpo
  let sx=1, sy=1, ang=0;
  if(s==='stun'&&k<10){ sx=1+0.22*(1-k/10); sy=1-0.24*(1-k/10); }
  else if(s==='sweep'&&k>BR_SW*r){ sx=1.14; sy=0.9; }
  else if(s==='dive'&&k>36*r) ang=0.3;
  else if(s==='tired'){ sy=1-0.035*Math.abs(Math.sin(k*0.14)); }
  const bob=(s==='float'||s==='wait'||s==='intro')?Math.sin(time*0.08)*T*0.09:0, im=lvim('brujob',i), q=T*0.0118;
  const esc=f.esc===undefined?1:f.esc;
  if(esc<1){ const n=1-Math.max(0,esc); glowDot(x,y-T*1.6,T*(0.5+0.7*n),'170,255,90'); glowDot(x,y-T*1.6,T*(0.2+0.3*n),'250,255,210'); for(let q=0;q<5;q++){ const an=time*0.25+q*1.256; glowDot(x+Math.cos(an)*T*0.7*n,y-T*1.6+Math.sin(an)*T*0.45*n,T*0.14,'220,255,140'); } }
  ctx.save(); ctx.translate(x,y+bob);
  if(esc!==1){ ctx.translate(0,-T*1.6); ctx.scale(esc,esc); ctx.translate(0,T*1.6); }
  ctx.scale(f.dir||1,1);
  if(ang){ ctx.translate(0,-T); ctx.rotate(ang); ctx.translate(0,T); }
  ctx.scale(sx,sy);
  if(f.flash>0&&(f.flash>>1)%2){ ctx.shadowColor='#fff'; ctx.shadowBlur=22; }
  if(esc<=0.02){ /* va hecho luz */ }
  else if(im) ctx.drawImage(im,-a[0]*q,-a[1]*q,im.naturalWidth*q,im.naturalHeight*q);
  else lvBox(-T*0.5,-T*2,T,T*2,'#3b2a18');
  ctx.restore();
  // barra de vida con las fases marcadas
  if(s==='wait') return; const w=Math.min(view.dw*0.44,460), bx=view.ox+view.dw/2-w/2, by=view.oy+view.dh-34;
  lvBox(bx,by,w,12,'rgba(10,8,4,0.75)'); lvBox(bx+2,by+2,(w-4)*Math.max(0,f.hp/f.max),8,fase===3?'#ffb43c':'#b7e24a'); lvBox(bx+w*0.3,by,2,12,'#100c06'); lvBox(bx+w*0.65,by,2,12,'#100c06');
  ctx.fillStyle='#fff'; ctx.font='bold 13px Trebuchet MS'; ctx.textAlign='center'; ctx.fillText('Brujo de la Mayoría'+(lvBrAbierto(f)?' — ¡AHORA!':''),bx+w/2,by-6); ctx.textAlign='left'; }

;

// ====================================================================
//  MÚSICA Y EFECTOS (todo sintetizado, melodías propias)
//  Compás de 6/8 como el vals chilote: acordeón, guitarra, bajo y bombo
// ====================================================================
const MAYOR=[0,2,4,5,7,9,11], MENOR=[0,2,3,5,7,8,10], ARMON=[0,2,3,5,7,8,11], FRIGIO=[0,1,3,5,7,8,10];
// acordes = grado de la escala por compás; mel = 6 corcheas por compás (grado; null = silencio; '-' = sigue)
const _=null, SIG='-';
const TEMAS={
  menu:{ t:50, esc:MAYOR, paso:0.27, vol:0.8, bombo:0, caja:0, acordes:[0,4,5,3,0,3,4,0],
    mel:[4,SIG,2,4,SIG,7, 6,SIG,4,1,SIG,SIG, 5,SIG,7,9,SIG,7, 7,SIG,5,3,SIG,SIG, 4,SIG,2,4,SIG,7, 5,SIG,7,9,SIG,10, 8,SIG,6,4,SIG,1, 2,SIG,SIG,0,SIG,SIG] },
  etapa1:{ t:55, esc:MAYOR, paso:0.19, vol:1, bombo:0.8, caja:0.3, acordes:[0,0,3,4,0,5,4,0],
    mel:[2,4,7,SIG,4,2, 4,SIG,7,9,SIG,7, 5,7,10,SIG,9,7, 8,SIG,6,4,SIG,SIG, 7,4,2,4,SIG,7, 9,SIG,12,9,SIG,7, 8,6,4,6,8,11, 7,SIG,SIG,SIG,_,_] },
  etapa2:{ t:57, esc:MENOR, paso:0.18, vol:1, bombo:0.9, caja:0.45, acordes:[0,5,6,0,0,3,4,0],
    mel:[0,2,4,7,SIG,4, 5,SIG,7,9,7,5, 6,SIG,8,10,SIG,8, 7,SIG,4,2,SIG,0, 4,7,9,11,SIG,9, 10,SIG,7,5,SIG,3, 4,6,8,11,SIG,8, 7,SIG,SIG,0,SIG,_] },
  etapa3:{ t:52, esc:MENOR, paso:0.25, vol:0.9, bombo:0.45, caja:0, acordes:[0,3,0,4,5,3,4,0],
    mel:[4,SIG,SIG,7,SIG,SIG, 5,SIG,3,SIG,SIG,_, 2,SIG,4,7,SIG,9, 8,SIG,SIG,4,SIG,_, 7,SIG,9,12,SIG,9, 10,SIG,7,5,SIG,_, 6,SIG,4,1,SIG,4, 0,SIG,SIG,SIG,SIG,_] },
  etapa4:{ t:50, esc:MENOR, paso:0.2, vol:1, bombo:0.8, caja:0.35, acordes:[0,6,5,4,0,3,6,0],
    mel:[7,SIG,9,7,6,4, 6,SIG,8,6,SIG,3, 5,SIG,7,9,SIG,7, 8,SIG,6,4,SIG,SIG, 7,9,11,12,SIG,11, 10,SIG,9,7,SIG,5, 6,8,10,13,SIG,10, 7,SIG,SIG,SIG,_,_] },
  brujo:{ t:48, esc:ARMON, paso:0.158, vol:1.05, bombo:1.2, caja:0.7, zumbido:1, acordes:[0,0,5,4,0,3,4,4],
    mel:[0,_,0,3,2,0, 7,SIG,6,7,_,_, 5,4,5,9,SIG,7, 8,SIG,6,4,6,8, 7,_,7,10,9,7, 10,SIG,9,10,SIG,12, 11,10,8,6,8,11, 13,SIG,11,8,SIG,6] },
  trauco:{ t:40, esc:FRIGIO, paso:0.17, vol:1.05, bombo:1.4, caja:0.6, zumbido:1, acordes:[0,1,0,6,0,3,1,0],
    mel:[0,SIG,_,0,1,0, 1,SIG,3,5,SIG,3, 4,SIG,2,0,_,0, 6,SIG,5,3,SIG,1, 7,SIG,4,7,8,7, 10,SIG,8,7,SIG,5, 8,SIG,5,3,1,SIG, 0,SIG,SIG,_,_,_] } };
const hz=m=>440*Math.pow(2,(m-69)/12);
function gradoMidi(T,g,oct){ const n=T.esc.length, o=Math.floor(g/n); return T.t+T.esc[g-o*n]+12*(o+(oct||0)); }

let MUS=null, musNom=null, musPaso=0, musT=0, lluvia=null;
function musInit(){ MUS=AC.createGain(); MUS.gain.value=0; const c=AC.createDynamicsCompressor(); c.threshold.value=-16; c.ratio.value=4; MUS.connect(c); c.connect(master);
  const n=AC.createBufferSource(), f=AC.createBiquadFilter(), g=AC.createGain(); n.buffer=noiseBuf; n.loop=true; f.type='highpass'; f.frequency.value=1800; g.gain.value=0; n.connect(f); f.connect(g); g.connect(master); n.start(); lluvia=g; }
// voz: oscilador(es) con envolvente y filtro
function voz(t,f,dur,vol,tipo,corte,ataque,desafina){ const g=AC.createGain(), fl=AC.createBiquadFilter(); fl.type='lowpass'; fl.frequency.value=corte; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(vol,t+ataque);
  g.gain.setValueAtTime(vol,t+Math.max(ataque,dur*0.6)); g.gain.exponentialRampToValueAtTime(0.0001,t+dur); fl.connect(g); g.connect(MUS);
  for(const d of (desafina?[-desafina,desafina]:[0])){ const o=AC.createOscillator(); o.type=tipo; o.frequency.value=f; o.detune.value=d; o.connect(fl); o.start(t); o.stop(t+dur+0.03); } }
function golpe(t,f0,f1,dur,vol){ const o=AC.createOscillator(), g=AC.createGain(); o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur); o.connect(g); g.connect(MUS); o.start(t); o.stop(t+dur+0.02); }
function roce(t,freq,dur,vol){ const n=AC.createBufferSource(), f=AC.createBiquadFilter(), g=AC.createGain(); n.buffer=noiseBuf; f.type='bandpass'; f.frequency.value=freq; g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur); n.connect(f); f.connect(g); g.connect(MUS); n.start(t,Math.random()*0.5,dur); }
function musNota(T,i,t){ const d=T.paso, total=T.mel.length, k=i%total, paso=k%6, comp=Math.floor(k/6), acorde=T.acordes[comp%T.acordes.length];
  // acordeón: melodía
  const m=T.mel[k]; if(m!==null&&m!==SIG){ let largo=1; while(k+largo<total&&T.mel[k+largo]===SIG) largo++; voz(t,hz(gradoMidi(T,m,1)),d*largo*0.95,0.055,'sawtooth',2100,0.03,9); }
  // bajo y colchón
  if(paso===0){ voz(t,hz(gradoMidi(T,acorde,-1)),d*2.6,0.2,'triangle',700,0.01); for(const x of [0,2,4]) voz(t,hz(gradoMidi(T,acorde+x,0)),d*5.8,0.016,'square',900,d,6); }
  if(paso===3) voz(t,hz(gradoMidi(T,acorde+4,-1)),d*2.2,0.14,'triangle',700,0.01);
  // guitarra: rasgueo en las corcheas débiles
  if(paso===1||paso===2||paso===4||paso===5){ [0,2,4].forEach((x,n)=>voz(t+n*0.012,hz(gradoMidi(T,acorde+x,0)),d*0.85,paso%3===2?0.045:0.032,'triangle',2600,0.004)); }
  if(T.bombo&&(paso===0||paso===3)) golpe(t,paso?120:150,45,0.16,(paso?0.16:0.3)*T.bombo);
  if(T.caja&&(paso===2||paso===4||paso===5)) roce(t,paso===5?5200:3200,0.06,0.09*T.caja);
  if(T.zumbido&&paso===0&&comp%2===0) voz(t,hz(T.t-24),d*11.5,0.07,'sawtooth',320,d*3,14); }
// qué suena según dónde esté el jugador
function musTema(){ if(state==='end'||state==='winning') return null;
  const enEtapa=state==='level'||(state==='pause'&&pausedFrom==='level');
  if(enEtapa&&LV){ if(LV.pin&&LV.pin.st!=='espera'&&LV.pin.st!=='paz') return 'pincoya'; const b=LV.m.foes.find(f=>f.type==='brujo'); return b&&!b.dead&&b.st!=='wait'?'brujo':'etapa'+(LV.n+1); }
  if(state==='play'||(state==='pause'&&pausedFrom==='play')) return 'trauco';
  return 'menu'; }
function musicTick(){ if(!AC) return; if(!MUS) musInit(); const ahora=AC.currentTime, nom=musTema(), T=nom&&TEMAS[nom];
  MUS.gain.setTargetAtTime(T?(state==='pause'?0.25:0.85)*T.vol:0,ahora,0.25);
  lluvia.gain.setTargetAtTime(!muted&&state==='level'&&LV?(LV.temp?0.16:(LV.soplo||0)*0.085):0,ahora,0.3);
  if(!T){ musNom=null; return; }
  if(nom!==musNom){ musNom=nom; musPaso=0; musT=ahora+0.25; }
  if(musT<ahora-0.1) musT=ahora+0.05;   // volvió de segundo plano
  const prisa=nom==='trauco'&&boss.stage>2?0.9:1;
  while(musT<ahora+0.2){ if(!muted) musNota(T,musPaso,musT); musPaso++; musT+=T.paso*prisa; } }

// ---------- efectos nuevos ----------
let pasoLado=0;
const SFX_EXTRA={
  step:()=>{ pasoLado^=1; noise(pasoLado?620:480,200,0.07,0.3,'lowpass'); },
  land:()=>{ noise(700,120,0.12,0.34,'lowpass'); tone(130,60,0.1,0.22,'sine'); },
  jump2:()=>{ tone(420,840,0.12,0.17); tone(840,1260,0.12,0.08,'triangle',0.04); },
  rope:()=>{ noise(1500,500,0.1,0.22); tone(190,150,0.14,0.2,'triangle'); },
  climb:()=>noise(1900,900,0.07,0.13),
  thunder:()=>{ noise(5000,300,0.18,0.75,'lowpass'); noise(900,50,0.9,0.85,'lowpass'); tone(90,28,0.8,0.6,'sine'); },
  thunderFar:()=>{ noise(420,60,1.1,0.55,'lowpass'); tone(60,35,0.9,0.3,'sine'); },
  croak:()=>{ tone(150,95,0.09,0.24,'square'); tone(170,105,0.1,0.2,'square',0.11); },
  growl:()=>{ tone(115,70,0.35,0.26,'sawtooth'); noise(500,220,0.3,0.18); },
  chirp:()=>{ [0,0.09,0.18].forEach((d,i)=>tone(2300+i*260,3300+i*200,0.06,0.13,'sine',d)); },
  hoot:()=>{ tone(390,350,0.18,0.24,'sine'); tone(360,300,0.34,0.24,'sine',0.24); },
  screech:()=>{ tone(620,1480,0.16,0.17,'sawtooth'); tone(1480,760,0.2,0.15,'sawtooth',0.15); },
  wisp:()=>{ tone(900,1400,0.3,0.09,'sine'); tone(1350,2100,0.3,0.06,'sine',0.05); },
  die:()=>{ tone(520,110,0.28,0.3,'triangle'); noise(2600,400,0.25,0.25); },
  laugh:()=>{ [0,0.13,0.26,0.39].forEach((d,i)=>tone(260-i*22,190-i*18,0.1,0.2,'sawtooth',d)); },
  spell:()=>{ tone(300,900,0.35,0.13,'triangle'); tone(452,1350,0.35,0.09,'sine',0.05); },
  splash:()=>{ noise(2600,300,0.45,0.5); noise(700,150,0.5,0.3,'lowpass'); },
  zap:()=>{ noise(4200,500,0.13,0.55,'lowpass'); tone(150,45,0.2,0.4,'sine'); },
  click:()=>tone(520,780,0.07,0.18,'triangle') };
addEventListener('click',e=>{ if(e.target.closest&&e.target.closest('button.btn')) sfx('click'); });

;

// ====================================================================
//  PORTADA · sala de entrenamiento · trazo de hojas · corazones
// ====================================================================
const VERSION='4.3';

// ---------- corazones blancos (vida) ----------
function corazon(x,y,s,lleno){ ctx.save(); ctx.translate(x,y); ctx.lineJoin='round';
  ctx.beginPath(); ctx.moveTo(0,s*0.9);
  ctx.bezierCurveTo(-s*1.25,s*0.05,-s*1.05,-s*0.95,-s*0.48,-s*0.82); ctx.bezierCurveTo(-s*0.18,-s*0.76,0,-s*0.5,0,-s*0.3);
  ctx.bezierCurveTo(0,-s*0.5,s*0.18,-s*0.76,s*0.48,-s*0.82); ctx.bezierCurveTo(s*1.05,-s*0.95,s*1.25,s*0.05,0,s*0.9); ctx.closePath();
  ctx.fillStyle=lleno?'#ffffff':'rgba(0,0,0,0.45)'; ctx.fill();
  ctx.lineWidth=Math.max(2,s*0.2); ctx.strokeStyle=lleno?'#2b1c1c':'rgba(255,255,255,0.55)'; ctx.stroke();
  if(lleno){ ctx.fillStyle='rgba(150,180,215,0.45)'; ctx.beginPath(); ctx.ellipse(s*0.36,s*0.06,s*0.2,s*0.36,0.6,0,7); ctx.fill(); }
  ctx.restore(); }
function drawCorazones(n){ for(let i=0;i<5;i++) corazon(31+i*28,27,12,i<n); }

// ---------- trazo del dedo: deslizar en la pantalla lanza las hojas al instante ----------
const trazo={id:null,x0:0,y0:0,pts:[],fin:0};
const enJuego=()=>state==='play'||state==='level';
function trazoInicio(x,y){ trazo.x0=x; trazo.y0=y; trazo.pts=[[x,y]]; trazo.fin=0; }
function trazoPunto(x,y){ if(trazo.pts.length<24) trazo.pts.push([x,y]); else { trazo.pts.shift(); trazo.pts.push([x,y]); } }
function lanzarHojas(dx,dy){ const d=Math.hypot(dx,dy); aimShot=d>14?[dx/d,dy/d]:null; trazo.fin=performance.now(); wavePress(true); }
(()=>{ let ya=false; const MIN=28;
  cv.addEventListener('pointerdown',e=>{ if(!enJuego()||trazo.id!==null) return; e.preventDefault(); trazo.id=e.pointerId; ya=false; try{ cv.setPointerCapture(e.pointerId); }catch(_){} trazoInicio(e.clientX,e.clientY); });
  cv.addEventListener('pointermove',e=>{ if(e.pointerId!==trazo.id||ya) return; trazoPunto(e.clientX,e.clientY);
    const dx=e.clientX-trazo.x0, dy=e.clientY-trazo.y0; if(Math.hypot(dx,dy)>=MIN){ ya=true; lanzarHojas(dx,dy); trazoPunto(e.clientX+dx*0.6,e.clientY+dy*0.6); } });
  const fin=e=>{ if(e.pointerId===trazo.id){ trazo.id=null; if(!ya) trazo.pts=[]; } };
  cv.addEventListener('pointerup',fin); cv.addEventListener('pointercancel',fin); cv.addEventListener('lostpointercapture',fin); })();
function drawTrazo(){ if(!trazo.fin||trazo.pts.length<2) return; const q=(performance.now()-trazo.fin)/220; if(q>=1){ trazo.fin=0; trazo.pts=[]; return; }
  const P=trazo.pts, n=P.length; ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round'; ctx.globalAlpha=1-q;
  for(const [col,w] of [['#4f9e3a',13],['#d8ff8a',7],['#ffffff',2.5]]){ ctx.strokeStyle=col;
    for(let i=1;i<n;i++){ ctx.lineWidth=Math.max(1,w*(0.2+0.8*i/(n-1))); ctx.beginPath(); ctx.moveTo(P[i-1][0],P[i-1][1]); ctx.lineTo(P[i][0],P[i][1]); ctx.stroke(); } }
  ctx.restore(); }

// ---------- portada ----------
const luciernagas=Array.from({length:26},(_,i)=>({x:(i*0.618)%1,y:0.42+((i*0.377)%1)*0.55,f:0.4+(i%5)*0.17,a:i*2.3}));
function drawPortada(){
  const t=performance.now()/1000, bg=LVBG[2];
  ctx.fillStyle='#0b2327'; ctx.fillRect(0,0,W,H);
  let k=1, bx=0, by=0;
  if(bg&&bg.complete&&bg.naturalWidth){ k=Math.max(W/bg.naturalWidth,H/bg.naturalHeight)*(1.06+0.02*Math.sin(t*0.11));
    bx=(W-bg.naturalWidth*k)*(0.55+0.3*Math.sin(t*0.07)); by=(H-bg.naturalHeight*k)*0.08; ctx.drawImage(bg,bx,by,bg.naturalWidth*k,bg.naturalHeight*k);
  }
  // noche más honda arriba y abajo
  const g=ctx.createLinearGradient(0,0,0,H); g.addColorStop(0,'rgba(3,12,20,0.18)'); g.addColorStop(0.4,'rgba(3,12,20,0)'); g.addColorStop(1,'rgba(3,14,16,0.55)'); ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  if(bg&&bg.naturalWidth) glowDot(bx+bg.naturalWidth*k*0.73,by+bg.naturalHeight*k*0.12,H*(0.17+0.014*Math.sin(t*1.3)),'90,200,190');   // la luna respira
  // neblina que corre sobre el agua
  for(let i=0;i<7;i++){ const w=W*0.5, x=((i*0.29+t*(0.010+0.004*(i%3)))%1.6)*W-W*0.3, y=H*(0.62+0.055*i);
    ctx.save(); ctx.translate(x,y); ctx.scale(1,0.13); const r=ctx.createRadialGradient(0,0,0,0,0,w*0.5); r.addColorStop(0,'rgba(170,225,215,0.13)'); r.addColorStop(1,'rgba(170,225,215,0)'); ctx.fillStyle=r; ctx.beginPath(); ctx.arc(0,0,w*0.5,0,7); ctx.fill(); ctx.restore(); }
  // el pudú guardián sobre su piedra
  const vert=H>W, ph=vert?Math.min(H*0.24,W*0.5):Math.min(H*0.52,W*0.26), px=vert?W*0.5:W*0.76, suelo=vert?H*0.9:H*0.8+Math.sin(t*0.9)*H*0.006;
  glowDot(px,suelo-ph*0.45,ph*0.85,'120,200,150');
  const roca=lvim('ledge',0); if(roca){ const w=ph*1.5, h=w*roca.naturalHeight/roca.naturalWidth; ctx.drawImage(roca,px-w/2,suelo-h*0.2,w,h); }
  const im=frameOf(PI.idle,Math.floor(t*3.2)%4); drawAnim(im,px,suelo+2,ph*(1+0.012*Math.sin(t*2.1)),-1);
  for(const f of luciernagas){ const x=((f.x+Math.sin(t*0.23*f.f+f.a)*0.05+1)%1)*W, y=(f.y+Math.cos(t*0.31*f.f+f.a)*0.045)*H, b=0.5+0.5*Math.sin(t*2.2*f.f+f.a);
    if(b>0.12) glowDot(x,y,4+9*b,'225,255,140'); }
  ctx.fillStyle='rgba(235,245,230,0.6)'; ctx.font='11px Trebuchet MS'; ctx.textAlign='right'; ctx.fillText('versión '+VERSION,W-8,H-7); ctx.textAlign='left';
}

// ---------- sala de entrenamiento ----------
const SALA={ name:'Sala de entrenamiento', sub:'Sala de entrenamiento · prueba todo sin peligro', back:0, build(){
  const m=newMap(34,14), G=11; m.par=999;
  m.start=[4,G]; m.fill(0,0,1,14,'#'); m.fill(33,0,1,14,'#'); m.fill(0,G,34,3,'#');
  m.sign(3,G,'Desliza el dedo en la pantalla: las hojas salen hacia donde dibujas.');
  m.fill(13,8,5,1,'='); m.fill(21,6,5,1,'=');
  m.fill(28,3,1,8,'H'); m.fill(29,4,4,1,'=');
  m.soga(19.5,0,7,0.5,210);
  m.sign(9,G,'Golpea los postes con la espada y las dianas con las hojas.');
  m.exit={x:-60,y:-60};
  m.blancos=[{x:12,y:G,poste:1},{x:24,y:G,poste:1},{x:15.5,y:5.2},{x:9,y:4.4},{x:30.5,y:2}];
  return m; } };
const enSala=()=>!!LV&&LV.n==='sala';
function salaGolpe(o,base,type,pts){ const crit=roll(pts), d=Math.round(base*(crit?CRIT_MULT:1)); o.golpe=18; o.lado=LV.p.x<o.x?1:-1; o.total=(o.total||0)+d;
  sfx(crit?'crit':'hit'); hitstop=crit?5:2; shake=crit?9:4; puff(o.x,o.y-(o.poste?1:0),7,'#fff2c0',{vx:0.1,up:-0.07,g:0.005});
  lvNum(o.x,o.y-(o.poste?2:0.7),d+(crit?'!':''),crit?'crit':type,crit?1.45:1); }
const salaCaja=o=>o.poste?[o.x-0.5,o.y-1.9,o.x+0.5,o.y]:[o.x-0.6,o.y-0.6,o.x+0.6,o.y+0.6];
function salaEspada(box,hit){ for(const o of LV.m.blancos||[]){ const c=salaCaja(o); if(!hit.has(o)&&lvOver(box,c[0],c[1],c[2],c[3])){ hit.add(o); salaGolpe(o,10*(1+0.10*hero.fue),'sword',hero.fue); lvPogo(); } } }
function salaHoja(s,box){ for(const o of LV.m.blancos||[]){ const c=salaCaja(o); if(!s.dead&&lvOver(box,c[0],c[1],c[2],c[3])){ s.dead=true; salaGolpe(o,7*(1+0.15*hero.mag),'leaf',hero.mag); } } }
function salaDibuja(X,Y,T){ for(const o of LV.m.blancos||[]){ if(o.golpe>0) o.golpe--; const g=o.golpe||0, ang=Math.sin(g*0.9)*(g/18)*0.22*(o.lado||1);
    if(o.poste){ const im=lvim('post',0); ctx.save(); ctx.translate(X(o.x),Y(o.y)+3); ctx.rotate(ang); if(im){ const h=T*2.1, w=h*im.naturalWidth/im.naturalHeight; ctx.drawImage(im,-w/2,-h*0.94,w,h); } else lvBox(-T*0.3,-T*1.9,T*0.6,T*1.9,'#8b6236'); ctx.restore(); }
    else { const x=X(o.x), y=Y(o.y)+Math.sin(time*0.05+o.x)*T*0.08; ctx.save(); ctx.translate(x,y); ctx.rotate(ang*2); const r=T*0.55*(1+g*0.008);
      for(const [f,col] of [[1.14,'#3a2410'],[1,'#a5743c'],[0.74,'#f3ead2'],[0.5,'#c8452f'],[0.24,'#f3ead2']]){ ctx.fillStyle=col; ctx.beginPath(); ctx.arc(0,0,r*f,0,7); ctx.fill(); }
      ctx.restore(); } } }

// ---------- el juego se actualiza solo: si hay una versión nueva publicada, la carga desde la portada ----------
function buscarVersion(){
  if(!/github\.io$/.test(location.hostname)) return;
  const tag=[...document.scripts].map(s=>s.getAttribute('src')||'').find(s=>s.indexOf('juego.js?v=')===0); if(!tag) return;
  fetch(location.pathname+'?chk='+Date.now(),{cache:'no-store'}).then(r=>r.text()).then(t=>{ const m=t.match(/juego\.js\?v=(\w+)/); if(!m||tag.endsWith(m[1])||state!=='start') return;
    let ya=null; try{ ya=sessionStorage.getItem('pudu_u'); sessionStorage.setItem('pudu_u',m[1]); }catch(e){ return; }
    if(ya!==m[1]) location.replace(location.pathname+'?u='+m[1]); }).catch(()=>{});
}
buscarVersion(); document.addEventListener('visibilitychange',()=>{ if(!document.hidden) buscarVersion(); });

;

// ====================================================================
//  BARRAS DE VIDA, ENERGÍA Y JEFE
// ====================================================================
const HUDIMG={};
for(const k of ['ecco','trauco']){ const im=new Image(); const src=(typeof ASSETS!=='undefined'&&ASSETS['sprites/ui/'+k+'.webp']); if(src) im.src=src; HUDIMG[k]=im; }
function capsula(x,y,w,h){ const r=h/2; ctx.beginPath(); ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y); ctx.arc(x+w-r,y+r,r,-Math.PI/2,Math.PI/2); ctx.lineTo(x+r,y+h); ctx.arc(x+r,y+r,r,Math.PI/2,Math.PI*1.5); ctx.closePath(); }
// medallón con la cara: marco dorado doble
function medallon(img,x,y,r,fondo){ ctx.save();
  ctx.shadowColor='rgba(0,0,0,0.55)'; ctx.shadowBlur=8; ctx.shadowOffsetY=2; ctx.fillStyle=fondo; ctx.beginPath(); ctx.arc(x,y,r+3,0,7); ctx.fill(); ctx.shadowColor='transparent';
  if(img&&img.complete&&img.naturalWidth){ ctx.save(); ctx.beginPath(); ctx.arc(x,y,r,0,7); ctx.clip(); ctx.drawImage(img,x-r,y-r,r*2,r*2); ctx.restore(); }
  const g=ctx.createLinearGradient(x,y-r,x,y+r); g.addColorStop(0,'#ffeaa6'); g.addColorStop(0.5,'#d9a441'); g.addColorStop(1,'#8a5a1c');
  ctx.strokeStyle=g; ctx.lineWidth=3.5; ctx.beginPath(); ctx.arc(x,y,r+1,0,7); ctx.stroke();
  ctx.strokeStyle='#2a1a08'; ctx.lineWidth=1.2; ctx.beginPath(); ctx.arc(x,y,r+3.4,0,7); ctx.stroke(); ctx.restore(); }
const HUDS={vida:5,golpe:0,fantasma:100};
// bloque del pudú: cara, nivel, corazones y energía repartida en tiros
function hudEcco(){
  const t=performance.now()/1000, E=player.esencia, full=E>=HEAL_COST;
  if(player.vida<HUDS.vida) HUDS.golpe=26; HUDS.vida=player.vida; if(HUDS.golpe>0) HUDS.golpe--;
  const tiembla=HUDS.golpe>0?Math.sin(HUDS.golpe*1.9)*HUDS.golpe*0.12:0;
  ctx.save();
  // tablilla detrás
  const g=ctx.createLinearGradient(30,0,226,0); g.addColorStop(0,'rgba(10,22,16,0.78)'); g.addColorStop(1,'rgba(10,22,16,0)'); ctx.fillStyle=g; capsula(30,11,200,50); ctx.fill();
  medallon(HUDIMG.ecco,36+tiembla,36,25,'#14301f');
  // nivel
  ctx.fillStyle='#3b6d2f'; ctx.beginPath(); ctx.arc(55,55,9.5,0,7); ctx.fill(); ctx.strokeStyle='#ffe09a'; ctx.lineWidth=1.6; ctx.stroke();
  ctx.fillStyle='#fff'; ctx.font='bold 11px Trebuchet MS'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(hero.lvl,55,55.5);
  // corazones (el último late cuando queda uno)
  for(let i=0;i<5;i++){ const lleno=i<player.vida, late=lleno&&player.vida===1?1+0.14*Math.max(0,Math.sin(t*7)):1; corazon(79+i*25+tiembla,26,11*late,lleno); }
  // energía: cada hoja del medidor es un tiro
  const n=Math.round(ESENCIA_MAX/WAVE_COST), x0=69, w=25, h=10, y=42;
  for(let i=0;i<n;i++){ const x=x0+i*(w+2), q=Math.max(0,Math.min(1,(E-i*WAVE_COST)/WAVE_COST));
    ctx.fillStyle='rgba(4,16,10,0.8)'; capsula(x,y,w,h); ctx.fill();
    if(q>0){ ctx.save(); capsula(x,y,w,h); ctx.clip(); const f=ctx.createLinearGradient(0,y,0,y+h);
      if(q>=1){ f.addColorStop(0,'#efffc2'); f.addColorStop(0.45,'#9be85a'); f.addColorStop(1,'#3f8a2e'); } else { f.addColorStop(0,'#6fae78'); f.addColorStop(1,'#2c5a3c'); }
      ctx.fillStyle=f; ctx.fillRect(x,y,w*q,h); ctx.restore(); }
    ctx.strokeStyle=q>=1?'#e9ffc9':'rgba(200,235,200,0.45)'; ctx.lineWidth=1.3; capsula(x,y,w,h); ctx.stroke(); }
  if(full&&player.vida<5){ const x=x0+n*(w+2)+9, s=1+0.12*Math.sin(t*5); ctx.translate(x,y+h/2); ctx.scale(s,s); ctx.fillStyle='#2f8f63'; ctx.beginPath(); ctx.arc(0,0,8,0,7); ctx.fill(); ctx.strokeStyle='#d8ffe8'; ctx.lineWidth=1.4; ctx.stroke(); ctx.fillStyle='#fff'; ctx.fillRect(-4.5,-1.4,9,2.8); ctx.fillRect(-1.4,-4.5,2.8,9); }
  ctx.restore();
  const d=document.getElementById('t-dash'); if(d){ const o=(state==='play'&&player.dashCD>0)||(state==='level'&&LV&&LV.p.dashCD>0)?'0.45':''; if(d.style.opacity!==o) d.style.opacity=o; }
}
// pastilla con icono y número (semillas, copihues, arena)
function pastilla(x,y,icono,texto){ ctx.save(); ctx.font='bold 12px Trebuchet MS'; const w=ctx.measureText(texto).width+30;
  ctx.fillStyle='rgba(8,20,14,0.72)'; capsula(x,y,w,19); ctx.fill(); ctx.strokeStyle='rgba(217,164,65,0.7)'; ctx.lineWidth=1.2; ctx.stroke();
  const cx=x+12, cy=y+9.5;
  if(icono==='semilla'){ ctx.fillStyle='#ffd964'; ctx.strokeStyle='#8a6414'; ctx.beginPath(); ctx.ellipse(cx,cy,4,6,0.5,0,7); ctx.fill(); ctx.stroke(); }
  else if(icono==='flor'){ ctx.fillStyle='#e0303c'; ctx.beginPath(); ctx.moveTo(cx,cy-6); ctx.quadraticCurveTo(cx+7,cy+3,cx+3,cy+6); ctx.lineTo(cx,cy+4); ctx.lineTo(cx-3,cy+6); ctx.quadraticCurveTo(cx-7,cy+3,cx,cy-6); ctx.fill(); }
  else { ctx.fillStyle='#e8cf87'; ctx.beginPath(); ctx.moveTo(cx-6,cy+5); ctx.quadraticCurveTo(cx,cy-9,cx+6,cy+5); ctx.fill(); }
  ctx.fillStyle='#f6f1dc'; ctx.textBaseline='middle'; ctx.textAlign='left'; ctx.fillText(texto,x+22,y+10); ctx.restore(); return w; }
// barra del Trauco: se llena a medida que se renueva el pacto
function hudTrauco(){
  const t=performance.now()/1000, q=Math.max(0,Math.min(1,equilibrio/EQUIL_WIN));
  if(equilibrio<HUDS.fantasma) HUDS.fantasma=equilibrio; else HUDS.fantasma+=(equilibrio-HUDS.fantasma)*0.06;
  const bx=Math.max(262,W/2-Math.min(340,W*0.36)/2+14), bw=Math.max(120,Math.min(340,W*0.36,W-bx-108)), by=20, bh=15, q0=Math.max(0,Math.min(1,HUDS.fantasma/EQUIL_WIN));
  ctx.save();
  ctx.fillStyle='rgba(6,14,10,0.8)'; capsula(bx-4,by-4,bw+8,bh+8); ctx.fill();
  ctx.save(); capsula(bx,by,bw,bh); ctx.clip();
  ctx.fillStyle='#2b1f38'; ctx.fillRect(bx,by,bw,bh);
  ctx.fillStyle='#fff6c4'; ctx.fillRect(bx,by,bw*q,bh);                       // lo recién ganado destella
  const g=ctx.createLinearGradient(0,by,0,by+bh); g.addColorStop(0,'#d4ffb0'); g.addColorStop(0.45,'#6fce5c'); g.addColorStop(1,'#24702f'); ctx.fillStyle=g; ctx.fillRect(bx,by,bw*q0,bh);
  ctx.fillStyle='rgba(255,255,255,0.28)'; ctx.fillRect(bx,by+2,bw*q,3);
  ctx.strokeStyle='rgba(0,0,0,0.35)'; ctx.lineWidth=1; for(let i=1;i<4;i++){ ctx.beginPath(); ctx.moveTo(bx+bw*i/4,by); ctx.lineTo(bx+bw*i/4,by+bh); ctx.stroke(); }
  ctx.restore();
  const o=ctx.createLinearGradient(0,by,0,by+bh); o.addColorStop(0,'#ffeaa6'); o.addColorStop(1,'#96631f'); ctx.strokeStyle=o; ctx.lineWidth=2.2; capsula(bx-1,by-1,bw+2,bh+2); ctx.stroke();
  if(q>0.02&&q<1) glowDot(bx+bw*q,by+bh/2,9+2*Math.sin(t*6),'210,255,150');
  medallon(HUDIMG.trauco,bx-18,by+bh/2,19,boss.enraged?'#6a1c14':'#2b1f38');
  ctx.font='italic bold 12px Georgia, serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineWidth=3; ctx.strokeStyle='rgba(0,0,0,0.75)'; ctx.fillStyle=boss.enraged?'#ffb19a':'#f6f1dc';
  const s=(boss.enraged?'El Trauco enfurecido':'El pacto del bosque')+'  '+Math.floor(q*100)+'%'; ctx.strokeText(s,bx+bw/2,by+bh+13); ctx.fillText(s,bx+bw/2,by+bh+13);
  ctx.restore();
}

;

// ====================================================================
//  LA COSTA (arte pintado): mar que sube y baja, oleaje, día y noche, y la Pincoya
//  Regla única: la Luna manda el mar. De noche sube; de día se recoge.
// ====================================================================
const esCosta=()=>!!LV&&!!LV.def.costa;
const mez=(a,b,q)=>a+(b-a)*q, sua=(a,b,v)=>ease((v-a)/(b-a));
const hexa=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
const tinte=(a,b,q,al)=>{ const A=hexa(a),B=hexa(b); return 'rgba('+A.map((v,i)=>Math.round(mez(v,B[i],q))).join(',')+','+(al===undefined?1:al)+')'; };
const AIRE_MAX=420, NADA_V=0.062;
MOOD.push({tint:'#4a7d8c',fog:'215,235,240',ray:'255,236,190',leaf:['#f4fbff','#dff1f5','#ffffff'],fly:'190,240,255'});
Object.assign(FOE,{jaiba:{hp:24,w:1.2,h:0.8,xp:11}, gaviota:{hp:18,w:1,h:0.7,xp:10}, medusa:{hp:14,w:0.9,h:0.9,xp:8}});
Object.assign(BICHO_W,{jaiba:2,gaviota:2.4,medusa:1.75});
Object.assign(LV_SPRITES,{pincoya:8,jaiba:4,gaviota:4,medusa:4,conch:2,bote:1,nalca:1,cocha:1,varado:1,rocaA:1,rocaB:1,poste:1,pez:1,burbuja:1,caleuche:1,olag:2,bolon:1,capc:1,dirtc:1,costaA:2,costaB:2});
for(const s of ['pincoya','jaiba','gaviota','medusa','conch','bote','nalca','cocha','varado','rocaA','rocaB','poste','pez','burbuja','caleuche','olag','bolon','capc','dirtc','costaA','costaB']){ LVI[s]=[]; for(let i=0;i<LV_SPRITES[s];i++){ const src=lvAsset('sprites/lv/'+s+'_'+i+'.webp'); if(src){ const im=new Image(); im.src=src; LVI[s][i]=im; } } }
// botones pintados
(()=>{ const pon=(id,n)=>{ const e=document.getElementById(id), src=lvAsset('sprites/ui/btn_'+n+'.webp'); if(!e||!src) return; e.classList.add('arte'); e.style.background='url('+src+') center/100% 100% no-repeat'; }; for(const [a,b] of [['t-atk','atk'],['t-dash','dash'],['t-wave','wave'],['t-heal','heal'],['t-sand','sand'],['stick','base'],['knob','knob']]) pon(a,b); })();
Object.assign(BICHO_VOZ,{jaiba:{aim:'pinza'},gaviota:{rise:'graznido'}});
BICHO.jaiba=(f,p,dx,dy)=>{ if(f.st==='rest') f.st='tired'; BICHO.basilisco(f,p,dx,dy); };
BICHO.gaviota=BICHO.coo;
BICHO.medusa=(f,p)=>{ const sup=lvAguaEn(f.px)+1; if(sup>13.2&&lvSolid(Math.floor(f.px),13)){ f.st='tired'; f.py+=(13-f.py)*0.1; return; } if(f.st==='tired') f.st='idle'; let y=f.y0+Math.sin(f.t*0.022+f.x0)*1.3; if(y<sup) y=sup; f.py+=(y-f.py)*0.08; f.px=f.x0+Math.sin(f.t*0.013+f.x0*2)*0.7; };

// ---------- hora, marea y olas ----------
function marInicia(){ const C=LV.def.costa; if(!C) return; LV.hora=C.ini; LV.noche=nocheDe(C.ini); LV.agua=C.baja+(C.modo==='sol'||C.modo==='luna'?(C.alta-C.baja)*LV.noche:0); LV.vAgua=0; LV.ola=null; LV.aire=AIRE_MAX; LV.nada=false; LV.olaT=C.olas?C.olas[0]:0; LV.olaN=0;
  vientoInicia();
  LV.pin=C.pincoya?{x:13.6,y:9,dir:-1,st:'espera',k:0,calma:0,fase:1,cad:0,act:-1,n:0,chorros:[],burb:[],peces:[],frente:0,brillo:0}:null; }
const nocheDe=h=>h<12?1-sua(5,7.5,h):sua(17.5,20,h);
function olaForma(u){ return u<0?0:(u<0.09?ease(u/0.09):(u<0.5?1:1-ease((u-0.5)/0.5))); }
const OLA_L=17, OLA_AVISO=130;
function lvOlaEn(x){ const o=LV.ola; if(!o||o.k<OLA_AVISO) return 0; return olaForma((o.x-x)*o.dir/OLA_L)*o.alto; }
function lvAguaEn(x){ return LV.agua-lvOlaEn(x); }
function olaLanza(dir,cima){ const p=LV.p; LV.ola={k:0,dir,cima,x:0,alto:0}; sfx('resaca'); lvSay('El mar se recoge… ¡viene una ola grande! '+(dir>0?'→→':'←←'),OLA_AVISO); }
const abrigo=(p,dir)=>p.climb||p.soga!==null||[0.8,1.6,2.4].some(d=>lvSolid(Math.floor(p.x-dir*d),Math.floor(p.y-0.4)));
function empuja(p,v){ const nx=p.x+v; if(!lvBoxSolid(nx,p.y)&&nx>0.4&&nx<LV.m.w-0.4) p.x=nx; }
function marPaso(){ const C=LV.def.costa; if(!C) return; const p=LV.p;
  // la hora
  if(C.modo==='sol'||C.modo==='caracola') LV.hora=(C.ini+LV.t*24/C.dia)%24;
  else if(C.modo==='luna'){ const meta=LV.flags.marea?24:12; LV.hora=mez(LV.hora,meta,0.03); if(Math.abs(LV.hora-meta)<0.05) LV.hora=meta; }
  LV.noche=nocheDe(LV.hora%24);
  // la marea
  let meta=C.baja; if(C.modo==='sol'||C.modo==='luna') meta=mez(C.baja,C.alta,LV.noche); else if(C.modo==='caracola') meta=LV.flags.marea?C.alta:C.baja; else if(LV.pin) meta=pinAgua(LV.pin);
  if(LV.ola&&LV.ola.k<OLA_AVISO) meta+=0.55; if(LV.vi.tipo==='norte'&&C.modo!=='luna') meta-=0.8;   // el temporal hincha el mar
  const v0=C.modo==='caracola'?0.045:(LV.pin?0.022:0.03); LV.agua+=lvCl(meta-LV.agua,-v0,v0);
  // el oleaje
  if(C.olas&&!LV.ola&&LV.vi.f==='calma'&&--LV.olaT<=0){ LV.vi.k=Math.min(LV.vi.k,V_CALMA-620); olaLanza([-1,-1,1][LV.olaN++%3],C.cima); LV.olaT=C.olas[1]; }
  const o=LV.ola; if(o){ o.k++; if(o.k===OLA_AVISO){ o.x=p.x-o.dir*20; o.alto=Math.max(1.5,LV.agua-o.cima); sfx('olon'); }
    if(o.k>=OLA_AVISO){ o.x+=o.dir*0.24; if(Math.abs(o.x-p.x)<2) shake=Math.max(shake,4); if((o.x-p.x)*o.dir>OLA_L+20) LV.ola=null;
      const h=lvOlaEn(p.x); if(h>0.5&&p.dash<=0&&p.y>lvAguaEn(p.x)+0.5&&!abrigo(p,o.dir)) empuja(p,o.dir*0.075*Math.min(1,h/2.5)); } }
  // Ecco en el agua
  const agua=lvAguaEn(p.x), antes=LV.nada; LV.nada=p.y-0.85>agua; LV.hondo=p.y-agua;
  if(LV.nada!==antes){ if(LV.nada||p.vy<-0.1){ puff(p.x,agua,12,'#e6fbff',{vx:0.09,up:-0.11,g:0.006}); sfx('chapuzon'); } }
  if(LV.nada){ p.airDash=true; const abierto=C.corriente&&[11,12,13].every(j=>!lvSolid(Math.floor(p.x),j)); if(abierto&&!abrigo(p,-1)) empuja(p,C.corriente); }
  if(p.y-lvPH+0.15>agua&&!hero.don){ LV.aire--; if(LV.t%26===0) puff(p.x+p.face*0.2,p.y-1.1,2,'rgba(220,250,255,0.9)',{vx:0.01,up:-0.05,dn:-0.03,g:-0.0008}); if(LV.aire===130) lvSay('¡Te queda poco aire! Sube a la superficie',90); if(LV.aire<=0){ LV.aire=170; lvHurt(false); } }
  else LV.aire=Math.min(AIRE_MAX,LV.aire+8);
  // la mala luz solo sale de noche
  for(const f of LV.m.foes) if(f.noct){ if(LV.noche>0.6&&!f.salio){ f.salio=true; f.dead=false; f.hp=f.max; f.px=f.x0; f.py=f.y0; puff(f.px,f.py,10,'#c8ffa0'); } else if(LV.noche<0.3&&f.salio){ if(!f.dead) puff(f.px,f.py,10,'#c8ffa0'); f.salio=false; f.dead=true; } }
  vientoPaso();
  if(LV.pin) pinPaso(LV.pin); }
// brazada y flotación: reemplaza la gravedad mientras nada
function marNada(p,up,down){ p.vy+=0.0085; if(p.vy<0) p.vy*=0.955; if(up) p.vy-=0.0165; if(down) p.vy+=0.01; p.vy=lvCl(p.vy,-0.3,down?0.13:0.075); }
function marBrazada(p,jv){ const cerca=LV.hondo<1.75; p.vy=cerca?-jv*0.97:-0.215; p.jumps=cerca?1:0; p.on=false; p.jbuf=0; p.jage=0; p.cut=false; p.ride=undefined; p.climb=false; if(!p.ghost){ sfx(cerca?'jump':'brazada'); puff(p.x,p.y-0.3,4,'rgba(225,250,255,0.9)',{vx:0.05,up:-0.02,dn:0.04,g:-0.0005}); } }
const botePos=(mv,q)=>({x:q.x,y:Math.min(LV.agua+0.02,mv.fondo===undefined?12.7:mv.fondo)});

// ---------- las etapas ----------
const roca=(m,x,y,w)=>m.fill(x,y,w||2,11-y,'#');
STAGES.push(
{ name:'La Costa de los Roqueríos', sub:'Etapa 5 · la Luna manda el mar', back:3, costa:{modo:'sol',ini:8,dia:4300,vientos:['travesia','sur'],baja:12.95,alta:9.7,olas:[1500,2100],cima:4.2}, build(){
  const m=newMap(236,14), G=11; m.par=190; m.start=[2,G]; m.fill(0,13,236,1,'#');
  m.fill(0,G,21,3,'#'); m.sign(5,G,'El mar está perdiendo el equilibrio. De día se recoge; de noche la Luna lo sube.');
  m.sign(11,G,'Cuando el mar se recoge de golpe, viene una ola. ¡Ponte detrás de una roca!'); roca(m,14,9); m.seed([14,7],[15,7],[19,9]);
  m.seed([22,8],[23,8],[22,12],[24,12],[47,12],[49,12],[121,12],[129,12],[141,12]); m.foe('medusa',22,13);
  m.fill(25,G,20,3,'#'); m.sign(27,G,'Con bajamar puedes caminar por el fondo. Con pleamar se nada: salta para dar brazadas y mira tu aire.'); m.foe('jaiba',33,G,{a:29,b:38}); roca(m,40,9); m.seed([31,9],[36,9],[41,7]);
  m.movers.push({x0:46,x1:46.8,y:12,w:3,period:200,flota:true}); m.seed([47,9]);
  m.fill(51,G,20,3,'#'); roca(m,51,9,3); m.checks.push({x:52,y:9}); m.fill(57,7,4,1,'='); m.fill(62,5,3,1,'='); m.seed([58,6],[59,6]); m.flor([104,0]); m.sign(98,G,'Mira la manga: Travesía empuja a la derecha y Puelche a la izquierda. El Sur te levanta.'); m.foe('gaviota',60,4); m.foe('jaiba',65,G,{a:56,b:69});
  // la cueva: de noche se inunda entera
  m.sign(69,G,'La cueva se inunda de noche. Puedes esperar el día… o aguantar la respiración.');
  m.fill(71,G,24,3,'#'); m.fill(74,3,17,7,'#'); m.fill(76,G,13,1,'.'); m.seed([78,10],[82,10],[86,10]); m.foe('luz',82,10,{noct:1}); m.fill(70,8,2,1,'='); m.fill(71,5,2,1,'='); m.flor([82,1]); m.seed([77,2],[87,2]);
  m.fill(95,G,25,3,'#'); roca(m,95,9,3); m.checks.push({x:96,y:9}); m.foe('jaiba',103,G,{a:99,b:107}); roca(m,109,8); m.foe('gaviota',106,4); m.foe('jaiba',115,G,{a:112,b:118}); m.seed([102,8],[109,6],[115,8]);
  // islotes en mar abierto
  m.fill(124,11,3,3,'#'); m.fill(131,10,3,4,'#'); m.movers.push({x0:135.5,x1:138,y:12,w:3,period:320,flota:true}); m.fill(143,9,3,5,'#'); m.fill(150,11,3,3,'#');
  m.foe('medusa',128,13); m.foe('medusa',141,13); m.foe('medusa',148,13); m.foe('gaviota',133,5); m.foe('luz',146,6,{noct:1}); m.seed([125,9],[132,8],[137,9],[144,7],[151,9]); m.flor([147,12]);
  m.fill(157,G,26,3,'#'); roca(m,157,9,3); m.checks.push({x:158,y:9}); m.fill(164,7,5,1,'='); m.foe('jaiba',166,G,{a:162,b:172}); m.foe('gaviota',170,4); roca(m,175,9); m.foe('jaiba',180,G,{a:177,b:181}); m.seed([165,6],[167,6],[176,7]);
  // el muelle viejo
  m.sign(181,G,'El muelle está podrido: no te quedes parado.');
  m.fill(185,10,4,1,'c'); m.fill(191,9,4,1,'c'); m.fill(197,10,4,1,'c'); m.foe('medusa',190,13); m.foe('medusa',196,13); m.seed([187,8],[193,7],[199,8]);
  m.fill(203,G,33,3,'#'); roca(m,203,9,3); m.checks.push({x:204,y:9}); m.foe('jaiba',211,G,{a:207,b:215}); roca(m,217,8); m.foe('jaiba',221,G,{a:220,b:226}); m.foe('gaviota',219,4); m.seed([211,8],[217,6]);
  m.exit={x:231,y:G}; return m; } },
{ name:'El Muelle de las Caracolas', sub:'Etapa 6 · llama a la marea', back:3, costa:{vista:'costaB',modo:'caracola',ini:16.5,dia:6200,vientos:['puelche','sur'],baja:12.95,alta:5.2,olas:[3300,3000],cima:2.6}, build(){
  const m=newMap(196,14), G=11; m.par=230; m.start=[2,G]; const mar=(x,y)=>m.lever(x,y,'marea',{toggle:true}); m.fill(0,13,196,1,'#');
  m.fill(0,G,30,3,'#'); m.sign(5,G,'Golpea la caracola y el mar te oirá: una vez sube, otra vez baja.'); mar(9,G); m.sign(14,G,'Ese acantilado es muy alto para saltarlo. ¿Y si llegas flotando?');
  m.fill(19,4,9,10,'#'); m.seed([12,8],[15,6],[21,2],[23,2],[25,2]); mar(25,4); m.flor([17,9]);
  m.fill(28,G,48,3,'#'); roca(m,30,9,3); m.checks.push({x:31,y:9}); mar(37,G); m.foe('gaviota',34,4);
  // el túnel largo: con el mar arriba no alcanza el aire
  m.sign(40,G,'El túnel es largo: nadie aguanta tanto sin respirar.');
  m.fill(43,0,28,9,'#'); m.foe('jaiba',50,G,{a:46,b:54}); m.foe('jaiba',62,G,{a:58,b:66}); m.seed([48,10],[53,10],[58,10],[64,10]); m.fill(56,7,2,2,'.'); m.flor([56,7]);
  roca(m,74,9,3); m.checks.push({x:75,y:9}); mar(72,G);
  // los botes suben con el agua
  m.sign(73,G,'Los botes flotan: lo que hoy está abajo, con la marea queda arriba.');
  m.movers.push({x0:80,x1:82,y:12,w:3,period:260,flota:true},{x0:88,x1:91,y:12,w:3,period:300,flota:true},{x0:97,x1:100,y:12,w:3,period:280,flota:true});
  m.foe('medusa',86,10); m.foe('medusa',95,10); m.foe('medusa',104,10); m.foe('gaviota',93,2); m.seed([81,8],[90,4],[99,4],[103,4]);
  m.fill(107,5,10,9,'#'); m.checks.push({x:109,y:5}); mar(114,5); m.seed([108,3],[112,3]);
  // la puerta: su palanca está arriba, el paso está abajo
  m.fill(117,G,79,3,'#'); mar(121,G); m.sign(119,G,'La palanca de la puerta está en lo alto. Primero sube el mar.');
  m.fill(125,4,5,1,'='); m.lever(127,4,'p1'); m.flor([129,2]); m.foe('luz',131,5,{noct:1}); m.seed([126,3],[122,8]);
  m.fill(133,0,1,G,'D','p1'); m.fill(134,0,2,1,'#');
  roca(m,137,9,3); m.checks.push({x:138,y:9}); m.sign(141,G,'Los dueños del muelle no quieren visitas.');
  m.foe('jaiba',148,G,{a:144,b:154}); m.foe('gaviota',151,4,{g:'am6'}); m.foe('jaiba',159,G,{a:155,b:163}); m.foe('gaviota',160,5,{g:'am6'}); m.fill(150,7,4,1,'='); roca(m,154,9); m.seed([151,6],[154,7]);
  m.fill(166,0,1,G,'D','am6'); m.arenas.push('am6');
  roca(m,172,9); m.foe('jaiba',178,G,{a:175,b:183}); m.seed([172,7],[178,8]);
  m.exit={x:190,y:G}; return m; } },
{ name:'La Noche del Caleuche', sub:'Etapa 7 · caminos de luna', back:3, costa:{vista:'costaB',espejo:1,modo:'luna',ini:12,vientos:['norte','travesia'],baja:12.8,alta:10.4,cima:4,corriente:-0.05}, build(){
  const m=newMap(262,14), G=11; m.par=230; m.start=[2,G]; const luna=(x,y)=>m.lever(x,y,'marea',{toggle:true});
  m.fill(0,G,18,3,'#'); m.sign(5,G,'Esta caracola llama a la Luna. Cuando ella sale, su reflejo se puede pisar.'); luna(11,G); m.sign(14,G,'Aquí la corriente arrastra: nadando no se llega.');
  m.fill(20,9,5,1,'L'); m.fill(28,8,4,1,'L'); m.fill(35,9,5,1,'L'); m.seed([22,8],[30,7],[37,8]); m.foe('medusa',26,13); m.foe('medusa',33,13);
  m.fill(43,G,22,3,'#'); roca(m,43,9,3); m.checks.push({x:44,y:9}); m.foe('jaiba',52,G,{a:48,b:57}); luna(60,G); m.foe('luz',55,6,{noct:1});
  // bloques de sol: rocas que solo se secan de día
  m.sign(62,G,'Hay rocas que solo el Sol endurece, y caminos que solo la Luna dibuja.');
  m.fill(67,9,4,1,'S'); m.fill(74,8,3,1,'S'); m.fill(80,8,3,1,'#'); luna(81,8); m.fill(86,7,4,1,'L'); m.fill(93,8,4,1,'L'); m.seed([69,8],[75,7],[88,6],[95,7]); m.flor([81,4]); m.foe('gaviota',84,3); m.foe('medusa',78,13); m.foe('medusa',91,13);
  m.fill(100,G,20,3,'#'); roca(m,100,9,3); m.checks.push({x:101,y:9}); m.foe('jaiba',109,G,{a:105,b:114}); roca(m,115,8); m.seed([109,8],[115,6]);
  // el Caleuche
  m.sign(118,G,'Se oye música en la niebla… El Caleuche solo recoge a quien lo espera de noche.'); luna(112,G);
  m.movers.push({x0:121,x1:160,y:9,w:12,period:1500,skin:'caleuche'}); m.seed([132,6],[140,5],[148,6],[156,5]); m.flor([147,3]); m.foe('luz',138,5,{noct:1}); m.foe('luz',152,5,{noct:1}); m.foe('gaviota',144,2);
  m.fill(174,G,22,3,'#'); roca(m,174,9,3); m.checks.push({x:175,y:9}); m.foe('jaiba',182,G,{a:178,b:186}); luna(190,G); m.foe('gaviota',185,4); m.seed([182,8]);
  // alternar en el camino: sol, luna, sol
  m.sign(192,G,'Las hojas también despiertan a las caracolas, incluso de lejos.');
  m.fill(198,9,3,1,'S'); m.fill(204,8,3,1,'#'); luna(205,8); m.fill(209,8,3,1,'L'); m.fill(214,8,3,1,'#'); luna(215,8); m.fill(219,8,3,1,'S'); m.fill(224,8,3,1,'#'); luna(225,8); m.fill(229,8,4,1,'L');
  m.seed([199,8],[210,7],[220,7],[231,7]); m.flor([215,4]); m.foe('medusa',202,13); m.foe('medusa',212,13); m.foe('medusa',222,13); m.foe('luz',218,5,{noct:1});
  m.fill(235,G,27,3,'#'); roca(m,235,9,3); m.checks.push({x:236,y:9}); m.foe('jaiba',243,G,{a:239,b:250}); m.foe('jaiba',248,G,{a:240,b:251}); m.seed([243,8],[248,8]);
  m.sign(253,G,'Una mujer canta al otro lado. El mar entero la escucha.'); m.exit={x:257,y:G}; return m; } },
{ name:'El Baile de la Pincoya', sub:'Etapa 8 · devuélvele el canto', back:3, costa:{vista:'costaB',modo:'pincoya',ini:18.7,baja:11.8,alta:5.9,cima:4,pincoya:true}, build(){
  // una bahía: dos roqueríos, dos cumbres y, al medio, la poza donde ella baila
  const m=newMap(28,14), G=11; m.par=180; m.start=[2,G]; m.checks.push({x:3,y:G});
  m.fill(0,G,11,3,'#'); m.fill(16,G,12,3,'#'); m.fill(11,13,5,1,'#');
  roca(m,4,8,3); roca(m,20,8,3); m.fill(7,5,3,1,'='); m.fill(17,5,3,1,'=');
  m.movers.push({x0:11.7,x1:12.3,y:12,w:3,period:320,flota:true});
  m.fill(24,0,1,G,'D','pin'); m.exit={x:26,y:G};
  m.conchas=[{x:8,y:G},{x:21,y:8},{x:5,y:8},{x:8,y:5},{x:18,y:5},{bote:0}];
  m.flor([5,4],[21,4],[13,4]); m.seed([1,8],[10,8],[17,8],[22,6]); return m; } }
);

// ====================================================================
//  LA PINCOYA: una sola regla. Golpea la caracola que brilla.
//  Tres bailes de tres caracolas; en cada baile el mar sube y queda menos tierra.
// ====================================================================
const PIN_ACT=[null,[0,1,2],[1,3,4],[3,4,5]], PIN_AGUA=[0,11.8,8.9,5.9], PIN_HORA=[0,18.7,20.4,23.6], PIN_A=3.6, PIN_B=23.6, PIN_C=13.6;
const PIN_DICE=[null,'Primer baile: golpea la caracola que brilla','Segundo baile: el mar sube. Cuando venga la ola, súbete a lo alto','Último baile: queda poca tierra. El bote flota y te cruza'];
const pinAgua=P=>P.st==='paz'?PIN_AGUA[1]:PIN_AGUA[P.fase];
function pinVa(P,st){ P.st=st; P.k=0; }
function conPos(i){ const c=LV.m.conchas[i]; if(c.bote===undefined) return c; const q=lvMoverPos(LV.m.movers[c.bote],LV.t); return {x:q.x+1,y:q.y}; }
function pinToca(box){ const P=LV.pin; if(!P||P.act<0||P.toca>0) return false; const c=conPos(P.act); if(!lvOver(box,c.x-0.4,c.y-1.5,c.x+1.4,c.y+0.2)) return false;
  P.toca=30; P.cad++; P.eco={x:c.x+0.5,y:c.y-0.6}; P.act=-1; P.chorros=[]; sfx('caracola'); sfx('canto'); puff(c.x+0.5,c.y-0.6,24,'#ffe9b8',{vx:0.13,up:-0.1,g:0.002}); player.esencia=Math.min(100,player.esencia+15); P.calma=((P.fase-1)*3+P.cad)/9*100; lvNum(c.x+0.5,c.y-1.5,((P.fase-1)*3+P.cad)+' de 9','pact',1.2); pinVa(P,'escucha'); return true; }
function pinPaso(P){ const p=LV.p; P.k++; if(P.toca>0) P.toca--; P.x=PIN_C+Math.sin(LV.t*0.012)*0.5; if(P.st!=='paz') P.dir=p.x<P.x?-1:1;
  if(p.atk>2&&p.atk<16) pinToca(lvSwordBox()); for(const s of LV.shots) if(!s.dead&&pinToca([s.x-0.4,s.y-0.5,s.x+0.4,s.y+0.5])) s.dead=true;
  LV.hora+=((P.st==='paz'?30.6:PIN_HORA[P.fase])-LV.hora)*0.012; LV.noche=nocheDe(LV.hora%24);
  P.brillo+=((P.st==='escucha'||P.st==='paz'?1:0)-P.brillo)*0.06;
  if(P.st==='espera'){ if(p.x>PIN_A){ pinVa(P,'sube'); sfx('canto'); lvSay('«El mar está enojado, Ecco, y yo bailo su enojo.»',170); } return; }
  if(P.st==='paz') return;
  // ella escucha: nadie ataca mientras suena el canto
  if(P.st==='escucha'){ if(P.k%10===0) sfx('perla'); if(P.k<95) return; if(P.cad<3){ P.act=PIN_ACT[P.fase][P.cad]; pinVa(P,'danza'); return; }
    if(P.fase>=3){ pinVa(P,'paz'); LV.ola=null; LV.flags.pin=true; sfx('win'); if(!hero.don){ hero.don=1; saveHero(); } lvSay('La Pincoya se da vuelta y baila mirando al mar. Vuelve la abundancia.',280); return; }
    P.fase++; P.cad=0; pinVa(P,'sube'); sfx('canto'); shake=8; lvSay(PIN_DICE[P.fase],230); return; }
  if(P.st==='sube'){ if(P.k>170){ if(P.fase===1) lvSay(PIN_DICE[1],200); P.act=PIN_ACT[P.fase][P.cad]; pinVa(P,'danza'); } return; }
  if(P.st==='danza'){ if(P.k>[0,115,100,85][P.fase]){ P.at=(P.at||0)+1; pinVa(P,P.fase===1?'chorros':(P.fase===2?'ola':(P.at%2?'chorros':'ola'))); } }
  else if(P.st==='chorros'){ if(P.k===1){ for(const d of [0,-5.5,5.5]){ const x=p.x+d; if(x>1&&x<PIN_B) P.chorros.push({x,k:0}); } sfx('resaca'); if(!P.dijo){ P.dijo=1; lvSay('Donde el agua hierve revienta un chorro: ¡muévete!',130); } } if(P.k>110) pinVa(P,'danza'); }
  else if(P.st==='ola'){ if(P.k===1){ P.lado=-(P.lado||1); olaLanza(P.lado,P.fase===2?5.7:4.9); } if(P.k>240&&!LV.ola) pinVa(P,'danza'); }
  for(const c of P.chorros){ c.k++; if(c.k===56){ shake=Math.max(shake,6); sfx('chorro'); } if(c.k>58&&c.k<80&&Math.abs(p.x-c.x)<0.72&&p.dash<=0) lvHurt(false,c.x); } P.chorros=P.chorros.filter(c=>c.k<92); }
function pezEn(z){ const q=lvCl((z.k-30)/52,0,1), b=Math.min(LV.agua,G_PIN); return {x:mez(z.x0,z.x1,q),y:b-Math.sin(q*Math.PI)*z.alto,a:Math.atan2(-Math.cos(q*Math.PI)*z.alto*Math.PI,(z.x1-z.x0))}; }
const G_PIN=11;

// ====================================================================
//  DIBUJO DE LA COSTA
// ====================================================================
// pasto mojado y roca gris: mismas texturas del bosque, otro color
function arenaTex(im,s){ return lvim(s+'c',0)||im; }
// ---------- los vientos de Chiloé ----------
// Travesía empuja a la derecha, Puelche a la izquierda, el Sur levanta y el Norte trae el temporal
const VIENTOS={ travesia:{n:'TRAVESÍA',d:1,t:340,say:'Sopla la Travesía →→ corre y salta a favor'}, puelche:{n:'PUELCHE',d:-1,t:340,say:'←← Sopla el Puelche: cúbrete tras una roca o avanza a saltos'},
  sur:{n:'SUR',d:0,t:380,say:'↑↑ Viento Sur: salta, que te levanta'}, norte:{n:'NORTE',d:1,t:640,say:'¡Temporal del Norte! Busca una roca y esquiva los rayos'} };
const V_CALMA=780, V_AVISO=100;
const bajoTecho=p=>{ const i=Math.floor(p.x); for(let j=Math.floor(p.y)-2;j>=Math.max(0,Math.floor(p.y)-9);j--) if(lvSolid(i,j)) return true; return false; };
function vientoInicia(){ LV.vi={i:-1,k:0,f:'calma',tipo:null}; LV.fx0=0; LV.soplo=0; LV.alza=1; LV.gris=0; LV.rayo=null; }
function vientoPaso(){ const V=LV.vi, L=LV.def.costa.vientos, p=LV.p; let meta=0, sube=0, gris=0;
  if(L&&!LV.pin){ if(!(V.f==='calma'&&LV.ola)) V.k++; if(V.f==='calma'&&V.k>V_CALMA){ V.i++; V.tipo=L[V.i%L.length]; V.f='aviso'; V.k=0; if(V.i<L.length) lvSay(VIENTOS[V.tipo].say,150); sfx('soplo'); }
    else if(V.f==='aviso'&&V.k>V_AVISO){ V.f='sopla'; V.k=0; }
    else if(V.f==='sopla'&&V.k>VIENTOS[V.tipo].t){ V.f='calma'; V.k=0; V.tipo=null; } }
  const D=V.tipo&&VIENTOS[V.tipo]; if(D&&V.f==='sopla'){ meta=V.tipo==='norte'?(Math.sin(V.k*0.021)>0?1:-1):D.d; if(V.tipo==='sur') sube=1; }
  if(D&&V.tipo==='norte') gris=1; if(V.f==='aviso'&&D){ meta=D.d*0.25; }
  LV.fx0+=(meta-LV.fx0)*0.045; LV.sube=(LV.sube||0)+(sube-(LV.sube||0))*0.05; LV.gris+=(gris-LV.gris)*0.025; LV.soplo=Math.max(Math.abs(LV.fx0),LV.sube)*0.8+LV.gris*0.5;
  const dentro=bajoTecho(p); LV.alza=dentro?1:1-0.45*LV.sube;
  if(Math.abs(LV.fx0)>0.15&&!dentro&&!LV.nada&&p.dash<=0&&!abrigo(p,Math.sign(LV.fx0))) empuja(p,LV.fx0*(p.on?0.026:0.046));
  if(LV.sube>0.5&&!p.on&&!dentro&&!LV.nada&&LV.t%7===0) puff(p.x+rnd(-0.4,0.4),p.y,1,'rgba(235,250,250,0.8)',{vx:0.01,up:-0.09,dn:-0.05,g:-0.001});
  for(const s of LV.shots) s.x+=LV.fx0*0.03;
  // rayos del temporal: avisan en el suelo y caen
  if(V.tipo==='norte'&&V.f==='sopla'&&!LV.rayo&&V.k%230===110&&!dentro) LV.rayo={k:0,x:p.x+rnd(-1.5,1.5)+p.vx*20,s:Math.floor(rnd(1,900))};
  const r=LV.rayo; if(r){ r.k++; if(r.k===62){ sfx('thunder'); shake=12; if(Math.abs(p.x-r.x)<0.8&&!dentro) lvHurt(false,r.x); } if(r.k>84) LV.rayo=null; } }
function dibViento(X,Y,T){ const w=view.dw, h=view.dh, x0=view.ox, y0=view.oy, f=LV.fx0, s=LV.sube||0, g=LV.gris||0;
  if(g>0.02){ ctx.fillStyle='rgba(22,30,40,'+(0.42*g).toFixed(3)+')'; ctx.fillRect(x0,y0,w,h); const inc=0.2+f*0.5; ctx.strokeStyle='rgba(205,222,230,'+(0.42*g).toFixed(3)+')'; ctx.lineWidth=1.3; ctx.beginPath();
    for(let k=0;k<120;k++){ const u=(lvRnd(k,41)+time*0.03*(0.8+lvRnd(k,42)*0.4))%1, x=x0+(((lvRnd(k,43)*1.7-0.35)*w+u*inc*h-LV.cam.x*T)%(w*1.3)+w*1.3)%(w*1.3)-w*0.15, y=y0+u*h*1.1-h*0.06, l=h*(0.04+lvRnd(k,44)*0.05); ctx.moveTo(x,y); ctx.lineTo(x+inc*l,y+l); } ctx.stroke(); }
  // rachas: trazos largos y hojas de arrayán arrastradas
  const F=Math.max(Math.abs(f),s); if(F>0.06){ const d=f<0?-1:1; ctx.lineCap='round'; for(let k=0;k<7;k++){ const u=(lvRnd(k,51)+time*0.013*(1+lvRnd(k,52)))%1, a=F*Math.sin(u*Math.PI)*0.6, L=T*(2.2+lvRnd(k,53)*3); ctx.strokeStyle='rgba(240,248,248,'+a.toFixed(3)+')'; ctx.lineWidth=1+lvRnd(k,54)*1.8; ctx.beginPath();
        if(s>Math.abs(f)){ const x=x0+lvRnd(k,55)*w, y=y0+h*(1.1-u*1.3); ctx.moveTo(x,y); ctx.bezierCurveTo(x+T*0.6,y-L*0.35,x-T*0.6,y-L*0.7,x+T*0.15,y-L); }
        else { const x=x0+(d>0?u*1.3-0.15:1.15-u*1.3)*w, y=y0+lvRnd(k,55)*h*0.9; ctx.moveTo(x,y); ctx.bezierCurveTo(x-d*L*0.35,y-T*0.4,x-d*L*0.7,y+T*0.3,x-d*L,y-T*0.05); if(k%4===0) ctx.bezierCurveTo(x-d*L*1.1,y-T*0.6,x-d*L*0.85,y-T*0.6,x-d*L*0.9,y-T*0.25); } ctx.stroke(); }
    for(let k=0;k<5;k++){ const u=(lvRnd(k,61)+time*0.009*(1+lvRnd(k,62)))%1; let x,y; if(s>Math.abs(f)){ x=x0+lvRnd(k,63)*w+Math.sin(u*14+k)*T*0.6; y=y0+h*(1.1-u*1.25); } else { x=x0+(d>0?u*1.2-0.1:1.1-u*1.2)*w; y=y0+(lvRnd(k,63)*0.85+0.05*Math.sin(u*17+k))*h; } ctx.save(); ctx.translate(x,y); ctx.rotate(time*0.13+k); ctx.globalAlpha=Math.min(1,F*1.2); ctx.fillStyle=['#5f7d3a','#8a9a48','#3f5f34'][k%3]; ctx.beginPath(); ctx.moveTo(-T*0.14,0); ctx.quadraticCurveTo(0,-T*0.11,T*0.16,0); ctx.quadraticCurveTo(0,T*0.09,-T*0.14,0); ctx.fill(); ctx.restore(); } }
  const r=LV.rayo; if(r){ const x=X(r.x), gy=lvRayoSuelo(r.x,Y); if(r.k<62) lvDrawAviso(x,y0,T,r.k/62,r.s,gy,r.k); else { lvDrawRayo(x,r.x,y0,h,T,Y,r.k-62,r.s,r.s%3); if(r.k<70){ ctx.fillStyle='rgba(225,238,250,'+(0.3*(1-(r.k-62)/8)).toFixed(2)+')'; ctx.fillRect(x0,y0,w,h); } } } }
// manga de viento en cada fogata: muestra para dónde sopla
function dibManga(c,X,Y,T){ const x=X(c.x-0.35), y=Y(c.y), f=LV.fx0||0, s=LV.sube||0, F=Math.min(1,Math.max(Math.abs(f),s)); ctx.save(); pinta('poste',0,x,y+T*0.12,T*1.45); ctx.translate(x+T*0.05,y-T*2.4); let a=s>Math.abs(f)?-Math.PI/2:mez(Math.PI/2,f<0?Math.PI:0,F); if(f<0&&s<=Math.abs(f)) a=mez(Math.PI/2,Math.PI,F);
  const L=T*1.5, n=6, P=[], dx=Math.cos(a), dy=Math.sin(a); for(let k=0;k<=n;k++){ const q=k/n, o=Math.sin(time*(0.08+F*0.22)-k*0.9)*T*0.12*q*(0.3+F); P.push([dx*L*q-dy*o,dy*L*q+dx*o,T*(0.2-0.1*q)]); }
  for(let k=0;k<n;k++){ const A=P[k],B=P[k+1]; ctx.fillStyle=k%2?'#efe6d2':'#b8402f'; ctx.strokeStyle='#2c1a14'; ctx.lineWidth=1.2; ctx.beginPath(); ctx.moveTo(A[0]-dy*A[2],A[1]+dx*A[2]); ctx.lineTo(B[0]-dy*B[2],B[1]+dx*B[2]); ctx.lineTo(B[0]+dy*B[2],B[1]-dx*B[2]); ctx.lineTo(A[0]+dy*A[2],A[1]-dx*A[2]); ctx.closePath(); ctx.fill(); ctx.stroke(); } ctx.restore(); }

// ---------- piedras: ninguna es igual a otra ----------
function piedraRuta(g,cx,cy,rx,ry,sem,n){ n=n||8; const P=[]; for(let q=0;q<n;q++){ const a=(q+lvRnd(sem,q)*0.55)/n*6.283, k=0.76+lvRnd(q,sem+3)*0.36; P.push([cx+Math.cos(a)*rx*k,cy+Math.sin(a)*ry*k]); } g.beginPath(); g.moveTo((P[0][0]+P[n-1][0])/2,(P[0][1]+P[n-1][1])/2); for(let q=0;q<n;q++){ const a=P[q], b=P[(q+1)%n]; g.quadraticCurveTo(a[0],a[1],(a[0]+b[0])/2,(a[1]+b[1])/2); } g.closePath(); }
const GRISES=[['#8f9a9b','#5d686b','#2c3438'],['#a09a90','#6b655e','#332f2d'],['#77858c','#48555c','#20292e'],['#8a8f84','#59605a','#2a302d'],['#6f6a70','#474349','#211f25']];
function piedra(g,cx,cy,rx,ry,sem,musgo){ const C=GRISES[Math.floor(lvRnd(sem,71)*5)], gr=g.createLinearGradient(cx-rx*0.4,cy-ry,cx+rx*0.4,cy+ry); gr.addColorStop(0,C[0]); gr.addColorStop(0.5,C[1]); gr.addColorStop(1,C[2]); piedraRuta(g,cx,cy,rx,ry,sem); g.fillStyle=gr; g.fill(); g.strokeStyle='rgba(16,20,22,0.8)'; g.lineWidth=Math.max(0.8,Math.min(rx,ry)*0.09); g.stroke();
  g.save(); g.clip(); g.fillStyle='rgba(235,245,245,0.32)'; g.beginPath(); g.ellipse(cx-rx*0.25,cy-ry*0.62,rx*0.5,ry*0.2,-0.15,0,7); g.fill(); if(lvRnd(sem,72)>0.55){ g.strokeStyle='rgba(225,228,220,0.35)'; g.lineWidth=ry*0.09; g.beginPath(); g.moveTo(cx-rx,cy+ry*(lvRnd(sem,73)-0.4)); g.quadraticCurveTo(cx,cy-ry*0.3,cx+rx,cy+ry*(lvRnd(sem,74)-0.2)); g.stroke(); }
  if(musgo&&lvRnd(sem,75)>0.35){ g.fillStyle='#56702c'; g.beginPath(); g.ellipse(cx,cy-ry*0.85,rx*0.85,ry*0.34,0,0,7); g.fill(); g.fillStyle='#7f9a3c'; g.beginPath(); g.ellipse(cx-rx*0.2,cy-ry*0.95,rx*0.5,ry*0.2,0,0,7); g.fill(); } g.restore(); }
function piedraYa(cx,cy,rx,ry,sem,musgo){ const id=lvMod(sem,40), key='piedra'+id+(musgo?'m':''); let c=VC[key]; if(!c){ c=document.createElement('canvas'); c.width=c.height=96; piedra(c.getContext('2d'),48,50,36,32,id*13+5,musgo); VC[key]=c; } { const R=lvim(id%2?'rocaA':'rocaB',0); if(R){ const w=rx*2.7, h=w*R.naturalHeight/R.naturalWidth; ctx.save(); ctx.translate(cx,cy); ctx.rotate((lvRnd(id,3)-0.5)*0.5); if(id%3===0) ctx.scale(-1,1); ctx.drawImage(R,-w/2,-h/2,w,h); ctx.restore(); return; } } ctx.drawImage(c,cx-rx*48/36,cy-ry*50/32,rx*96/36,ry*96/32); }
// playa de bolones: franja de 12 casillas pintada una vez
function bolones(){ if(VC.bolones) return VC.bolones; const u=96, c=document.createElement('canvas'); c.width=u*12; c.height=u*2; const g=c.getContext('2d'), W0=c.width;
  const gr=g.createLinearGradient(0,u*0.45,0,u*2); gr.addColorStop(0,'rgba(44,50,50,1)'); gr.addColorStop(0.55,'rgba(36,40,42,0.95)'); gr.addColorStop(1,'rgba(30,34,36,0)'); g.fillStyle=gr; g.fillRect(0,u*0.55,W0,u*1.45);
  const L=[]; for(let k=0;k<330;k++){ const f=lvRnd(k,81), y=u*(0.5+Math.pow(f,0.8)*1.1), gde=lvRnd(k,82), r=u*(0.045+Math.pow(gde,3)*0.2)*(1-0.25*f); L.push([lvRnd(k,83)*W0,y+(lvRnd(k,84)-0.5)*u*0.12,r*(1.05+lvRnd(k,85)*0.7),r*(0.65+lvRnd(k,86)*0.35),k]); } L.sort((a,b)=>a[1]-b[1]);
  for(const [x,y,rx,ry,k] of L){ g.globalAlpha=lvCl((u*1.75-y)/(u*0.45),0,1); for(const d of [-W0,0,W0]) if(x+d>-u&&x+d<W0+u) piedra(g,x+d,y,rx,ry,k); } g.globalAlpha=1;
  for(let k=0;k<16;k++){ const x=lvRnd(k,91)*W0, y=u*(0.62+lvRnd(k,92)*0.35); g.fillStyle=['#e9e2d2','#c9b8c4','#7a8fa3'][k%3]; g.beginPath(); g.ellipse(x,y,u*0.05,u*0.033,lvRnd(k,93)*3,0,7); g.fill(); }   // conchitas
  c.u=u; return VC.bolones=c; }
function dibBolones(i,j,x,y,T){ const B=lvim('bolon',0); if(!B) return; const k=Math.min(2,DPR||1), u=Math.max(8,Math.round(T*k)), key='bol'+u; let c=VC[key]; const q=B.naturalWidth/15;
  if(!c){ c=document.createElement('canvas'); c.width=u*15; c.height=Math.round(u*(B.naturalHeight-82+0.75*q)/q); const g=c.getContext('2d'); g.imageSmoothingQuality='high'; g.drawImage(B,0,82-0.75*q,B.naturalWidth,B.naturalHeight-82+0.75*q,0,0,c.width,c.height); VC[key]=c; }
  ctx.drawImage(c,lvMod(i,15)*u,0,u,c.height,x,y-T*0.75,T+0.8,c.height/u*T);
  // en los extremos las piedras siguen bajando con la pendiente, sin corte recto
  for(const s of [-1,1]){ const q=i+s; if(q<0||q>=LV.m.w||lvChar(q,j)==='#') continue; const ex=s<0?x:x+T, n=8, H=LV.m.h-j; ctx.save(); ctx.beginPath(); ctx.moveTo(ex-s*T*0.1,y-T*0.05); for(let k=0;k<=n;k++){ const f=0.05+k/n*(H-0.05); ctx.lineTo(ex-s*lvProfile(i,s,j+f)*T,y+f*T); } ctx.lineTo(ex-s*T*0.1,y+H*T); ctx.closePath(); ctx.clip(); for(let v=1;v<=3;v++) ctx.drawImage(c,lvMod(i+s*v,15)*u,0,u,c.height,x+s*v*T,y-T*0.75,T+0.8,c.height/u*T); ctx.restore(); } }
// adornos de orilla: bloques grandes sueltos, cochayuyo, nalcas y troncos varados
function pinta(n,i,cx,pie,ancho,gira,vuelta){ const im=lvim(n,i); if(!im) return; const h=ancho*im.naturalHeight/im.naturalWidth; ctx.save(); ctx.translate(cx,pie); if(gira) ctx.rotate(gira); if(vuelta) ctx.scale(-1,1); ctx.drawImage(im,-ancho/2,-h,ancho,h); ctx.restore(); }
function costaFilo(X,Y,T,i0,i1){ const m=LV.m, n=LV.noche; ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round'; for(let j=1;j<m.h;j++) for(let i=i0;i<=i1;i++){ const pisa=q=>{ const a=lvChar(q,j), b=lvChar(q,j-1); return (a==='#'||a==='=')&&b!=='#'&&b!=='='&&q>=0&&q<m.w; }; if(!pisa(i)||(i>i0&&pisa(i-1))) continue; let k=i; while(k<=i1&&pisa(k)) k++; const L=[]; for(let q=0;q<=(k-i)*2;q++) L.push([X(i+q/2),Y(j)+T*(0.035+(lvRnd(i*2+q,j+191)-0.5)*0.15)]); const dib=()=>{ ctx.beginPath(); L.forEach((v,q)=>{ if(!q) return ctx.moveTo(v[0],v[1]); const u=L[q-1]; ctx.quadraticCurveTo(u[0],u[1],(u[0]+v[0])/2,(u[1]+v[1])/2); }); ctx.stroke(); };
    ctx.strokeStyle='rgba(12,18,20,0.4)'; ctx.lineWidth=T*0.24; ctx.save(); ctx.translate(0,T*0.13); dib(); ctx.restore(); ctx.strokeStyle=j>=11?tinte('#e9dfc0','#a9c4dc',n,0.62):tinte('#d8ea9a','#a8d6b4',n,0.6); ctx.lineWidth=T*0.075; dib(); } ctx.restore(); }
function costaAdorno(X,Y,T,i0,i1){ const m=LV.m, v=(LV.fx0||0), cerca=(i,j)=>[...m.signs,...m.levers,...m.checks,...m.seeds].some(q=>Math.abs(q.x-i)<2&&Math.abs(q.y-j)<2.5);
  for(let j=1;j<Math.min(m.h-2,11);j++) for(let i=i0;i<=i1;i++){ if(lvChar(i,j)!=='#'||lvChar(i,j+1)==='#') continue; for(const s of [-1,1]) if(i+s>=0&&i+s<m.w&&lvChar(i+s,j)!=='#'&&lvChar(i,j-1)==='#'){ pinta('rocaB',0,X(i+0.5+s*0.45),Y(j+1)+T*0.42,T*1.5,s*0.25,s>0); pinta('rocaB',0,X(i+0.5+s*1.15),Y(j+1)+T*0.34,T*1.35,s*0.2,s<0); pinta('rocaA',0,X(i+0.5+s*0.6),Y(j+0.55)+T*0.1,T*1.1,s*0.5,s<0); } }
  // techos de cueva: rocas colgando, sin borde recto
  for(let i=i0-1;i<=i1;i++) for(let j=1;j<m.h-1;j++) if(lvChar(i,j)==='#'&&lvChar(i,j-1)==='#'&&lvChar(i,j+1)==='.'){ const r=lvRnd(i,j+181), w=T*(1.25+r*0.9), im=lvim(r>0.5?'rocaA':'rocaB',0); if(!im) continue; const h=w*im.naturalHeight/im.naturalWidth; ctx.save(); ctx.translate(X(i+0.5)+(r-0.5)*T*0.5,Y(j+1)-T*(0.22+lvRnd(i,182)*0.24)); ctx.scale(r>0.7?-1:1,-1); ctx.rotate((lvRnd(i,183)-0.5)*0.3); ctx.drawImage(im,-w/2,-h,w,h); ctx.restore(); }
  for(let i=i0-1;i<=i1;i++) for(let j=1;j<m.h;j++){ if(lvChar(i,j)!=='#'||lvChar(i,j-1)!=='.'||lvChar(i-1,j)!=='#'||lvChar(i+1,j)!=='#') continue; const r=lvRnd(i,j+101), x=X(i+0.5), y=Y(j), f=lvRnd(i,120)>0.5;
    if(j>=11){ if(r>0.95) pinta('rocaB',0,x,y+T*0.16,T*(0.9+lvRnd(i,121)*0.7),0,f); else if(r>0.9) pinta('rocaA',0,x,y+T*0.18,T*(1.1+lvRnd(i,121)*0.8),0,f); else if(r<0.03) pinta('cocha',0,x,y+T*0.16,T*(1.1+lvRnd(i,121)*0.5),0,f); else if(r>0.875&&j===11) pinta('varado',0,x,y+T*0.2,T*2,0,f); }
    else if(r>0.84&&!m.conchas&&!cerca(i,j)) pinta('nalca',0,x,y+T*0.12,T*(1.5+lvRnd(i,122)*0.7),v*0.1+Math.sin(time*0.03+i)*0.02,f); } }

// ---------- fondo: cielo cubierto, lomas con bosque, iglesia y palafitos de tejuela ----------
const CIELOS=[[0,'#0a1120','#162236','#2b3b4e','#14222c'],[5,'#121a2a','#2a3444','#4d5560','#22333a'],[6.6,'#5a6a7a','#98999a','#cdb7a4','#4c6266'],[8.5,'#8598a4','#b4c1c5','#dbdfd8','#57757a'],[15,'#7c909c','#a9b9be','#d3d9d3','#506e72'],[17.8,'#66768a','#b0a49c','#d8bd9f','#4b6468'],[19,'#363f54','#70666f','#a57e72','#32434b'],[20.4,'#161e2e','#2b3446','#4a5160','#1a2831'],[24,'#0a1120','#162236','#2b3b4e','#14222c']];
function cielo(h,i){ h=(h%24+24)%24; let k=0; while(k<CIELOS.length-2&&CIELOS[k+1][0]<=h) k++; const A=CIELOS[k], B=CIELOS[k+1]; return tinte(A[i],B[i],(h-A[0])/(B[0]-A[0])); }
const LOMA=(u,s)=>0.5+0.26*Math.sin(u*1.15+s)+0.16*Math.sin(u*2.6+s*2.3)+0.06*Math.sin(u*6.1+s);
let FONDO=null;
function costaFondo(T){ const w=Math.ceil(view.dw), h=Math.ceil(view.dh), q=DPR, sal=FONDO&&(FONDO.lv!==LV||Math.abs(FONDO.cx-LV.cam.x)>0.8||Math.abs(FONDO.cy-LV.cam.y)>0.35);
  if(!FONDO||FONDO.w!==w||FONDO.h!==h||FONDO.q!==q){ FONDO={c:document.createElement('canvas'),w,h,q}; FONDO.c.width=Math.ceil(w*q); FONDO.c.height=Math.ceil(h*q); FONDO.g=FONDO.c.getContext('2d',{alpha:false}); }
  if(FONDO.t===undefined||sal||time-FONDO.t>=4||time<FONDO.t){ const g=FONDO.g; g.setTransform(q,0,0,q,-view.ox*q,-view.oy*q); pintaEn(g,()=>pintaFondo(T)); Object.assign(FONDO,{t:time,cx:LV.cam.x,cy:LV.cam.y,lv:LV}); }
  ctx.drawImage(FONDO.c,view.ox,view.oy,w,h); }
function pintaFondo(T){ const x0=view.ox, y0=view.oy, w=view.dw, h=view.dh, H=(LV.hora%24+24)%24, n=LV.noche, A=LV.def.costa.vista||'costaA', D=lvim(A,0), N=lvim(A,1); if(!D||!N){ ctx.fillStyle='#4c6266'; ctx.fillRect(x0,y0,w,h); return; }
  const vw=w/T, qx=LV.m.w>vw?LV.cam.x/(LV.m.w-vw):0, bh=h*1.1, bw=Math.max(w*1.42,bh*16/9), bx=x0-(bw-w)*qx, by=y0-h*0.03-(LV.cam.y-1)*T*0.06; ctx.save(); if(LV.def.costa.espejo){ ctx.translate(2*x0+w,0); ctx.scale(-1,1); }
  const X1=LV.def.costa.espejo?x0-(bw-w)*(1-qx):bx; if(n<1) ctx.drawImage(D,X1,by,bw,bh); if(n>0){ ctx.globalAlpha=n; ctx.drawImage(N,X1,by,bw,bh); ctx.globalAlpha=1; } ctx.restore();
  const alba=Math.max(0,1-Math.abs(H-6.6)/1.5), ocaso=Math.max(0,1-Math.abs(H-18.4)/1.6), cal=Math.max(alba,ocaso); if(cal>0){ const g=ctx.createLinearGradient(0,y0,0,y0+h*0.75); g.addColorStop(0,'rgba(120,80,130,'+0.2*cal+')'); g.addColorStop(0.6,'rgba(255,150,95,'+0.36*cal+')'); g.addColorStop(1,'rgba(255,150,95,0)'); ctx.fillStyle=g; ctx.fillRect(x0,y0,w,h); }
  const lun=((H+24-18.6)%24)/11.2; if(n>0.25&&lun<=1.02){ const x=x0+w*(LV.def.costa.espejo?0.9-0.42*lun:0.1+0.42*lun), y=y0+h*(0.34-0.2*Math.sin(Math.min(1,lun)*Math.PI)), r=h*0.055; ctx.globalAlpha=n*0.85; glowDot(x,y,r*4.4,'150,185,230'); ctx.globalAlpha=Math.min(1,n*1.3); const mg=ctx.createRadialGradient(x-r*0.3,y-r*0.3,r*0.1,x,y,r); mg.addColorStop(0,'#fbfdf8'); mg.addColorStop(1,'#b9c9d8'); ctx.fillStyle=mg; ctx.beginPath(); ctx.arc(x,y,r,0,7); ctx.fill(); ctx.fillStyle='rgba(135,150,172,0.45)'; for(const [a,b,k] of [[-0.3,0.1,0.22],[0.25,-0.3,0.16],[0.3,0.35,0.13],[-0.1,-0.45,0.1]]){ ctx.beginPath(); ctx.arc(x+a*r,y+b*r,k*r,0,7); ctx.fill(); } ctx.globalAlpha=1; }
  fogBand(3,0.3,0.26,0.22,0.2*(1-n*0.6),LV.cam.x*T*0.06); fogBand(3,0.46,0.18,-0.16,0.14*(1-n*0.5),LV.cam.x*T*0.1); }
function iglesia(x0,cima,base,f,cx,w,h,n){ const per=h*4.3, k=Math.floor((cx*f+w*0.5)/per); for(const q of [k-1,k,k+1]){ const x=(q+0.62)*per-cx*f; if(x<-h*0.3||x>w+h*0.3) continue; const u=h*0.05, X0=x0+x, y=cima(x)+u*0.5, A=tinte('#c9a657','#1d2530',n), B=tinte('#8f6f3a','#141a24',n), Z=tinte('#6d4038','#10151d',n), L='rgba(25,18,16,0.55)'; ctx.strokeStyle=L; ctx.lineWidth=1; ctx.lineJoin='round'; const pol=(c,...p)=>{ ctx.fillStyle=c; ctx.beginPath(); p.forEach((v,i)=>i?ctx.lineTo(X0+v[0]*u,y+v[1]*u):ctx.moveTo(X0+v[0]*u,y+v[1]*u)); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    pol(B,[0.3,0],[0.3,-1.5],[3.6,-1.45],[3.6,0]); pol(Z,[0.1,-1.45],[0.7,-2.4],[3.5,-2.35],[3.85,-1.4]); pol(A,[-1.2,0],[-1.2,-1.5],[0,-2.5],[1.2,-1.5],[1.2,0]); pol(A,[-0.52,-2.1],[-0.48,-3.2],[0.48,-3.2],[0.52,-2.1]); pol(Z,[-0.62,-3.15],[-0.36,-3.5],[0.36,-3.5],[0.62,-3.15]); pol(A,[-0.34,-3.48],[-0.3,-4.1],[0.3,-4.1],[0.34,-3.48]); pol(Z,[-0.44,-4.05],[0,-5.5],[0.44,-4.05]);
    ctx.beginPath(); ctx.moveTo(X0,y-5.45*u); ctx.lineTo(X0,y-6*u); ctx.moveTo(X0-u*0.16,y-5.8*u); ctx.lineTo(X0+u*0.16,y-5.8*u); ctx.stroke(); ctx.fillStyle=n>0.45?'#ffcf7d':'#3a2c22'; for(const a of [-0.75,0,0.75]){ ctx.beginPath(); ctx.moveTo(X0+(a-0.2)*u,y); ctx.lineTo(X0+(a-0.2)*u,y-u*0.55); ctx.arc(X0+a*u,y-u*0.55,u*0.2,Math.PI,0); ctx.lineTo(X0+(a+0.2)*u,y); ctx.fill(); } } }
// una casa de tejuelas: se pinta una vez por tamaño y luz
function casaTej(s,u,nq){ const key=['casa',s,Math.round(u),nq].join(); if(VC[key]) return VC[key]; const n=nq/4, c=document.createElement('canvas'), k=2; c.width=Math.ceil(u*3.4*k); c.height=Math.ceil(u*5.6*k); const g=c.getContext('2d'); g.scale(k*u,k*u); g.translate(1.7,3.75); g.lineJoin='round'; const r=v=>lvRnd(s,v), an=0.82+r(1)*0.28, al=1.35+r(2)*0.75, pico=0.75+r(3)*0.45, C=['#9c4f3d','#b98f3f','#4f7f7c','#7d8a57','#8a8378','#5f7488','#a8664b','#c2b59a'][Math.floor(r(4)*8)], col=q=>tinte(C,'#0d1420',0.12*q+n*0.66), MAD=tinte('#54443a','#0a0f16',n*0.75), Z=tinte(['#7d8486','#8a5a4a','#6a7376'][Math.floor(r(5)*3)],'#0c121b',n*0.7);
  // pilotes torcidos, con riostras y verdín
  g.lineCap='round'; for(let q=0;q<6;q++){ const x=-an+q*an*0.4, d=(r(q+10)-0.5)*0.16; g.strokeStyle=MAD; g.lineWidth=0.1+r(q+16)*0.05; g.beginPath(); g.moveTo(x,0); g.lineTo(x+d,1.45+r(q+22)*0.25); g.stroke(); g.strokeStyle=tinte('#4f6340','#0c1614',n); g.lineWidth=0.13; g.beginPath(); g.moveTo(x+d*0.6,0.95); g.lineTo(x+d*0.95,1.38); g.stroke(); } g.strokeStyle=MAD; g.lineWidth=0.05; for(let q=0;q<4;q++){ g.beginPath(); g.moveTo(-an+q*an*0.45,0.1); g.lineTo(-an+(q+1)*an*0.45,0.95); g.stroke(); }
  // frontón
  const ruta=()=>{ g.beginPath(); g.moveTo(-an,0); g.lineTo(-an+0.03,-al); g.lineTo((r(6)-0.5)*0.1,-al-pico); g.lineTo(an-0.02,-al+0.02); g.lineTo(an,0); g.closePath(); }; ruta(); g.fillStyle=col(0); g.fill(); g.save(); g.clip();
  for(let f=0;f<17;f++){ const y=-al-pico+f*0.19; for(let q=0;q<12;q++){ const x=-an+(q-(f%2)*0.5)*0.19; g.fillStyle=col(lvRnd(f*13+q,s)*2.4); g.beginPath(); g.moveTo(x,y); g.lineTo(x+0.185,y); g.lineTo(x+0.185,y+0.15); if(f%5<2) g.quadraticCurveTo(x+0.09,y+0.27,x,y+0.15); else { g.lineTo(x+0.09,y+0.24); g.lineTo(x,y+0.15); } g.closePath(); g.fill(); g.strokeStyle='rgba(20,14,12,0.3)'; g.lineWidth=0.014; g.stroke(); } } g.restore(); ruta(); g.strokeStyle='rgba(24,17,14,0.7)'; g.lineWidth=0.04; g.stroke();
  g.strokeStyle=Z; g.lineWidth=0.15; g.beginPath(); g.moveTo(-an-0.2,-al+0.14); g.lineTo(0,-al-pico-0.05); g.lineTo(an+0.2,-al+0.14); g.stroke();
  // ventanas y balcón
  c.ven=[]; const ven=(x,y,a,b)=>{ g.fillStyle=tinte('#efe9da','#28303a',n*0.8); g.fillRect(x-a/2-0.05,y-b/2-0.05,a+0.1,b+0.1); g.fillStyle=n>0.45?'#ffca70':tinte('#52646c','#101824',n); g.fillRect(x-a/2,y-b/2,a,b); g.strokeStyle='rgba(240,235,220,0.7)'; g.lineWidth=0.03; g.beginPath(); g.moveTo(x,y-b/2); g.lineTo(x,y+b/2); g.moveTo(x-a/2,y); g.lineTo(x+a/2,y); g.stroke(); c.ven.push([x,y]); }; ven(-an*0.48,-al*0.52,0.32,0.42); if(r(8)>0.3) ven(an*0.45,-al*0.52,0.32,0.42); ven(0,-al-pico*0.28,0.24,0.28);
  g.fillStyle=MAD; g.beginPath(); g.moveTo(-an-0.24,-0.03); g.lineTo(an+0.26,0.01); g.lineTo(an+0.24,0.11); g.lineTo(-an-0.22,0.08); g.fill(); g.strokeStyle=MAD; g.lineWidth=0.04; for(let q=0;q<9;q++){ const x=-an-0.18+q*(an*2+0.36)/8; g.beginPath(); g.moveTo(x,0); g.lineTo(x+0.01,-0.32); g.stroke(); } g.beginPath(); g.moveTo(-an-0.2,-0.33); g.lineTo(an+0.2,-0.3); g.stroke(); c.u0=u; return VC[key]=c; }
function palafitos(y,off,n,h){ const u=h*0.062, paso=u*2.15, per=30, i0=Math.floor(off/paso)-2, nq=Math.round(n*4); for(let i=i0;i*paso-off<view.dw+paso*2;i++){ const k=lvMod(i,per); if(k>9||k===4&&lvMod(i,60)>30) continue; const s=lvMod(i,41), c=casaTej(s,u,nq), x=view.ox+i*paso-off+(lvRnd(s,31)-0.5)*u*0.35, yy=y-u*0.55+(lvRnd(s,32)-0.5)*u*0.22; ctx.save(); ctx.translate(x,yy); ctx.rotate((lvRnd(s,33)-0.5)*0.035); ctx.drawImage(c,-u*1.7,-u*3.75,u*3.4,u*5.6); ctx.restore(); if(n>0.45) for(const v of c.ven){ ctx.globalAlpha=0.55*n; glowDot(x+v[0]*u,yy+v[1]*u,u*0.75,'255,180,85'); } ctx.globalAlpha=1; } }
// el mar delante de todo: se ve lo que hay debajo
function costaMar(X,Y,T){ const xa=view.ox-2, xb=view.ox+view.dw+2, st=Math.max(6,T/4), n=LV.noche, pts=[], fin=view.oy+view.dh+2, o=LV.ola;
  for(let x=xa;x<xb+st;x+=st){ const wx=(x-X(0))/T, b=lvOlaEn(wx+(o?o.dir*5.2:0)); pts.push([x,Y(LV.agua-b)+(Math.sin(time*0.05+wx*1.3)*0.07+Math.sin(time*0.031-wx*0.7)*0.05+(b>0.4?Math.sin(time*0.11+wx*2.6)*0.12:0))*T,b]); }
  const top=Math.min(...pts.map(q=>q[1])); if(top>fin) return;
  const g=ctx.createLinearGradient(0,top,0,fin); g.addColorStop(0,tinte('#8ea9a4','#3f5f72',n,0.42)); g.addColorStop(0.35,tinte('#557a78','#1f3d50',n,0.68)); g.addColorStop(1,tinte('#21403f','#081620',n,0.92));
  const ruta=()=>pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y):ctx.moveTo(x,y)); ctx.fillStyle=g; ctx.beginPath(); ruta(); ctx.lineTo(xb,fin); ctx.lineTo(xa,fin); ctx.fill();
  // rayos bajo el agua
  ctx.save(); ctx.beginPath(); ruta(); ctx.lineTo(xb,fin); ctx.lineTo(xa,fin); ctx.clip(); ctx.globalCompositeOperation='lighter'; ctx.fillStyle=tinte('#d5e6dc','#7f9fb8',n,0.035); for(let i=0;i<9;i++){ const x=view.ox+(((i*0.137+0.02*Math.sin(time*0.01+i))*view.dw*1.2-LV.cam.x*T*0.6)%(view.dw*1.2)+view.dw*1.2)%(view.dw*1.2); ctx.beginPath(); ctx.moveTo(x,top); ctx.lineTo(x+T*0.9,top); ctx.lineTo(x-T*1.6,fin); ctx.lineTo(x-T*3.4,fin); ctx.fill(); } ctx.restore();
  ctx.lineJoin='round'; ctx.strokeStyle=tinte('#ffffff','#b9d6ff',n,0.35); ctx.globalAlpha=0.45; ctx.lineWidth=T*0.2; ctx.beginPath(); pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y+T*0.09):ctx.moveTo(x,y+T*0.09)); ctx.stroke(); ctx.globalAlpha=1; for(let k=0;k+1<pts.length;k++){ const [ax,ay,ab]=pts[k], [bx,by]=pts[k+1], col=Math.floor((ax-X(0))/T), tierra=lvSolid(col,Math.floor(LV.agua-ab+0.1)); ctx.strokeStyle=tierra?'rgba(225,240,236,0.4)':'rgba(240,250,248,0.75)'; ctx.lineWidth=tierra?1.2:Math.max(1.4,T*0.045); ctx.beginPath(); ctx.moveTo(ax,ay); ctx.lineTo(bx,by); ctx.stroke(); }
  orillaEspuma(X,Y,T,pts);
  if(n>0.5){ ctx.fillStyle='#9ff5ff'; for(let i=0;i<16;i++){ const q=pts[Math.floor(lvRnd(i,Math.floor(time/40+i))*pts.length)]; if(q){ ctx.globalAlpha=(n-0.5)*Math.abs(Math.sin(time*0.08+i)); ctx.fillRect(q[0],q[1]+T*lvRnd(i,5)*0.7,2,2); } } ctx.globalAlpha=1; }   // noctilucas
  // la cresta: voluta y espuma
  if(o&&o.k>=OLA_AVISO){ const x=X(o.x), base=Y(LV.agua), alto=o.alto*T, d=o.dir; if(x>xa-T*6&&x<xb+T*6){ const cy=base-alto; ctx.save(); const f=(o.k>>3)%2, im=lvim('olag',f)||lvim('olag',0); if(im){ const hh=alto*1.16+T*0.9, ww=hh*im.naturalWidth/im.naturalHeight, sube=Math.sin(o.k*0.18)*T*0.08; ctx.translate(x+d*T*1.9,base+T*0.75+sube); ctx.scale(d,1); ctx.globalAlpha=0.96; ctx.drawImage(im,-ww,-hh,ww,hh); } ctx.restore(); if(time%2===0) puff(o.x+d*rnd(0.4,1.4),LV.agua-o.alto+rnd(0,1),2,'#f4ffff',{vx:0.12,up:-0.12,g:0.007}); } }
  // aviso: la orilla por donde llega
  if(o&&o.k<OLA_AVISO){ const lado=o.dir>0?view.ox:view.ox+view.dw, q=o.k/OLA_AVISO, al=(0.35+0.35*Math.sin(time*0.25))*q; const s=ctx.createLinearGradient(lado,0,lado+o.dir*view.dw*0.16,0); s.addColorStop(0,'rgba(210,248,255,'+al.toFixed(2)+')'); s.addColorStop(1,'rgba(210,248,255,0)'); ctx.fillStyle=s; ctx.fillRect(view.ox,view.oy,view.dw,view.dh);
    ctx.strokeStyle='rgba(255,255,255,'+(0.5+0.5*Math.sin(time*0.25)).toFixed(2)+')'; ctx.lineWidth=T*0.13; ctx.lineCap='round'; ctx.lineJoin='round'; for(let i=0;i<3;i++){ const x=lado+o.dir*T*(0.9+i*0.6), y=view.oy+view.dh*0.45; ctx.beginPath(); ctx.moveTo(x,y-T*0.45); ctx.lineTo(x+o.dir*T*0.4,y); ctx.lineTo(x,y+T*0.45); ctx.stroke(); } } }
// donde el agua toca piedra: espuma que va y viene
function orillaEspuma(X,Y,T,pts){ const m=LV.m, j=Math.floor(LV.agua+0.25), i0=Math.max(0,Math.floor(LV.cam.x)-1), i1=Math.min(m.w-1,Math.ceil(LV.cam.x+view.dw/T)+1); for(let i=i0;i<=i1;i++){ if(!lvSolid(i,j)) continue; for(const s of [-1,1]){ if(i+s<0||i+s>=m.w||lvSolid(i+s,j)) continue; const sx=X(s<0?i:i+1)-s*lvProfile(i,s,LV.agua)*T, sy=Y(lvAguaEn(i+0.5+s*0.6)); for(let q=0;q<6;q++){ const u=((time*0.009+q/6+i*0.13)%1+1)%1; ctx.fillStyle='rgba(240,250,246,'+(0.6*(1-u)).toFixed(2)+')'; ctx.beginPath(); ctx.ellipse(sx+s*(u*T*0.55-T*0.1),sy+(q%2)*T*0.04,T*(0.15-u*0.06),T*0.05,0,0,7); ctx.fill(); } } } }
// la noche: oscurece lejos de Ecco
function costaHalo(X,Y,T){ const p=LV.p; ctx.globalAlpha=0.16+0.2*LV.noche; glowDot(X(p.x),Y(p.y-0.8),T*1.5,'255,244,214'); ctx.globalAlpha=1; }
function costaNoche(X,Y,T){ const n=LV.noche; if(n<0.03) return; const x=X(LV.p.x), y=Y(LV.p.y-0.8), g=ctx.createRadialGradient(x,y,T*2.5,x,y,view.dw*0.62), k=LV.pin?0.55:1; g.addColorStop(0,'rgba(6,12,44,0)'); g.addColorStop(1,'rgba(4,8,34,'+(0.56*n*k).toFixed(3)+')'); ctx.fillStyle=g; ctx.fillRect(view.ox,view.oy,view.dw,view.dh);
  for(const c of LV.m.checks) if(c.on){ const q=X(c.x+0.5); if(q>view.ox-T*3&&q<view.ox+view.dw+T*3){ ctx.globalAlpha=n*0.4; glowDot(q,Y(c.y-0.4),T*2.4,'255,170,80'); ctx.globalAlpha=1; } } }

// ---------- piezas del mar ----------
function dibCaracola(x,y,s,on,al){ const im=lvim('conch',on?1:0); if(!im) return; const w=s*(on?1.75:1.6), h=w*im.naturalHeight/im.naturalWidth; ctx.save(); ctx.globalAlpha=al===undefined?1:al; ctx.drawImage(im,x-w/2,y-h*(on?0.92:0.97),w,h); ctx.restore(); }
function caracolaPalanca(l,x,y,T){ const on=!!LV.flags.marea, cx=x+T*0.5, luna=LV.def.costa.modo==='luna'; glowDot(cx,y-T*0.5,T*(0.95+0.1*Math.sin(time*0.07)),on?'150,200,255':'255,210,140');
  if(l.cd>0){ const q=1-l.cd/30; ctx.strokeStyle='rgba(225,248,255,'+(1-q).toFixed(2)+')'; ctx.lineWidth=T*0.07; for(let i=0;i<3;i++){ ctx.beginPath(); ctx.arc(cx,y-T*0.5,T*(0.5+q*2.2+i*0.35),0,7); ctx.stroke(); } }
  dibCaracola(cx,y+T*0.04,T*(0.92+(l.cd>0?Math.sin(l.cd*0.9)*0.08:0)),on); const sy=y-T*1.65+Math.sin(time*0.08)*T*0.06;
  if(luna) lvSym('luna',cx,sy,T*0.2,on?'#dbe9ff':'#ffe9a8'); else { ctx.strokeStyle='#f1fdff'; ctx.lineWidth=T*0.08; ctx.lineCap='round'; ctx.lineJoin='round'; const d=on?1:-1; ctx.beginPath(); ctx.moveTo(cx-T*0.18,sy-d*T*0.05); ctx.lineTo(cx,sy+d*T*0.13); ctx.lineTo(cx+T*0.18,sy-d*T*0.05); ctx.stroke(); } }
function dibBote(q,mv,X,Y,T){ const im=lvim('bote',0); if(!im) return; const w=mv.w*T+T*0.9, h=w*im.naturalHeight/im.naturalWidth; ctx.save(); ctx.translate(X(q.x)+mv.w*T/2,Y(q.y)); ctx.rotate(Math.sin(time*0.04+mv.x0)*0.02); if(Math.floor(mv.x0)%2) ctx.scale(-1,1); ctx.drawImage(im,-w/2,-h*0.34,w,h); ctx.restore(); }
// el Caleuche: barco de luz, solo de noche se puede abordar
function dibCaleuche(q,mv,X,Y,T){ const im=lvim('caleuche',0), n=LV.noche, al=0.14+0.86*ease((n-0.25)/0.5), w=mv.w*T/0.597, h=w*855/1300, x=X(q.x)-w*0.173, y=Y(q.y)-h*0.707+Math.sin(time*0.03)*T*0.03; if(!im||x>view.ox+view.dw+T*2||x+w<view.ox-T*2) return; ctx.save(); ctx.globalAlpha=al*0.55; glowDot(x+w*0.48,y+h*0.45,w*0.5,'80,215,185'); ctx.globalAlpha=al; ctx.drawImage(im,x,y,w,h);
  if(n>0.5){ ctx.globalAlpha=al*(0.3+0.12*Math.sin(time*0.09)); for(const [a,b] of [[0.24,0.79],[0.385,0.79],[0.583,0.79],[0.73,0.79],[0.03,0.52]]) glowDot(x+w*a,y+h*b,T*0.95,'255,195,90'); } ctx.restore(); if(time%5===0&&n>0.5) puff(q.x+rnd(0,mv.w),q.y+rnd(-5,0),1,'#c4ffec',{vx:0.01,up:-0.02,g:0,life:1.6}); }
function dibLuz(c,i,j,x,y,T){ const luna=c==='L', on=luna?LV.noche>0.5:LV.noche<0.5, f=luna?lvCl((LV.noche-0.3)/0.4,0,1):lvCl((0.7-LV.noche)/0.4,0,1), pri=lvChar(i-1,j)!==c; ctx.save(); const rgb=luna?'165,205,255':'255,205,110';
  if(f>0){ ctx.globalAlpha=f; if(i%2===0) glowDot(x+T*0.5,y+T*0.15,T*1.05,rgb); const o=k=>Math.sin(time*0.05+(i+k)*1.4)*T*0.045, g=ctx.createLinearGradient(0,y,0,y+T*0.7); g.addColorStop(0,luna?'rgba(245,250,255,0.98)':'#fff0c2'); g.addColorStop(0.3,luna?'rgba(150,195,255,0.75)':'#d19a4d'); g.addColorStop(1,luna?'rgba(110,160,255,0)':'#6d4a2a'); ctx.fillStyle=g;
    if(luna){ ctx.beginPath(); ctx.moveTo(x,y+o(0)); ctx.lineTo(x+T+0.6,y+o(1)); ctx.lineTo(x+T+0.6,y+T*(0.42+lvRnd(i+1,3)*0.2)); ctx.quadraticCurveTo(x+T*0.5,y+T*(0.6+lvRnd(i,5)*0.25),x,y+T*(0.42+lvRnd(i,3)*0.2)); ctx.fill(); }
    else { for(let q=0;q<4;q++) piedraYa(x+T*(0.12+q*0.26+(lvRnd(i,q)-0.5)*0.1),y+T*(0.24+(q%2)*0.12),T*(0.2+lvRnd(i,q+4)*0.13),T*(0.2+lvRnd(i,q+8)*0.1),i*9+q); ctx.globalAlpha=f*0.35; ctx.fillStyle='#ffd28a'; ctx.beginPath(); ctx.ellipse(x+T*0.5,y+T*0.12,T*0.55,T*0.13,0,0,7); ctx.fill(); } }
  if(f<1){ ctx.globalAlpha=(1-f)*0.6; ctx.strokeStyle='rgb('+rgb+')'; ctx.lineWidth=1.6; ctx.setLineDash([4,6]); ctx.lineDashOffset=-time*0.2; ctx.beginPath(); ctx.moveTo(x,y+T*0.06); ctx.lineTo(x+T,y+T*0.06); ctx.stroke(); }
  ctx.restore(); if(on&&pri&&time%16===0) puff(i+rnd(0,3),j+0.1,1,luna?'#dbe9ff':'#ffe6a0',{vx:0.008,up:-0.025,g:0}); }
// criaturas en coordenadas locales (pies en 0,0; mira a la derecha)
const DIB={
  jaiba(f,T){ const t=f.t, c='#d2492f', o='#5a1a12', ab=f.st==='aim'?1:(f.st==='charge'||f.st==='air'?0.6:0.15+0.1*Math.sin(t*0.1)); ctx.lineJoin='round'; ctx.lineCap='round';
    for(const s of [-1,1]) for(let k=0;k<3;k++){ const m=Math.sin(t*0.35+k*2+(s>0?1:0))*T*0.07*(f.st==='tired'?0.2:1); ctx.strokeStyle=o; ctx.lineWidth=T*0.13; ctx.beginPath(); ctx.moveTo(s*T*0.3,-T*0.32); ctx.quadraticCurveTo(s*T*(0.62+k*0.06),-T*(0.5-k*0.08)+m,s*T*(0.55+k*0.12),0); ctx.stroke(); ctx.strokeStyle='#b83c26'; ctx.lineWidth=T*0.075; ctx.stroke(); }
    for(const s of [-1,1]){ const px=s*T*0.72, py=-T*(0.66+ab*0.42); ctx.strokeStyle=o; ctx.lineWidth=T*0.18; ctx.beginPath(); ctx.moveTo(s*T*0.4,-T*0.45); ctx.lineTo(px,py); ctx.stroke(); ctx.strokeStyle=c; ctx.lineWidth=T*0.11; ctx.stroke(); ctx.save(); ctx.translate(px,py); ctx.rotate(-s*0.3); ctx.fillStyle='#e8603f'; ctx.strokeStyle=o; ctx.lineWidth=T*0.05; const a=0.25+ab*0.5; ctx.beginPath(); ctx.moveTo(0,0); ctx.arc(0,-T*0.14,T*0.24,-Math.PI/2+a,-Math.PI/2-a+Math.PI*2); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
    const g=ctx.createLinearGradient(0,-T*0.75,0,-T*0.1); g.addColorStop(0,'#f28a58'); g.addColorStop(0.5,c); g.addColorStop(1,'#8c2a1c'); ctx.fillStyle=g; ctx.strokeStyle=o; ctx.lineWidth=T*0.055; ctx.beginPath(); ctx.moveTo(-T*0.6,-T*0.42); ctx.quadraticCurveTo(-T*0.4,-T*0.8,0,-T*0.8); ctx.quadraticCurveTo(T*0.4,-T*0.8,T*0.6,-T*0.42); ctx.quadraticCurveTo(T*0.3,-T*0.1,0,-T*0.1); ctx.quadraticCurveTo(-T*0.3,-T*0.1,-T*0.6,-T*0.42); ctx.fill(); ctx.stroke();
    ctx.fillStyle='rgba(255,225,190,0.55)'; for(const [a,b,r] of [[-0.25,-0.6,0.06],[0.05,-0.66,0.05],[0.28,-0.56,0.055],[-0.05,-0.48,0.04]]){ ctx.beginPath(); ctx.arc(a*T,b*T,r*T,0,7); ctx.fill(); }
    for(const s of [-1,1]){ ctx.strokeStyle=o; ctx.lineWidth=T*0.06; ctx.beginPath(); ctx.moveTo(s*T*0.15,-T*0.74); ctx.lineTo(s*T*0.19,-T*0.94); ctx.stroke(); ctx.fillStyle='#fffbe8'; ctx.beginPath(); ctx.arc(s*T*0.19,-T*0.97,T*0.1,0,7); ctx.fill(); ctx.stroke(); ctx.fillStyle='#180c08'; ctx.beginPath(); ctx.arc(s*T*0.19+T*0.03,-T*0.96,T*0.05,0,7); ctx.fill(); } },
  gaviota(f,T){ const pic=f.st==='swoop'&&f.k<26, a=pic?-0.5:Math.sin(f.t*(f.st==='rise'?0.45:0.22)); ctx.lineJoin='round'; ctx.strokeStyle='#2d3946'; ctx.lineWidth=T*0.045; const ala=(s,c)=>{ ctx.fillStyle=c; ctx.beginPath(); ctx.moveTo(-T*0.12,-T*0.42); ctx.quadraticCurveTo(-T*0.2+s*T*0.1,-T*(0.6+a*0.55),-T*0.55+s*T*0.12,-T*(0.55+a*0.85)); ctx.quadraticCurveTo(-T*0.2,-T*(0.35+a*0.3),T*0.2,-T*0.36); ctx.fill(); ctx.stroke(); };
    ala(3.6,'#8fa3b3'); ctx.fillStyle='#fbfdff'; ctx.beginPath(); ctx.moveTo(-T*0.72,-T*0.42); ctx.quadraticCurveTo(-T*0.2,-T*0.62,T*0.2,-T*0.52); ctx.quadraticCurveTo(T*0.3,-T*0.76,T*0.5,-T*0.68); ctx.quadraticCurveTo(T*0.62,-T*0.58,T*0.5,-T*0.44); ctx.quadraticCurveTo(T*0.2,-T*0.12,-T*0.25,-T*0.22); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#f2a92e'; ctx.beginPath(); ctx.moveTo(T*0.55,-T*0.63); ctx.lineTo(T*0.84,-T*0.52); ctx.lineTo(T*0.54,-T*0.48); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle='#101820'; ctx.beginPath(); ctx.arc(T*0.45,-T*0.6,T*0.045,0,7); ctx.fill(); ala(0,'#a9bccb'); },
  medusa(f,T){ const p=Math.sin(f.t*0.07), w=T*(0.42+0.05*p), y=-T*0.62; glowDot(0,y,T*0.95,'255,140,215'); ctx.lineCap='round'; for(let k=0;k<5;k++){ const x=(k-2)*T*0.15; ctx.strokeStyle='rgba(255,190,235,'+(0.8-k%2*0.25)+')'; ctx.lineWidth=T*0.055; ctx.beginPath(); ctx.moveTo(x,y); ctx.bezierCurveTo(x+Math.sin(f.t*0.06+k)*T*0.16,y+T*0.25,x-Math.sin(f.t*0.06+k)*T*0.16,y+T*0.45,x+Math.sin(f.t*0.05+k*2)*T*0.12,y+T*(0.6+k%2*0.14)); ctx.stroke(); }
    const g=ctx.createRadialGradient(-w*0.3,y-T*0.25,1,0,y-T*0.1,w*1.2); g.addColorStop(0,'rgba(255,245,252,0.95)'); g.addColorStop(0.5,'rgba(245,130,205,0.85)'); g.addColorStop(1,'rgba(130,60,170,0.8)'); ctx.fillStyle=g; ctx.strokeStyle='rgba(90,25,100,0.8)'; ctx.lineWidth=T*0.04; ctx.beginPath(); ctx.moveTo(-w,y); ctx.bezierCurveTo(-w,y-T*(0.62-0.08*p),w,y-T*(0.62-0.08*p),w,y); for(let k=0;k<4;k++) ctx.quadraticCurveTo(w-w*(k*0.5+0.25),y+T*0.12,w-w*(k*0.5+0.5),y); ctx.fill(); ctx.stroke(); } };

// ---------- la Pincoya ----------
const PIN_BAILE=[0,1,2,3,2,1];
function pinPose(P){ switch(P.st){ case 'escucha': return 6; case 'paz': return 7; case 'sube': case 'ola': case 'viento': case 'chorros': return 4; case 'burbujas': case 'peces': return 5; } return PIN_BAILE[Math.floor(time/24)%6]; }
function dibPincoya(P,x,y,H,n){ const paz=P.brillo, f=pinPose(P); if(P.pf===undefined){ P.pf=P.pa=f; P.pm=1; } if(f!==P.pf&&P.pm>=0.8){ P.pa=P.pf; P.pf=f; P.pm=0; } P.pm=Math.min(1,P.pm+0.075);
  glowDot(x,y-H*0.55,H*(0.62+0.08*paz),paz>0.4?'255,214,150':'110,190,205'); const dib=(k,a)=>{ const im=lvim('pincoya',k); if(!im||a<=0.01) return; const q=H/470, w=im.naturalWidth*q, h=im.naturalHeight*q; ctx.globalAlpha=a; ctx.drawImage(im,-w*0.5042,-h,w,h); }; const e=ease(P.pm), v=Math.sin(time*0.035);
  ctx.save(); ctx.translate(x,y); ctx.scale(-P.dir,1); ctx.transform(1,0,v*0.028,1+0.008*Math.sin(time*0.07),0,0); dib(P.pa,e<1?1:0); dib(P.pf,e); ctx.restore(); }
function pinFondo(X,Y,T){ const P=LV.pin; if(!P) return; const base=Math.min(LV.agua,10.6)+0.9+(10.6-Math.min(LV.agua,10.6))*0.26, x=X(P.x), y=Y(base)+Math.sin(time*0.04)*T*0.1; dibPincoya(P,x,y+T*0.2,T*6.6,LV.noche); return;
  // la ola que la sostiene
  ctx.fillStyle=tinte('#5f8683','#2a4a5e',LV.noche,0.8); ctx.beginPath(); ctx.moveTo(x-T*4,y+T*1.4); for(let k=0;k<=16;k++){ const q=k/16; ctx.lineTo(x-T*4+q*T*8,y+T*0.95-Math.sin(q*Math.PI)*T*0.95+Math.sin(time*0.07+k)*T*0.07); } ctx.lineTo(x+T*4,y+T*1.4); ctx.fill(); ctx.strokeStyle='rgba(240,255,255,0.8)'; ctx.lineWidth=2; ctx.stroke(); }
function pinFrente(X,Y,T){ const P=LV.pin; if(!P) return;
  if(P.act>=0){ const c=conPos(P.act), x=X(c.x+0.5), y=Y(c.y), izq=view.ox+T, der=view.ox+view.dw-T;
    // una hebra de luz va desde ella hasta la caracola que hay que golpear
    { const ax=X(P.x), ay=Y(Math.min(LV.agua,10.6)-2.6); ctx.save(); for(let k=1;k<15;k++){ const q=(k/15+time*0.0035)%1, xx=mez(ax,x,q), yy=mez(ay,y-T*0.6,q)-Math.sin(q*Math.PI)*T*1.3; ctx.globalAlpha=0.75*Math.sin(q*Math.PI); ctx.fillStyle='#fff0b8'; ctx.beginPath(); ctx.arc(xx,yy,T*0.07,0,7); ctx.fill(); } ctx.restore(); }
    glowDot(x,y-T*0.6,T*(2+0.3*Math.sin(time*0.12)),'255,225,130'); const q=(time%50)/50; ctx.strokeStyle='rgba(255,240,180,0.9)'; ctx.lineWidth=3; ctx.globalAlpha=1-q; ctx.beginPath(); ctx.arc(x,y-T*0.6,T*(0.7+q*1.3),0,7); ctx.stroke(); ctx.globalAlpha=1; dibCaracola(x,y+T*0.06,T*(1.25+0.06*Math.sin(time*0.12)),true,1);
    const fx=lvCl(x,izq,der), yy=y-T*2.1+Math.sin(time*0.12)*T*0.14; ctx.fillStyle='#ffe58a'; ctx.strokeStyle='#4a3300'; ctx.lineWidth=2; ctx.save(); if(fx===x) ctx.translate(x,yy); else { ctx.translate(fx,y-T*0.6); ctx.rotate(x>der?-Math.PI/2:Math.PI/2); } ctx.beginPath(); ctx.moveTo(-T*0.3,-T*0.26); ctx.lineTo(T*0.3,-T*0.26); ctx.lineTo(0,T*0.2); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore(); }
  for(const c of P.chorros){ const x=X(c.x), b=Y(Math.min(LV.agua,G_PIN)); if(c.k<56){ const q=c.k/56; ctx.strokeStyle='rgba(235,252,255,'+(0.4+0.6*q).toFixed(2)+')'; ctx.lineWidth=2.2; ctx.beginPath(); ctx.ellipse(x,b,T*0.72,T*0.16,0,0,7); ctx.stroke(); ctx.fillStyle='#effdff'; for(let i=0;i<7;i++){ const u=((time*0.03+i*0.31)%1); ctx.globalAlpha=(1-u)*q; ctx.beginPath(); ctx.arc(x+(lvRnd(i,c.k>>4)-0.5)*T*1.2,b-u*T*(0.4+q),T*0.07,0,7); ctx.fill(); } ctx.globalAlpha=1; }
    else { const q=(c.k-56)/36, h=ease(Math.min(1,q*4))*(b-view.oy+T), al=1-ease((q-0.6)/0.4), w=T*0.72*(1-q*0.25); const g=ctx.createLinearGradient(x-w,0,x+w,0); g.addColorStop(0,'rgba(120,215,230,'+0.55*al+')'); g.addColorStop(0.5,'rgba(245,255,255,'+0.92*al+')'); g.addColorStop(1,'rgba(120,215,230,'+0.55*al+')'); ctx.fillStyle=g; ctx.beginPath(); ctx.moveTo(x-w*1.25,b); for(let k=1;k<=8;k++) ctx.lineTo(x-w*(0.95+0.13*Math.sin(time*0.6+k*2)),b-h*k/8); for(let k=8;k>=1;k--) ctx.lineTo(x+w*(0.95+0.13*Math.sin(time*0.6+k*2.7)),b-h*k/8); ctx.lineTo(x+w*1.25,b); ctx.fill(); if(c.k<80&&c.k%2===0) puff(c.x+rnd(-0.6,0.6),Math.min(LV.agua,G_PIN)-0.2,3,'#f2ffff',{vx:0.12,up:-0.15,g:0.008}); } }
  for(const z of P.peces){ const b=Y(Math.min(LV.agua,G_PIN)); if(z.k<30){ const x=X(z.x0); ctx.strokeStyle='rgba(255,245,190,'+(z.k/30).toFixed(2)+')'; ctx.lineWidth=2; for(let r=0;r<2;r++){ ctx.beginPath(); ctx.ellipse(x,b,T*(0.25+((z.k+r*10)%20)/20*0.5),T*0.1,0,0,7); ctx.stroke(); } ctx.setLineDash([3,9]); ctx.globalAlpha=0.5; ctx.beginPath(); for(let k=0;k<=12;k++){ const u=k/12, xx=X(mez(z.x0,z.x1,u)), yy=b-Math.sin(u*Math.PI)*z.alto*T; k?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy); } ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha=1; continue; }
    const q=pezEn(z), im=lvim('pez',0); if(!im) continue; const d=z.x1>z.x0?1:-1, w=T*1.5, h=w*im.naturalHeight/im.naturalWidth, inc=Math.atan2(-Math.cos(lvCl((z.k-30)/52,0,1)*Math.PI)*z.alto*Math.PI,Math.abs(z.x1-z.x0)); ctx.save(); ctx.translate(X(q.x),Y(q.y)); ctx.scale(d,1); ctx.rotate(inc+0.62); ctx.drawImage(im,-w/2,-h/2,w,h); ctx.restore(); }
  for(const b of P.burb){ const x=X(b.x), y=Y(b.y), r=b.r*T*(1+0.05*Math.sin(b.t*0.2))*Math.min(1,b.t/14); const im=lvim('burbuja',0); if(im) ctx.drawImage(im,x-r,y-r,r*2,r*2); }
  if(P.st==='escucha'&&P.eco){ const bx=X(P.x), by=Y(Math.min(LV.agua,10.6)-2.6), ax=X(P.eco.x), ay=Y(P.eco.y), ll=Math.min(1,P.k/28); ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=Math.min(1,(95-P.k)/20); for(let h=0;h<3;h++){ ctx.strokeStyle=['rgba(255,225,150,0.75)','rgba(150,240,255,0.55)','rgba(255,190,220,0.45)'][h]; ctx.lineWidth=T*0.08; ctx.beginPath(); for(let k=0;k<=22*ll;k++){ const q=k/22, v=Math.sin(q*Math.PI)*Math.sin(q*9-time*0.14+h*2.1)*T*0.5; const xx=mez(ax,bx,q), yy=mez(ay,by,q)+v; k?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy); } ctx.stroke(); } ctx.restore(); }
  if(P.st==='paz'&&time%6===0){ const x=rnd(10,38); puff(x,LV.agua-rnd(0,3),2,['#ffe58a','#bff6ff','#ffc2dd'][time%3],{vx:0.02,up:-0.05,g:0,life:1.8}); } }
function costaHUD(T,X,Y){ const p=LV.p;
  if(LV.aire<AIRE_MAX&&!LV.enter){ const x=X(p.x), y=Y(p.y-2.15), n=6, q=LV.aire/AIRE_MAX; for(let i=0;i<n;i++){ const on=i/n<q, a=(i-(n-1)/2)*T*0.3; ctx.fillStyle=on?(q<0.32&&(time>>3)%2?'#ff9d8a':'#d9f8ff'):'rgba(20,40,60,0.45)'; ctx.strokeStyle='rgba(20,50,80,0.8)'; ctx.lineWidth=1.4; ctx.beginPath(); ctx.arc(x+a,y-Math.cos(a/T)*T*0.12,T*0.12,0,7); ctx.fill(); ctx.stroke(); } }
  // reloj de sol y luna
  if(!LV.pin){ const x=view.ox+view.dw/2, y=view.oy+30, r=15, h=(LV.hora%24+24)%24, a=(h-12)/24*Math.PI*2; ctx.save(); ctx.fillStyle='rgba(6,14,26,0.6)'; ctx.beginPath(); ctx.arc(x,y,r+7,0,7); ctx.fill(); ctx.strokeStyle='rgba(255,233,176,0.7)'; ctx.lineWidth=1.5; ctx.stroke(); ctx.beginPath(); ctx.arc(x,y,r+4,0,7); ctx.clip(); ctx.fillStyle='rgba(60,150,175,0.55)'; ctx.fillRect(x-30,y+3,60,30);
    const sX=x+Math.sin(a)*r*0.75, sY=y+3-Math.cos(a)*r*0.75; ctx.fillStyle='#ffdf7a'; ctx.beginPath(); ctx.arc(sX,sY,5,0,7); ctx.fill(); lvSym('luna',x-Math.sin(a)*r*0.75,y+3+Math.cos(a)*r*0.75,4.5,'#dfeaff'); ctx.fillStyle='rgba(20,70,95,0.85)'; ctx.fillRect(x-30,y+8,60,30); ctx.restore(); const V=LV.vi, D=V.tipo&&VIENTOS[V.tipo]; if(D){ const a=V.f==='aviso'?0.5+0.5*Math.sin(time*0.3):1; ctx.save(); ctx.globalAlpha=a; ctx.font='bold 12px Trebuchet MS'; ctx.textBaseline='middle'; ctx.lineWidth=3; ctx.strokeStyle='rgba(6,14,18,0.8)'; ctx.fillStyle=V.tipo==='norte'?'#ffc9a0':'#eef7f4'; ctx.textAlign='left'; const tx=(D.d<0?'← ':(V.tipo==='sur'?'↑ ':''))+D.n+(V.tipo==='travesia'?' →':(V.tipo==='norte'?' ⇄':'')); ctx.strokeText(tx,x+30,y); ctx.fillText(tx,x+30,y); ctx.restore(); } }
  const P=LV.pin; if(P&&P.st!=='espera'){ const x=view.ox+view.dw/2, y=view.oy+34; ctx.save(); ctx.fillStyle='rgba(6,14,26,0.62)'; capsula(x-160,y-22,320,56); ctx.fill();
    for(let i=0;i<9;i++){ const f=Math.floor(i/3), hecho=P.st==='paz'||i<(P.fase-1)*3+P.cad; dibCaracola(x-116+i*24+f*20,y+2,13,hecho,hecho?1:(f===P.fase-1?0.62:0.25)); }
    ctx.font='italic bold 13px Georgia, serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineWidth=3; ctx.strokeStyle='rgba(0,0,0,0.75)'; ctx.fillStyle='#f3fbff'; const t=P.st==='paz'?'La Pincoya está en calma':(P.st==='escucha'?'Ella te escucha…':'Baile '+P.fase+' de 3 · golpea la caracola que brilla'); ctx.strokeText(t,x,y+22); ctx.fillText(t,x,y+22); ctx.restore(); } }

// ---------- música y sonidos ----------
Object.assign(TEMAS,{
  etapa5:{ t:57, esc:MAYOR, paso:0.205, vol:1, bombo:0.6, caja:0.3, acordes:[0,4,5,3,0,4,3,0],
    mel:[0,2,4,7,SIG,SIG, 6,SIG,4,6,8,SIG, 7,SIG,5,7,9,SIG, 10,SIG,9,7,5,SIG, 4,7,9,11,SIG,9, 8,SIG,6,4,SIG,SIG, 5,7,5,3,SIG,1, 0,SIG,SIG,SIG,_,_] },
  etapa6:{ t:53, esc:MENOR, paso:0.2, vol:1, bombo:0.75, caja:0.35, acordes:[0,3,6,0,5,3,4,0],
    mel:[7,SIG,4,2,4,SIG, 5,SIG,7,10,SIG,7, 8,SIG,6,3,SIG,6, 7,SIG,SIG,4,SIG,_, 9,SIG,7,5,7,SIG, 10,9,7,5,SIG,3, 4,SIG,6,8,SIG,6, 7,SIG,SIG,0,SIG,_] },
  etapa7:{ t:50, esc:ARMON, paso:0.23, vol:0.95, bombo:0.45, caja:0.1, zumbido:1, acordes:[0,5,3,4,0,3,4,0],
    mel:[7,SIG,6,7,SIG,9, 9,SIG,7,5,SIG,SIG, 10,SIG,9,7,SIG,5, 6,SIG,SIG,4,SIG,_, 11,SIG,9,7,9,7, 10,SIG,12,10,SIG,7, 8,SIG,6,4,6,8, 7,SIG,SIG,SIG,_,_] },
  etapa8:{ t:52, esc:MENOR, paso:0.27, vol:0.8, bombo:0, caja:0, acordes:[0,5,3,4], mel:[7,SIG,SIG,9,SIG,7, 5,SIG,SIG,SIG,_,_, 10,SIG,9,7,SIG,5, 4,SIG,SIG,SIG,_,_] },
  pincoya:{ t:52, esc:MENOR, paso:0.172, vol:1.05, bombo:1, caja:0.5, zumbido:1, acordes:[0,5,6,0,3,0,4,4],
    mel:[7,9,11,14,SIG,11, 12,SIG,9,7,SIG,9, 10,8,6,8,10,13, 11,SIG,9,7,SIG,_, 10,12,14,12,10,7, 9,SIG,11,7,SIG,4, 8,SIG,6,4,6,8, 11,SIG,8,6,SIG,4] } });
Object.assign(SFX_EXTRA,{
  soplo:()=>{ noise(260,1100,1.5,0.4); noise(900,2400,1.2,0.14); },
  resaca:()=>{ noise(300,1500,1.4,0.35,'lowpass'); tone(70,45,1.2,0.3,'sine'); },
  olon:()=>{ noise(2600,160,2.4,0.7,'lowpass'); tone(70,32,1.8,0.45,'sine'); },
  chapuzon:()=>{ noise(1700,350,0.28,0.3); },
  brazada:()=>{ noise(700,380,0.16,0.24,'lowpass'); },
  caracola:()=>{ tone(196,220,0.9,0.26,'triangle'); tone(294,330,0.9,0.14,'sine',0.06); tone(98,110,0.9,0.2,'sine'); },
  canto:()=>{ [659,784,988,880,784].forEach((f,i)=>{ tone(f,f*1.015,0.42,0.15,'sine',i*0.24); tone(f/2,f/2,0.42,0.07,'triangle',i*0.24); }); },
  perla:()=>{ const f=[784,880,988,1175][Math.floor(Math.random()*4)]; tone(f,f,0.3,0.1,'sine'); },
  burbuja:()=>tone(380,980,0.1,0.16,'sine'),
  chorro:()=>{ noise(900,3600,0.45,0.42); tone(120,240,0.3,0.25,'sine'); },
  pinza:()=>{ tone(900,500,0.04,0.2,'square'); tone(900,500,0.04,0.2,'square',0.1); },
  graznido:()=>{ [0,0.16,0.3].forEach(d=>tone(980,640,0.13,0.13,'sawtooth',d)); } });

// ---------- agua de ríos y pantanos: moja la orilla en vez de pasar por encima ----------
lvDrawWaterBand=function(X,Y,T,i0,i1){ const m=LV.m, j=m.h-1; if(!LV.hasWater) return; const wy=k=>Y(j)-T*0.12+Math.sin(time*0.05+k*1.3)*T*0.05+Math.sin(time*0.031-k*0.7)*T*0.035, x0=view.ox-2, x1=view.ox+view.dw+2, st=Math.max(6,T/3), wx=x=>(x-X(0))/T, tierra=i=>lvChar(i,j-1)==='#', fin=view.oy+view.dh+2;
  // barro mojado y piedras de orilla, medio hundidas
  for(let i=i0;i<=i1;i++){ if(!tierra(i)) continue; const x=X(i), y=wy(i+0.5), g=ctx.createLinearGradient(0,y-T*0.75,0,y+T*0.2); g.addColorStop(0,'rgba(8,16,15,0)'); g.addColorStop(1,'rgba(8,16,15,0.62)'); const L=!tierra(i-1)&&i>0, R=!tierra(i+1)&&i<m.w-1, a=L?-lvProfile(i,-1,j-0.4)*-1:0, b=R?-lvProfile(i,1,j-0.4):0; ctx.fillStyle=g; ctx.fillRect(x+(L?a*T:0),y-T*0.75,T+0.8+(b-(L?a:0))*T,T*0.95); }
  for(let i=i0-1;i<=i1+1;i++){ if(i<0||i>=m.w||!tierra(i)) continue; const borde=(!tierra(i-1)&&i>0)?-1:((!tierra(i+1)&&i<m.w-1)?1:0), r=lvRnd(i,171); if(!borde&&r<0.42) continue; const n=r>0.7?'rocaA':'rocaB', cx=X(i+0.5+(r-0.5)*0.8)+(borde?borde*T*(0.5-lvProfile(i,borde,j)):0); pinta(n,0,cx,wy(i)+T*(0.3+lvRnd(i,172)*0.16),T*(borde?1.25+r*0.7:0.65+r*0.8),(lvRnd(i,173)-0.5)*0.16,lvRnd(i,174)>0.5); }
  // agua: transparente arriba, honda abajo
  const pts=[]; for(let x=x0;x<x1+st;x+=st) pts.push([x,wy(wx(x))]); const g=ctx.createLinearGradient(0,Y(j)-T*0.15,0,Y(j)+T*1.05); g.addColorStop(0,'rgba(74,138,132,0.34)'); g.addColorStop(0.28,'rgba(36,92,96,0.72)'); g.addColorStop(1,'rgba(8,36,46,0.98)'); ctx.fillStyle=g; ctx.beginPath(); pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y):ctx.moveTo(x,y)); ctx.lineTo(x1,fin); ctx.lineTo(x0,fin); ctx.fill();
  // reflejo oscuro de la tierra y brillo solo en agua abierta
  for(let k=0;k+1<pts.length;k++){ const [ax,ay]=pts[k], [bx,by]=pts[k+1], t=tierra(Math.floor(wx(ax+st/2))); if(t){ ctx.fillStyle='rgba(10,24,20,0.26)'; ctx.fillRect(ax,ay+2,st+0.6,T*0.55); } ctx.strokeStyle=t?'rgba(205,232,220,0.2)':'rgba(205,240,230,0.5)'; ctx.lineWidth=t?1:1.7; ctx.beginPath(); ctx.moveTo(ax,ay); ctx.lineTo(bx,by); ctx.stroke(); }
  for(let k=Math.floor(wx(x0));k*T+X(0)<x1;k++){ const a=0.12+0.16*Math.sin(time*0.04+k*1.7); if(a<=0) continue; ctx.fillStyle='rgba(200,240,228,'+a.toFixed(2)+')'; ctx.beginPath(); ctx.ellipse(X(k)+((time*0.25+k*17)%T),Y(j)+T*(0.18+lvRnd(k,2)*0.6),T*(0.16+lvRnd(k,5)*0.25),1.3,0,0,7); ctx.fill(); }
  // espuma en los bordes
  for(let i=i0;i<=i1;i++){ if(!tierra(i)) continue; for(const s of [-1,1]){ if(i+s<0||i+s>=m.w||tierra(i+s)) continue; const sx=X(s<0?i:i+1)-s*lvProfile(i,s,j-0.1)*T, sy=wy(wx(sx)); for(let q=0;q<6;q++){ const u=((time*0.009+q/6+i*0.13)%1+1)%1; ctx.fillStyle='rgba(225,245,236,'+(0.55*(1-u)).toFixed(2)+')'; ctx.beginPath(); ctx.ellipse(sx+s*(u*T*0.6+T*0.12),sy+(q%2)*T*0.04,T*(0.15-u*0.06),T*0.045,0,0,7); ctx.fill(); } } } };

;
;
// ====================================================================
//  PIEZAS PINTADAS DEL BOSQUE: orillas, pilares, sogas, puertas, barrancos y manga
// ====================================================================
(()=>{ const N={orilla:3,junco:1,lirio:1,ramah:1,manga:3,porton:1,barranco:2,colga:1,pilar:2,ramas:1,soporte:2,nudo:1,pilote:1}; Object.assign(LV_SPRITES,N);
  for(const s in N){ LVI[s]=[]; for(let i=0;i<N[s];i++){ const src=lvAsset('sprites/lv/'+s+'_'+i+'.webp'); if(src){ const im=new Image(); im.src=src; LVI[s][i]=im; } } } })();
const mundoX=(x,T)=>(x-view.ox)/T+LV.cam.x;
// pilar tallado donde se amarran las barandas; la cuerda llega justo a sus vueltas
lvPost=function(side,x,foot,T){ const s=Math.round(mundoX(x,T)*2), v=lvRnd(s,41)>0.45?0:1, w=T*(v?1.3:1.36); 
  if(v&&!LV.def.costa) glowDot(x+(side?-1:1)*T*0.36,foot-T*1.1,T*0.7,'255,196,110'); pinta('pilar',v,x,foot+T*0.12,w,0,!!side); };
// soporte de palafito: baja hasta perderse bajo el agua
lvStilts=function(x,top,water,T,seed){ const v=lvMod(seed,2), im=lvim('soporte',v); if(!im) return; const H=water-top+T*0.95, w=Math.min(T*1.75,H*im.naturalWidth/im.naturalHeight), h0=w*im.naturalHeight/im.naturalWidth, nw=im.naturalWidth, nh=im.naturalHeight;
  const a=0.42, z=h0*a, y0=top-T*0.04; ctx.save(); ctx.translate(x,0); if(lvRnd(seed,5)>0.5) ctx.scale(-1,1);
  if(H<=h0*1.25) ctx.drawImage(im,-w/2,y0,w,H); else { ctx.drawImage(im,-w/2,y0+H-h0,w,h0); ctx.drawImage(im,0,0,nw,nh*0.66,-w/2,y0,w,Math.min(H-h0*0.5,h0*0.66*1.35)); }
  ctx.restore(); (LV.patas=LV.patas||[]).push([mundoX(x,T),w/T]); };
// rama vieja con la soga amarrada al centro
lvDrawSogas=function(X,Y,T){ const m=LV.m;
  for(const s of m.sogas){ const a=lvSogaAng(s,LV.t), x=X(s.x), y=Y(s.y), pts=[]; if(x<view.ox-T*8||x>view.ox+view.dw+T*8) continue;
    for(let k=0;k<=8;k++){ const f=k/8, b=a*(0.85+0.15*f); pts.push([x+Math.sin(b)*s.len*T*f, y+Math.cos(b)*s.len*T*f]); }
    const P=lvim('pilote',0), tapa=view.oy-T*1.5; if(P) for(const [dx,dt,g,dy] of [[-1.75,-0.75,0.62,0.35],[1.8,0.6,0.5,0.25]]){ const x0=x+dx*T, y0=y+dy*T, x1=x0+dt*T, L=Math.hypot(x1-x0,y0-tapa); if(y0<tapa) continue; ctx.save(); ctx.translate(x0,y0); ctx.rotate(Math.atan2(x1-x0,y0-tapa)); const lg=T*3.4; for(let q=0;q<L;q+=lg*0.94) ctx.drawImage(P,0,0,P.naturalWidth,P.naturalHeight*(q?0.62:0.97),-g*T/2,-q-lg,g*T,lg); ctx.restore(); }
    lvRope(pts.slice(0,8),T*0.19); const im=lvim('ramas',0); if(im){ const w=T*4.9, h=w*im.naturalHeight/im.naturalWidth; ctx.save(); ctx.translate(x,y); ctx.rotate(Math.sin(LV.t*0.03+s.x)*0.008-a*0.02); ctx.drawImage(im,-w*0.486,-h*0.42,w,h); ctx.restore(); }
    const e=pts[8], n=lvim('nudo',0); if(n){ const h=T*1.25, w=h*n.naturalWidth/n.naturalHeight; ctx.save(); ctx.translate(e[0],e[1]); ctx.rotate(-a+Math.sin(time*0.05+s.x)*0.03); ctx.drawImage(n,-w*0.5,-h*0.63,w,h); ctx.restore(); } }
  for(const f of m.foes) if(f.type==='brujo'&&f.dead) lvBrujoImg(5,X(f.px),Y(f.y0)+2,T,f.dir,1); };
// puerta de troncos que se hunde al abrirse
lvDrawDoor=function(i,j,x,y,T){ const id=lvTag(i,j), open=!!LV.flags[id], since=LV.flagT[id]===undefined?999:LV.t-LV.flagT[id], im=lvim('porton',0);
  if(!im||(open&&since>75)) return; let top=j; while(top>0&&lvChar(i,top-1)==='D') top--; let bot=j; while(lvChar(i,bot+1)==='D') bot++;
  if(open&&since%5===0&&since<70&&j===bot) puff(i+0.5,bot+1,3,'rgba(190,170,130,0.85)',{vx:0.09,up:-0.02});
  if(j!==Math.max(top,Math.max(0,Math.floor(LV.cam.y)-1))) return;
  const n=bot-top+1, y0=y-(j-top)*T, H1=n*T, slide=open?ease(since/70)*H1:0, sh=open?Math.sin(since*2.1)*T*0.05:0, W=im.naturalWidth, A=im.naturalHeight, w=T*1.66, q=n<4?1:Math.max(1,Math.round(H1/(w*A/W*0.95))), h=H1/q;
  ctx.save(); ctx.beginPath(); ctx.rect(x-T,y0-T*0.1,T*3,H1+T*0.18); ctx.clip(); ctx.translate(x+T*0.5+sh,y0+slide);
  for(let k=0;k<q;k++){ const ult=k===q-1; ctx.drawImage(im,0,A*0.02,W,A*(ult?0.98:0.82),-w/2,k*h-(k?1:0),w,h+(ult?T*0.06:2)); }
  const my=H1-T*1.6; ctx.fillStyle='#2e3326'; ctx.strokeStyle='#c9b98a'; ctx.lineWidth=1.6; ctx.beginPath(); ctx.arc(0,my,T*0.34,0,7); ctx.fill(); ctx.stroke(); lvSym('hoja',0,my,T*0.17,'rgba(170,255,150,'+(0.6+0.4*Math.sin(time*0.06)).toFixed(2)+')'); ctx.restore(); };
// mata que cae por el borde
function dibColga(ex,y,T,i,j,side){ if(LV.def.costa&&j>=11) return; const im=lvim('colga',0); if(!im) return; const w=T*(0.95+lvRnd(i,j+side)*0.45), h=w*im.naturalHeight/im.naturalWidth; ctx.save(); ctx.translate(ex,y); ctx.scale(side<0?1:-1,1); ctx.transform(1,0,Math.sin(time*0.03+i)*0.02,1,0,0); ctx.drawImage(im,0,im.naturalHeight*0.02,im.naturalWidth*0.8,im.naturalHeight*0.98,-w*0.3,-h*0.23,w*0.8,h*0.98); ctx.restore(); }
// manga de viento de tela
dibManga=function(c,X,Y,T){ const x=X(c.x-0.35), y=Y(c.y), f=LV.fx0||0, s=LV.sube||0, F=Math.min(1,Math.max(Math.abs(f),s)), v=F<0.25?0:(F<0.68?1:2), im=lvim('manga',v); pinta('poste',0,x,y+T*0.12,T*1.45); if(!im) return; const k=T*1.75/320;
  ctx.save(); ctx.translate(x+T*0.05,y-T*2.4); if(f<0&&s<=Math.abs(f)) ctx.scale(-1,1); const arriba=s>Math.abs(f)&&v>0; ctx.rotate((arriba?-(v===2?1.5:1.9):0)+Math.sin(time*(0.05+F*0.2))*(0.05+F*0.05)); ctx.transform(1,Math.sin(time*(0.09+F*0.25))*0.05*(0.4+F),0,1,0,0); ctx.drawImage(im,-im.naturalWidth*k*(v===0?0.12:0.03),0,im.naturalWidth*k,im.naturalHeight*k); ctx.restore(); };
// orilla lejana: cierra el fondo contra el agua, sin línea recta
function orillaLejana(T){ if(!LV.hasWater) return; const m=LV.m, md=MOOD[LV.def.back], yy=view.oy+(m.h-1-LV.cam.y)*T, x0=view.ox, w=view.dw; if(yy>view.oy+view.dh+T*3) return;
  for(const [n,al,par,an,gap,hun,sem] of [['orilla',0.74,0.32,4.6,3.6,0.05,3],['junco',0.6,0.5,2.3,5.3,0.12,8]]){ const im=lvTint(n,md.tint,al); if(!im) continue; const W=an*T, g=gap*T, off=LV.cam.x*T*par;
    for(let k=Math.floor((off-W)/g);k*g-off<w+W;k++){ const r=lvRnd(k,sem), ww=W*(0.75+r*0.5), h=ww*im.height/im.width, x=x0+k*g-off+r*T*1.4; if(n==='junco'&&r<0.3) continue; ctx.save(); ctx.translate(x,yy+hun*T); if(r>0.5) ctx.scale(-1,1); ctx.drawImage(im,-ww/2,-h,ww,h); ctx.restore(); }
    const g2=ctx.createLinearGradient(0,yy-T*1.9,0,yy+T*0.9); g2.addColorStop(0,'rgba('+md.fog+',0)'); g2.addColorStop(0.62,'rgba('+md.fog+',0.26)'); g2.addColorStop(1,'rgba('+md.fog+',0)'); ctx.fillStyle=g2; ctx.fillRect(x0,yy-T*1.9,w,T*2.8); } }
// agua de ríos y pantanos: la tierra sigue bajo la superficie y se pierde en lo hondo
lvDrawWaterBand=function(X,Y,T,i0,i1){ const m=LV.m, j=m.h-1; if(!LV.hasWater) return; const md=LV.def.back===2, D=lvim('dirt',0), sup=u=>Y(j)-T*0.14+Math.sin(time*0.045+u*1.1)*T*0.035+Math.sin(time*0.028-u*0.6)*T*0.03, x0=view.ox-2, x1=view.ox+view.dw+2, fin=view.oy+view.dh+2, st=Math.max(5,T/4), wx=x=>(x-X(0))/T, tierra=i=>lvChar(i,j-1)==='#', fondo=Math.max(fin,Y(j+1)+2);
  const runs=[]; for(let i=Math.max(0,i0-3);i<=Math.min(m.w-1,i1+3);i++){ if(!tierra(i)) continue; let a=i; while(a>0&&tierra(a-1)&&a>i0-8) a--; let b=i; while(b<m.w-1&&tierra(b+1)&&b<i1+8) b++; runs.push([a,b,a>0&&!tierra(a-1),b<m.w-1&&!tierra(b+1)]); i=b+1; }
  for(const [a,b,L,R] of runs){ const xa=X(a)+(L?lvProfile(a,-1,j-0.03)*T:0), xb=X(b+1)-(R?lvProfile(b,1,j-0.03)*T:0), n=6, H=fondo-Y(j);
    if(D){ ctx.save(); ctx.globalAlpha=0.8; ctx.beginPath(); ctx.moveTo(xa,Y(j)-T*0.12); ctx.lineTo(xb,Y(j)-T*0.12); if(R) for(let k=1;k<=n;k++) ctx.lineTo(xb+T*(1.15*Math.pow(k/n,0.8)+(lvRnd(b,k+60)-0.5)*0.24),Y(j)+H*k/n); else ctx.lineTo(xb,fondo); if(L) for(let k=n;k>=1;k--) ctx.lineTo(xa-T*(1.15*Math.pow(k/n,0.8)+(lvRnd(a,k+70)-0.5)*0.24),Y(j)+H*k/n); else ctx.lineTo(xa,fondo); ctx.closePath(); ctx.clip();
      for(let i=Math.max(a-3,i0-2);i<=Math.min(b+3,i1+2);i++) ctx.drawImage(D,lvMod(i,8)*128,lvMod(j,3)*128,128,128,X(i),Y(j)-T*0.14,T+0.8,H+T*0.2); ctx.fillStyle='rgba(6,10,8,0.38)'; ctx.fillRect(x0,Y(j)-T*0.14,x1-x0,H+T*0.2); ctx.restore(); }
    // sombra húmeda sobre la línea del agua, sin cortes
    { const g=ctx.createLinearGradient(0,Y(j)-T*0.85,0,Y(j)-T*0.05); g.addColorStop(0,'rgba(6,12,10,0)'); g.addColorStop(1,'rgba(6,12,10,0.55)'); ctx.save(); ctx.beginPath(); ctx.moveTo(xa+T*0.25,Y(j)-T*0.85); ctx.lineTo(xb-T*0.25,Y(j)-T*0.85); ctx.lineTo(xb,Y(j)); ctx.lineTo(xa,Y(j)); ctx.closePath(); ctx.fillStyle=g; ctx.fill(); ctx.restore(); }
    // raíces, piedras y helechos de la orilla: cubren el encuentro de tierra y agua
    const pon=(cx,sem,an,hun)=>{ const v=Math.floor(lvRnd(sem,181)*3); if(cx<x0-T*3||cx>x1+T*3) return; pinta('orilla',v,cx,sup(wx(cx))+T*hun,an*T,(lvRnd(sem,182)-0.5)*0.05,lvRnd(sem,183)>0.5); };
    for(let i=Math.ceil(a/4)*4;i<=b;i+=4){ if((L&&i-a<1.5)||(R&&b-i<1.5)) continue; pon(X(i+0.5+(lvRnd(i,184)-0.5)*1.6),i,2.7+lvRnd(i,185)*0.8,0.42); }
    if(R){ pon(xb-T*0.15,b*3+1,2.5+lvRnd(b,186)*0.6,0.5); if(lvRnd(b,187)>0.3) pinta('junco',0,xb+T*(1+lvRnd(b,188)*0.5),sup(b+2)+T*0.22,T*(1.3+lvRnd(b,189)*0.5),Math.sin(time*0.02+b)*0.025); } if(L){ pon(xa+T*0.15,a*3+2,2.5+lvRnd(a,186)*0.6,0.5); if(lvRnd(a,190)>0.4) pinta('junco',0,xa-T*(1+lvRnd(a,188)*0.5),sup(a-2)+T*0.22,T*(1.3+lvRnd(a,189)*0.5),Math.sin(time*0.02+a)*0.025,true); } }
  // cuerpo de agua: deja ver la orilla arriba y se cierra hacia abajo
  const pts=[]; for(let x=x0;x<x1+st;x+=st) pts.push([x,sup(wx(x))]); const linea=()=>{ ctx.beginPath(); pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y):ctx.moveTo(x,y)); };
  const g=ctx.createLinearGradient(0,Y(j)-T*0.16,0,Y(j)+T*1.02); if(md){ g.addColorStop(0,'rgba(66,140,138,0.42)'); g.addColorStop(0.3,'rgba(34,98,102,0.7)'); g.addColorStop(1,'rgba(9,42,52,0.97)'); } else { g.addColorStop(0,'rgba(104,140,132,0.42)'); g.addColorStop(0.3,'rgba(58,98,96,0.7)'); g.addColorStop(1,'rgba(16,42,46,0.97)'); }
  ctx.fillStyle=g; linea(); ctx.lineTo(x1,fin); ctx.lineTo(x0,fin); ctx.fill();
  ctx.lineCap='round'; ctx.lineJoin='round'; ctx.strokeStyle='rgba(214,238,226,0.34)'; ctx.lineWidth=T*0.05; linea(); ctx.stroke();
  // ondas donde algo toca el agua
  const aro=(cx,an,s)=>{ for(let q=0;q<2;q++){ const u=(time*0.008+q*0.5+s*0.37)%1, y=sup(wx(cx))+T*0.05; ctx.strokeStyle='rgba(222,244,234,'+(0.42*(1-u)).toFixed(2)+')'; ctx.lineWidth=1.3; ctx.beginPath(); ctx.ellipse(cx,y,an*(0.55+u*0.4),T*(0.05+u*0.06),0,0,7); ctx.stroke(); } };
  for(const [px,w] of LV.patas||[]) aro(X(px),w*T*0.6,px); LV.patas=[];
  // destellos tranquilos y nenúfares solo en agua abierta
  for(let k=Math.floor(wx(x0));k*T+X(0)<x1;k++){ if(tierra(k)) continue; const a=0.05+0.12*Math.sin(time*0.03+k*1.7); if(a>0){ ctx.fillStyle='rgba(206,238,226,'+a.toFixed(2)+')'; ctx.beginPath(); ctx.ellipse(X(k)+T*lvRnd(k,3),Y(j)+T*(0.2+lvRnd(k,2)*0.5),T*(0.16+lvRnd(k,5)*0.25),1.2,0,0,7); ctx.fill(); }
    if(lvMod(k,3)===0&&lvRnd(k,191)>0.62&&!tierra(k-1)&&!tierra(k+1)&&!tierra(k-2)&&!tierra(k+2)&&!tierra(k-3)&&!tierra(k+3)) pinta(lvRnd(k,192)>0.8?'ramah':'lirio',0,X(k+0.5)+Math.sin(time*0.012+k)*T*0.08,sup(k)+T*0.3,T*(1.5+lvRnd(k,193)*0.6),0,lvRnd(k,194)>0.5); }
};
// mapas angostos: el cerro sigue hacia los lados y se oscurece, sin borde recto
function paredesLejos(X,Y,T,j0,j1){ const m=LV.m, D=lvim('dirt',0); if(!D||m.h<=20) return; for(const s of [-1,1]){ const bx=s<0?X(0):X(m.w), lim=s<0?view.ox:view.ox+view.dw, an=(s<0?bx-lim:lim-bx); if(an<=0) continue; for(let j=j0;j<=j1;j++) for(let q=0;q*T<an+T;q++){ const i=s<0?-1-q:m.w+q; ctx.drawImage(D,lvMod(i,8)*128,lvMod(j,3)*128,128,128,X(i),Y(j),T+1,T+1); }
  const g=ctx.createLinearGradient(bx,0,lim,0); g.addColorStop(0,'rgba(8,6,5,0.35)'); g.addColorStop(1,'rgba(8,6,5,0.85)'); ctx.fillStyle=g; ctx.fillRect(Math.min(bx,lim)-1,view.oy,an+2,view.dh); } }
// tronco de fondo que se pierde en la neblina antes de llegar al suelo
function troncoNiebla(n,col,al){ const key='niebla'+n+col+al; if(VC[key]) return VC[key]; const im=lvTint(n,col,al); if(!im) return null; const c=document.createElement('canvas'); c.width=im.width; c.height=im.height; const g=c.getContext('2d'); g.drawImage(im,0,0); const q=g.createLinearGradient(0,c.height*0.56,0,c.height*0.8); q.addColorStop(0,'rgba(0,0,0,1)'); q.addColorStop(1,'rgba(0,0,0,0)'); g.globalCompositeOperation='destination-in'; g.fillStyle=q; g.fillRect(0,0,c.width,c.height); return VC[key]=c; }
;
// ====================================================================
//  LA HISTORIA Y LA GUÍA: una página corta antes de cada etapa y aprender tocando
// ====================================================================
const TACTIL=!(window.matchMedia&&matchMedia('(hover:hover) and (pointer:fine)').matches);
const PROLOGO=[
  {t:'La isla de los dos guardianes', x:'En Chiloé, el bosque y el mar tienen dueños. El Trauco cuida los árboles. La Pincoya cuida las aguas.', im:'sprites/trauco/idle_0.webp', bg:'sprites/lv/back_0.webp'},
  {t:'El pacto', x:'Hace mucho se hizo un pacto: la gente tomaría solo lo necesario y ellos mantendrían la vida. Después, todos olvidaron la promesa.', im:'sprites/lv/totem_0.webp', bg:'sprites/lv/back_2.webp'},
  {t:'Ecco', x:'Solo un pudú blanco la recuerda. Se llama Ecco y va a cruzar la isla entera para renovar el pacto, antes de que el bosque se apague.', im:'sprites/pudu/idle_0.webp', bg:'sprites/lv/back_0.webp'} ];
const CUENTOS=[
  {x:'Los bichos del sendero ya no reconocen a su guardián. El bosque despertó de mal humor.', q:'Avanza hasta el portal de piedra. Las palancas abren el camino.', im:'sprites/lv/frog_0.webp', bg:'sprites/lv/back_0.webp'},
  {x:'Los alerces más viejos guardan la memoria del pacto en su copa. Alguien, allá arriba, deja caer troncos.', q:'Sube hasta la copa. Los troncos se saltan o se rompen.', im:'sprites/lv/logroll_0.webp', bg:'sprites/lv/back_1.webp'},
  {x:'Los antiguos tallaron tótems para que nadie olvidara la promesa. El pantano se los está tragando.', q:'Lee los letreros: el chucao te canta el orden de los tótems.', im:'sprites/lv/totem_0.webp', bg:'sprites/lv/back_2.webp'},
  {x:'Un brujo vive del olvido: mientras nadie recuerde el pacto, él manda en el barranco.', q:'Cruza por las sogas. Devuélvele al brujo su mala luz con la espada.', im:'sprites/lv/brujo_0.webp', bg:'sprites/lv/back_1.webp'},
  {x:'Ecco llega al mar y lo encuentra enojado. Sin pacto, la Luna sube el agua cuando quiere.', q:'De día camina por la orilla. De noche, el mar sube. Cúbrete de las olas tras las rocas.', im:'sprites/lv/jaiba_0.webp', bg:'sprites/lv/costaA_0.webp'},
  {x:'En el muelle quedaron las caracolas con que los pescadores saludaban a la Pincoya. Hace años que nadie las toca.', q:'Golpea una caracola: el mar sube. Golpéala otra vez: el mar baja.', im:'sprites/lv/conch_1.webp', bg:'sprites/lv/costaB_0.webp'},
  {x:'De noche pasa el Caleuche, el barco de luz. Lleva a quienes el mar no quiso olvidar.', q:'Llama a la Luna con las caracolas: hay caminos que solo ella dibuja.', im:'sprites/lv/caleuche_0.webp', bg:'sprites/lv/costaB_1.webp'},
  {x:'Si la Pincoya baila mirando al mar, habrá abundancia. Si mira a la tierra, habrá hambre. Hoy mira a la tierra.', q:'No la ataques. Golpea la caracola que brilla: son nueve. Cada tres, el mar sube.', im:'sprites/lv/pincoya_0.webp', bg:'sprites/lv/costaA_1.webp'},
  {n:'El Trauco', x:'La Pincoya le contó la verdad: el Trauco no es malo. Está solo, cuidando una promesa que todos olvidaron.', q:'Junta la arena brillante y lánzasela. Cuando la cuente, acércate y mantén el botón de arena para renovar el pacto.', im:'sprites/trauco/idle_0.webp', bg:'sprites/lv/back_0.webp'} ];
const imgSrc=k=>{ try{ return lvAsset(k)||(window.ASSETS&&ASSETS[k])||''; }catch(e){ return ''; } };
(()=>{ const d=document.createElement('div'); d.id='cuento'; d.className='hidden'; d.innerHTML='<div class="cBg"></div><div class="cIm"><img alt=""></div><div class="cTx"><small></small><h1></h1><p></p><div class="cQ"></div><i></i></div>'; document.getElementById('hud').appendChild(d);
  const g=document.createElement('div'); g.id='guia'; g.className='hidden'; g.innerHTML='<div class="gAro"></div><div class="gDedo"></div><div class="gTx"><b></b><span></span><button type="button">Omitir guía</button></div>'; document.getElementById('hud').appendChild(g); g.querySelector('button').onclick=()=>guiaFin(); })();
let cuentoSigue=null, cuentoT=0;
function cuentoVe(o,sigue){ const d=document.getElementById('cuento'), q=s=>d.querySelector(s); show(null); state='start'; q('.cBg').style.backgroundImage='url('+imgSrc(o.bg)+')'; q('img').src=imgSrc(o.im); q('small').textContent=o.s||''; q('h1').textContent=o.t; q('p').textContent=o.x; q('.cQ').textContent=o.q||''; q('.cQ').style.display=o.q?'':'none'; q('i').textContent=(TACTIL?'Toca':'Haz clic')+' para '+(o.q?'empezar':'seguir'); d.classList.remove('hidden'); d.classList.remove('entra2'); void d.offsetWidth; d.classList.add('entra2'); cuentoSigue=sigue; cuentoT=performance.now(); }
function cuentoPasa(){ if(!cuentoSigue||performance.now()-cuentoT<450) return; const f=cuentoSigue; cuentoSigue=null; document.getElementById('cuento').classList.add('hidden'); f(); }
document.getElementById('cuento').addEventListener('click',cuentoPasa); addEventListener('keydown',e=>{ if(cuentoSigue&&(e.key===' '||e.key==='Enter')){ e.preventDefault(); cuentoPasa(); } });
// entrar a una etapa contando su parte de la historia
function irEtapa(i){ if(i==='sala') return playStage(i); const n=Math.min(+i||0,STAGES.length), c=CUENTOS[n], va=()=>cuentoVe({s:n<STAGES.length?'Etapa '+(n+1):'Etapa final',t:c.n||STAGES[n].name,x:c.x,q:c.q,im:c.im,bg:c.bg},()=>{ playStage(n); if(n===0&&!hero.guia) guiaInicia(); });
  if(n===0&&!hero.prologo){ let k=0; const pag=()=>k<PROLOGO.length?cuentoVe(PROLOGO[k++],pag):(hero.prologo=1,saveHero(),va()); pag(); } else va(); }

// ---------- guía: se aprende haciéndolo, con el dedo sobre el botón de verdad ----------
let GUIA=null;
const PASOS=[
  {b:'Camina',   t:'Arrastra la rueda hacia los lados', k:'Flechas ← →', el:'stick', g:'lados', ok:G=>Math.abs(LV.p.x-G.x0)>3},
  {b:'Salta',    t:'Toca el centro de la rueda', k:'Barra espaciadora', el:'knob', g:'toca', ok:G=>{ if(LV.p.jumps>0&&!G.a) G.a=1; return G.a&&LV.p.on; }},
  {b:'Salta doble', t:'Toca el centro dos veces seguidas. Si vas corriendo, llegas más lejos', k:'Espacio dos veces', el:'knob', g:'doble', ok:G=>{ if(LV.p.jumps>1) G.a=1; return G.a&&LV.p.on; }},
  {b:'Golpea',   t:'Toca la espada', k:'Tecla J', el:'t-atk', g:'toca', ok:()=>LV.p.atk>0},
  {b:'Impulso',  t:'Toca el ciervo. Sirve en el suelo y también en el aire, para llegar más lejos', k:'Tecla K', el:'t-dash', g:'toca', ok:()=>LV.p.dash>0},
  {b:'Lanza hojas', t:'Desliza el dedo por la pantalla: salen hacia donde dibujas', k:'Tecla I', el:null, g:'desliza', ok:()=>LV.p.cast>0||LV.shots.length>0},
  {b:'Cúrate',   t:'Mantén apretado el corazón. Gasta la barra verde', k:'Mantén la tecla L', el:'t-heal', g:'manten', ok:G=>{ G.c=keys['l']?(G.c||0)+1:0; return G.c>24; }} ];
function guiaInicia(){ GUIA={i:0,x0:LV.p.x,esp:0}; guiaPinta(); }
function guiaFin(){ GUIA=null; hero.guia=1; saveHero(); document.getElementById('guia').classList.add('hidden'); }
function guiaPinta(){ const P=PASOS[GUIA.i], d=document.getElementById('guia'), w=document.getElementById('wrap').getBoundingClientRect(); d.classList.remove('hidden','bien'); d.querySelector('b').textContent=(GUIA.i+1)+' de '+PASOS.length+' · '+P.b; d.querySelector('span').textContent=TACTIL?P.t:P.k; const a=d.querySelector('.gAro'), f=d.querySelector('.gDedo'); f.className='gDedo g-'+P.g; guiaLugar(); }
function guiaLugar(){ const P=PASOS[GUIA.i], d=document.getElementById('guia'), w=document.getElementById('wrap').getBoundingClientRect(), a=d.querySelector('.gAro'), f=d.querySelector('.gDedo'); a.style.display=f.style.display=TACTIL?'':'none'; let r; if(P.el){ const e=document.getElementById(P.el).getBoundingClientRect(); r=[e.left-w.left,e.top-w.top,e.width,e.height]; } else { r=[w.width*0.42,w.height*0.46,w.width*0.16,60]; a.style.display='none'; } a.style.left=r[0]-8+'px'; a.style.top=r[1]-8+'px'; a.style.width=r[2]+16+'px'; a.style.height=r[3]+16+'px'; f.style.left=r[0]+r[2]/2-17+'px'; f.style.top=r[1]+r[3]/2-17+'px'; }
function guiaPaso(){ if(!GUIA||!LV||state!=='level') return; const d=document.getElementById('guia'); if(time%12===0) guiaLugar(); if(GUIA.esp>0){ if(--GUIA.esp===0){ GUIA.i++; GUIA.a=GUIA.c=0; GUIA.x0=LV.p.x; if(GUIA.i>=PASOS.length){ guiaFin(); lvSay('¡Listo! El bosque te espera, guardián.',150); } else guiaPinta(); } return; } if(PASOS[GUIA.i].ok(GUIA)){ GUIA.esp=38; d.classList.add('bien'); d.querySelector('span').textContent='¡Bien!'; sfx('perla'); } }
// al salir al menú la guía se esconde y al volver sigue donde quedó
{ const s0=show; show=function(id){ s0(id); const g=document.getElementById('guia'); if(g) g.classList.toggle('hidden',!GUIA||!!id); }; }
// letreros con las palabras del celular
if(TACTIL){ const D=[['Mantén SALTO para llegar más alto','Toca el centro de la rueda para saltar. Dos toques seguidos: doble salto'],[' Se puede saltar dos veces.',''],['usa el dash','usa el impulso (el ciervo)'],['(mantén ↑ o el botón de salto)','(mantén la rueda hacia arriba)'],['Las hojas (I)','Las hojas']]; STAGES.forEach(S=>{ const b=S.build; S.build=function(){ const m=b.call(S); for(const g of m.signs) for(const [a,c] of D) g.text=g.text.replace(a,c); return m; }; }); }
// cómo jugar: dibujos y una línea por cosa
(()=>{ const h=document.getElementById('howScreen'), ui=n=>'<img alt="" src="'+imgSrc('sprites/ui/btn_'+n+'.webp')+'">', F=TACTIL?[['knob','Rueda','Arrástrala para caminar. Toca el centro para saltar; dos toques, doble salto.'],['atk','Espada','Toca para golpear. Desliza desde el botón para golpear arriba o abajo.'],['wave','Hojas','Desliza el dedo por la pantalla y salen hacia allá.'],['dash','Impulso','Avanzas rápido y esquivas golpes.'],['heal','Curar','Mantén apretado. Gasta la barra verde.'],['sand','Arena','Solo con el Trauco: toca para lanzarla y mantén para renovar el pacto.']]
    :[['knob','← →  y  Espacio','Caminar y saltar. Dos veces es doble salto.'],['atk','J','Espada. Con ↑ o ↓ golpeas en esa dirección.'],['wave','I','Hojas.'],['dash','K','Impulso: avanzas rápido y esquivas golpes.'],['heal','L','Mantén para curarte. Gasta la barra verde.'],['sand','O','Con el Trauco: lanza la arena y mantén para renovar el pacto.']];
  h.querySelectorAll('p').forEach(p=>p.remove()); const c=document.createElement('div'); c.className='comoG'; c.innerHTML=F.map(([i,t,x])=>'<div>'+ui(i)+'<span><b>'+t+'</b>'+x+'</span></div>').join(''); const ok=document.getElementById('howOk'); h.insertBefore(c,ok);
  const pr=document.createElement('button'); pr.className='btn'; pr.id='howPr'; pr.textContent='Practicar'; pr.onclick=()=>{ paused=false; playStage(0); guiaInicia(); }; const fila=document.createElement('div'); fila.className='comoB'; h.insertBefore(fila,ok); fila.append(pr,ok); })();
// saltar con el pulgar izquierdo: un toque en la rueda salta, dos toques es doble salto.
// si venía corriendo, sigue avanzando en el aire aunque suelte la rueda para tocar
const TOQ={id:null,t:0,x:0,y:0,m:0,dir:0,dt:-999,va:0,k:0};
{ const z=document.getElementById('stickZone'); let fin=0;
  z.addEventListener('pointerdown',e=>{ if(TOQ.id!==null) return; TOQ.id=e.pointerId; TOQ.t=performance.now(); TOQ.x=e.clientX; TOQ.y=e.clientY; TOQ.m=0; });
  z.addEventListener('pointermove',e=>{ if(e.pointerId===TOQ.id) TOQ.m=Math.max(TOQ.m,Math.hypot(e.clientX-TOQ.x,e.clientY-TOQ.y)); });
  z.addEventListener('pointercancel',e=>{ if(e.pointerId===TOQ.id) TOQ.id=null; });
  z.addEventListener('pointerup',e=>{ if(e.pointerId!==TOQ.id) return; TOQ.id=null; if(TOQ.m>14||performance.now()-TOQ.t>240||!enJuego()) return;
    if(!TOQ.va&&time-TOQ.dt<32){ TOQ.va=TOQ.dir; TOQ.k=0; } clearTimeout(fin); jumpKey='touch'; jumpPress(); fin=setTimeout(()=>{ if(jumpKey==='touch') jumpKey=null; },110); }); }
function toquePaso(){ const d=TOQ.id!==null&&TOQ.m>14; if(!TOQ.va){ if(stickX){ TOQ.dir=Math.sign(stickX); TOQ.dt=time; } return; }
  TOQ.k++; const suelo=state==='level'&&LV?(LV.p.on||LV.p.climb||LV.p.soga!==null):player.onGround; if(d||TOQ.k>110||(TOQ.k>6&&suelo)||!enJuego()){ if(!d){ keys.arrowright=keys.arrowleft=false; stickX=0; TOQ.dt=time; } TOQ.va=0; return; }
  stickX=TOQ.va; keys.arrowright=TOQ.va>0; keys.arrowleft=TOQ.va<0; }

boot();
