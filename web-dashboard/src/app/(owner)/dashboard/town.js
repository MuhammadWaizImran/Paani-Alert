// Animated paths and character art from the supplied Agent Town archive.
// Each office contains at most twelve slots. Empty slots never paint a person.
export function populate(canvas,workers,pick,onFailure) {
const c=canvas.getContext('2d'), img=new Image(),empty=new Image()
let last=0,t=0,frame=0,dead=false,ready=false,visible=true,painted=false
delete canvas.dataset.rendered
// Trace the upper silhouettes directly from the supplied artwork. Legs are jointed pixel segments.
function walker(name,x,y,outline,route,pants,coat){
 const a={name,x,y,ox:x,oy:y,path:new Path2D(outline),route,pants,coat,index:1,dir:1,step:x/30,wait:0,status:'Walking'}
 return a
}
const walkers=[
walker('Alex',256,461,'M241 441L238 433 242 416 248 411 242 408 241 403 234 402 235 393 231 390 236 382 241 381 240 374 249 374 252 368 266 370 268 375 273 376 280 391 275 393 274 405 270 412 266 412 272 426 274 438 269 441Z',[[256,461],[293,506],[548,506],[548,392],[501,392,3,'Checking code'],[548,392],[548,506],[257,506],[257,360,4,'Reviewing builds'],[256,461]],'#88828a','#33517c'),
walker('Ash',788,566,'M774 546L770 541 776 521 782 518 773 513 770 505 765 504 769 497 763 492 773 487 776 481 781 484 783 475 790 480 796 476 796 481 807 484 804 489 811 493 807 500 803 499 805 512 800 518 794 519 804 535 804 545Z',[[788,566],[879,551],[879,454,3,'Checking research'],[879,551],[758,551],[758,791,3,'Finding files'],[758,550],[594,530],[594,715,3,'Joining meeting'],[594,529],[788,566]],'#737483','#302e42'),
walker('Rae',1195,524,'M1180 504L1186 484 1192 481 1183 473 1171 474 1165 468 1166 456 1174 450 1181 453 1186 446 1203 442 1215 448 1216 459 1211 461 1214 477 1202 484 1211 502 1206 505Z',[[1195,524],[1150,498],[1150,407],[1206,407,4,'Reviewing art'],[1150,407],[1150,498],[941,511],[941,714,4,'On break'],[941,511],[1195,524]],'#983e47','#efe1d7')]
function move(a,dt){
 if(a.wait>0){a.wait-=dt;return}
 let [x,y,delay,job]=a.route[a.index],u=x-a.x,v=y-a.y,d=Math.hypot(u,v),s=Math.min(dt*83,d)
 if(Math.abs(u)>1)a.dir=Math.sign(u)
 a.status='Walking';a.step+=s/6
 if(d){a.x+=s*u/d;a.y+=s*v/d}
 if(d<=s){a.index=(a.index+1)%a.route.length;if(delay){a.wait=delay;a.status=job}}
}
function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),w,h)}
function draw(a){
 const stride=a.wait>0?.18:Math.sin(a.step),bounce=a.wait>0?Math.sin(t*3):Math.abs(stride)*3
 c.save();c.translate(Math.round(a.x),Math.round(a.y));c.scale(a.dir,1)
 rect(-20,-2,40,6,'#09081a66')
 for(let side of [-1,1]){
 let foot=side*(4+stride*12),lift=Math.max(0,side*Math.cos(a.step))*6*(a.wait>0?0:1)
 for(let j=0;j<6;j++){
 let p=j/5,x=side*4*(1-p)+p*foot+Math.sin(p*Math.PI)*lift,y=-23-bounce+p*(17+bounce-lift)
 rect(x-6,y-3,13,9,'#100e1b');rect(x-4,y-3,9,7,side<0?'#484353':a.pants)
 }
 rect(foot-6,-9-lift,17,10,'#110f1c');rect(foot-3,-7-lift,12,5,'#e2cbb7')
 }
 c.translate(-a.ox,-a.oy-Math.round(bounce));c.clip(a.path);c.drawImage(img,0,0);c.restore()
}

const seats=[
 [451,277,"M428 308L428 272 435 266 428 255 428 236 442 227 462 231 473 247 470 266 476 277 473 308Z"],
 [1270,346,"M1239 367L1239 338 1249 330 1248 308 1260 299 1281 301 1290 320 1289 332 1300 343 1296 363Z"],
 [1064,700,"M1032 665L1040 644 1056 646 1060 654 1077 655 1088 684 1080 695 1096 699 1092 717 1106 743 1080 755 1042 738 1039 693 1048 692Z"],
 [884,290,"M851 263L856 245 891 237 904 247 906 274 918 269 924 286 901 298 898 319 868 319 868 284 855 280Z"],
 [960,290,"M936 260L939 236 960 229 981 236 988 258 976 276 986 305 973 333 946 333 947 300 935 284Z"],
 [303,738,"M278 701L291 684 322 682 332 712 321 729 354 731 356 760 321 759 319 774 288 773Z"],
 [359,680,"M328 659L338 635 372 632 389 649 378 678 397 673 401 688 372 713 328 712 340 682Z"],
 [462,686,"M434 654L452 638 485 643 492 669 481 685 485 714 441 711 444 685 435 671Z"],
 [525,737,"M498 703L510 686 533 683 554 705 550 772 514 774 491 755 507 725Z"]
].map(([x,y,d])=>({x,y,path:new Path2D(d)}))
const agents=[walkers[1],walkers[0],walkers[2],...seats].slice(0,workers.length)
agents.forEach((a,i)=>{a.worker=workers[i]})
function seated(a){
 c.save()
 c.clip(a.path)
 c.drawImage(img,0,0)
 const x=a.x,y=a.y-23
 c.beginPath()
 c.ellipse(x,y,20,19,0,0,Math.PI*2);c.clip()
 c.drawImage(img,x-22,y-22,45,45,x-22,y-22+Math.round(1.45*Math.sin(t*3+x)),45,45)
 c.restore()
}
function paint(now) {
 frame=0
 if(dead||!ready||(!visible&&painted))return
 if(now-last<1000/30){schedule();return}
 const dt=Math.min(.065,(now-last)/1000)*Number(canvas.dataset.speed||1)
 last=now
 const paused=canvas.dataset.paused==='true'
 if(!paused)t+=dt
 c.drawImage(empty,0,0,1672,941)
 for(const [x,y] of [[249,215],[422,216],[351,338],[1439,283],[310,231],[402,114],[242,119]]){
 for(let j=0;j<3;j++)rect(x,y+6*j,3+Math.floor(18*(1+Math.sin(Math.floor(t*4+j)+x+j))/2),2,'#80fffa99')
 }
 for(const a of agents){
 if(a.route){if(!paused)move(a,dt);draw(a)}else seated(a)
 if(canvas.dataset.selected===a.worker.techId){
 const y=a.y-(a.route?115:70)
 c.beginPath();c.moveTo(a.x-10,y);c.lineTo(a.x+10,y);c.lineTo(a.x,y+12);c.fillStyle='#63ffdd';c.fill()
 }
 }
 if(!painted)canvas.dataset.rendered=String(agents.length)
 painted=true
 if(!paused&&agents.length)schedule()
}
function schedule(){if(!frame&&!dead&&(visible||!painted)&&ready)frame=requestAnimationFrame(paint)}
const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)schedule()},{rootMargin:'1000px'})
observer.observe(canvas)
const updates=new MutationObserver(schedule)
updates.observe(canvas,{attributes:true,attributeFilter:['data-paused','data-speed','data-selected']})
const hit=e=>{
 const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*1672/r.width,y=(e.clientY-r.top)*941/r.height
 return agents.find(a=>Math.hypot(a.x-x,a.y-(a.route?48:12)-y)<51)?.worker
}
canvas.onpointermove=e=>{if(!e.buttons){const w=hit(e);canvas.title=w?w.name+' · '+w.state.replaceAll('_',' '):''}}
let start
canvas.onpointerdown=e=>{start=[e.clientX,e.clientY]}
canvas.onpointerup=e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])<6){const w=hit(e);if(w)pick(w.techId)}start=null}
canvas.onpointercancel=()=>{start=null}
empty.src='/town/empty.png'
img.src='/town/office.png'
Promise.all([empty.decode(),img.decode()]).then(()=>{ready=true;schedule()}).catch(()=>{if(!dead)onFailure()})
return ()=>{dead=true;observer.disconnect();updates.disconnect();cancelAnimationFrame(frame);canvas.onpointerdown=canvas.onpointerup=canvas.onpointermove=canvas.onpointercancel=null}
}
