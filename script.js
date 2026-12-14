/* AMACAD Studio — نموذج بيانات واحد يغذّي محرر 2D وعرض 3D (لا توجد نسختان منفصلتان). */
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const KEY='architect3d.autosave.v1';   // مفتاح قديم للترحيل فقط
const newState=()=>({name:'مشروعي السكني',floors:[{n:'الطابق الأرضي',h:3,v:true,items:[]}],cur:0});
let S=newState();                       // حالة المشروع (بالأمتار)
let tool='select',sel=null,draft=null,drag=null,pan=null,tab='props',uid=1,hist=[],fut=[];
let view={x:80,y:60,k:60};              // تحويل العرض: بكسل لكل متر
const cfg={door:0.9,win:1.2,col:0.3,th:0.2,wh:3};
const UNITS={m:[1,'m'],cm:[100,'cm'],mm:[1000,'mm']};
let unit='m';
const fmt=v=>(v*UNITS[unit][0]).toFixed(unit==='m'?2:unit==='cm'?0:0)+' '+UNITS[unit][1];
const items=()=>S.floors[S.cur].items;
const nid=()=>uid++;

/* ---------- تراجع/إعادة وحفظ تلقائي ---------- */
const snapshot=()=>JSON.stringify(S);
function commit(){hist.push(snapshot());if(hist.length>80)hist.shift();fut=[];changed();}
function changed(){persist();rebuild3D();draw();renderPanel();updateErr();}
function restore(j){S=JSON.parse(j);sel=null;uid=1+Math.max(0,...S.floors.flatMap(f=>f.items.map(i=>i.id)));$('#pname').value=S.name;changed();}
function undo(){if(hist.length>1){fut.push(hist.pop());restore(hist[hist.length-1]);}}
function redo(){if(fut.length){const j=fut.pop();hist.push(j);restore(j);}}

/* ---------- هندسة مساعدة ---------- */
const len=w=>Math.hypot(w.x2-w.x1,w.y2-w.y1);
const wpt=(w,u)=>({x:w.x1+(w.x2-w.x1)*u,y:w.y1+(w.y2-w.y1)*u});
const wallById=id=>items().find(i=>i.id===id);
function distSeg(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy||1e-9;let u=((p.x-a.x)*dx+(p.y-a.y)*dy)/l2;u=Math.max(0,Math.min(1,u));return{d:Math.hypot(p.x-(a.x+dx*u),p.y-(a.y+dy*u)),u};}
function nearestWall(p){let best=null;for(const w of items())if(w.t==='wall'){const r=distSeg(p,{x:w.x1,y:w.y1},{x:w.x2,y:w.y2});if(!best||r.d<best.d)best={w,u:r.u,d:r.d};}return best;}
function snapPt(p,shift,from){
  if($('#snap').checked){
    for(const w of items())if(w.t==='wall')for(const [x,y] of [[w.x1,w.y1],[w.x2,w.y2]])if(Math.hypot(p.x-x,p.y-y)<0.2)return{x,y};
    p={x:Math.round(p.x*4)/4,y:Math.round(p.y*4)/4};
  }
  if(shift&&from){Math.abs(p.x-from.x)>Math.abs(p.y-from.y)?p.y=from.y:p.x=from.x;}   // قفل المحور
  return p;
}
const S2W=(sx,sy)=>({x:(sx-view.x)/view.k,y:(sy-view.y)/view.k});

/* ---------- رسم 2D ---------- */
const cv=$('#cv'),cx=cv.getContext('2d');
function resize(){const r=cv.parentElement.getBoundingClientRect(),d=devicePixelRatio||1;if(!r.width)return;cv.width=r.width*d;cv.height=r.height*d;cx.setTransform(d,0,0,d,0,0);draw();}
function draw(){
  const W=cv.clientWidth,H=cv.clientHeight;cx.clearRect(0,0,W,H);cx.fillStyle='#f7f9fc';cx.fillRect(0,0,W,H);
  const k=view.k,X=x=>x*k+view.x,Y=y=>y*k+view.y;
  if($('#grid').checked){
    const x0=Math.floor(-view.x/k),x1=Math.ceil((W-view.x)/k),y0=Math.floor(-view.y/k),y1=Math.ceil((H-view.y)/k);
    cx.lineWidth=1;
    for(let i=x0;i<=x1;i++){cx.strokeStyle=i%5?'#e4e9f2':'#c9d3e6';cx.beginPath();cx.moveTo(X(i),0);cx.lineTo(X(i),H);cx.stroke();}
    for(let i=y0;i<=y1;i++){cx.strokeStyle=i%5?'#e4e9f2':'#c9d3e6';cx.beginPath();cx.moveTo(0,Y(i));cx.lineTo(W,Y(i));cx.stroke();}
  }
  const its=items();
  // غرف
  for(const r of its)if(r.t==='room'){cx.fillStyle=r.color||'#fbe8d0';cx.fillRect(X(r.x),Y(r.y),r.w*k,r.h*k);
    cx.fillStyle='#233';cx.font='600 13px Cairo';cx.textAlign='center';cx.fillText(r.name,X(r.x+r.w/2),Y(r.y+r.h/2)-2);cx.font='12px Cairo';cx.fillText((r.w*r.h).toFixed(2)+' m²',X(r.x+r.w/2),Y(r.y+r.h/2)+14);}
  // جدران
  for(const w of its)if(w.t==='wall'){cx.strokeStyle='#14213d';cx.lineWidth=Math.max(2,w.th*k);cx.lineCap='square';cx.beginPath();cx.moveTo(X(w.x1),Y(w.y1));cx.lineTo(X(w.x2),Y(w.y2));cx.stroke();}
  // فتحات
  for(const o of its)if(o.t==='door'||o.t==='window'){const w=wallById(o.wid);if(!w)continue;const c=wpt(w,o.u),a=Math.atan2(w.y2-w.y1,w.x2-w.x1);
    cx.save();cx.translate(X(c.x),Y(c.y));cx.rotate(a);const hw=o.w*k/2,t=Math.max(3,w.th*k);
    cx.fillStyle='#f7f9fc';cx.fillRect(-hw,-t/2-1,o.w*k,t+2);
    if(o.t==='window'){cx.fillStyle='#4aa3ff';cx.fillRect(-hw,-2,o.w*k,4);}
    else{cx.strokeStyle='#8b5a2b';cx.lineWidth=2;cx.beginPath();cx.moveTo(-hw,0);cx.lineTo(-hw,-o.w*k);cx.stroke();cx.lineWidth=1;cx.beginPath();cx.arc(-hw,0,o.w*k,-Math.PI/2,0);cx.stroke();}
    cx.restore();}
  for(const c of its)if(c.t==='column'){cx.fillStyle='#14213d';cx.fillRect(X(c.x-c.s/2),Y(c.y-c.s/2),c.s*k,c.s*k);}
  for(const d of its)if(d.t==='dim')dim(d.x1,d.y1,d.x2,d.y2,X,Y);
  for(const t of its)if(t.t==='text'){cx.fillStyle='#14213d';cx.font='600 14px Cairo';cx.textAlign='center';cx.fillText(t.s,X(t.x),Y(t.y));}
  // العنصر المحدد
  const s=sel&&its.find(i=>i.id===sel);if(s){cx.strokeStyle='#1e7cf2';cx.lineWidth=2;cx.setLineDash([6,4]);const b=bbox(s);cx.strokeRect(X(b.x0)-4,Y(b.y0)-4,(b.x1-b.x0)*k+8,(b.y1-b.y0)*k+8);cx.setLineDash([]);}
  // معاينة الرسم
  if(draft&&draft.cur){cx.strokeStyle='#1e7cf2';cx.lineWidth=2;cx.setLineDash([6,4]);
    if(draft.t==='room')cx.strokeRect(X(draft.x1),Y(draft.y1),(draft.cur.x-draft.x1)*k,(draft.cur.y-draft.y1)*k);
    else{cx.beginPath();cx.moveTo(X(draft.x1),Y(draft.y1));cx.lineTo(X(draft.cur.x),Y(draft.cur.y));cx.stroke();dim(draft.x1,draft.y1,draft.cur.x,draft.cur.y,X,Y);}
    cx.setLineDash([]);}
  $('#zoomv').textContent=Math.round(view.k/60*100)+'%';
}
function dim(x1,y1,x2,y2,X,Y){cx.strokeStyle='#1e7cf2';cx.fillStyle='#1e7cf2';cx.lineWidth=1;cx.beginPath();cx.moveTo(X(x1),Y(y1));cx.lineTo(X(x2),Y(y2));cx.stroke();
  for(const [x,y] of [[x1,y1],[x2,y2]]){cx.beginPath();cx.arc(X(x),Y(y),3,0,7);cx.fill();}
  cx.font='600 12px Cairo';cx.textAlign='center';cx.fillText(fmt(Math.hypot(x2-x1,y2-y1)),X((x1+x2)/2),Y((y1+y2)/2)-6);}
function bbox(i){
  if(i.t==='wall'||i.t==='dim')return{x0:Math.min(i.x1,i.x2),y0:Math.min(i.y1,i.y2),x1:Math.max(i.x1,i.x2),y1:Math.max(i.y1,i.y2)};
  if(i.t==='room')return{x0:i.x,y0:i.y,x1:i.x+i.w,y1:i.y+i.h};
  if(i.t==='column')return{x0:i.x-i.s/2,y0:i.y-i.s/2,x1:i.x+i.s/2,y1:i.y+i.s/2};
  if(i.t==='text')return{x0:i.x-.5,y0:i.y-.3,x1:i.x+.5,y1:i.y+.1};
  const w=wallById(i.wid);if(!w)return{x0:0,y0:0,x1:0,y1:0};const c=wpt(w,i.u);return{x0:c.x-i.w/2,y0:c.y-i.w/2,x1:c.x+i.w/2,y1:c.y+i.w/2};}
function hit(p){
  const its=items();
  for(const o of [...its].reverse()){
    if(o.t==='door'||o.t==='window'){const w=wallById(o.wid);if(w){const c=wpt(w,o.u);if(Math.hypot(p.x-c.x,p.y-c.y)<Math.max(o.w/2,.3))return o;}}
    else if(o.t==='column'&&Math.abs(p.x-o.x)<o.s/2+.1&&Math.abs(p.y-o.y)<o.s/2+.1)return o;
    else if(o.t==='text'&&Math.hypot(p.x-o.x,p.y-o.y)<.5)return o;
  }
  for(const o of [...its].reverse()){
    if(o.t==='wall'&&distSeg(p,{x:o.x1,y:o.y1},{x:o.x2,y:o.y2}).d<o.th/2+.1)return o;
    if(o.t==='dim'&&distSeg(p,{x:o.x1,y:o.y1},{x:o.x2,y:o.y2}).d<.15)return o;
  }
  for(const o of [...its].reverse())if(o.t==='room'&&p.x>=o.x&&p.x<=o.x+o.w&&p.y>=o.y&&p.y<=o.y+o.h)return o;
  return null;
}

/* ---------- التفاعل (ماوس/لمس) ---------- */
function pos(e){const r=cv.getBoundingClientRect();return{sx:e.clientX-r.left,sy:e.clientY-r.top};}
cv.addEventListener('contextmenu',e=>{e.preventDefault();draft=null;draw();});
cv.addEventListener('pointerdown',e=>{
  cv.setPointerCapture(e.pointerId);const {sx,sy}=pos(e),raw=S2W(sx,sy);
  if(e.button===1||e.button===2||e.altKey||e.code==='Space'){pan={sx,sy,vx:view.x,vy:view.y};return;}
  const p=snapPt({...raw},e.shiftKey,draft&&{x:draft.x1,y:draft.y1});
  if(tool==='select'){const h=hit(raw);sel=h?h.id:null;if(h)drag={start:p,orig:JSON.parse(JSON.stringify(h)),id:h.id,moved:false};renderPanel();draw();return;}
  if(tool==='wall'){
    if(!draft)draft={t:'wall',x1:p.x,y1:p.y,cur:p};
    else{if(Math.hypot(p.x-draft.x1,p.y-draft.y1)>.05){items().push({id:nid(),t:'wall',x1:draft.x1,y1:draft.y1,x2:p.x,y2:p.y,th:cfg.th,h:cfg.wh,color:'#c8c2b8'});commit();}draft={t:'wall',x1:p.x,y1:p.y,cur:p};}
  }
  else if(tool==='dim'){if(!draft)draft={t:'dim',x1:p.x,y1:p.y,cur:p};else{items().push({id:nid(),t:'dim',x1:draft.x1,y1:draft.y1,x2:p.x,y2:p.y});draft=null;commit();}}
  else if(tool==='room'){draft={t:'room',x1:p.x,y1:p.y,cur:p};}
  else if(tool==='door'||tool==='window'){const n=nearestWall(raw);if(n&&n.d<.5){const w=cfg[tool==='door'?'door':'win'];items().push({id:nid(),t:tool,wid:n.w.id,u:n.u,w,sill:tool==='door'?0:0.9,oh:tool==='door'?2.1:1.2});sel=items().at(-1).id;commit();}else status('اقترب من جدار لوضع '+(tool==='door'?'الباب':'النافذة'));}
  else if(tool==='column'){items().push({id:nid(),t:'column',x:p.x,y:p.y,s:cfg.col,h:cfg.wh,color:'#9aa3b2'});sel=items().at(-1).id;commit();}
  else if(tool==='text'){const s=prompt('النص:');if(s){items().push({id:nid(),t:'text',x:p.x,y:p.y,s});commit();}}
  draw();
});
cv.addEventListener('pointermove',e=>{
  const {sx,sy}=pos(e),raw=S2W(sx,sy);
  if(pan){view.x=pan.vx+sx-pan.sx;view.y=pan.vy+sy-pan.sy;draw();return;}
  const p=snapPt({...raw},e.shiftKey,draft&&{x:draft.x1,y:draft.y1});
  $('#pos').textContent=`X: ${p.x.toFixed(2)}  Y: ${p.y.toFixed(2)}`;
  if(draft){draft.cur=p;status(draft.t==='room'?`${fmt(Math.abs(p.x-draft.x1))} × ${fmt(Math.abs(p.y-draft.y1))}`:fmt(Math.hypot(p.x-draft.x1,p.y-draft.y1)));draw();}
  if(drag){const o=items().find(i=>i.id===drag.id),d=drag.orig,dx=p.x-drag.start.x,dy=p.y-drag.start.y;drag.moved=true;
    if(o.t==='wall'||o.t==='dim'){o.x1=d.x1+dx;o.y1=d.y1+dy;o.x2=d.x2+dx;o.y2=d.y2+dy;}
    else if(o.t==='door'||o.t==='window'){const n=nearestWall(raw);if(n&&n.d<.6){o.wid=n.w.id;o.u=Math.min(.98,Math.max(.02,n.u));}}
    else{o.x=d.x+dx;o.y=d.y+dy;}
    draw();rebuild3D();}
});
cv.addEventListener('pointerup',e=>{
  pan=null;
  if(draft&&draft.t==='room'){const c=draft.cur,r={x:Math.min(draft.x1,c.x),y:Math.min(draft.y1,c.y),w:Math.abs(c.x-draft.x1),h:Math.abs(c.y-draft.y1)};
    if(r.w>.3&&r.h>.3){items().unshift({id:nid(),t:'room',...r,name:'غرفة '+(items().filter(i=>i.t==='room').length+1),color:'#fbe8d0'});commit();}draft=null;draw();}
  if(drag){if(drag.moved)commit();drag=null;}
});
cv.addEventListener('dblclick',()=>{if(draft&&draft.t==='wall'){draft=null;draw();}});
cv.addEventListener('wheel',e=>{e.preventDefault();const {sx,sy}=pos(e),b=S2W(sx,sy),f=e.deltaY<0?1.12:1/1.12;view.k=Math.min(300,Math.max(12,view.k*f));view.x=sx-b.x*view.k;view.y=sy-b.y*view.k;draw();},{passive:false});
addEventListener('keydown',e=>{
  if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  const m={v:'select',w:'wall',d:'door',n:'window',c:'column',r:'room',m:'dim',t:'text'}[e.key.toLowerCase()];
  if(e.key==='Escape'){draft=null;draw();}
  else if(e.key==='Delete'||e.key==='Backspace')act('del');
  else if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();undo();}
  else if((e.ctrlKey||e.metaKey)&&e.key==='y'){e.preventDefault();redo();}
  else if(m&&!e.ctrlKey)setTool(m);
});
function setTool(t){tool=t;draft=null;$$('#tools [data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===t));cv.style.cursor=t==='select'?'default':'crosshair';status('الأداة: '+({select:'تحديد',wall:'جدار (انقر لكل نقطة، Esc للإنهاء، Shift لقفل المحور)',door:'باب (انقر على جدار)',window:'نافذة (انقر على جدار)',column:'عمود',room:'غرفة (اسحب مستطيلاً)',dim:'أبعاد (نقطتان)',text:'نص'}[t]));}
const status=s=>{$('#status').textContent=s;$('#hud').textContent=s;};

/* ---------- الإجراءات ---------- */
function act(a){
  const its=items(),s=its.find(i=>i.id===sel);
  if(a==='new'){newProject();}
  else if(a==='save'||a==='export'){a==='save'?download(S.name+'.a3d.json',JSON.stringify(S),'application/json'):showExport();}
  else if(a==='open'||a==='projects'){showDash();}else if(a==='import'){$('#file').click();}else if(a==='settings'){showSet();}
  else if(a==='undo')undo();else if(a==='redo')redo();
  else if(a==='del'&&s){S.floors[S.cur].items=its.filter(i=>i.id!==s.id&&i.wid!==s.id);sel=null;commit();}
  else if(a==='dup'&&s){const c=JSON.parse(JSON.stringify(s));c.id=nid();for(const k of ['x','x1','x2'])if(k in c)c[k]+=.5;for(const k of ['y','y1','y2'])if(k in c)c[k]+=.5;if(c.t==='door'||c.t==='window')c.u=Math.min(.95,c.u+.1);its.push(c);sel=c.id;commit();}
  else if(a==='rot'&&s){if(s.t==='wall'||s.t==='dim'){const cx_=(s.x1+s.x2)/2,cy=(s.y1+s.y2)/2,r=(x,y)=>[cx_-(y-cy),cy+(x-cx_)];[s.x1,s.y1]=r(s.x1,s.y1);[s.x2,s.y2]=r(s.x2,s.y2);commit();}else if(s.t==='room'){const cx_=s.x+s.w/2,cy=s.y+s.h/2;[s.w,s.h]=[s.h,s.w];s.x=cx_-s.w/2;s.y=cy-s.h/2;commit();}}
  else if(a==='fit')fitView();
  else if(a==='help')alert('اختصارات: V تحديد، W جدار، D باب، N نافذة، C عمود، R غرفة، M أبعاد، T نص.\nعجلة الماوس للتكبير، الزر الأوسط أو Alt للتحريك، Shift لقفل المحور، Esc لإنهاء الرسم، Ctrl+Z/Y تراجع/إعادة.\nالمشروع يُحفظ تلقائياً في المتصفح.');
}
function download(name,data,type){const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
$('#file').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)importFile(f);});
$('#pname').addEventListener('input',e=>{S.name=e.target.value;persist();});
$('#unit').addEventListener('change',e=>{unit=e.target.value;const t=settings();t.unit=unit;LS.setItem(SET,JSON.stringify(t));draw();renderPanel();});
$('#snap').addEventListener('change',draw);$('#grid').addEventListener('change',draw);
$$('[data-a]').forEach(b=>b.addEventListener('click',()=>act(b.dataset.a)));
$$('#tools [data-t]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.t)));
function fitView(){const its=items().filter(i=>i.t!=='door'&&i.t!=='window');if(!its.length){view={x:80,y:60,k:60};draw();return;}
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;its.forEach(i=>{const b=bbox(i);x0=Math.min(x0,b.x0);y0=Math.min(y0,b.y0);x1=Math.max(x1,b.x1);y1=Math.max(y1,b.y1);});
  const W=cv.clientWidth||800,H=cv.clientHeight||500;view.k=Math.min(300,Math.max(12,Math.min((W-120)/(x1-x0||1),(H-120)/(y1-y0||1))));view.x=(W-(x1-x0)*view.k)/2-x0*view.k;view.y=(H-(y1-y0)*view.k)/2-y0*view.k;draw();}

/* ---------- نمط العرض والتبويبات ---------- */
function setView(v){$('#stage').className='stage v'+v;$$('#side [data-v]').forEach(b=>b.classList.toggle('on',b.dataset.v===v));setTimeout(()=>{resize();resize3D();},0);}
function setTab(t){tab=t;$$('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));renderPanel();}
$$('#side [data-v]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.v)));
$$('#side [data-tab],#tabs [data-tab]').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.tab)));

/* ---------- لوحة الخصائص والتبويبات ---------- */
const row=(l,inp)=>`<div class="row"><label>${l}</label>${inp}</div>`;
const num=(l,k,v,step=.05)=>row(l,`<input type="number" step="${step}" data-k="${k}" value="${(+v).toFixed(3)}">`);
const NAMES={wall:'جدار',door:'باب',window:'نافذة',column:'عمود',room:'غرفة',dim:'بُعد',text:'نص'};
function renderPanel(){
  const P=$('#panel'),its=items(),s=its.find(i=>i.id===sel);
  if(tab==='props'){
    if(!s){P.innerHTML='<h4>خصائص العنصر</h4><p class="note">حدّد عنصراً من المخطط لتعديل خصائصه، أو اختر أداة للرسم.</p>';return;}
    let h=`<h4>${NAMES[s.t]}</h4>`;
    if(s.t==='wall')h+=row('الطول (م)',`<input type="number" step="0.05" id="wlen" value="${len(s).toFixed(2)}">`)+num('الارتفاع (م)','h',s.h)+num('السماكة (م)','th',s.th,.01)+row('اللون',`<input type="color" data-k="color" value="${s.color}">`);
    if(s.t==='door'||s.t==='window')h+=num('العرض (م)','w',s.w)+num('ارتفاع الفتحة (م)','oh',s.oh)+num('ارتفاع الحافة (م)','sill',s.sill)+num('الموضع على الجدار (0-1)','u',s.u,.01);
    if(s.t==='column')h+=num('المقاس (م)','s',s.s,.05)+num('الارتفاع (م)','h',s.h)+row('اللون',`<input type="color" data-k="color" value="${s.color}">`);
    if(s.t==='room')h+=row('الاسم',`<input data-k="name" value="${s.name}">`)+num('العرض (م)','w',s.w)+num('الطول (م)','h',s.h)+row('اللون',`<input type="color" data-k="color" value="${s.color}">`)+`<p class="note">المساحة: ${(s.w*s.h).toFixed(2)} م²</p>`;
    if(s.t==='text')h+=row('النص',`<input data-k="s" value="${s.s}">`);
    if(s.t==='dim')h+=`<p class="note">المسافة: ${fmt(len({x1:s.x1,y1:s.y1,x2:s.x2,y2:s.y2}))}</p>`;
    P.innerHTML=h+'<button class="btn alt" data-a="del">حذف العنصر</button>';
    P.querySelectorAll('[data-k]').forEach(i=>i.addEventListener('change',()=>{const k=i.dataset.k;s[k]=i.type==='number'?+i.value:i.value;if(k==='u')s.u=Math.min(1,Math.max(0,s.u));commit();}));
    const wl=P.querySelector('#wlen');if(wl)wl.addEventListener('change',()=>{const L=Math.max(.1,+wl.value),a=Math.atan2(s.y2-s.y1,s.x2-s.x1);s.x2=s.x1+Math.cos(a)*L;s.y2=s.y1+Math.sin(a)*L;commit();});
    P.querySelector('[data-a=del]').addEventListener('click',()=>act('del'));
  }
  else if(tab==='floors'){
    P.innerHTML='<h4>الطوابق</h4><div class="list">'+S.floors.map((f,i)=>`<div class="item ${i===S.cur?'on':''}" data-i="${i}"><div>${f.n}<small>الارتفاع ${f.h.toFixed(2)} م</small></div><span class="sp"><i class="fa-solid ${f.v?'fa-eye':'fa-eye-slash'}" data-eye="${i}" title="إظهار/إخفاء"></i><i class="fa-solid fa-pen" data-ren="${i}" title="إعادة تسمية"></i></span></div>`).join('')+'</div>'+
      '<button class="btn" id="fadd">إضافة طابق</button><button class="btn alt" id="fdup">نسخ الطابق الحالي</button><button class="btn alt" id="fdel">حذف الطابق الحالي</button>'+
      row('ارتفاع الطابق (م)',`<input type="number" step="0.1" id="fh" value="${S.floors[S.cur].h}">`)+'<p class="note">يمكن للطوابق أن تمثل القبو أو الأرضي أو المتكرر أو السطح بحسب التسمية.</p>';
    P.querySelectorAll('.item').forEach(e=>e.addEventListener('click',()=>{S.cur=+e.dataset.i;sel=null;changed();}));
    P.querySelectorAll('[data-eye]').forEach(e=>e.addEventListener('click',ev=>{ev.stopPropagation();const f=S.floors[+e.dataset.eye];f.v=!f.v;commit();}));
    P.querySelectorAll('[data-ren]').forEach(e=>e.addEventListener('click',ev=>{ev.stopPropagation();const f=S.floors[+e.dataset.ren],n=prompt('اسم الطابق:',f.n);if(n){f.n=n;commit();}}));
    $('#fadd').onclick=()=>{S.floors.push({n:'الطابق '+S.floors.length,h:3,v:true,items:[]});S.cur=S.floors.length-1;sel=null;commit();};
    $('#fdup').onclick=()=>{const f=JSON.parse(JSON.stringify(S.floors[S.cur])),m=new Map();f.n+=' (نسخة)';f.items.forEach(i=>{const o=i.id;i.id=nid();m.set(o,i.id);});f.items.forEach(i=>{if(i.wid)i.wid=m.get(i.wid);});S.floors.splice(S.cur+1,0,f);S.cur++;commit();};
    $('#fdel').onclick=()=>{if(S.floors.length>1&&confirm('حذف هذا الطابق؟')){S.floors.splice(S.cur,1);S.cur=Math.max(0,S.cur-1);sel=null;commit();}else status('لا يمكن حذف الطابق الوحيد');};
    $('#fh').onchange=e=>{S.floors[S.cur].h=Math.max(2,+e.target.value);commit();};
  }
  else if(tab==='lib'){
    P.innerHTML='<h4>العناصر الهندسية</h4><p class="note">اختر عنصراً ثم انقر في المخطط. العناصر الداخلية والإنشائية الأخرى (سلالم، أسقف، أثاث، كمرات) غير متوفرة في هذا الإصدار.</p>'+
    [['wall','جدار','fa-border-all'],['door','باب','fa-door-open'],['window','نافذة','fa-window-maximize'],['column','عمود','fa-square'],['room','غرفة','fa-vector-square']].map(([t,n,i])=>`<div class="list"><button class="item" data-t="${t}"><i class="fa-solid ${i}"></i>${n}</button></div>`).join('')+
    row('سماكة الجدار (م)',`<input type="number" step="0.05" id="cth" value="${cfg.th}">`)+row('ارتفاع الجدار (م)',`<input type="number" step="0.1" id="cwh" value="${cfg.wh}">`)+
    row('عرض الباب (م)',`<select id="cdoor">${[.8,.9,1.2,1.6].map(v=>`<option ${v===cfg.door?'selected':''}>${v}</option>`).join('')}</select>`)+
    row('عرض النافذة (م)',`<select id="cwin">${[.6,1,1.2,1.8,2.4].map(v=>`<option ${v===cfg.win?'selected':''}>${v}</option>`).join('')}</select>`)+
    row('مقاس العمود (م)',`<select id="ccol">${[.2,.3,.4,.5].map(v=>`<option ${v===cfg.col?'selected':''}>${v}</option>`).join('')}</select>`);
    P.querySelectorAll('[data-t]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.t)));
    const bind=(id,k)=>$('#'+id).onchange=e=>cfg[k]=+e.target.value;bind('cth','th');bind('cwh','wh');bind('cdoor','door');bind('cwin','win');bind('ccol','col');
  }
  else if(tab==='mat'){
    const M=[['خرسانة','#b9bcc2'],['طوب أحمر','#a9553a'],['حجر','#c9b48a'],['دهان أبيض','#f1f1ee'],['خشب','#a8764a'],['رخام','#e3e3e6'],['دهان كريمي','#f3e5c6'],['معدن','#6f7a88']];
    P.innerHTML='<h4>المواد والخامات</h4><p class="note">تُطبَّق على الجدار أو العمود أو الغرفة المحددة وتظهر في 3D.</p><div class="sw">'+M.map(([n,c])=>`<button style="background:${c}" data-c="${c}">${n}</button>`).join('')+'</div>';
    P.querySelectorAll('[data-c]').forEach(b=>b.addEventListener('click',()=>{const s=items().find(i=>i.id===sel);if(s&&'color' in s){s.color=b.dataset.c;commit();}else status('حدّد جداراً أو عموداً أو غرفة أولاً');}));
  }
  else if(tab==='err'){
    const E=findIssues();
    P.innerHTML='<h4>فحص الأخطاء والتنبيهات</h4>'+(E.length?'<div class="list">'+E.map(e=>`<button class="item" data-id="${e.id}"><i class="fa-solid fa-triangle-exclamation warn"></i><div>${e.name}<small>${e.why}</small></div></button>`).join('')+'</div>':'<p class="ok">لا توجد ملاحظات في الطابق الحالي.</p>')+
    '<p class="note">هذا فحص هندسي مبدئي للرسم (تداخل، قياسات، مواقع الفتحات). لا يُعد دليلاً على سلامة المبنى أو عدمها، ولا يتضمن أي حسابات إنشائية. اطلب مراجعة مهندس مختص.</p>';
    P.querySelectorAll('[data-id]').forEach(b=>b.addEventListener('click',()=>{sel=+b.dataset.id;tab='props';setTab('props');draw();}));
  }
  else if(tab==='calc'){
    const c=calc();
    P.innerHTML='<h4>القياسات والتقارير</h4><table>'+[['عدد الجدران',c.nw],['إجمالي أطوال الجدران',fmt(c.wl)],['مساحة الغرف',c.ra.toFixed(2)+' م²'],['مساحة مغلّف المبنى',c.fp.toFixed(2)+' م²'],['مساحة الواجهات (الجدران)',c.fa.toFixed(2)+' م²'],['عدد الأبواب',c.nd],['عدد النوافذ',c.nwi],['عدد الأعمدة',c.nc],['عدد الطوابق',S.floors.length],['إجمالي مساحة الغرف (كل الطوابق)',c.all.toFixed(2)+' م²']].map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')+'</table>'+
    '<h4 style="margin-top:14px">الغرف</h4><table>'+(c.rooms.map(r=>`<tr><td>${r.name}</td><td>${(r.w*r.h).toFixed(2)} م² — ${r.w.toFixed(2)}×${r.h.toFixed(2)}</td></tr>`).join('')||'<tr><td>لا توجد غرف</td><td></td></tr>')+'</table><button class="btn" id="rcsv">تنزيل التقرير CSV</button>';
    $('#rcsv').onclick=()=>download(S.name+'-report.csv','\ufeff'+'البند,القيمة\n'+c.rooms.map(r=>`${r.name},${(r.w*r.h).toFixed(2)}`).join('\n'),'text/csv');
  }
}
function calc(){
  const its=items(),W=its.filter(i=>i.t==='wall'),R=its.filter(i=>i.t==='room'),O=its.filter(i=>i.t==='door'||i.t==='window');
  const wl=W.reduce((a,w)=>a+len(w),0),b=bboxAll(W);
  const open=O.reduce((a,o)=>a+o.w*o.oh,0);
  return{nw:W.length,wl,ra:R.reduce((a,r)=>a+r.w*r.h,0),fp:b?(b.x1-b.x0)*(b.y1-b.y0):0,fa:Math.max(0,W.reduce((a,w)=>a+len(w)*w.h,0)-open),nd:O.filter(o=>o.t==='door').length,nwi:O.filter(o=>o.t==='window').length,nc:its.filter(i=>i.t==='column').length,rooms:R,all:S.floors.reduce((a,f)=>a+f.items.filter(i=>i.t==='room').reduce((x,r)=>x+r.w*r.h,0),0)};
}
function bboxAll(a){if(!a.length)return null;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;a.forEach(i=>{const b=bbox(i);x0=Math.min(x0,b.x0);y0=Math.min(y0,b.y0);x1=Math.max(x1,b.x1);y1=Math.max(y1,b.y1);});return{x0,y0,x1,y1};}

/* ---------- فحص الأخطاء (قواعد هندسية بسيطة) ---------- */
function findIssues(){
  const E=[],its=items(),W=its.filter(i=>i.t==='wall');
  W.forEach(w=>{if(len(w)<.3)E.push({id:w.id,name:'جدار قصير جداً',why:'طوله أقل من 30 سم؛ تحقق من أنه ليس رسماً خاطئاً.'});
    const ops=its.filter(o=>(o.t==='door'||o.t==='window')&&o.wid===w.id).sort((a,b)=>a.u-b.u),L=len(w);
    ops.forEach((o,i)=>{if(o.u*L-o.w/2<-.001||o.u*L+o.w/2>L+.001)E.push({id:o.id,name:(o.t==='door'?'باب':'نافذة')+' خارج حدود الجدار',why:'عرض الفتحة يتجاوز طرف الجدار.'});
      if(i&&(o.u-ops[i-1].u)*L<(o.w+ops[i-1].w)/2)E.push({id:o.id,name:'تداخل فتحتين',why:'الفتحتان متداخلتان على نفس الجدار.'});
      if(o.sill+o.oh>w.h+.001)E.push({id:o.id,name:'فتحة أعلى من الجدار',why:'ارتفاع الفتحة مع الحافة أكبر من ارتفاع الجدار.'});});});
  its.filter(i=>(i.t==='door'||i.t==='window')&&!wallById(i.wid)).forEach(o=>E.push({id:o.id,name:'فتحة بلا جدار',why:'الجدار المضيف غير موجود.'}));
  for(let i=0;i<W.length;i++)for(let j=i+1;j<W.length;j++){const a=W[i],b=W[j];if(Math.hypot(a.x1-b.x1,a.y1-b.y1)+Math.hypot(a.x2-b.x2,a.y2-b.y2)<.01||Math.hypot(a.x1-b.x2,a.y1-b.y2)+Math.hypot(a.x2-b.x1,a.y2-b.y1)<.01)E.push({id:b.id,name:'جدار مكرر',why:'جداران متطابقان في نفس الموقع.'});
    else if(collinearOverlap(a,b))E.push({id:b.id,name:'تداخل جدارين',why:'جداران على استقامة واحدة ويتداخلان في جزء منهما.'});}
  const R=its.filter(i=>i.t==='room');
  for(let i=0;i<R.length;i++)for(let j=i+1;j<R.length;j++){const a=R[i],b=R[j];if(a.x<b.x+b.w-.01&&b.x<a.x+a.w-.01&&a.y<b.y+b.h-.01&&b.y<a.y+a.h-.01)E.push({id:b.id,name:'تداخل غرفتين',why:`${a.name} و${b.name} تتشاركان مساحة.`});}
  R.forEach(r=>{if(r.w*r.h<4)E.push({id:r.id,name:'غرفة صغيرة المساحة',why:'المساحة أقل من 4 م²؛ راجع المتطلبات المحلية.'});});
  return E;
}
function collinearOverlap(a,b){const dx=a.x2-a.x1,dy=a.y2-a.y1,L=Math.hypot(dx,dy);if(L<1e-6)return false;
  const cr=p=>Math.abs((p.x-a.x1)*dy-(p.y-a.y1)*dx)/L;if(cr({x:b.x1,y:b.y1})>.02||cr({x:b.x2,y:b.y2})>.02)return false;
  const pr=p=>((p.x-a.x1)*dx+(p.y-a.y1)*dy)/L,t1=pr({x:b.x1,y:b.y1}),t2=pr({x:b.x2,y:b.y2});return Math.min(Math.max(t1,t2),L)-Math.max(Math.min(t1,t2),0)>.05;}
function updateErr(){const n=findIssues().length,e=$('#ecount');e.textContent=n||'';e.dataset.n=n;if(tab==='err')renderPanel();}

/* ---------- 3D (Three.js) من نفس البيانات ---------- */
const gl=$('#gl'),renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;gl.appendChild(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x0c1830);
const cam=new THREE.PerspectiveCamera(50,1,.1,500);cam.position.set(10,9,14);
const orbit=new OrbitControls(cam,renderer.domElement);orbit.enableDamping=true;
scene.add(new THREE.HemisphereLight(0xffffff,0x334466,1.1));
const sun=new THREE.DirectionalLight(0xffffff,1.6);sun.position.set(12,20,8);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-30,right:30,top:30,bottom:-30});scene.add(sun);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0x1f3a2c,roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.y=-.01;ground.receiveShadow=true;scene.add(ground);
const grid3=new THREE.GridHelper(200,200,0x2b4d3b,0x24402f);grid3.position.y=0;scene.add(grid3);
let G=new THREE.Group();scene.add(G);
const mats={};const mat=(c,o={})=>{const k=c+JSON.stringify(o);return mats[k]||(mats[k]=new THREE.MeshStandardMaterial({color:c,roughness:.85,...o}));};
function box(g,w,h,d,x,y,z,ry,m){const me=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);me.position.set(x,y,z);me.rotation.y=ry;me.castShadow=me.receiveShadow=true;g.add(me);return me;}
function rebuild3D(){
  scene.remove(G);G.traverse(o=>{if(o.geometry)o.geometry.dispose();});G=new THREE.Group();scene.add(G);
  let off=0;
  S.floors.forEach(f=>{
    if(f.v){
      const W=f.items.filter(i=>i.t==='wall'),b=bboxAll(W);
      if(b)box(G,b.x1-b.x0+.4,.15,b.y1-b.y0+.4,(b.x0+b.x1)/2,off-.075,(b.y0+b.y1)/2,0,mat(0x8b8f98));       // البلاطة
      f.items.filter(i=>i.t==='room').forEach(r=>box(G,r.w,.02,r.h,r.x+r.w/2,off+.01,r.y+r.h/2,0,mat(r.color||'#fbe8d0')));
      W.forEach(w=>{
        const L=len(w);if(L<.01)return;const a=Math.atan2(w.y2-w.y1,w.x2-w.x1),m=mat(w.color),
        ops=f.items.filter(o=>(o.t==='door'||o.t==='window')&&o.wid===w.id).map(o=>({s:Math.max(0,o.u*L-o.w/2),e:Math.min(L,o.u*L+o.w/2),o})).sort((p,q)=>p.s-q.s);
        const piece=(s0,s1,y0,y1,mm)=>{if(s1-s0<.001||y1-y0<.001)return;const c=(s0+s1)/2;box(G,s1-s0,y1-y0,w.th,w.x1+Math.cos(a)*c,off+(y0+y1)/2,w.y1+Math.sin(a)*c,-a,mm||m);};
        let cur=0;ops.forEach(({s,e,o})=>{piece(cur,s,0,w.h);piece(s,e,0,Math.min(o.sill,w.h));piece(s,e,Math.min(o.sill+o.oh,w.h),w.h);
          if(o.t==='window')piece(s,e,o.sill,o.sill+o.oh,mat(0x6fb6ff,{transparent:true,opacity:.35,roughness:.1}));
          cur=Math.max(cur,e);});piece(cur,L,0,w.h);});
      f.items.filter(i=>i.t==='column').forEach(c=>box(G,c.s,c.h,c.s,c.x,off+c.h/2,c.y,0,mat(c.color)));
    }
    off+=f.h;});
}
function resize3D(){const r=gl.getBoundingClientRect();if(!r.width)return;renderer.setSize(r.width,r.height);cam.aspect=r.width/r.height;cam.updateProjectionMatrix();}
function camView(v){const b=bboxAll(S.floors.flatMap(f=>f.items.filter(i=>i.t==='wall')))||{x0:0,y0:0,x1:8,y1:8},c=new THREE.Vector3((b.x0+b.x1)/2,1.5,(b.y0+b.y1)/2),d=Math.max(b.x1-b.x0,b.y1-b.y0,6)*1.6,H=S.floors.reduce((a,f)=>a+f.h,0);
  const P={persp:[d*.8,d*.7+H,d*.9],top:[0,d*1.4+H,.01],front:[0,H/2+1,d*1.3],back:[0,H/2+1,-d*1.3],side:[d*1.3,H/2+1,0],inside:[-(b.x1-b.x0)*.3,1.6,(b.y1-b.y0)*.3]}[v];
  cam.position.set(c.x+P[0],P[1],c.z+P[2]);orbit.target.copy(v==='inside'?new THREE.Vector3(c.x+1,1.5,c.z-1):c);orbit.update();}
$$('#vbar [data-c]').forEach(b=>b.addEventListener('click',()=>camView(b.dataset.c)));
(function loop(){requestAnimationFrame(loop);if($('#p3').offsetParent){orbit.update();renderer.render(scene,cam);}})();

/* ---------- التصدير (يتم التحقق من كل صيغة فعلياً) ---------- */
function showExport(){
  tab='exp';$$('#tabs button').forEach(b=>b.classList.remove('on'));
  $('#panel').innerHTML='<h4>تصدير</h4><button class="btn" data-x="svg">SVG (مخطط الطابق الحالي)</button><button class="btn" data-x="dxf">DXF (جدران وأبعاد)</button><button class="btn" data-x="png">صورة PNG للمخطط</button><button class="btn" data-x="glb">GLB (نموذج 3D)</button><button class="btn alt" data-x="json">ملف المشروع JSON</button><p class="note">تصدير PDF غير متوفر في هذا الإصدار؛ يمكن حفظ SVG أو PNG ثم الطباعة إلى PDF.</p>';
  $$('#panel [data-x]').forEach(b=>b.addEventListener('click',()=>exportAs(b.dataset.x)));}
function exportAs(x){
  const n=S.name,its=items();
  if(x==='json')download(n+'.a3d.json',JSON.stringify(S),'application/json');
  else if(x==='png')cv.toBlob(b=>download(n+'.png',b));
  else if(x==='svg'){const K=100;let s='';
    its.filter(i=>i.t==='room').forEach(r=>s+=`<rect x="${r.x*K}" y="${r.y*K}" width="${r.w*K}" height="${r.h*K}" fill="${r.color}"/><text x="${(r.x+r.w/2)*K}" y="${(r.y+r.h/2)*K}" text-anchor="middle" font-size="22">${r.name} ${(r.w*r.h).toFixed(1)}m²</text>`);
    its.filter(i=>i.t==='wall').forEach(w=>s+=`<line x1="${w.x1*K}" y1="${w.y1*K}" x2="${w.x2*K}" y2="${w.y2*K}" stroke="#14213d" stroke-width="${w.th*K}"/>`);
    its.filter(i=>i.t==='door'||i.t==='window').forEach(o=>{const w=wallById(o.wid);if(!w)return;const c=wpt(w,o.u),a=Math.atan2(w.y2-w.y1,w.x2-w.x1);s+=`<line x1="${(c.x-Math.cos(a)*o.w/2)*K}" y1="${(c.y-Math.sin(a)*o.w/2)*K}" x2="${(c.x+Math.cos(a)*o.w/2)*K}" y2="${(c.y+Math.sin(a)*o.w/2)*K}" stroke="${o.t==='door'?'#8b5a2b':'#4aa3ff'}" stroke-width="${w.th*K*.6}"/>`;});
    its.filter(i=>i.t==='column').forEach(c=>s+=`<rect x="${(c.x-c.s/2)*K}" y="${(c.y-c.s/2)*K}" width="${c.s*K}" height="${c.s*K}" fill="#14213d"/>`);
    const b=bboxAll(its.filter(i=>i.t!=='door'&&i.t!=='window'))||{x0:0,y0:0,x1:10,y1:10},m=50;
    download(n+'.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0*K-m} ${b.y0*K-m} ${(b.x1-b.x0)*K+2*m} ${(b.y1-b.y0)*K+2*m}"><rect x="${b.x0*K-m}" y="${b.y0*K-m}" width="100%" height="100%" fill="#fff"/>${s}</svg>`,'image/svg+xml');}
  else if(x==='dxf'){let d='0\nSECTION\n2\nENTITIES\n';const ln=(l,a,b,c,e)=>d+=`0\nLINE\n8\n${l}\n10\n${a}\n20\n${-b}\n11\n${c}\n21\n${-e}\n`;
    its.filter(i=>i.t==='wall').forEach(w=>ln('WALLS',w.x1,w.y1,w.x2,w.y2));its.filter(i=>i.t==='dim').forEach(w=>ln('DIMS',w.x1,w.y1,w.x2,w.y2));
    its.filter(i=>i.t==='room').forEach(r=>{ln('ROOMS',r.x,r.y,r.x+r.w,r.y);ln('ROOMS',r.x+r.w,r.y,r.x+r.w,r.y+r.h);ln('ROOMS',r.x+r.w,r.y+r.h,r.x,r.y+r.h);ln('ROOMS',r.x,r.y+r.h,r.x,r.y);});
    download(n+'.dxf',d+'0\nENDSEC\n0\nEOF\n','application/dxf');}
  else if(x==='glb'){new GLTFExporter().parse(G,r=>download(n+'.glb',new Blob([r],{type:'model/gltf-binary'})),e=>alert('فشل تصدير GLB'),{binary:true});}
}


/* ---------- إدارة المشاريع (فهرس + بيانات كل مشروع في localStorage) ---------- */
const LS=localStorage,IDX='amacad.index',SET='amacad.settings';
let PID=null;
const idxGet=()=>{try{return JSON.parse(LS.getItem(IDX))||[];}catch{return[];}};
const projGet=id=>{try{return JSON.parse(LS.getItem('amacad.p.'+id));}catch{return null;}};
const newId=()=>'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
const validProject=o=>o&&Array.isArray(o.floors)&&o.floors.length&&o.floors.every(f=>Array.isArray(f.items));
function persist(){
  if(!PID)return;
  try{
    LS.setItem('amacad.p.'+PID,snapshot());
    const ix=idxGet(),meta={id:PID,name:S.name,t:Date.now(),fl:S.floors.length,ar:+calc().all.toFixed(1)},e=ix.find(p=>p.id===PID);
    e?Object.assign(e,meta):ix.push(meta);LS.setItem(IDX,JSON.stringify(ix));LS.setItem('amacad.last',PID);
  }catch{status('تعذر الحفظ التلقائي: مساحة المتصفح ممتلئة. صدّر المشروع كملف الآن.');}
}
function openProject(id){
  const o=projGet(id);if(!validProject(o)){alert('تعذر فتح المشروع: بياناته غير موجودة أو تالفة.');return false;}
  S=o;PID=id;sel=null;draft=null;uid=1+Math.max(0,...S.floors.flatMap(f=>f.items.map(i=>i.id)));
  S.cur=Math.min(S.cur||0,S.floors.length-1);hist=[snapshot()];fut=[];$('#pname').value=S.name;
  LS.setItem('amacad.last',id);$('#dash').hidden=true;
  rebuild3D();draw();renderPanel();updateErr();fitView();camView('persp');return true;
}
function createProject(name,data){   // ينشئ مشروعاً دون فتحه
  const ix=idxGet(),id=newId(),o=data||newState();o.name=name||(data?o.name:null)||'مشروع '+(ix.length+1);
  LS.setItem('amacad.p.'+id,JSON.stringify(o));
  ix.push({id,name:o.name,t:Date.now(),fl:o.floors.length,ar:0});LS.setItem(IDX,JSON.stringify(ix));
  return id;
}
const newProject=(name,data)=>openProject(createProject(name,data));
function importFile(f){
  f.text().then(t=>{
    const o=JSON.parse(t);
    if(o&&Array.isArray(o.projects)){let n=0;o.projects.forEach(p=>{if(validProject(p)){const id=newId();LS.setItem('amacad.p.'+id,JSON.stringify(p));const ix=idxGet();ix.push({id,name:p.name||'مشروع',t:Date.now(),fl:p.floors.length,ar:0});LS.setItem(IDX,JSON.stringify(ix));n++;}});showDash();status('تم استيراد '+n+' مشروع من النسخة الاحتياطية');return;}
    if(!validProject(o))throw 0;
    newProject((o.name||f.name.replace(/\.a3d\.json$|\.json$/,''))+' (مستورد)',o);status('تم استيراد: '+f.name);
  }).catch(()=>alert('الملف غير صالح. الصيغ المدعومة: ملف مشروع .json من البرنامج، أو نسخة احتياطية كاملة.'));
}
function showDash(){
  const ix=idxGet().sort((a,b)=>b.t-a.t),d=t=>new Date(t).toLocaleString('ar',{dateStyle:'medium',timeStyle:'short'});
  $('#dlist').innerHTML=ix.map(p=>`<div class="card ${p.id===PID?'cur':''}"><b>${esc(p.name)}</b><small>آخر تعديل: ${d(p.t)}</small><small>${p.fl} طابق — مساحة الغرف ${p.ar} م²</small><div class="ca"><button class="main" data-do="open" data-id="${p.id}">فتح</button><button data-do="ren" data-id="${p.id}">إعادة تسمية</button><button data-do="dup" data-id="${p.id}">نسخ</button><button data-do="exp" data-id="${p.id}">تصدير</button><button class="del" data-do="del" data-id="${p.id}">حذف</button></div></div>`).join('')||'<div class="empty">لا توجد مشاريع بعد. ابدأ بمشروع جديد.</div>';
  $('#dclose').style.display=PID?'':'none';$('#dash').hidden=false;
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
$('#dlist').addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');if(!b)return;const id=b.dataset.id,ix=idxGet(),p=ix.find(x=>x.id===id);if(!p)return;
  if(b.dataset.do==='open')openProject(id);
  else if(b.dataset.do==='ren'){const n=prompt('اسم المشروع:',p.name);if(n&&n.trim()){const o=id===PID?S:projGet(id);o.name=n.trim();LS.setItem('amacad.p.'+id,JSON.stringify(o));p.name=o.name;LS.setItem(IDX,JSON.stringify(ix));if(id===PID)$('#pname').value=o.name;showDash();}}
  else if(b.dataset.do==='dup'){const o=id===PID?JSON.parse(snapshot()):projGet(id);if(o)createProject(p.name+' (نسخة)',o);showDash();}
  else if(b.dataset.do==='exp'){const o=id===PID?S:projGet(id);download(p.name+'.a3d.json',JSON.stringify(o),'application/json');}
  else if(b.dataset.do==='del'&&confirm('حذف المشروع «'+p.name+'» نهائياً من هذا المتصفح؟ يُنصح بتصديره أولاً.')){
    LS.removeItem('amacad.p.'+id);LS.setItem(IDX,JSON.stringify(ix.filter(x=>x.id!==id)));
    if(id===PID){PID=null;LS.removeItem('amacad.last');}
    const rest=idxGet();if(!PID&&rest.length)openProject(rest.sort((a,b)=>b.t-a.t)[0].id),showDash();else if(!PID)newProject(),showDash();else showDash();}
});
$('#dnew').onclick=()=>newProject();$('#dimp').onclick=()=>$('#file').click();$('#dclose').onclick=()=>{$('#dash').hidden=true;};

/* ---------- الإعدادات ---------- */
const settings=()=>{try{return JSON.parse(LS.getItem(SET))||{};}catch{return{};}};
function applySettings(){const s=settings();unit=s.unit||'m';$('#unit').value=unit;cfg.th=s.th||.2;cfg.wh=s.wh||3;}
function showSet(){
  const s=settings();
  $('#setbox').innerHTML=`<div class="bh"><h3>الإعدادات</h3><button class="btn sm alt" id="sclose">إغلاق</button></div>
  <div class="row"><label>وحدة القياس</label><select id="s_unit">${[['m','متر'],['cm','سنتيمتر'],['mm','مليمتر']].map(([v,n])=>`<option value="${v}" ${v===unit?'selected':''}>${n}</option>`).join('')}</select></div>
  <div class="row"><label>سماكة الجدار الافتراضية (م)</label><input type="number" step="0.01" id="s_th" value="${cfg.th}"></div>
  <div class="row"><label>ارتفاع الجدار الافتراضي (م)</label><input type="number" step="0.1" id="s_wh" value="${cfg.wh}"></div>
  <button class="btn" id="s_save">حفظ الإعدادات</button><button class="btn alt" id="s_bk">تنزيل نسخة احتياطية لكل المشاريع</button>
  <p class="note">لغة الواجهة الحالية: العربية (RTL). دعم الإنجليزية مخطط للمرحلة 11 ولم يُنفَّذ بعد.</p>`;
  $('#set').hidden=false;$('#sclose').onclick=()=>$('#set').hidden=true;
  $('#s_save').onclick=()=>{const th=+$('#s_th').value,wh=+$('#s_wh').value;if(!(th>=.05&&th<=1)||!(wh>=2&&wh<=10)){alert('سماكة الجدار بين 0.05 و1 م، والارتفاع بين 2 و10 م.');return;}
    LS.setItem(SET,JSON.stringify({unit:$('#s_unit').value,th,wh}));applySettings();draw();renderPanel();$('#set').hidden=true;status('تم حفظ الإعدادات');};
  $('#s_bk').onclick=()=>{persist();download('amacad-backup.json',JSON.stringify({amacad:1,projects:idxGet().map(p=>projGet(p.id)).filter(Boolean)}),'application/json');};
}
function boot(){
  applySettings();
  if(!idxGet().length){try{const j=LS.getItem(KEY);if(j){const o=JSON.parse(j);if(validProject(o)){newProject(o.name||'مشروعي السكني',o);return;}}}catch{}}
  const last=LS.getItem('amacad.last');
  if(last&&projGet(last)&&openProject(last))return;
  idxGet().length?showDash():newProject();
}

/* ---------- البدء ---------- */
new ResizeObserver(()=>{resize();resize3D();}).observe($('#stage'));
hist=[snapshot()];setView('split');setTool('select');resize();resize3D();rebuild3D();renderPanel();updateErr();camView('persp');
boot();
window.__amacad=window.__a3d={get S(){return S;},act,exportAs,findIssues,calc};   // للاختبار
