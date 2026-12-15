/* AMACAD Studio — نموذج بيانات واحد يغذّي محرر 2D وعرض 3D (لا توجد نسختان منفصلتان). */
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const KEY='architect3d.autosave.v1';   // مفتاح قديم للترحيل فقط
const newState=()=>({name:'مشروعي السكني',floors:[{n:'الطابق الأرضي',h:3,v:true,items:[]}],cur:0});
let S=newState();                       // حالة المشروع (بالأمتار)
let tool='select',sel=null,draft=null,drag=null,pan=null,tab='props',uid=1,hist=[],fut=[],sels=new Set(),mq=null,CB=[],pasteN=0;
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
const polyArea=p=>Math.abs(p.reduce((a,q,i)=>{const n=p[(i+1)%p.length];return a+q[0]*n[1]-n[0]*q[1];},0))/2;
const perim=p=>p.reduce((a,q,i)=>{const n=p[(i+1)%p.length];return a+Math.hypot(n[0]-q[0],n[1]-q[1]);},0);
const inPoly=(pt,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>pt.y)!==(p[j][1]>pt.y)&&pt.x<(p[j][0]-p[i][0])*(pt.y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c;return c;};
function selected(){   // العناصر المحددة (تحديد واحد أو متعدد أو مجموعة)
  if(sel==null){sels=new Set();return[];}
  if(!sels.has(sel))sels=new Set([sel]);
  return items().filter(i=>sels.has(i.id));
}
const selAll=()=>{sels=new Set(items().map(i=>i.id));sel=sels.size?[...sels].at(-1):null;renderPanel();draw();};
const corners=t=>{const a=t.r*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return[[-t.l/2,-t.w/2],[t.l/2,-t.w/2],[t.l/2,t.w/2],[-t.l/2,t.w/2]].map(([x,y])=>[t.x+x*c-y*s,t.y+x*s+y*c]);};   // زوايا السلم بعد الدوران
const wpt=(w,u)=>({x:w.x1+(w.x2-w.x1)*u,y:w.y1+(w.y2-w.y1)*u});
const wallById=id=>items().find(i=>i.id===id);
function distSeg(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy||1e-9;let u=((p.x-a.x)*dx+(p.y-a.y)*dy)/l2;u=Math.max(0,Math.min(1,u));return{d:Math.hypot(p.x-(a.x+dx*u),p.y-(a.y+dy*u)),u};}
function nearestWall(p){let best=null;for(const w of items())if(w.t==='wall'){const r=distSeg(p,{x:w.x1,y:w.y1},{x:w.x2,y:w.y2});if(!best||r.d<best.d)best={w,u:r.u,d:r.d};}return best;}
function snapPt(p,shift,from){
  if($('#snap').checked){
    for(const w of items())if(w.t==='wall')for(const [x,y] of [[w.x1,w.y1],[w.x2,w.y2]])if(Math.hypot(p.x-x,p.y-y)<0.2)return{x,y};
    for(const g of items())if(g.t==='guide'||g.t==='axis'){const r=distSeg(p,{x:g.x1,y:g.y1},{x:g.x2,y:g.y2});if(r.d<.15)return{x:g.x1+(g.x2-g.x1)*r.u,y:g.y1+(g.y2-g.y1)*r.u};}
    p={x:Math.round(p.x*4)/4,y:Math.round(p.y*4)/4};
  }
  if(shift&&from){Math.abs(p.x-from.x)>Math.abs(p.y-from.y)?p.y=from.y:p.x=from.x;}   // قفل المحور
  return p;
}
const S2W=(sx,sy)=>({x:(sx-view.x)/view.k,y:(sy-view.y)/view.k});

/* ---------- رسم 2D ---------- */
const TH_D={bg:'#171B22',g1:'#1f252e',g5:'#2b3441',ink:'#dfe3ea',txt:'#F1F3F5',ra:.32,door:'#D6A84F'},TH_L={bg:'#fff',g1:'#e4e9f2',g5:'#c9d3e6',ink:'#14213d',txt:'#233',ra:1,door:'#8b5a2b'};
let printing=null;const cv=$('#cv');let cx=cv.getContext('2d');
function resize(){const r=cv.parentElement.getBoundingClientRect(),d=devicePixelRatio||1;if(!r.width)return;cv.width=r.width*d;cv.height=r.height*d;cx.setTransform(d,0,0,d,0,0);draw();}
function draw(){
  const W=printing?printing.W:cv.clientWidth,H=printing?printing.H:cv.clientHeight;cx.clearRect(0,0,W,H);const T=printing?TH_L:TH_D;cx.fillStyle=T.bg;cx.fillRect(0,0,W,H);
  const k=view.k,X=x=>x*k+view.x,Y=y=>y*k+view.y;
  if($('#grid').checked&&!printing){
    const x0=Math.floor(-view.x/k),x1=Math.ceil((W-view.x)/k),y0=Math.floor(-view.y/k),y1=Math.ceil((H-view.y)/k);
    cx.lineWidth=1;
    for(let i=x0;i<=x1;i++){cx.strokeStyle=i%5?T.g1:T.g5;cx.beginPath();cx.moveTo(X(i),0);cx.lineTo(X(i),H);cx.stroke();}
    for(let i=y0;i<=y1;i++){cx.strokeStyle=i%5?T.g1:T.g5;cx.beginPath();cx.moveTo(0,Y(i));cx.lineTo(W,Y(i));cx.stroke();}
  }
  const its=items();
  // غرف
  for(const r of its)if(r.t==='room'){cx.globalAlpha=T.ra;cx.fillStyle=r.color||'#fbe8d0';cx.fillRect(X(r.x),Y(r.y),r.w*k,r.h*k);cx.globalAlpha=1;
    cx.fillStyle=T.txt;cx.font='600 13px Cairo';cx.textAlign='center';cx.fillText(r.name,X(r.x+r.w/2),Y(r.y+r.h/2)-2);cx.font='12px Cairo';cx.fillText((r.w*r.h).toFixed(2)+' m²',X(r.x+r.w/2),Y(r.y+r.h/2)+14);}
  // جدران
  for(const w of its)if(w.t==='wall'){cx.strokeStyle=T.ink;cx.lineWidth=Math.max(2,w.th*k);cx.lineCap='square';cx.beginPath();cx.moveTo(X(w.x1),Y(w.y1));cx.lineTo(X(w.x2),Y(w.y2));cx.stroke();}
  // فتحات
  for(const o of its)if(o.t==='door'||o.t==='window'){const w=wallById(o.wid);if(!w)continue;const c=wpt(w,o.u),a=Math.atan2(w.y2-w.y1,w.x2-w.x1);
    cx.save();cx.translate(X(c.x),Y(c.y));cx.rotate(a);const hw=o.w*k/2,t=Math.max(3,w.th*k);
    cx.fillStyle=T.bg;cx.fillRect(-hw,-t/2-1,o.w*k,t+2);
    if(o.t==='window'){cx.fillStyle='#3987E8';cx.fillRect(-hw,-2,o.w*k,4);}
    else{cx.strokeStyle=T.door;cx.lineWidth=2;cx.beginPath();cx.moveTo(-hw,0);cx.lineTo(-hw,-o.w*k);cx.stroke();cx.lineWidth=1;cx.beginPath();cx.arc(-hw,0,o.w*k,-Math.PI/2,0);cx.stroke();}
    cx.restore();}
  for(const q of its)if(q.t==='poly'){cx.beginPath();q.pts.forEach((p,i)=>i?cx.lineTo(X(p[0]),Y(p[1])):cx.moveTo(X(p[0]),Y(p[1])));cx.closePath();cx.globalAlpha=.14;cx.fillStyle='#3987E8';cx.fill();cx.globalAlpha=1;cx.strokeStyle=T.ink;cx.lineWidth=1.5;cx.stroke();const c=q.pts.reduce((a,p)=>[a[0]+p[0]/q.pts.length,a[1]+p[1]/q.pts.length],[0,0]);cx.fillStyle=T.txt;cx.font='12px Cairo';cx.textAlign='center';cx.fillText(polyArea(q.pts).toFixed(2)+' m²',X(c[0]),Y(c[1]));}
  for(const l of its)if(l.t==='line'||l.t==='beam'||l.t==='axis'||(l.t==='guide'&&!printing)){
    cx.save();cx.beginPath();cx.moveTo(X(l.x1),Y(l.y1));cx.lineTo(X(l.x2),Y(l.y2));
    if(l.t==='line'){cx.strokeStyle=T.ink;cx.lineWidth=1.5;}
    else if(l.t==='beam'){cx.globalAlpha=.45;cx.strokeStyle=T.ink;cx.lineWidth=Math.max(3,l.w*k);cx.setLineDash([10,6]);}
    else if(l.t==='axis'){cx.strokeStyle='#8e97a4';cx.lineWidth=1;cx.setLineDash([16,4,3,4]);}
    else{cx.strokeStyle='#2fb3c9';cx.lineWidth=1;cx.setLineDash([5,5]);}
    cx.stroke();cx.restore();
    if(l.t==='axis'){const L=len(l)||1,ux=(l.x2-l.x1)/L,uy=(l.y2-l.y1)/L,bx=X(l.x1-ux*.5),by=Y(l.y1-uy*.5);cx.beginPath();cx.arc(bx,by,11,0,7);cx.strokeStyle='#8e97a4';cx.lineWidth=1.2;cx.stroke();cx.fillStyle=T.txt;cx.font='600 12px Cairo';cx.textAlign='center';cx.textBaseline='middle';cx.fillText(l.label,bx,by);cx.textBaseline='alphabetic';}}
  for(const t of its)if(t.t==='stair'){cx.save();cx.translate(X(t.x),Y(t.y));cx.rotate(t.r*Math.PI/180);const L=t.l*k,Wd=t.w*k;cx.fillStyle=T.bg;cx.strokeStyle=T.ink;cx.lineWidth=1.5;cx.fillRect(-L/2,-Wd/2,L,Wd);cx.strokeRect(-L/2,-Wd/2,L,Wd);cx.lineWidth=1;cx.beginPath();for(let i=1;i<t.n;i++){const x=-L/2+L*i/t.n;cx.moveTo(x,-Wd/2);cx.lineTo(x,Wd/2);}cx.moveTo(-L/2+6,0);cx.lineTo(L/2-6,0);cx.lineTo(L/2-14,-5);cx.moveTo(L/2-6,0);cx.lineTo(L/2-14,5);cx.stroke();cx.restore();}
  for(const c of its)if(c.t==='column'){cx.fillStyle=T.ink;cx.fillRect(X(c.x-c.s/2),Y(c.y-c.s/2),c.s*k,c.s*k);}
  for(const d of its)if(d.t==='dim')dim(d.x1,d.y1,d.x2,d.y2,X,Y);
  for(const t of its)if(t.t==='text'){cx.fillStyle=T.ink;cx.font='600 14px Cairo';cx.textAlign='center';cx.fillText(t.s,X(t.x),Y(t.y));}
  // العنصر المحدد
  for(const s of selected()){cx.strokeStyle=s.lock?'#D6A84F':'#3987E8';cx.lineWidth=2;cx.setLineDash([6,4]);const b=bbox(s);cx.strokeRect(X(b.x0)-4,Y(b.y0)-4,(b.x1-b.x0)*k+8,(b.y1-b.y0)*k+8);cx.setLineDash([]);}
  if(mq){const x=Math.min(mq.x1,mq.x2),y=Math.min(mq.y1,mq.y2),w=Math.abs(mq.x2-mq.x1)*k,h=Math.abs(mq.y2-mq.y1)*k;cx.fillStyle='#3987E822';cx.fillRect(X(x),Y(y),w,h);cx.strokeStyle='#3987E8';cx.lineWidth=1;cx.setLineDash([4,3]);cx.strokeRect(X(x),Y(y),w,h);cx.setLineDash([]);}
  // معاينة الرسم
  if(draft&&draft.cur){cx.strokeStyle='#3987E8';cx.lineWidth=2;cx.setLineDash([6,4]);
    if(draft.t==='poly'&&draft.pts.length>1){cx.beginPath();draft.pts.forEach((q,i)=>i?cx.lineTo(X(q[0]),Y(q[1])):cx.moveTo(X(q[0]),Y(q[1])));cx.stroke();}
    if(draft.t==='room')cx.strokeRect(X(draft.x1),Y(draft.y1),(draft.cur.x-draft.x1)*k,(draft.cur.y-draft.y1)*k);
    else{cx.beginPath();cx.moveTo(X(draft.x1),Y(draft.y1));cx.lineTo(X(draft.cur.x),Y(draft.cur.y));cx.stroke();dim(draft.x1,draft.y1,draft.cur.x,draft.cur.y,X,Y);}
    cx.setLineDash([]);}
  $('#zoomv').textContent=Math.round(view.k/60*100)+'%';
}
function dim(x1,y1,x2,y2,X,Y){cx.strokeStyle='#3987E8';cx.fillStyle='#3987E8';cx.lineWidth=1;cx.beginPath();cx.moveTo(X(x1),Y(y1));cx.lineTo(X(x2),Y(y2));cx.stroke();
  for(const [x,y] of [[x1,y1],[x2,y2]]){cx.beginPath();cx.arc(X(x),Y(y),3,0,7);cx.fill();}
  cx.font='600 12px Cairo';cx.textAlign='center';cx.fillText(fmt(Math.hypot(x2-x1,y2-y1)),X((x1+x2)/2),Y((y1+y2)/2)-6);}
function bbox(i){
  if(i.t==='stair'){const a=i.r*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),hx=(c*i.l+s*i.w)/2,hy=(s*i.l+c*i.w)/2;return{x0:i.x-hx,y0:i.y-hy,x1:i.x+hx,y1:i.y+hy};}
  if(i.pts)return{x0:Math.min(...i.pts.map(p=>p[0])),y0:Math.min(...i.pts.map(p=>p[1])),x1:Math.max(...i.pts.map(p=>p[0])),y1:Math.max(...i.pts.map(p=>p[1]))};
  if(i.t==='wall'||i.t==='dim'||i.t==='line'||i.t==='axis'||i.t==='guide'||i.t==='beam')return{x0:Math.min(i.x1,i.x2),y0:Math.min(i.y1,i.y2),x1:Math.max(i.x1,i.x2),y1:Math.max(i.y1,i.y2)};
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
    else if(o.t==='stair'){const a=-o.r*Math.PI/180,dx=p.x-o.x,dy=p.y-o.y,lx=dx*Math.cos(a)-dy*Math.sin(a),ly=dx*Math.sin(a)+dy*Math.cos(a);if(Math.abs(lx)<=o.l/2&&Math.abs(ly)<=o.w/2)return o;}
  }
  for(const o of [...its].reverse()){
    if(o.t==='wall'&&distSeg(p,{x:o.x1,y:o.y1},{x:o.x2,y:o.y2}).d<o.th/2+.1)return o;
    if((o.t==='dim'||o.t==='line'||o.t==='axis'||o.t==='guide'||o.t==='beam')&&distSeg(p,{x:o.x1,y:o.y1},{x:o.x2,y:o.y2}).d<Math.max(.15,(o.w||0)/2))return o;
  }
  for(const o of [...its].reverse())if(o.t==='poly'&&inPoly(p,o.pts))return o;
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
  if(tool==='select'){const h=hit(raw);
    if(h){
      if(e.shiftKey){sels.has(h.id)?sels.delete(h.id):sels.add(h.id);sel=sels.size?[...sels].at(-1):null;}
      else if(!sels.has(h.id)||!sels.has(sel)){sel=h.id;sels=new Set(h.g?items().filter(i=>i.g===h.g).map(i=>i.id):[h.id]);}
      else sel=h.id;
      const L=selected();
      if(L.length&&!h.lock)drag={start:p,origs:new Map(L.map(o=>[o.id,JSON.parse(JSON.stringify(o))])),moved:false};
      else if(h.lock)status('العنصر مقفل ولن يتحرك. افتح الخصائص لفك القفل.');
    }else{if(!e.shiftKey){sel=null;sels=new Set();}mq={x1:raw.x,y1:raw.y,x2:raw.x,y2:raw.y};}
    if(h&&tab!=='props')setTab('props');else renderPanel();draw();return;}
  if(tool==='wall'){
    if(!draft)draft={t:'wall',x1:p.x,y1:p.y,cur:p};
    else{if(Math.hypot(p.x-draft.x1,p.y-draft.y1)>.05){items().push({id:nid(),t:'wall',x1:draft.x1,y1:draft.y1,x2:p.x,y2:p.y,th:cfg.th,h:cfg.wh,color:'#c8c2b8'});commit();}draft={t:'wall',x1:p.x,y1:p.y,cur:p};}
  }
  else if(tool==='line'||tool==='axis'||tool==='guide'||tool==='beam'){
    if(!draft)draft={t:tool,x1:p.x,y1:p.y,cur:p};
    else{const o={id:nid(),t:tool,x1:draft.x1,y1:draft.y1,x2:p.x,y2:p.y};
      if(Math.hypot(o.x2-o.x1,o.y2-o.y1)>.05){
        if(tool==='beam'){o.w=.25;o.d=.5;}
        if(tool==='axis'){const hz=Math.abs(o.x2-o.x1)>=Math.abs(o.y2-o.y1),n=items().filter(i=>i.t==='axis'&&(Math.abs(i.x2-i.x1)>=Math.abs(i.y2-i.y1))===hz).length;o.label=hz?String.fromCharCode(65+n%26):String(n+1);}
        items().push(o);sel=o.id;commit();}
      draft=null;}}
  else if(tool==='poly'){
    if(!draft)draft={t:'poly',pts:[[p.x,p.y]],x1:p.x,y1:p.y,cur:p};
    else if(draft.pts.length>=3&&Math.hypot(p.x-draft.pts[0][0],p.y-draft.pts[0][1])<.2)finishPoly();
    else{draft.pts.push([p.x,p.y]);draft.x1=p.x;draft.y1=p.y;}}
  else if(tool==='dim'){if(!draft)draft={t:'dim',x1:p.x,y1:p.y,cur:p};else{items().push({id:nid(),t:'dim',x1:draft.x1,y1:draft.y1,x2:p.x,y2:p.y});draft=null;commit();}}
  else if(tool==='room'){draft={t:'room',x1:p.x,y1:p.y,cur:p};}
  else if(tool==='door'||tool==='window'){const n=nearestWall(raw);if(n&&n.d<.5){const w=cfg[tool==='door'?'door':'win'];items().push({id:nid(),t:tool,wid:n.w.id,u:n.u,w,sill:tool==='door'?0:0.9,oh:tool==='door'?2.1:1.2});sel=items().at(-1).id;commit();}else status('اقترب من جدار لوضع '+(tool==='door'?'الباب':'النافذة'));}
  else if(tool==='column'){items().push({id:nid(),t:'column',x:p.x,y:p.y,s:cfg.col,h:cfg.wh,color:'#9aa3b2'});sel=items().at(-1).id;commit();}
  else if(tool==='stair'){items().push({id:nid(),t:'stair',x:p.x,y:p.y,w:1,l:3,n:Math.max(2,Math.round(S.floors[S.cur].h/.17)),r:0});sel=items().at(-1).id;commit();}
  else if(tool==='text'){const s=prompt('النص:');if(s){items().push({id:nid(),t:'text',x:p.x,y:p.y,s});commit();}}
  draw();
});
cv.addEventListener('pointermove',e=>{
  const {sx,sy}=pos(e),raw=S2W(sx,sy);
  if(pan){view.x=pan.vx+sx-pan.sx;view.y=pan.vy+sy-pan.sy;draw();return;}
  const p=snapPt({...raw},e.shiftKey,draft&&{x:draft.x1,y:draft.y1});
  $('#pos').textContent=`X: ${p.x.toFixed(2)}  Y: ${p.y.toFixed(2)}`;
  if(draft){draft.cur=p;status(draft.t==='room'?`${fmt(Math.abs(p.x-draft.x1))} × ${fmt(Math.abs(p.y-draft.y1))}`:fmt(Math.hypot(p.x-draft.x1,p.y-draft.y1)));draw();}
  if(mq){mq.x2=raw.x;mq.y2=raw.y;draw();return;}
  if(drag){const dx=p.x-drag.start.x,dy=p.y-drag.start.y;drag.moved=true;
    drag.origs.forEach((d,id)=>{const o=items().find(i=>i.id===id);if(!o)return;
      if(o.t==='door'||o.t==='window'){if(drag.origs.size===1){const n=nearestWall(raw);if(n&&n.d<.6){o.wid=n.w.id;o.u=Math.min(.98,Math.max(.02,n.u));}}}
      else if(d.pts)o.pts=d.pts.map(q=>[q[0]+dx,q[1]+dy]);
      else if('x1' in d){o.x1=d.x1+dx;o.y1=d.y1+dy;o.x2=d.x2+dx;o.y2=d.y2+dy;}
      else{o.x=d.x+dx;o.y=d.y+dy;}});
    draw();rebuild3D();}
});
cv.addEventListener('pointerup',e=>{
  pan=null;
  if(draft&&draft.t==='room'){const c=draft.cur,r={x:Math.min(draft.x1,c.x),y:Math.min(draft.y1,c.y),w:Math.abs(c.x-draft.x1),h:Math.abs(c.y-draft.y1)};
    if(r.w>.3&&r.h>.3){items().unshift({id:nid(),t:'room',...r,name:'غرفة '+(items().filter(i=>i.t==='room').length+1),color:'#fbe8d0'});commit();}draft=null;draw();}
  if(mq){const x0=Math.min(mq.x1,mq.x2),x1=Math.max(mq.x1,mq.x2),y0=Math.min(mq.y1,mq.y2),y1=Math.max(mq.y1,mq.y2);
    if(x1-x0>.05||y1-y0>.05){const hits=items().filter(i=>{const b=bbox(i);return b.x0>=x0&&b.x1<=x1&&b.y0>=y0&&b.y1<=y1;});if(e.shiftKey)hits.forEach(i=>sels.add(i.id));else sels=new Set(hits.map(i=>i.id));sel=sels.size?[...sels].at(-1):null;}
    mq=null;if(tab!=='props'&&sels.size)setTab('props');else renderPanel();draw();}
  if(drag){if(drag.moved)commit();drag=null;}
});
function finishPoly(){
  if(!draft||draft.t!=='poly')return;
  const pts=draft.pts.filter((q,i,a)=>!i||Math.hypot(q[0]-a[i-1][0],q[1]-a[i-1][1])>.05);draft=null;
  if(pts.length>=3){items().push({id:nid(),t:'poly',pts});sel=items().at(-1).id;commit();}else{status('المضلع يحتاج 3 نقاط على الأقل');draw();}
}
cv.addEventListener('dblclick',()=>{if(draft&&draft.t==='wall'){draft=null;draw();}else if(draft&&draft.t==='poly')finishPoly();});
cv.addEventListener('wheel',e=>{e.preventDefault();const {sx,sy}=pos(e),b=S2W(sx,sy),f=e.deltaY<0?1.12:1/1.12;view.k=Math.min(300,Math.max(12,view.k*f));view.x=sx-b.x*view.k;view.y=sy-b.y*view.k;draw();},{passive:false});
addEventListener('keydown',e=>{
  if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  const m={v:'select',w:'wall',l:'line',p:'poly',d:'door',n:'window',c:'column',b:'beam',s:'stair',x:'axis',g:'guide',r:'room',m:'dim',t:'text'}[e.key.toLowerCase()];
  if(e.key==='Escape'){if(draft){draft=null;}else{sel=null;sels=new Set();renderPanel();}draw();}
  else if(e.key==='Enter')finishPoly();
  else if((e.ctrlKey||e.metaKey)&&['c','x','v','a'].includes(e.key.toLowerCase())){e.preventDefault();const k=e.key.toLowerCase();if(k==='a')selAll();else act({c:'copy',x:'cut',v:'paste'}[k]);}
  else if(e.key==='Delete'||e.key==='Backspace')act('del');
  else if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();undo();}
  else if((e.ctrlKey||e.metaKey)&&e.key==='y'){e.preventDefault();redo();}
  else if(m&&!e.ctrlKey)setTool(m);
});
function setTool(t){tool=t;draft=null;$$('#tools [data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===t));cv.style.cursor=t==='select'?'default':'crosshair';status('الأداة: '+({select:'تحديد',wall:'جدار (انقر لكل نقطة، Esc للإنهاء، Shift لقفل المحور)',door:'باب (انقر على جدار)',window:'نافذة (انقر على جدار)',column:'عمود',line:'خط (نقطتان)',poly:'مضلع (انقر لكل رأس، Enter أو انقر النقطة الأولى للإغلاق)',beam:'كمرة (نقطتان)',axis:'محور (نقطتان)',guide:'خط مساعدة (نقطتان، يلتقط إليه Snap)',stair:'سلم (انقر لوضعه ثم عدّل الخصائص)',room:'غرفة (اسحب مستطيلاً)',dim:'أبعاد (نقطتان)',text:'نص'}[t]));}
const status=s=>{$('#status').textContent=s;$('#hud').textContent=s;};

/* ---------- الإجراءات ---------- */
function act(a){
  const its=items(),s=its.find(i=>i.id===sel);
  if(a==='new'){newProject();}
  else if(a==='save'||a==='export'){a==='save'?download(S.name+'.a3d.json',JSON.stringify(S),'application/json'):showExport();}
  else if(a==='open'||a==='projects'){showDash();}else if(a==='import'){$('#file').click();}else if(a==='settings'){showSet();}
  else if(a==='undo')undo();else if(a==='redo')redo();
  else if(a==='del'||a==='cut'){
    const L=selected();if(!L.length)return;if(a==='cut'){CB=JSON.parse(JSON.stringify(L));pasteN=0;}
    const D=L.filter(o=>!o.lock);if(!D.length){status('العناصر المحددة مقفلة');return;}
    const ids=new Set(D.map(o=>o.id));S.floors[S.cur].items=its.filter(i=>!ids.has(i.id)&&!ids.has(i.wid));sel=null;sels=new Set();commit();
    if(D.length<L.length)status('تم تخطي العناصر المقفلة');}
  else if(a==='copy'){const L=selected();if(L.length){CB=JSON.parse(JSON.stringify(L));pasteN=0;status(L.length+' عنصر في الحافظة');}}
  else if(a==='paste'){if(!CB.length){status('الحافظة فارغة');return;}const n=cloneItems(CB,.5*(++pasteN));if(!n.length){status('لا يمكن لصق هذه العناصر هنا');return;}its.push(...n);sels=new Set(n.map(c=>c.id));sel=n.at(-1).id;commit();}
  else if(a==='dup'){const L=selected();if(!L.length)return;const n=cloneItems(L,.5);its.push(...n);sels=new Set(n.map(c=>c.id));sel=n.at(-1)?.id??null;commit();}
  else if(a==='grp'){const L=selected();if(L.length<2){status('حدّد عنصرين أو أكثر للتجميع');return;}const g=nid();L.forEach(o=>o.g=g);commit();status('تم تجميع '+L.length+' عناصر');}
  else if(a==='ungrp'){const L=selected().filter(o=>o.g);if(!L.length){status('لا توجد مجموعة محددة');return;}L.forEach(o=>delete o.g);commit();status('تم فك التجميع');}
  else if(a==='lock'){const L=selected();if(!L.length)return;const v=!L.every(o=>o.lock);L.forEach(o=>o.lock=v);commit();status(v?'تم القفل':'تم فك القفل');}
  else if(a==='rot'){
    const L=selected().filter(o=>!o.lock&&o.t!=='door'&&o.t!=='window');if(!L.length)return;
    const b=bboxAll(L),cx_=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2,r=(x,y)=>[cx_-(y-cy),cy+(x-cx_)];
    L.forEach(o=>{if(o.pts)o.pts=o.pts.map(q=>r(q[0],q[1]));else if('x1' in o){[o.x1,o.y1]=r(o.x1,o.y1);[o.x2,o.y2]=r(o.x2,o.y2);}
      else if(o.t==='room'){const c=r(o.x+o.w/2,o.y+o.h/2);[o.w,o.h]=[o.h,o.w];o.x=c[0]-o.w/2;o.y=c[1]-o.h/2;}
      else{[o.x,o.y]=r(o.x,o.y);if(o.t==='stair')o.r=(o.r+90)%360;}});commit();}
  else if(a==='fit')fitView();
  else if(a==='help')alert('اختصارات: V تحديد، W جدار، D باب، N نافذة، C عمود، R غرفة، M أبعاد، T نص.\nعجلة الماوس للتكبير، الزر الأوسط أو Alt للتحريك، Shift لقفل المحور، Esc لإنهاء الرسم، Ctrl+Z/Y تراجع/إعادة.\nالمشروع يُحفظ تلقائياً في المتصفح.');
}
function cloneItems(list,off){   // نسخ عناصر مع إعادة ربط الفتحات والمجموعات
  const m=new Map(),gm=new Map(),out=[];
  list.forEach(o=>{const c=JSON.parse(JSON.stringify(o));m.set(o.id,nid());c.id=m.get(o.id);delete c.lock;if(c.g){if(!gm.has(c.g))gm.set(c.g,nid());c.g=gm.get(c.g);}out.push(c);});
  out.forEach(c=>{
    if(c.t==='door'||c.t==='window'){if(m.has(c.wid))c.wid=m.get(c.wid);else if(wallById(c.wid))c.u=Math.min(.95,c.u+.12);else c.skip=true;}
    else if(c.pts)c.pts=c.pts.map(q=>[q[0]+off,q[1]+off]);
    else if('x1' in c){c.x1+=off;c.x2+=off;c.y1+=off;c.y2+=off;}
    else{c.x+=off;c.y+=off;}});
  return out.filter(c=>!c.skip);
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
let route='home',sub='home',curView='split';
const TITLES={props:'الخصائص',floors:'الطوابق',lib:'مكتبة العناصر',mat:'المواد والخامات',err:'فحص الأخطاء',calc:'القياسات والحسابات',rep:'التقارير',io:'الاستيراد والتصدير'};
function syncNav(){   // تمييز القسم النشط في القائمة والوضع في الشريط العلوي
  const k=route==='home'?sub:(tab!=='props'?tab:(curView==='3d'?'3d':'2d'));
  $$('#side [data-key]').forEach(b=>b.classList.toggle('on',b.dataset.key===k));
  $$('#mode [data-v]').forEach(b=>b.classList.toggle('on',b.dataset.v===curView));
}
function go(r){     // home | projects | editor
  route=r==='editor'?'editor':'home';if(route==='home')sub=r;
  document.body.dataset.route=route;document.body.dataset.sub=route==='home'?sub:'';
  if(route==='home')renderHome();else setTimeout(()=>{resize();resize3D();fitView();},0);
  syncNav();
}
function goEditor(){
  if(!PID){const ix=idxGet().sort((a,b)=>b.t-a.t);ix.length?openProject(ix[0].id):newProject();return;}
  if(route!=='editor')go('editor');
}
function setView(v){curView=v;$('#stage').className='stage v'+v;setTimeout(()=>{resize();resize3D();},0);syncNav();}
function setTab(t){tab=t;$('#ptitle').textContent=TITLES[t]||'';$('#pback').hidden=t==='props';renderPanel();syncNav();}
const NAV={home:()=>go('home'),projects:()=>go('projects'),'2d':()=>{goEditor();setTab('props');setView('2d');},'3d':()=>{goEditor();setTab('props');setView('3d');},
  set:()=>showSet()};['lib','floors','mat','calc','err','rep','io'].forEach(k=>NAV[k]=()=>{goEditor();setTab(k);});
$$('#side [data-key]').forEach(b=>b.addEventListener('click',()=>NAV[b.dataset.key]()));
$$('[data-go]').forEach(b=>b.addEventListener('click',()=>NAV[b.dataset.go]()));
$$('#mode [data-v]').forEach(b=>b.addEventListener('click',()=>{goEditor();setView(b.dataset.v);}));
$('#pback').onclick=()=>setTab('props');
$('#bell').onclick=()=>NAV.err();
$('#coll').onclick=()=>{const c=$('#app').classList.toggle('col');try{localStorage.setItem('amacad.col',c?'1':'0');}catch{}setTimeout(()=>{resize();resize3D();},250);};

/* ---------- لوحة الخصائص والتبويبات ---------- */
const row=(l,inp)=>`<div class="row"><label>${l}</label>${inp}</div>`;
const num=(l,k,v,step=.05)=>row(l,`<input type="number" step="${step}" data-k="${k}" value="${(+v).toFixed(3)}">`);
const NAMES={wall:'جدار',door:'باب',window:'نافذة',column:'عمود',stair:'سلم',beam:'كمرة',line:'خط',poly:'مضلع',axis:'محور',guide:'خط مساعدة',room:'غرفة',dim:'بُعد',text:'نص'};
function renderPanel(){
  const P=$('#panel'),its=items(),s=its.find(i=>i.id===sel);
  if(tab==='props'){
    const ms=selected();
    if(ms.length>1){P.innerHTML=`<h4>${ms.length} عناصر محددة</h4><button class="btn alt" data-a="grp">تجميع</button><button class="btn alt" data-a="ungrp">فك التجميع</button><button class="btn alt" data-a="lock">قفل / فك القفل</button><button class="btn alt" data-a="copy">نسخ إلى الحافظة</button><button class="btn alt" data-a="rot">تدوير 90° حول المركز</button><button class="btn alt" data-a="del">حذف</button><p class="note">اسحب أي عنصر لتحريك المحدد كله. Shift للإضافة أو الإزالة، وCtrl+A لتحديد الكل.</p>`;P.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>act(b.dataset.a));return;}
    if(!s){P.innerHTML='<h4>خصائص العنصر</h4><p class="note">حدّد عنصراً من المخطط لتعديل خصائصه، أو اختر أداة للرسم.</p>';return;}
    let h=`<h4>${NAMES[s.t]}</h4>`;
    if(s.t==='wall')h+=row('الطول (م)',`<input type="number" step="0.05" id="wlen" value="${len(s).toFixed(2)}">`)+num('الارتفاع (م)','h',s.h)+num('السماكة (م)','th',s.th,.01)+row('اللون',`<input type="color" data-k="color" value="${s.color}">`);
    if(s.t==='door'||s.t==='window')h+=num('العرض (م)','w',s.w)+num('ارتفاع الفتحة (م)','oh',s.oh)+num('ارتفاع الحافة (م)','sill',s.sill)+num('الموضع على الجدار (0-1)','u',s.u,.01);
    if(s.t==='column')h+=num('المقاس (م)','s',s.s,.05)+num('الارتفاع (م)','h',s.h)+row('اللون',`<input type="color" data-k="color" value="${s.color}">`);
    if(s.t==='stair')h+=num('العرض (م)','w',s.w)+num('طول المسير (م)','l',s.l)+num('عدد الدرجات','n',s.n,1)+num('الدوران (درجة)','r',s.r,15)+`<p class="note">ارتفاع الدرجة: ${(S.floors[S.cur].h/s.n*100).toFixed(1)} سم — عمقها: ${(s.l/s.n*100).toFixed(1)} سم</p>`;
    if(s.t==='beam')h+=num('العرض (م)','w',s.w,.05)+num('العمق (م)','d',s.d,.05)+`<p class="note">الطول: ${len(s).toFixed(2)} م — تُرسم أعلى الطابق في 3D</p>`;
    if(s.t==='line'||s.t==='axis'||s.t==='guide')h+=(s.t==='axis'?row('الاسم',`<input data-k="label" value="${esc(s.label)}">`):'')+`<p class="note">الطول: ${len(s).toFixed(2)} م</p>`;
    if(s.t==='poly')h+=`<p class="note">المساحة: ${polyArea(s.pts).toFixed(2)} م² — المحيط: ${perim(s.pts).toFixed(2)} م</p>`;
    if(s.t==='room')h+=row('الاسم',`<input data-k="name" value="${s.name}">`)+num('العرض (م)','w',s.w)+num('الطول (م)','h',s.h)+row('اللون',`<input type="color" data-k="color" value="${s.color}">`)+`<p class="note">المساحة: ${(s.w*s.h).toFixed(2)} م²</p>`;
    if(s.t==='text')h+=row('النص',`<input data-k="s" value="${s.s}">`);
    if(s.t==='dim')h+=`<p class="note">المسافة: ${fmt(len({x1:s.x1,y1:s.y1,x2:s.x2,y2:s.y2}))}</p>`;
    h+=row('قفل العنصر',`<input type="checkbox" id="lk" ${s.lock?'checked':''} style="width:auto">`)+(s.g?'<p class="note">ضمن مجموعة (حدّد عنصرها لتحريكها معاً).</p>':'');
    P.innerHTML=h+'<button class="btn alt" data-a="del">حذف العنصر</button>';$('#lk').onchange=e=>{s.lock=e.target.checked;commit();};
    P.querySelectorAll('[data-k]').forEach(i=>i.addEventListener('change',()=>{const k=i.dataset.k;s[k]=i.type==='number'?+i.value:i.value;if(k==='u')s.u=Math.min(1,Math.max(0,s.u));if(k==='n')s.n=Math.max(2,Math.round(s.n));commit();}));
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
    P.innerHTML='<h4>العناصر الهندسية</h4><p class="note">اختر عنصراً ثم انقر في المخطط. العناصر الداخلية والإنشائية الأخرى (أسقف، أساسات، أثاث) غير متوفرة في هذا الإصدار.</p>'+
    [['wall','جدار','fa-border-all'],['door','باب','fa-door-open'],['window','نافذة','fa-window-maximize'],['column','عمود','fa-square'],['beam','كمرة','fa-grip-lines'],['stair','سلم','fa-stairs'],['room','غرفة','fa-vector-square']].map(([t,n,i])=>`<div class="list"><button class="item" data-t="${t}"><i class="fa-solid ${i}"></i>${n}</button></div>`).join('')+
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
  else if(tab==='io'){
    P.innerHTML='<h4>استيراد</h4><button class="btn alt" id="io_imp"><i class="fa-solid fa-file-import"></i> اختيار ملف…</button><p class="note">المدعوم للاستيراد: <b>JSON</b> (مشروع AMACAD أو نسخة احتياطية) و<b>DXF</b> بصيغة ASCII (LINE وLWPOLYLINE وPOLYLINE وTEXT وMTEXT). غير مدعوم حالياً: SVG وPDF وPNG وGLB وGLTF.</p>'+
    '<h4 style="margin-top:16px">تصدير</h4><div class="row"><label>الورقة</label><select id="pdf_p"><option>A4</option><option>A3</option></select></div><div class="row"><label>الاتجاه</label><select id="pdf_o"><option value="l">أفقي</option><option value="p">عمودي</option></select></div><div class="row"><label>المقياس</label><select id="pdf_s"><option value="0">تلقائي</option>'+[20,50,75,100,150,200,500].map(v=>`<option value="${v}">1:${v}</option>`).join('')+'</select></div>'+
    '<button class="btn" data-x="pdf">PDF (مخطط بمقياس رسم)</button><button class="btn alt" data-x="svg">SVG</button><button class="btn alt" data-x="dxf">DXF</button><button class="btn alt" data-x="png">PNG (صورة المخطط)</button><button class="btn alt" data-x="glb">GLB (نموذج 3D)</button><button class="btn alt" data-x="gltf">GLTF (نموذج 3D)</button><button class="btn alt" data-x="json">JSON (ملف المشروع)</button>'+
    '<p class="note">المدعوم للتصدير: PDF وSVG وDXF وPNG وGLB وGLTF وJSON. PDF يُصدَّر كصورة عالية الدقة (≈200 dpi) بمقياس رسم حقيقي، ونصوصه غير قابلة للتحديد. DXF بالمتر مع الجدران والأبعاد والغرف والسلالم.</p>';
    $('#io_imp').onclick=()=>$('#file').click();P.querySelectorAll('[data-x]').forEach(b=>b.addEventListener('click',()=>exportAs(b.dataset.x)));
  }
  else if(tab==='rep'){
    const R=reportData();
    P.innerHTML='<h4>ملخص المبنى</h4><table>'+[['المشروع',esc(S.name)],['عدد الطوابق',R.fl.length],['إجمالي ارتفاع المبنى',R.fl.reduce((a,f)=>a+f.h,0).toFixed(2)+' م'],['إجمالي مساحة الغرف',R.ra.toFixed(2)+' م²'],['إجمالي أطوال الجدران',R.wl.toFixed(2)+' م'],['الأبواب / النوافذ',R.nd+' / '+R.nwi],['الأعمدة / السلالم / الكمرات',R.nc+' / '+R.ns+' / '+R.nb],['ملاحظات فحص الأخطاء',R.err]].map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')+'</table>'+
    '<h4 style="margin-top:14px">تقرير الطوابق</h4><table><tr><th>الطابق</th><th>الارتفاع</th><th>المساحة</th></tr>'+R.fl.map(f=>`<tr><td>${esc(f.n)}</td><td>${f.h.toFixed(2)}</td><td>${f.ra.toFixed(2)} م²</td></tr>`).join('')+'</table>'+
    '<h4 style="margin-top:14px">تقرير المساحات</h4><table>'+(R.rooms.map(r=>`<tr><td>${esc(r.f)} — ${esc(r.name)}</td><td>${r.a.toFixed(2)} م²</td></tr>`).join('')||'<tr><td>لا توجد غرف</td><td></td></tr>')+'</table>'+
    '<button class="btn" id="r_csv">تنزيل التقرير CSV</button><button class="btn alt" id="r_print">طباعة التقرير</button><p class="note">الكميات الأولية للمواد غير متوفرة بعد؛ تُضاف في مرحلة لاحقة عند ربط المواد بالعناصر.</p>';
    $('#r_csv').onclick=()=>download(S.name+'-report.csv','\ufeff'+'القسم,البند,القيمة\n'+R.fl.map(f=>`الطوابق,"${f.n}",${f.ra.toFixed(2)}`).join('\n')+'\n'+R.rooms.map(r=>`المساحات,"${r.f} — ${r.name}",${r.a.toFixed(2)}`).join('\n'),'text/csv');
    $('#r_print').onclick=()=>{const w=window.open('','_blank');if(!w){alert('اسمح بالنوافذ المنبثقة لطباعة التقرير.');return;}w.document.write('<html dir="rtl"><head><meta charset="utf-8"><title>'+esc(S.name)+'</title><style>body{font-family:Cairo,Arial;padding:24px}table{border-collapse:collapse;width:100%;margin-bottom:18px}td,th{border:1px solid #999;padding:6px;text-align:right}</style></head><body><h2>AMACAD Studio — '+esc(S.name)+'</h2>'+P.innerHTML.replace(/<button[\s\S]*?<\/button>/g,'').replace(/<p class="note">[\s\S]*?<\/p>/g,'')+'</body></html>');w.document.close();setTimeout(()=>w.print(),300);};
  }
  else if(tab==='calc'){
    const c=calc();
    P.innerHTML='<h4>القياسات والتقارير</h4><table>'+[['عدد الجدران',c.nw],['إجمالي أطوال الجدران',fmt(c.wl)],['مساحة الغرف',c.ra.toFixed(2)+' م²'],['مساحة مغلّف المبنى',c.fp.toFixed(2)+' م²'],['مساحة الواجهات (الجدران)',c.fa.toFixed(2)+' م²'],['عدد الأبواب',c.nd],['عدد النوافذ',c.nwi],['عدد الأعمدة',c.nc],['عدد السلالم',c.ns],['عدد الكمرات',c.nb],['عدد الطوابق',S.floors.length],['إجمالي مساحة الغرف (كل الطوابق)',c.all.toFixed(2)+' م²']].map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')+'</table>'+
    '<h4 style="margin-top:14px">الغرف</h4><table>'+(c.rooms.map(r=>`<tr><td>${r.name}</td><td>${(r.w*r.h).toFixed(2)} م² — ${r.w.toFixed(2)}×${r.h.toFixed(2)}</td></tr>`).join('')||'<tr><td>لا توجد غرف</td><td></td></tr>')+'</table><button class="btn" id="rcsv">تنزيل التقرير CSV</button>';
    $('#rcsv').onclick=()=>download(S.name+'-report.csv','\ufeff'+'البند,القيمة\n'+c.rooms.map(r=>`${r.name},${(r.w*r.h).toFixed(2)}`).join('\n'),'text/csv');
  }
}
function calc(fl){
  const its=(fl||S.floors[S.cur]).items,W=its.filter(i=>i.t==='wall'),R=its.filter(i=>i.t==='room'),O=its.filter(i=>i.t==='door'||i.t==='window');
  const wl=W.reduce((a,w)=>a+len(w),0),b=bboxAll(W);
  const open=O.reduce((a,o)=>a+o.w*o.oh,0);
  return{nw:W.length,wl,ra:R.reduce((a,r)=>a+r.w*r.h,0),fp:b?(b.x1-b.x0)*(b.y1-b.y0):0,fa:Math.max(0,W.reduce((a,w)=>a+len(w)*w.h,0)-open),nd:O.filter(o=>o.t==='door').length,nwi:O.filter(o=>o.t==='window').length,nc:its.filter(i=>i.t==='column').length,ns:its.filter(i=>i.t==='stair').length,nb:its.filter(i=>i.t==='beam').length,rooms:R,all:S.floors.reduce((a,f)=>a+f.items.filter(i=>i.t==='room').reduce((x,r)=>x+r.w*r.h,0),0)};
}
function reportData(){   // بيانات التقارير من كل الطوابق (بيانات المشروع الفعلية)
  const R={fl:[],rooms:[],ra:0,wl:0,nd:0,nwi:0,nc:0,ns:0,nb:0,err:0},c0=S.cur;
  S.floors.forEach((f,i)=>{const c=calc(f);R.fl.push({n:f.n,h:f.h,ra:c.ra});c.rooms.forEach(r=>R.rooms.push({f:f.n,name:r.name,a:r.w*r.h}));R.ra+=c.ra;R.wl+=c.wl;R.nd+=c.nd;R.nwi+=c.nwi;R.nc+=c.nc;R.ns+=c.ns;R.nb+=c.nb;S.cur=i;R.err+=findIssues().length;});
  S.cur=c0;return R;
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
  its.filter(i=>i.t==='stair').forEach(t=>{const rise=S.floors[S.cur].h/t.n*100,go=t.l/t.n*100;if(rise>20||go<22)E.push({id:t.id,name:'قياسات درج غير معتادة',why:`ارتفاع الدرجة ${rise.toFixed(1)} سم وعمقها ${go.toFixed(1)} سم؛ قيم مرتفعة أو ضيقة عادةً. راجع متطلبات الكود المحلي.`});});
  const R=its.filter(i=>i.t==='room');
  for(let i=0;i<R.length;i++)for(let j=i+1;j<R.length;j++){const a=R[i],b=R[j];if(a.x<b.x+b.w-.01&&b.x<a.x+a.w-.01&&a.y<b.y+b.h-.01&&b.y<a.y+a.h-.01)E.push({id:b.id,name:'تداخل غرفتين',why:`${a.name} و${b.name} تتشاركان مساحة.`});}
  R.forEach(r=>{if(r.w*r.h<4)E.push({id:r.id,name:'غرفة صغيرة المساحة',why:'المساحة أقل من 4 م²؛ راجع المتطلبات المحلية.'});});
  return E;
}
function collinearOverlap(a,b){const dx=a.x2-a.x1,dy=a.y2-a.y1,L=Math.hypot(dx,dy);if(L<1e-6)return false;
  const cr=p=>Math.abs((p.x-a.x1)*dy-(p.y-a.y1)*dx)/L;if(cr({x:b.x1,y:b.y1})>.02||cr({x:b.x2,y:b.y2})>.02)return false;
  const pr=p=>((p.x-a.x1)*dx+(p.y-a.y1)*dy)/L,t1=pr({x:b.x1,y:b.y1}),t2=pr({x:b.x2,y:b.y2});return Math.min(Math.max(t1,t2),L)-Math.max(Math.min(t1,t2),0)>.05;}
function updateErr(){const n=findIssues().length,e=$('#ecount'),bc=$('#bcount');e.textContent=n||'';e.dataset.n=n;bc.textContent=n||'';bc.dataset.n=n;if(tab==='err')renderPanel();}

/* ---------- 3D (Three.js) من نفس البيانات ---------- */
const gl=$('#gl'),renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;gl.appendChild(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x171B22);
const cam=new THREE.PerspectiveCamera(50,1,.1,500);cam.position.set(10,9,14);
const orbit=new OrbitControls(cam,renderer.domElement);orbit.enableDamping=true;
scene.add(new THREE.HemisphereLight(0xffffff,0x334466,1.1));
const sun=new THREE.DirectionalLight(0xffffff,1.6);sun.position.set(12,20,8);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-30,right:30,top:30,bottom:-30});scene.add(sun);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0x1f252e,roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.y=-.01;ground.receiveShadow=true;scene.add(ground);
const grid3=new THREE.GridHelper(200,200,0x38424F,0x2a323d);grid3.position.y=0;scene.add(grid3);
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
      f.items.filter(i=>i.t==='stair').forEach(t=>{const rise=f.h/t.n,st=t.l/t.n,a=t.r*Math.PI/180,m=mat(0xb9b2a6);for(let i=0;i<t.n;i++){const lx=-t.l/2+st*(i+.5);box(G,st,rise*(i+1),t.w,t.x+lx*Math.cos(a),off+rise*(i+1)/2,t.y+lx*Math.sin(a),-a,m);}});   // درجات السلم
      f.items.filter(i=>i.t==='beam').forEach(bm=>{const L=len(bm);if(L<.05)return;const a=Math.atan2(bm.y2-bm.y1,bm.x2-bm.x1);box(G,L,bm.d,bm.w,(bm.x1+bm.x2)/2,off+f.h-bm.d/2,(bm.y1+bm.y2)/2,-a,mat(0x9aa0a8));});   // الكمرات أعلى الطابق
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
function showExport(){goEditor();setTab('io');}
function exportAs(x){
  const n=S.name,its=items();
  if(x==='pdf')exportPdf();
  else if(x==='json')download(n+'.a3d.json',JSON.stringify(S),'application/json');
  else if(x==='png')cv.toBlob(b=>download(n+'.png',b));
  else if(x==='svg'){const K=100;let s='';
    its.filter(i=>i.t==='room').forEach(r=>s+=`<rect x="${r.x*K}" y="${r.y*K}" width="${r.w*K}" height="${r.h*K}" fill="${r.color}"/><text x="${(r.x+r.w/2)*K}" y="${(r.y+r.h/2)*K}" text-anchor="middle" font-size="22">${r.name} ${(r.w*r.h).toFixed(1)}m²</text>`);
    its.filter(i=>i.t==='wall').forEach(w=>s+=`<line x1="${w.x1*K}" y1="${w.y1*K}" x2="${w.x2*K}" y2="${w.y2*K}" stroke="#14213d" stroke-width="${w.th*K}"/>`);
    its.filter(i=>i.t==='door'||i.t==='window').forEach(o=>{const w=wallById(o.wid);if(!w)return;const c=wpt(w,o.u),a=Math.atan2(w.y2-w.y1,w.x2-w.x1);s+=`<line x1="${(c.x-Math.cos(a)*o.w/2)*K}" y1="${(c.y-Math.sin(a)*o.w/2)*K}" x2="${(c.x+Math.cos(a)*o.w/2)*K}" y2="${(c.y+Math.sin(a)*o.w/2)*K}" stroke="${o.t==='door'?'#8b5a2b':'#4aa3ff'}" stroke-width="${w.th*K*.6}"/>`;});
    its.filter(i=>i.t==='line'||i.t==='axis'||i.t==='beam').forEach(w=>s+=`<line x1="${w.x1*K}" y1="${w.y1*K}" x2="${w.x2*K}" y2="${w.y2*K}" stroke="${w.t==='beam'?'#8e97a4':'#14213d'}" stroke-width="${w.t==='beam'?w.w*K:2}" ${w.t==='line'?'':'stroke-dasharray="14 6"'}/>`);
    its.filter(i=>i.t==='poly').forEach(q=>s+=`<polygon points="${q.pts.map(p=>p[0]*K+','+p[1]*K).join(' ')}" fill="none" stroke="#14213d" stroke-width="2"/>`);
    its.filter(i=>i.t==='stair').forEach(t=>s+=`<polygon points="${corners(t).map(p=>p[0]*K+','+p[1]*K).join(' ')}" fill="#fff" stroke="#14213d" stroke-width="4"/>`);
    its.filter(i=>i.t==='column').forEach(c=>s+=`<rect x="${(c.x-c.s/2)*K}" y="${(c.y-c.s/2)*K}" width="${c.s*K}" height="${c.s*K}" fill="#14213d"/>`);
    const b=bboxAll(its.filter(i=>i.t!=='door'&&i.t!=='window'))||{x0:0,y0:0,x1:10,y1:10},m=50;
    download(n+'.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0*K-m} ${b.y0*K-m} ${(b.x1-b.x0)*K+2*m} ${(b.y1-b.y0)*K+2*m}"><rect x="${b.x0*K-m}" y="${b.y0*K-m}" width="100%" height="100%" fill="#fff"/>${s}</svg>`,'image/svg+xml');}
  else if(x==='dxf'){let d='0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';const ln=(l,a,b,c,e)=>d+=`0\nLINE\n8\n${l}\n10\n${a}\n20\n${-b}\n11\n${c}\n21\n${-e}\n`;
    its.filter(i=>i.t==='wall').forEach(w=>ln('WALLS',w.x1,w.y1,w.x2,w.y2));its.filter(i=>i.t==='dim').forEach(w=>ln('DIMS',w.x1,w.y1,w.x2,w.y2));
    its.filter(i=>i.t==='room').forEach(r=>{ln('ROOMS',r.x,r.y,r.x+r.w,r.y);ln('ROOMS',r.x+r.w,r.y,r.x+r.w,r.y+r.h);ln('ROOMS',r.x+r.w,r.y+r.h,r.x,r.y+r.h);ln('ROOMS',r.x,r.y+r.h,r.x,r.y);});
    its.filter(i=>i.t==='line').forEach(w=>ln('LINES',w.x1,w.y1,w.x2,w.y2));its.filter(i=>i.t==='axis').forEach(w=>ln('AXES',w.x1,w.y1,w.x2,w.y2));its.filter(i=>i.t==='beam').forEach(w=>ln('BEAMS',w.x1,w.y1,w.x2,w.y2));
    its.filter(i=>i.t==='poly').forEach(q=>q.pts.forEach((p,i)=>{const o=q.pts[(i+1)%q.pts.length];ln('POLYS',p[0],p[1],o[0],o[1]);}));
    its.filter(i=>i.t==='stair').forEach(t=>{const q=corners(t);q.forEach((p,i)=>{const o=q[(i+1)%4];ln('STAIRS',p[0],p[1],o[0],o[1]);});});
    download(n+'.dxf',d+'0\nENDSEC\n0\nEOF\n','application/dxf');}
  else if(x==='gltf'){new GLTFExporter().parse(G,r=>download(n+'.gltf',JSON.stringify(r),'model/gltf+json'),e=>alert('فشل تصدير GLTF'),{binary:false});}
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
function openProject(id,stay){
  const o=projGet(id);if(!validProject(o)){alert('تعذر فتح المشروع: بياناته غير موجودة أو تالفة.');return false;}
  S=o;PID=id;sel=null;draft=null;uid=1+Math.max(0,...S.floors.flatMap(f=>f.items.map(i=>i.id)));
  S.cur=Math.min(S.cur||0,S.floors.length-1);hist=[snapshot()];fut=[];$('#pname').value=S.name;
  LS.setItem('amacad.last',id);if(!stay)goEditor();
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
  if(/\.dxf$/i.test(f.name)){f.text().then(t=>showImp(parseDxf(t),f.name)).catch(e=>alert(e.message||'تعذر قراءة ملف DXF.'));return;}
  f.text().then(t=>{
    const o=JSON.parse(t);
    if(o&&Array.isArray(o.projects)){let n=0;o.projects.forEach(p=>{if(validProject(p)){const id=newId();LS.setItem('amacad.p.'+id,JSON.stringify(p));const ix=idxGet();ix.push({id,name:p.name||'مشروع',t:Date.now(),fl:p.floors.length,ar:0});LS.setItem(IDX,JSON.stringify(ix));n++;}});showDash();status('تم استيراد '+n+' مشروع من النسخة الاحتياطية');return;}
    if(!validProject(o))throw 0;
    newProject((o.name||f.name.replace(/\.a3d\.json$|\.json$/,''))+' (مستورد)',o);status('تم استيراد: '+f.name);
  }).catch(()=>alert('الملف غير صالح. الصيغ المدعومة: ملف مشروع .json من البرنامج، أو نسخة احتياطية كاملة، أو DXF (ASCII).'));
}
const fmtD=t=>new Date(t).toLocaleString('ar',{dateStyle:'medium',timeStyle:'short'});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function thumb(o){   // صورة مصغرة مرسومة من بيانات المشروع الفعلية (الطابق الأول)
  const c=document.createElement('canvas');c.width=280;c.height=160;const g=c.getContext('2d');g.fillStyle='#171B22';g.fillRect(0,0,280,160);
  const its=o.floors[0].items,b=bboxAll(its.filter(i=>i.t==='wall'||i.t==='room'));
  if(b){const k=Math.min(240/(b.x1-b.x0||1),120/(b.y1-b.y0||1)),ox=(280-(b.x1-b.x0)*k)/2-b.x0*k,oy=(160-(b.y1-b.y0)*k)/2-b.y0*k;
    its.forEach(i=>{if(i.t==='room'){g.globalAlpha=.35;g.fillStyle=i.color||'#fbe8d0';g.fillRect(i.x*k+ox,i.y*k+oy,i.w*k,i.h*k);g.globalAlpha=1;}});
    g.strokeStyle='#dfe3ea';its.forEach(i=>{if(i.t==='wall'){g.lineWidth=Math.max(1.5,i.th*k);g.beginPath();g.moveTo(i.x1*k+ox,i.y1*k+oy);g.lineTo(i.x2*k+ox,i.y2*k+oy);g.stroke();}});}
  else{g.fillStyle='#38424F';g.font='14px Cairo,sans-serif';g.textAlign='center';g.fillText('مشروع فارغ',140,84);}
  return c.toDataURL('image/png');
}
function renderHome(){
  const ix=idxGet(),q=($('#hsearch').value||'').trim().toLowerCase(),so=$('#hsort').value;
  $('#uname').textContent=settings().user||'مهندس';
  const tot=ix.reduce((a,p)=>a+(+p.ar||0),0),last=ix.length?Math.max(...ix.map(p=>p.t)):0;
  $('#stats').innerHTML=`<div class="stat"><b>${ix.length}</b><small>عدد المشاريع</small></div><div class="stat"><b>${tot.toFixed(1)} م²</b><small>إجمالي مساحة الغرف</small></div><div class="stat"><b style="font-size:15px">${last?fmtD(last):'—'}</b><small>آخر تعديل</small></div>`;
  let L=ix.filter(p=>!q||p.name.toLowerCase().includes(q));
  L.sort(so==='n'?(a,b)=>a.name.localeCompare(b.name,'ar'):so==='a'?(a,b)=>b.ar-a.ar:(a,b)=>b.t-a.t);
  const all=sub==='projects'||q;if(!all)L=L.slice(0,6);
  $('#htitle').textContent=all?'كل المشاريع ('+L.length+')':'المشاريع الأخيرة';
  $('#dlist').innerHTML=L.map(p=>{const o=projGet(p.id);return `<div class="card ${p.id===PID?'cur':''}"><img alt="معاينة ${esc(p.name)}" data-do="open" data-id="${p.id}" src="${o&&validProject(o)?thumb(o):''}"><div class="cb"><b>${esc(p.name)}</b><small>آخر تعديل: ${fmtD(p.t)}</small><small>${p.fl} طابق — مساحة الغرف ${p.ar} م²</small><div class="ca"><button class="main" data-do="open" data-id="${p.id}">فتح</button><button data-do="ren" data-id="${p.id}">إعادة تسمية</button><button data-do="dup" data-id="${p.id}">نسخ</button><button data-do="exp" data-id="${p.id}">تصدير</button><button class="del" data-do="del" data-id="${p.id}">حذف</button></div></div></div>`;}).join('')||`<div class="empty">${q?'لا توجد نتائج مطابقة للبحث.':'لا توجد مشاريع بعد. ابدأ بمشروع جديد.'}</div>`;
}
const showDash=()=>go('projects');
$('#dlist').addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');if(!b)return;const id=b.dataset.id,ix=idxGet(),p=ix.find(x=>x.id===id);if(!p)return;
  if(b.dataset.do==='open')openProject(id);
  else if(b.dataset.do==='ren'){const n=prompt('اسم المشروع:',p.name);if(n&&n.trim()){const o=id===PID?S:projGet(id);o.name=n.trim();LS.setItem('amacad.p.'+id,JSON.stringify(o));p.name=o.name;LS.setItem(IDX,JSON.stringify(ix));if(id===PID)$('#pname').value=o.name;renderHome();}}
  else if(b.dataset.do==='dup'){const o=id===PID?JSON.parse(snapshot()):projGet(id);if(o)createProject(p.name+' (نسخة)',o);renderHome();}
  else if(b.dataset.do==='exp'){const o=id===PID?S:projGet(id);download(p.name+'.a3d.json',JSON.stringify(o),'application/json');}
  else if(b.dataset.do==='del'&&confirm('حذف المشروع «'+p.name+'» نهائياً من هذا المتصفح؟ يُنصح بتصديره أولاً.')){
    LS.removeItem('amacad.p.'+id);LS.setItem(IDX,JSON.stringify(ix.filter(x=>x.id!==id)));
    if(id===PID){PID=null;LS.removeItem('amacad.last');}renderHome();}
});
$('#hnew').onclick=()=>newProject();$('#himp').onclick=()=>$('#file').click();
$('#hsearch').oninput=renderHome;$('#hsort').onchange=renderHome;
$('#gsearch').oninput=e=>{$('#hsearch').value=e.target.value;go('projects');};


/* ---------- استيراد DXF (ASCII): كيانات LINE وLWPOLYLINE وPOLYLINE وTEXT وMTEXT تتحول إلى عناصر قابلة للتعديل ---------- */
const DXF_OK=new Set(['LINE','LWPOLYLINE','POLYLINE','TEXT','MTEXT']);
const DXFU={1:.0254,2:.3048,3:1609.344,4:.001,5:.01,6:1,7:1000};
function parseDxf(txt){
  if(/^AutoCAD Binary DXF/.test(txt))throw new Error('ملف DXF ثنائي غير مدعوم. احفظه بصيغة ASCII.');
  const L=txt.split(/\r?\n/),P=[];for(let i=0;i+1<L.length;i+=2)P.push([+L[i].trim(),L[i+1].trim()]);
  let sec='',cur=null,vtx=null,units=null;const ents=[];
  for(let i=0;i<P.length;i++){
    const [c,v]=P[i];
    if(c===0&&v==='SECTION'){sec=(P[i+1]||[])[1]||'';continue;}
    if(c===0&&v==='ENDSEC'){if(sec==='ENTITIES'&&cur)ents.push(cur);cur=null;vtx=null;sec='';continue;}
    if(sec==='HEADER'){if(c===9&&v==='$INSUNITS')units=+(P[i+1]||[])[1];continue;}
    if(sec!=='ENTITIES')continue;
    if(c===0){
      if(v==='VERTEX'&&cur&&cur.type==='POLYLINE'){vtx={x:0,y:0};cur.pts.push(vtx);continue;}
      if(v==='SEQEND'){vtx=null;continue;}
      if(cur)ents.push(cur);cur={type:v,layer:'0',pts:[],flag:0,text:'',a:{}};vtx=null;continue;}
    if(!cur)continue;
    if(c===8&&!vtx)cur.layer=v;else if(c===70&&!vtx)cur.flag=+v;else if(c===1)cur.text+=v;
    else if(c===10){if(cur.type==='LWPOLYLINE')cur.pts.push({x:+v,y:0});else if(vtx)vtx.x=+v;else cur.a.x1=+v;}
    else if(c===20){if(cur.type==='LWPOLYLINE')cur.pts[cur.pts.length-1].y=+v;else if(vtx)vtx.y=+v;else cur.a.y1=+v;}
    else if(c===11)cur.a.x2=+v;else if(c===21)cur.a.y2=+v;
  }
  const unsup={};ents.forEach(e=>{if(!DXF_OK.has(e.type))unsup[e.type]=(unsup[e.type]||0)+1;});
  return{units,ents,unsup};
}
function segsOf(e){
  if(e.type==='LINE'&&e.a.x1!=null&&e.a.x2!=null)return[[[e.a.x1,e.a.y1],[e.a.x2,e.a.y2]]];
  if(e.type==='LWPOLYLINE'||e.type==='POLYLINE'){const p=e.pts.map(q=>[q.x,q.y]),o=[];for(let i=0;i+1<p.length;i++)o.push([p[i],p[i+1]]);if((e.flag&1)&&p.length>2)o.push([p.at(-1),p[0]]);return o;}
  return[];
}
function showImp(d,fname){
  const lay=new Map();let mx=0;
  d.ents.forEach(e=>{const sg=segsOf(e);if(!sg.length)return;const g=lay.get(e.layer)||{n:0};g.n+=sg.length;lay.set(e.layer,g);sg.forEach(q=>q.forEach(([x,y])=>{mx=Math.max(mx,Math.abs(x),Math.abs(y));}));});
  const texts=d.ents.filter(e=>(e.type==='TEXT'||e.type==='MTEXT')&&e.text.trim()&&e.a.x1!=null).length;
  if(!lay.size&&!texts){alert('لا توجد كيانات مدعومة في الملف (المدعوم: LINE وLWPOLYLINE وPOLYLINE وTEXT وMTEXT).');return;}
  const names=[...lay.keys()],gu=DXFU[d.units]?d.units:(mx>1000?4:mx>50?5:6);
  const def=n=>/dim|بعد|أبعاد/i.test(n)?'dim':/text|hatch|room|door|window|furn|grid|axis|stair|غرف|باب|نافذ/i.test(n)?'ignore':'wall';
  const opt=(v,t,sel)=>`<option value="${v}" ${v===sel?'selected':''}>${t}</option>`;
  const unsup=Object.entries(d.unsup).map(([k,v])=>k+'×'+v).join('، ');
  $('#setbox').innerHTML=`<div class="bh"><h3>استيراد DXF</h3><button class="btn sm alt" id="i_x">إلغاء</button></div>
   <p class="note">الملف: ${esc(fname)} — يُستورد إلى الطابق الحالي. حدّد نوع كل طبقة:</p>`+
   names.map((n,i)=>`<div class="row"><label>${esc(n)} <small>(${lay.get(n).n} قطعة)</small></label><select data-i="${i}">${opt('wall','جدار',def(n))}${opt('dim','بُعد',def(n))}${opt('line','خط',def(n))}${opt('ignore','تجاهل',def(n))}</select></div>`).join('')+
   `<div class="row"><label>وحدة الملف</label><select id="i_u">${opt('4','مليمتر',String(gu))}${opt('5','سنتيمتر',String(gu))}${opt('6','متر',String(gu))}${opt('1','إنش',String(gu))}${opt('2','قدم',String(gu))}</select></div>
   <div class="row"><label>استيراد النصوص (${texts})</label><input type="checkbox" id="i_t" ${texts?'checked':''} style="width:auto"></div>
   ${unsup?`<p class="note warn">لن تُستورد كيانات غير مدعومة: ${esc(unsup)}</p>`:''}
   <button class="btn" id="i_go">استيراد</button>`;
  $('#set').hidden=false;$('#i_x').onclick=()=>$('#set').hidden=true;
  $('#i_go').onclick=()=>{
    const u=DXFU[+$('#i_u').value],type={};$$('#setbox [data-i]').forEach(s=>type[names[+s.dataset.i]]=s.value);
    const out=[],tx=[];
    d.ents.forEach(e=>{
      if(e.type==='TEXT'||e.type==='MTEXT'){if($('#i_t').checked&&e.a.x1!=null){const s=e.text.replace(/\\P/g,' ').replace(/\\[A-Za-z]+[^;]*;/g,'').replace(/[{}]/g,'').trim();if(s)tx.push({x:e.a.x1*u,y:-e.a.y1*u,s});}return;}
      const ty=type[e.layer];if(!ty||ty==='ignore')return;
      segsOf(e).forEach(q=>out.push({ty,p:q.map(([x,y])=>[x*u,-y*u])}));});
    if(out.length>20000){alert('عدد القطع كبير جداً ('+out.length+'). قسّم الملف أو احذف الطبقات غير اللازمة.');return;}
    const all=[...out.flatMap(o=>o.p),...tx.map(t=>[t.x,t.y])];if(!all.length){alert('لم يُحدَّد شيء للاستيراد.');return;}
    const ox=Math.min(...all.map(p=>p[0])),oy=Math.min(...all.map(p=>p[1])),seen=new Set(),fl=S.floors[S.cur];let nw=0,nd=0;
    out.forEach(o=>{const [a,b]=o.p,x1=a[0]-ox,y1=a[1]-oy,x2=b[0]-ox,y2=b[1]-oy;if(Math.hypot(x2-x1,y2-y1)<.01)return;
      const k=[[x1,y1],[x2,y2]].map(p=>p.map(v=>v.toFixed(3)).join(',')).sort().join('|');if(seen.has(k)&&o.ty==='wall')return;seen.add(k);
      if(o.ty==='wall'){fl.items.push({id:nid(),t:'wall',x1,y1,x2,y2,th:cfg.th,h:fl.h,color:'#c8c2b8'});nw++;}
      else if(o.ty==='line'){fl.items.push({id:nid(),t:'line',x1,y1,x2,y2});nd++;}else{fl.items.push({id:nid(),t:'dim',x1,y1,x2,y2});nd++;}});
    tx.forEach(t=>fl.items.push({id:nid(),t:'text',x:t.x-ox,y:t.y-oy,s:t.s}));
    $('#set').hidden=true;commit();fitView();status(`تم استيراد ${nw} جداراً و${nd} بُعداً و${tx.length} نصاً من ${fname}`);
  };
}

/* ---------- تصدير PDF بمقياس رسم حقيقي: لوحة بحجم الورقة تُرسم بالمحرر نفسه ثم تُغلَّف كملف PDF ---------- */
function makePdf(jpg,pxw,pxh,mmw,mmh){
  const enc=new TextEncoder(),parts=[],offs=[];let len=0;
  const add=u=>{parts.push(u);len+=u.length;},str=t=>add(enc.encode(t)),obj=(n,fn)=>{offs[n]=len;str(`${n} 0 obj\n`);fn();str('\nendobj\n');};
  const pw=(mmw*72/25.4).toFixed(2),ph=(mmh*72/25.4).toFixed(2),cs=`q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  str('%PDF-1.4\n');
  obj(1,()=>str('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2,()=>str('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3,()=>str(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
  obj(4,()=>{str(`<< /Type /XObject /Subtype /Image /Width ${pxw} /Height ${pxh} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);add(jpg);str('\nendstream');});
  obj(5,()=>str(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
  const x=len;str('xref\n0 6\n0000000000 65535 f \n');for(let i=1;i<=5;i++)str(String(offs[i]).padStart(10,'0')+' 00000 n \n');
  str(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`);
  const out=new Uint8Array(len);let o=0;parts.forEach(p=>{out.set(p,o);o+=p.length;});return out;
}
function exportPdf(){
  const P={A4:[210,297],A3:[297,420]}[$('#pdf_p').value],land=$('#pdf_o').value==='l',mw=land?P[1]:P[0],mh=land?P[0]:P[1],MM=96/25.4,F=2.1;
  const W=mw*MM,H=mh*MM,mg=12*MM,tb=20*MM,b=bboxAll(items().filter(i=>i.t!=='door'&&i.t!=='window'));
  if(!b){alert('لا يوجد ما يُصدَّر في هذا الطابق.');return;}
  const bw=b.x1-b.x0+1.6,bh=b.y1-b.y0+1.6,aw=W-2*mg,ah=H-2*mg-tb,fits=s=>{const k=1000/s*MM;return bw*k<=aw&&bh*k<=ah;};
  let sc=+$('#pdf_s').value;if(!sc)sc=[20,50,75,100,150,200,250,500,1000,2000].find(fits);
  if(!sc||!fits(sc)){alert('المخطط لا يتسع على الورقة بهذا المقياس. اختر مقياساً أصغر (رقماً أكبر) أو ورقة A3.');return;}
  const k=1000/sc*MM,off=document.createElement('canvas');off.width=Math.round(W*F);off.height=Math.round(H*F);
  const c=off.getContext('2d'),sv={cx,view:{...view},sel,sels,draft};
  try{
    c.setTransform(F,0,0,F,0,0);c.fillStyle='#fff';c.fillRect(0,0,W,H);
    cx=c;printing={W,H:H-tb-mg};sel=null;draft=null;
    view={x:mg+(aw-(b.x1-b.x0)*k)/2-b.x0*k,y:mg+(ah-(b.y1-b.y0)*k)/2-b.y0*k,k};draw();
    c.strokeStyle='#14213d';c.lineWidth=1.5;c.strokeRect(mg/2,mg/2,W-mg,H-mg);c.strokeRect(mg/2,H-mg/2-tb,W-mg,tb);
    c.fillStyle='#14213d';c.textBaseline='middle';c.font='700 16px Cairo,sans-serif';c.textAlign='right';c.fillText(S.name,W-mg,H-mg/2-tb*.68);
    c.font='13px Cairo,sans-serif';c.fillText(S.floors[S.cur].n+'  —  المقياس 1:'+sc,W-mg,H-mg/2-tb*.3);
    c.textAlign='left';c.font='700 14px Cairo,sans-serif';c.fillText('AMACAD Studio',mg,H-mg/2-tb*.68);c.font='12px Cairo,sans-serif';c.fillText(new Date().toLocaleDateString('en-GB'),mg,H-mg/2-tb*.3);
    const bin=atob(off.toDataURL('image/jpeg',.92).split(',')[1]),jpg=Uint8Array.from(bin,ch=>ch.charCodeAt(0));
    download(S.name+'.pdf',new Blob([makePdf(jpg,off.width,off.height,mw,mh)],{type:'application/pdf'}));
    status(`تم تصدير PDF بمقياس 1:${sc} على ورقة ${$('#pdf_p').value}`);
  }finally{cx=sv.cx;printing=null;view=sv.view;sel=sv.sel;sels=sv.sels;draft=sv.draft;draw();}
}

/* ---------- الإعدادات ---------- */
const settings=()=>{try{return JSON.parse(LS.getItem(SET))||{};}catch{return{};}};
function applySettings(){const s=settings();unit=s.unit||'m';$('#unit').value=unit;cfg.th=s.th||.2;cfg.wh=s.wh||3;}
function showSet(){
  const s=settings();
  $('#setbox').innerHTML=`<div class="bh"><h3>الإعدادات</h3><button class="btn sm alt" id="sclose">إغلاق</button></div>
  <div class="row"><label>وحدة القياس</label><select id="s_unit">${[['m','متر'],['cm','سنتيمتر'],['mm','مليمتر']].map(([v,n])=>`<option value="${v}" ${v===unit?'selected':''}>${n}</option>`).join('')}</select></div>
  <div class="row"><label>سماكة الجدار الافتراضية (م)</label><input type="number" step="0.01" id="s_th" value="${cfg.th}"></div>
  <div class="row"><label>ارتفاع الجدار الافتراضي (م)</label><input type="number" step="0.1" id="s_wh" value="${cfg.wh}"></div>
  <div class="row"><label>اسم المستخدم المحلي</label><input id="s_user" value="${esc(s.user||'')}" placeholder="مهندس"></div><div class="row"><label>تشغيل مقدمة البرنامج</label><input type="checkbox" id="s_intro" ${s.intro===false?'':'checked'} style="width:auto"></div>
  <button class="btn" id="s_save">حفظ الإعدادات</button><button class="btn alt" id="s_bk">تنزيل نسخة احتياطية لكل المشاريع</button>
  <p class="note">لغة الواجهة الحالية: العربية (RTL). دعم الإنجليزية مخطط للمرحلة 9 ولم يُنفَّذ بعد. المقدمة تظهر مرة لكل جلسة متصفح.</p>`;
  $('#set').hidden=false;$('#sclose').onclick=()=>$('#set').hidden=true;
  $('#s_save').onclick=()=>{const th=+$('#s_th').value,wh=+$('#s_wh').value;if(!(th>=.05&&th<=1)||!(wh>=2&&wh<=10)){alert('سماكة الجدار بين 0.05 و1 م، والارتفاع بين 2 و10 م.');return;}
    LS.setItem(SET,JSON.stringify({unit:$('#s_unit').value,th,wh,user:$('#s_user').value.trim(),intro:$('#s_intro').checked}));applySettings();draw();renderPanel();$('#set').hidden=true;if(route==='home')renderHome();status('تم حفظ الإعدادات');};
  $('#s_bk').onclick=()=>{persist();download('amacad-backup.json',JSON.stringify({amacad:1,projects:idxGet().map(p=>projGet(p.id)).filter(Boolean)}),'application/json');};
}
function boot(){
  applySettings();
  const splash=$('#splash'),endSplash=()=>splash.classList.add('gone');
  if(settings().intro===false||sessionStorage.getItem('amacad.intro')){endSplash();}
  else{try{sessionStorage.setItem('amacad.intro','1');}catch{}setTimeout(endSplash,5000);$('#skip').onclick=endSplash;splash.onclick=endSplash;addEventListener('keydown',endSplash,{once:true});}
  if(LS.getItem('amacad.col')==='1')$('#app').classList.add('col');
  if(!idxGet().length){try{const j=LS.getItem(KEY);if(j){const o=JSON.parse(j);if(validProject(o)){openProject(createProject(o.name||'مشروعي السكني',o),true);go('home');return;}}}catch{}}
  const last=LS.getItem('amacad.last');
  if(!(last&&projGet(last)&&openProject(last,true))){const ix=idxGet().sort((a,b)=>b.t-a.t);if(ix.length)openProject(ix[0].id,true);else openProject(createProject(),true);}
  go('home');
}

/* ---------- البدء ---------- */
new ResizeObserver(()=>{resize();resize3D();}).observe($('#stage'));
hist=[snapshot()];setView('split');setTool('select');resize();resize3D();rebuild3D();renderPanel();updateErr();camView('persp');
boot();
window.__amacad=window.__a3d={get S(){return S;},get V(){return view;},draw,get sel(){return[sel,[...sels]];},act,exportAs,findIssues,calc};   // للاختبار
