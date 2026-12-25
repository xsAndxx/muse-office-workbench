import * as T from './three.module.js'
import {RoundedBoxGeometry} from './round.js'

export function drawOffice(select,labels,phase) {
const canvas=document.getElementById('canvas')
const view=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'})
view.setPixelRatio(Math.min(1.7,devicePixelRatio))
view.shadowMap.enabled=true
view.shadowMap.type=T.PCFSoftShadowMap
view.shadowMap.autoUpdate=false
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,110)
const sun=new T.DirectionalLight(0xffeed9,2.05)
sun.position.set(-6,13,7);sun.castShadow=true
Object.assign(sun.shadow.camera,{left:-13,right:13,top:10,bottom:-10,near:.1,far:40})
sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.026;sun.shadow.bias=-.00028;sun.shadow.radius=3
const sky=new T.HemisphereLight(0xfff9ee,0xf5d5c0,2)
scene.add(sun,sky)
const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,16,12),cylinder=new T.CylinderGeometry(1,1,1,20)
const mats=new Map(),geo=new Map()
function put(parent,obj,x,y,z){parent.add(obj);obj.position.set(x,y,z);return obj}
function group(p,x=0,y=0,z=0){return put(p,new T.Group(),x,y,z)}
function shape(p,g,c,x,y,z,w=1,h=1,d=1){
 if(!mats.has(c))mats.set(c,new T.MeshStandardMaterial({color:c,roughness:.78}))
 const o=put(p,new T.Mesh(g,mats.get(c)),x,y,z)
 o.scale.set(w,h,d);o.castShadow=true;o.receiveShadow=true;return o
}
function box(p,c,x,y,z,w,h,d,r=0){
 if(!r)return shape(p,cube,c,x,y,z,w,h,d)
 const key=[w,h,d,r].join()
 if(!geo.has(key))geo.set(key,new RoundedBoxGeometry(w,h,d,2,r))
 return shape(p,geo.get(key),c,x,y,z)
}
const orb=(p,c,x,y,z,w,h=w,d=w)=>shape(p,sphere,c,x,y,z,w,h,d)
const cyl=(p,c,x,y,z,r,h)=>shape(p,cylinder,c,x,y,z,r,h,r)
const paper='#fff5de', oak='#c6824e', edge='#a65d39',maple='#edb779',ink='#253642',teal='#429984',coral='#ee7045',gold='#f5b749',sand='#ead4ab',blue='#467899',sage='#85bd83',milk='#fffcf0'
const accents=[coral,sage,blue,gold,ink,paper,'#ce8473']
const studio=group(scene), screens=[], people={}, lamps=[]
function panel(p,x,y,z,w,h,paint){
 const a=document.createElement('canvas');a.width=480;a.height=Math.round(a.width*h/w)
 const ctx=a.getContext('2d');paint(ctx,a.width,a.height)
 const map=new T.CanvasTexture(a);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 const m=new T.MeshBasicMaterial({map})
 const obj=put(p,new T.Mesh(new T.PlaneGeometry(w,h),m),x,y,z);screens.push(m);return obj
}
function plant(p,x,y,z,s=1){
 const g=group(p,x,y,z);g.scale.setScalar(s)
 cyl(g,paper,0,.24,0,.32,.48);cyl(g,edge,0,.49,0,.27,.03)
 cyl(g,'#528347',0,.92,0,.035,1)
 for(let j=0;j<10;j++){
 const t=j*2.4,angle=group(g,0,.52+j*.104,0);angle.rotation.y=t
 orb(angle,['#2d7555','#478c57','#75ac55'][j%3],.23,.21,0,.17,.39,.095).rotation.z=-.76
 }
}
function shelf(x,y,z,w,n){
 const g=group(studio,x,y,z)
 box(g,oak,0,n*.38,0,w,n*.76,.12)
 for(const i of [-1,1])box(g,maple,i*w/2,n*.38,.19,.09,n*.76,.54)
 for(let i=0;i<=n;i++)box(g,maple,0,.76*i,.19,w+.14,.09,.56)
 for(let i=0;i<n;i++)for(let j=0;j<Math.floor(w/.17)-1;j++){
 const h=.31+((i*11+j*3)%7)*.045
 const xx=-w/2+.18+j*.17
 box(g,accents[(j+i*4)%7],xx,i*.76+h/2+.05,.22,.145,h,.34)
 if(j%2)box(g,sand,xx,.76*i+.18,.397,.135,.035,.015)
 }
}
function windowBay(x,w,theme){
 const g=group(studio,x,0,-3.9)
 box(g,edge,0,2.81,0,w+.25,3.96,.12)
 panel(g,0,2.81,.07,w,3.7,(c,a,b)=>{
 const grad=c.createLinearGradient(0,0,0,b)
 grad.addColorStop(0,theme?'#88b8de':'#ffbcc1');grad.addColorStop(1,'#fff4cb')
 c.fillStyle=grad;c.fillRect(0,0,a,b)
 c.fillStyle='#fff3ca';c.beginPath();c.arc(330,85,41,0,7);c.fill()
 for(let i=0;i<22;i++){
 let top=b*(.38+Math.sin(i*7)*.12+(i%2)*.22)
 c.fillStyle=i%2?'#7396ab':'#abc4cc';c.fillRect(i*23,top,34,b)
 c.fillStyle='#ffefc4'
 for(let k=0;k<8;k++)c.fillRect(i*23+6,top+10+k*18,10,6)
 }
 })
 for(let j=-1;j<=1;j++)box(g,paper,j*w/2,2.81,.12,.084,3.82,.13)
 box(g,paper,0,3.84,.12,w,.082,.14);box(g,maple,0,.92,.18,w+.35,.14,.45)
 for(let j=0;j<4;j++)cyl(g,theme?blue:'#d87962',-w/2+j*.115,2.84,.25,.105,3.88)
}
function rug(x,z,w,d,col,trim){
 box(studio,col,x,.056,z,w,.07,d,.035)
 for(const i of [-1,1]){
 box(studio,trim,x,.095,z+i*(d/2-.15),w-.28,.012,.05)
 box(studio,trim,x+i*(w/2-.15),.095,z,.05,.012,d-.26)
 for(let j=0;j<12;j++)box(studio,trim,x-w/2+.25+j*(w-.5)/11,.04,z+i*d/2,.06,.025,.24)
 }
}
box(studio,edge,0,-.3,0,18.4,.64,8.65,.2)
for(let i=0;i<18;i++){
 const z=-4+i*.47
 box(studio,['#efc88e','#f1c48d','#e8bd86'][i%3],0,0,z,18.1,.075,.458)
 for(let j=0;j<3;j++)box(studio,'#ce995e',-8+(i%3)*1.36+5*j,.04,z,.015,.006,.46)
}
box(studio,paper,0,2.63,-4.17,18.35,5.28,.24)
box(studio,oak,0,5.3,-4.17,18.52,.14,.32)
for(const x of [-9.06,9.06]){
 const side=group(studio,x,0,-1.2)
 box(side,paper,0,2.58,-1,.18,5.28,4.16)
 box(side,oak,0,5.26,-1,.26,.14,4.3)
 box(side,maple,0,2.6,1.1,.24,5.34,.16)
 box(side,oak,0,.62,3.2,.19,1.2,4.12)
 box(side,maple,0,1.24,3.2,.26,.09,4.2)
 for(const z of [-2,-.65]){
 const g=group(side,x<0?.13:-.13,3,z);g.rotation.y=x<0?Math.PI/2:-Math.PI/2
 box(g,edge,0,0,0,1.04,1.52,.06)
 box(g,milk,0,0,.04,.93,1.41,.04)
 orb(g,z===-2?coral:blue,0,.12,.08,.32,.36,.024)
 box(g,teal,0,-.35,.1,.7,.21,.035)
 }
}
windowBay(-6.06,4.6,0);windowBay(6.06,4.75,1)
shelf(-2.52,0,-3.9,1.15,6);shelf(2.52,0,-3.9,1.15,6)
shelf(-7.4,0,3.32,2.75,2)
plant(studio,-8,1.58,3.52,.52)
for(const x of [-3.13,3.13]){
 box(studio,paper,x,1.08,-1.52,.14,2.13,4.85)
 box(studio,maple,x,2.2,-1.52,.24,.1,4.94)
 box(studio,oak,x,1.12,.9,.2,2.24,.18)
 for(let i=0;i<5;i++)box(studio,maple,x,3.6,-3.94+i*.23,.12,3.33,.09)
 plant(studio,x,.05,1.46,.82)
}
for(const x of [-8.5,8.5])plant(studio,x,0,-3.18,1.22)
rug(-6,-.62,5.23,4.84,'#d98068',sand);rug(6,-.62,5.23,4.84,'#345e79','#769ca8')
rug(0,.05,5.14,4.05,'#ffe3ac',coral)
rug(0,3.08,10.62,1.42,'#da7049','#ffdfac')
for(let i=-6;i<=6;i++){
 box(studio,paper,i*.79,.104,3.08,.48,.022,.48).rotation.y=Math.PI/4
 box(studio,teal,i*.79,.12,3.08,.29,.02,.29).rotation.y=Math.PI/4
 box(studio,gold,i*.79,.133,3.08,.13,.012,.13).rotation.y=Math.PI/4
}
box(studio,oak,0,3.18,-3.86,3.7,2.06,.18,.08)
panel(studio,0,3.18,-3.755,3.46,1.82,(c,w,h)=>{
 c.fillStyle='#193b42';c.fillRect(0,0,w,h)
 c.fillStyle='#fff0c9';c.font='bold 65px Arial';c.fillText('Muse Office',45,101)
 for(let i=0;i<14;i++){c.fillStyle=['#62bf9f','#ea916e','#ffd18a'][i%3];c.fillRect(46+i*28,195-35*Math.sin(i*.8)**2,15,20+35*Math.sin(i*.8)**2)}
})
box(studio,oak,0,.5,-3.2,3.8,.94,.9,.055)
for(let i=-1;i<=1;i++){box(studio,maple,i*1.22,.5,-2.74,1.17,.81,.08);box(studio,edge,i*1.22,.7,-2.67,.26,.05,.07)}
plant(studio,-1.42,.97,-3.19,.58)
for(let i=0;i<3;i++)box(studio,accents[i],1.29,1.05+i*.1,-3.16,.7,.1,.4)
function couch(x,z,w,color,angle){
 const g=group(studio,x,.12,z);g.rotation.y=angle
 for(const xx of [-1,1])for(const zz of [-1,1])cyl(g,edge,xx*(w/2-.24),.16,zz*.52,.065,.32)
 box(g,color,0,.42,0,w,.43,1.52,.16)
 box(g,color,0,.98,-.59,w,1.32,.42,.19)
 for(const j of [-1,1]){
 box(g,color,j*(w/2-.2),.72,0,.42,.9,1.55,.16)
 box(g,color,j*(w-.82)/4,.7,.14,(w-.84)/2,.31,1.1,.13)
 box(g,j<0?gold:paper,j*(w/2-.84),1.15,-.13,.68,.66,.28,.12).rotation.z=j*.19
 }
}
couch(0,-.8,4.02,teal,0);couch(7.43,2.91,2.45,'#ef8746',-.68)
plant(studio,8.35,.05,1.45,.8)
cyl(studio,edge,0,.45,1.25,.43,.7);cyl(studio,maple,0,.84,1.25,.92,.13);cyl(studio,paper,0,.92,1.25,.86,.05)
plant(studio,.41,.97,1.2,.28)
box(studio,coral,-.28,1.01,1.15,.53,.08,.65).rotation.y=-.12
for(const x of [-6,6]){
 cyl(studio,ink,x,4.82,-2.6,.019,1.24)
 shape(studio,new T.CylinderGeometry(.15,.54,.38,24),gold,x,4.23,-2.6)
 orb(studio,'#fff7cc',x,4,-2.6,.25,.14,.25)
 lamps.push(put(scene,new T.PointLight(0xffb85d,0,6),x,3.88,-2.6))
}
lamps.push(put(scene,new T.PointLight(0xffc478,0,7),0,3.65,1.43))
function colleague(id,x,y,z,coat,hair,style,rot=0){
 const g=group(scene,x,y,z), body=group(g), head=group(body,0,1.06,0)
 g.rotation.y=rot
 const skin=['#ffcfaa','#f2ba86','#ffd1ac','#ffebcd','#f2ae7c','#f8d9a6'][style]
 box(body,coat,0,.35,0,.81,.83,.56,.22)
 box(body,paper,0,.5,.267,.19,.38,.06,.036)
 const arms=[]
 for(const j of [-1,1]){
 box(body,ink,j*.2,.04,.31,.31,.3,.63,.11)
 const arm=group(body,j*.405,.57,0)
 box(arm,coat,0,-.18,.12,.24,.43,.3,.1)
 orb(arm,skin,0,-.34,.37,.155)
 arm.rotation.x=-.6;arms.push(arm)
 }
 box(head,skin,0,0,0,1.05,.96,.91,.38)
 for(const j of [-1,1]){
 orb(head,ink,j*.203,.042,.453,.05,.083,.036)
 orb(head,coral,j*.3,-.079,.424,.07,.036,.032)
 if(style===3||style===5){
 const ear=group(head,j*.34,.43,0)
 ear.rotation.z=-j*.26
 orb(ear,hair,0,.08,0,.147,style===3?.325:.157,.12)
 orb(ear,'#ffab98',0,.08,.07,.09,style===3?.24:.1,.07)
 }else{orb(head,skin,j*.497,-.018,0,.11)}
 }
 orb(head,edge,0,-.105,.463,.056,.029,.016)
 if(style!==3&&style!==5){
 box(head,hair,0,.255,-.085,1.14,.69,1,.3)
 for(let k=-1;k<=1;k++)orb(head,hair,k*.255,.29+k*.037,.34,.256,.2,.17).rotation.z=k*.36
 if(style===0||style===2)orb(head,hair,0,.55,-.18,.32)
 if(style===2||style===4)for(const j of [-1,1])orb(head,hair,j*.48,-.08,-.11,.18,.47,.32)
 if(style===1||style===4)for(const j of [-1,1])orb(head,coat,j*.545,.025,.018,.13,.227,.204)
 }
 if(style===1||style===3)for(const j of [-1,1])shape(head,new T.TorusGeometry(.156,.018,6,20),ink,j*.204,.038,.478)
 if(style===0){orb(head,gold,0,.82,-.18,.076);orb(head,teal,.1,.79,-.18,.14,.056,.06).rotation.z=.45}
 const anchor=group(g,0,2.06,0)
 const hit=box(g,ink,0,.86,0,1.32,2.1,1.12)
 hit.visible=false;hit.userData.id=id
 people[id]={head,body,arms,anchor,hit,style}
}
function workstation(id,x,z,c,hair,style,r){
 const g=group(studio,x,0,z);g.rotation.y=r
 for(const j of [-1,1]){
 for(const k of [-1,1])box(g,edge,j*1.016,.58,k*.45,.095,1.02,.105)
 }
 box(g,maple,0,1.1,0,2.32,.14,1.32,.067)
 box(g,oak,-.72,.65,-.05,.64,.8,.94,.044)
 for(let i=0;i<3;i++){box(g,sand,-.72,.38+i*.26,.44,.57,.22,.04);box(g,edge,-.72,.41+i*.26,.47,.16,.035,.04)}
 box(g,ink,0,.97,-.91,1.13,.32,1,.14);box(g,ink,0,1.43,-1.39,1.13,1.23,.27,.13)
 cyl(g,ink,0,.47,-.93,.1,.7)
 box(g,ink,-.08,1.21,.21,.72,.08,.36,.03)
 box(g,ink,-.08,1.48,.22,.12,.61,.11)
 box(g,ink,-.08,1.85,.22,1.4,.87,.1,.045)
 panel(g,-.08,1.85,.28,1.3,.75,(ctx,w,h)=>{
 ctx.fillStyle='#17293b';ctx.fillRect(0,0,w,h)
 for(let i=0;i<3;i++){ctx.fillStyle=accents[i];ctx.beginPath();ctx.arc(24+i*23,22,7,0,7);ctx.fill()}
 for(let j=0;j<6;j++){
 ctx.fillStyle=['#74c8bc','#efaa61','#f6f3dc','#a5a2e9'][(j+style)%4]
 ctx.fillRect(28+j%3*23,61+j*33,123+(j*41+style*29)%170,12)
 }
 })
 box(g,paper,0,1.2,-.29,1,.06,.29)
 cyl(g,c,.84,1.33,.09,.135,.32);cyl(g,edge,.84,1.495,.09,.108,.01)
 plant(g,-.925,1.17,-.22,.31)
 colleague(id,x-Math.sin(r)*.92,1.09,z-Math.cos(r)*.92,c,hair,style,r)
}
workstation('claude',-7.34,-.84,coral,'#9a4c30',2,.14)
workstation('model',-4.69,-.03,'#9c80cc','#47385c',4,-.13)
workstation('codex',4.65,-.26,blue,'#403133',1,.1)
workstation('antigravity',7.3,-.83,teal,'#fdf0c8',3,-.12)
colleague('muse',.02,.99,-.61,'#f7a32e','#503e38',0,.02)
colleague('desk',-4.82,.39,3.04,blue,'#b17949',5,.16)
for(const j of [-1,1]){
 const g=group(studio,j*5.58,.05,2.68)
 cyl(g,oak,0,.3,0,.22,.54);cyl(g,maple,0,.6,0,.5,.09)
 plant(g,0,.65,0,.33)
}
// Instance the static pieces, leaving the actors individually articulated.
studio.updateMatrixWorld(true)
const batches=new Map(),loose=[]
studio.traverse(o=>{
 if(!o.isMesh)return
 if(o.material.map){loose.push(o);return}
 if(!batches.has(o.geometry))batches.set(o.geometry,[])
 batches.get(o.geometry).push(o)
})
for(const [geometry,items] of batches){
 const combined=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({roughness:.82}),items.length)
 items.forEach((o,i)=>{combined.setMatrixAt(i,o.matrixWorld);combined.setColorAt(i,o.material.color)})
 combined.castShadow=true;combined.receiveShadow=true;scene.add(combined)
}
for(const p of loose)scene.attach(p)
scene.remove(studio)
const presets=[[0,1.72,0,21.6,12.1,.17,.52],[-5.89,1.74,-.52,9.6,8.5,.36,.52],[0,1.7,-.23,8.7,8,0,.39],[5.86,1.64,-.66,9.8,8.3,-.32,.49]]
let at=0,yaw=.17,angle=.52,zoom=1,current=[...presets[0]],dirty=true
let lastTime='',lastKey='',drag=null
function setCam(i){
 at=i;zoom=1;yaw=presets[i][5];angle=presets[i][6]
 document.querySelectorAll('[data-cam]').forEach(b=>b.classList.toggle('active',+b.dataset.cam===i))
}
function resize(){
 view.setSize(innerWidth,innerHeight,false);dirty=true
}
window.addEventListener('resize',resize);resize()
function light(){
 const p=phase()
 if(p===lastTime)return
 lastTime=p
 const night=p==='夜晚',dusk=p==='黄昏'
 document.body.classList.toggle('night',night)
 document.body.style.setProperty('--glow',night?'linear-gradient(#142647,#475476 58%,#937580)':dusk?'linear-gradient(#c4b9dd,#f9d4ad 62%,#fed6b1)':'linear-gradient(#abdaef,#dfefec 56%,#fae4c6)')
 sky.intensity=night?.87:dusk?1.52:2.02
 sky.color.set(night?'#89aafd':dusk?'#ffdaae':'#fffcf4')
 sun.color.set(night?'#8fafff':dusk?'#ffac69':'#ffedd1')
 sun.intensity=night?.43:2.03
 for(const l of lamps)l.intensity=night?14:dusk?6:0
 for(const m of screens.slice(0,2))m.color.set(night?'#365894':dusk?'#ffa48f':'#ffffff')
 dirty=true
}
const clamp=T.MathUtils.clamp,vec=new T.Vector3(),ray=new T.Raycaster()
function scale(n){zoom=clamp(zoom*n,.64,2.45)}
for(const b of document.querySelectorAll('[data-cam]'))b.onclick=()=>setCam(+b.dataset.cam)
document.getElementById('zin').onclick=()=>scale(1.2)
document.getElementById('zout').onclick=()=>scale(1/1.2)
document.getElementById('reset').onclick=()=>setCam(0)
canvas.onwheel=e=>{e.preventDefault();scale(Math.exp(-e.deltaY*.0014))}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,angle]}
canvas.onpointermove=e=>{
 if(!drag)return
 yaw=clamp(drag[2]-(e.clientX-drag[0])*.006,-1.27,1.27)
 angle=clamp(drag[3]+(e.clientY-drag[1])*.005,.14,1.31)
}
canvas.onpointercancel=()=>drag=null
canvas.onpointerup=e=>{
 if(drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<6){
 ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},camera)
 const hit=ray.intersectObjects(Object.values(people).map(o=>o.hit),false)[0]
 if(hit)select(hit.object.userData.id)
 }
 drag=null
}
const still=matchMedia('(prefers-reduced-motion:reduce)').matches
let prev=-1000
function animate(t){
 requestAnimationFrame(animate)
 if(document.hidden||t-prev<32)return
 prev=t;light()
 const aspect=innerWidth/innerHeight
 const goal=[...presets[at]]
 goal[5]=yaw;goal[6]=angle
 const margin=innerWidth<=1040?222:171
 const fit=innerHeight/Math.max(300,innerHeight-margin)
 goal[3]=Math.max(goal[3],goal[4]*aspect*fit*.925)/zoom
 if(innerWidth<660&&at===0)goal[3]*=.97
 current=current.map((v,i)=>Math.abs(goal[i]-v)<.001||still?goal[i]:v+(goal[i]-v)*.14)
 const [x,y,z,w,,a,b]=current
 camera.left=-w/2;camera.right=w/2
 camera.top=w/aspect*(innerWidth<1041?.445:.494);camera.bottom=camera.top-w/aspect
 camera.position.set(x+33*Math.sin(a)*Math.cos(b),y+33*Math.sin(b),z+33*Math.cos(a)*Math.cos(b))
 camera.lookAt(x,y,z);camera.updateProjectionMatrix();camera.updateMatrixWorld()
 const key=Object.values(labels).map(o=>o.dataset.state).join()
 if(dirty||lastKey!==key){view.shadowMap.needsUpdate=true;dirty=false;lastKey=key}
 const pos=[]
 for(const [id,o] of Object.entries(people)){
 const tag=labels[id],state=tag.dataset.state,work=state==='running',wave=state==='handoff'||state==='blocked'
 const s=still?0:t*.001+o.style*2.3
 o.head.rotation.y=Math.sin(.89*s)*.17
 o.head.rotation.x=.07+Math.sin(s*(work?6:1.4))*(work?.105:.036)
 o.body.position.y=.026*Math.sin(s*2.2)
 o.arms[0].rotation.x=wave?1.67+Math.sin(s*4)*.2:-.6+Math.sin(s*13)*(work?.18:0)
 o.arms[1].rotation.x=-.6-Math.sin(s*13)*(work?.18:0)
 o.anchor.getWorldPosition(vec).project(camera)
 const px=(vec.x+1)*innerWidth/2,py=(1-vec.y)*innerHeight/2
 const width=tag.offsetWidth||70
 let hide=px<width*.5||px>innerWidth-width/2||py<92||py>innerHeight-98
 if(!hide)hide=pos.some(([l,h,r])=>Math.abs(l-px)<(width+r)/2+4&&Math.abs(h-py)<30)
 if(!hide)pos.push([px,py,width])
 tag.style.visibility=hide?'hidden':'visible';tag.style.left=px+'px';tag.style.top=py+'px'
 }
 view.render(scene,camera)
}
animate(0)
return setCam
}
