(function(){
var $=function(s){return document.querySelector(s)},$$=function(s){return[].slice.call(document.querySelectorAll(s))};
var rm=matchMedia("(prefers-reduced-motion:reduce)").matches,hd=$("#hd"),bar=$("#bar"),fill=$("#fill"),st=$("#steps");
var asm=$("#assembly"),apin=$("#assembly .pin"),art=$("#art"),about=$("#about"),prods=$("#products"),qual=$("#quality"),certs=$("#certs"),apps=$("#applications"),band=$(".band");

function c01(v){return Math.max(0,Math.min(1,v))}
function seg(p,a,b){return c01((p-a)/(b-a))}
function lerp(a,b,t){return a+(b-a)*t}
function ease(t){return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2}

/* ---------- ALL PRODUCT OPTIONS FOR DROPDOWNS ---------- */
var ALL_PRODUCT_OPTIONS=[
 "P-Bar Coupler \u2014 Parallel Thread (16-40 mm)",
 "T-Bar Coupler \u2014 Taper Thread (16-40 mm)",
 "R-B Coupler \u2014 Parallel Thread (16-40 mm)",
 "Position Coupler \u2014 Adjustable Closer (16-40 mm)",
 "Weld Coupler \u2014 Weldable Sleeve (16-40 mm)",
 "HD Anchor \u2014 Headed End Anchor (16-40 mm)",
 "SnapFit Coupler \u2014 One-Touch Lock (16-40 mm)",
 "Landis Rebar Threading Machine (16-40 mm)"
];

function populateProductSelects(){
 $$("select").forEach(function(sel){
  var lbl=sel.closest("label");
  var match=(lbl&&/product interest/i.test(lbl.textContent))||[].some.call(sel.options,function(o){return /p-bar coupler/i.test(o.textContent)});
  if(!match)return;
  var existingTexts=[].map.call(sel.options,function(o){return (o.textContent||"").trim()});
  ALL_PRODUCT_OPTIONS.forEach(function(item){
   var exists=existingTexts.some(function(t){
    return t===item||t.indexOf(item.split(" \u2014 ")[0])===0;
   });
   if(!exists){
    var opt=document.createElement("option");
    opt.value=item;
    opt.textContent=item;
    sel.appendChild(opt);
   }
  });
 });
}
populateProductSelects();

/* ---------- HIDE 3D COUPLER NEAR CONTACT / FOOTER ---------- */
var sceneEl=$("#scene3d"),sceneHidden=false;
function updateSceneHideState(){
 if(!sceneEl)return;
 var stopEl=$("#contact")||$("footer");
 var hide=false;
 if(stopEl){
  var r=stopEl.getBoundingClientRect();
  if(r.top<=innerHeight*0.85)hide=true;
 }
 sceneHidden=hide;
 sceneEl.classList.toggle("is-hidden",hide);
}

/* ---------- THREE.JS 3D COUPLER & HORIZONTAL REBAR ASSEMBLY ---------- */
var canvas=sceneEl,engine=null;
function init3D(){
 if(!canvas||!asm||!art||typeof THREE==="undefined")return null;
 var renderer=new THREE.WebGLRenderer({canvas:canvas,alpha:true,antialias:true,powerPreference:"high-performance"});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
 renderer.setSize(innerWidth,innerHeight);
 renderer.toneMapping=THREE.ACESFilmicToneMapping;
 renderer.toneMappingExposure=1.15;

 var scene=new THREE.Scene();
 var camera=new THREE.PerspectiveCamera(32,innerWidth/innerHeight,0.1,100);
 camera.position.set(0,0,12.8);

 function makeEnvMap(){
  var c=document.createElement("canvas");c.width=512;c.height=256;
  var g=c.getContext("2d");
  var bg=g.createLinearGradient(0,0,0,256);
  bg.addColorStop(0,"#ffffff");bg.addColorStop(0.22,"#d8dce2");bg.addColorStop(0.45,"#5a606a");bg.addColorStop(0.55,"#1a1d22");bg.addColorStop(0.82,"#2a2e36");bg.addColorStop(1,"#121418");
  g.fillStyle=bg;g.fillRect(0,0,512,256);
  function softbox(x,y,r,a){
   var rg=g.createRadialGradient(x,y,r*0.05,x,y,r);
   rg.addColorStop(0,"rgba(255,255,255,"+a+")");
   rg.addColorStop(0.55,"rgba(240,244,248,"+(a*0.45)+")");
   rg.addColorStop(1,"rgba(255,255,255,0)");
   g.fillStyle=rg;g.fillRect(0,0,512,256);
  }
  softbox(120,60,120,0.95);
  softbox(390,75,105,0.72);
  var tex=new THREE.CanvasTexture(c);
  tex.mapping=THREE.EquirectangularReflectionMapping;
  tex.colorSpace=THREE.SRGBColorSpace;
  var pmrem=new THREE.PMREMGenerator(renderer);
  var env=pmrem.fromEquirectangular(tex).texture;
  tex.dispose();pmrem.dispose();
  return env;
 }
 scene.environment=makeEnvMap();

 scene.add(new THREE.AmbientLight(0xf2f4f7,0.28));
 var keyL=new THREE.DirectionalLight(0xfffdf8,1.95);keyL.position.set(5,8,7);scene.add(keyL);
 var fillL=new THREE.DirectionalLight(0xdce2ea,0.75);fillL.position.set(-6,2,5);scene.add(fillL);
 var rimL=new THREE.DirectionalLight(0xffffff,1.1);rimL.position.set(-3,-6,-6);scene.add(rimL);

 function makeBrushedMaps(){
  var w=512,h=512;
  var col=document.createElement("canvas");col.width=w;col.height=h;
  var cg=col.getContext("2d");
  cg.fillStyle="#c2c5ca";cg.fillRect(0,0,w,h);

  var rough=document.createElement("canvas");rough.width=w;rough.height=h;
  var rg=rough.getContext("2d");
  rg.fillStyle="#5e5e5e";rg.fillRect(0,0,w,h);

  var bump=document.createElement("canvas");bump.width=w;bump.height=h;
  var bg=bump.getContext("2d");
  bg.fillStyle="#808080";bg.fillRect(0,0,w,h);

  for(var i=0;i<180;i++){
   var x=Math.random()*w,y=Math.random()*h,rad=10+Math.random()*36;
   var dark=Math.random()>0.45;
   var a=0.04+Math.random()*0.09;
   var grad=cg.createRadialGradient(x,y,0,x,y,rad);
   grad.addColorStop(0,dark?"rgba(72,76,82,"+a+")":"rgba(240,242,245,"+a+")");
   grad.addColorStop(1,"rgba(180,184,190,0)");
   cg.fillStyle=grad;cg.fillRect(x-rad,y-rad,rad*2,rad*2);

   var rGrad=rg.createRadialGradient(x,y,0,x,y,rad);
   rGrad.addColorStop(0,dark?"rgba(155,155,155,"+(a*1.4)+")":"rgba(45,45,45,"+(a*1.4)+")");
   rGrad.addColorStop(1,"rgba(94,94,94,0)");
   rg.fillStyle=rGrad;rg.fillRect(x-rad,y-rad,rad*2,rad*2);

   var bGrad=bg.createRadialGradient(x,y,0,x,y,rad);
   bGrad.addColorStop(0,dark?"rgba(95,95,95,"+(a*1.2)+")":"rgba(160,160,160,"+(a*1.2)+")");
   bGrad.addColorStop(1,"rgba(128,128,128,0)");
   bg.fillStyle=bGrad;bg.fillRect(x-rad,y-rad,rad*2,rad*2);
  }

  for(var s=0;s<1200;s++){
   var sx=Math.random()*w,sy2=Math.random()*h,sz=0.8+Math.random()*1.4;
   var sa=0.06+Math.random()*0.14;
   var isDark=Math.random()>0.35;
   cg.fillStyle=isDark?"rgba(60,64,70,"+sa+")":"rgba(245,247,250,"+(sa*0.7)+")";
   cg.fillRect(sx,sy2,sz,sz);
   bg.fillStyle=isDark?"rgba(70,70,70,"+sa+")":"rgba(175,175,175,"+(sa*0.7)+")";
   bg.fillRect(sx,sy2,sz,sz);
  }

  cg.fillStyle="rgba(85,88,94,0.14)";cg.fillRect(w*0.5,0,2,h);
  bg.fillStyle="rgba(165,165,165,0.22)";bg.fillRect(w*0.5,0,2,h);
  for(var k=0;k<20;k++){
   var kx=Math.random()*w,ky=Math.random()*h,kl=14+Math.random()*50,ka=(Math.random()-0.5)*0.5;
   cg.save();cg.translate(kx,ky);cg.rotate(ka);
   cg.fillStyle="rgba(80,84,90,0.08)";cg.fillRect(-kl/2,0,kl,1);
   bg.save();bg.translate(kx,ky);bg.rotate(ka);
   bg.fillStyle="rgba(90,90,90,0.14)";bg.fillRect(-kl/2,0,kl,1);
   bg.restore();cg.restore();
  }

  var cTex=new THREE.CanvasTexture(col);cTex.colorSpace=THREE.SRGBColorSpace;cTex.anisotropy=4;cTex.wrapS=THREE.RepeatWrapping;
  var rTex=new THREE.CanvasTexture(rough);rTex.anisotropy=4;rTex.wrapS=THREE.RepeatWrapping;
  var bTex=new THREE.CanvasTexture(bump);bTex.anisotropy=4;bTex.wrapS=THREE.RepeatWrapping;
  return{map:cTex,roughnessMap:rTex,bumpMap:bTex};
 }

 var cMaps=makeBrushedMaps();
 var couplerMat=new THREE.MeshStandardMaterial({
  map:cMaps.map,roughnessMap:cMaps.roughnessMap,bumpMap:cMaps.bumpMap,bumpScale:0.008,
  metalness:0.90,roughness:0.36,envMapIntensity:1.45
 });
 var innerThreadMat=new THREE.MeshStandardMaterial({
  color:0x62666e,metalness:0.90,roughness:0.34,envMapIntensity:1.25
 });
 var boreShadowMat=new THREE.MeshStandardMaterial({
  color:0x1b1d22,metalness:0.7,roughness:0.75
 });
 var rebarMat=new THREE.MeshStandardMaterial({
  color:0x4a4f57,metalness:0.74,roughness:0.46,envMapIntensity:0.95
 });
 var extThreadMat=new THREE.MeshStandardMaterial({
  color:0xdce0e6,metalness:0.92,roughness:0.22,envMapIntensity:1.25
 });

 var coupler=new THREE.Group();
 var couplerSpin=new THREE.Group();
 coupler.add(couplerSpin);

 var pts=[
  new THREE.Vector2(0.47,-0.92),
  new THREE.Vector2(0.47,-0.92),
  new THREE.Vector2(0.535,-1.02),
  new THREE.Vector2(0.535,-1.02),
  new THREE.Vector2(0.608,-1.02),
  new THREE.Vector2(0.608,-1.02),
  new THREE.Vector2(0.62,-1.008),
  new THREE.Vector2(0.62,-1.008),
  new THREE.Vector2(0.62,1.008),
  new THREE.Vector2(0.62,1.008),
  new THREE.Vector2(0.608,1.02),
  new THREE.Vector2(0.608,1.02),
  new THREE.Vector2(0.535,1.02),
  new THREE.Vector2(0.535,1.02),
  new THREE.Vector2(0.47,0.92),
  new THREE.Vector2(0.47,0.92),
  new THREE.Vector2(0.47,-0.92)
 ];
 var couplerGeo=new THREE.LatheGeometry(pts,72);
 couplerSpin.add(new THREE.Mesh(couplerGeo,couplerMat));
 couplerSpin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.468,0.468,1.84,40,1,true),boreShadowMat));

 var inThreadGeo=new THREE.TorusGeometry(0.472,0.022,8,36);
 var inThreads=new THREE.InstancedMesh(inThreadGeo,innerThreadMat,18);
 var dummy=new THREE.Object3D(),idx=0;
 for(var ti=-9;ti<=9;ti++){
  if(Math.abs(ti)<1)continue;
  dummy.position.set(0,ti*0.094,0);
  dummy.rotation.set(Math.PI/2,0,0);
  dummy.updateMatrix();
  inThreads.setMatrixAt(idx++,dummy.matrix);
 }
 inThreads.instanceMatrix.needsUpdate=true;
 couplerSpin.add(inThreads);

 scene.add(coupler);

 function buildRod(isRight){
  var g=new THREE.Group();
  var dir=isRight?1:-1;
  var shaftLen=6.5;
  var shaft=new THREE.Mesh(new THREE.CylinderGeometry(0.43,0.43,shaftLen,28),rebarMat);
  shaft.position.y=dir*(0.96+shaftLen/2);
  g.add(shaft);

  var spine=new THREE.Mesh(new THREE.BoxGeometry(0.065,shaftLen,0.90),rebarMat);
  spine.position.y=dir*(0.96+shaftLen/2);
  g.add(spine);

  var ribGeo=new THREE.TorusGeometry(0.435,0.036,8,28);
  var ribs=new THREE.InstancedMesh(ribGeo,rebarMat,29);
  for(var ri=0;ri<29;ri++){
   dummy.position.set(0,dir*(1.12+ri*0.21),0);
   dummy.rotation.set(Math.PI/2+0.25,0,(ri%2===0?0.14:-0.14));
   dummy.updateMatrix();
   ribs.setMatrixAt(ri,dummy.matrix);
  }
  ribs.instanceMatrix.needsUpdate=true;
  g.add(ribs);

  var thrGroup=new THREE.Group();
  var thrCore=new THREE.Mesh(new THREE.CylinderGeometry(0.452,0.452,0.96,28),extThreadMat);
  thrCore.position.y=dir*0.48;
  thrGroup.add(thrCore);
  var tipCone=new THREE.Mesh(new THREE.CylinderGeometry(isRight?0.452:0.38,isRight?0.38:0.452,0.08,28),extThreadMat);
  tipCone.position.y=dir*0.04;
  thrGroup.add(tipCone);
  var extThreadGeo=new THREE.TorusGeometry(0.464,0.024,8,28);
  var extThreads=new THREE.InstancedMesh(extThreadGeo,extThreadMat,10);
  for(var ei=1;ei<=10;ei++){
   dummy.position.set(0,dir*(ei*0.092),0);
   dummy.rotation.set(Math.PI/2,0,0);
   dummy.updateMatrix();
   extThreads.setMatrixAt(ei-1,dummy.matrix);
  }
  extThreads.instanceMatrix.needsUpdate=true;
  thrGroup.add(extThreads);

  var stub=new THREE.Mesh(new THREE.CylinderGeometry(0.425,0.425,0.94,28),rebarMat);
  stub.position.y=dir*0.47;
  g.add(stub);
  g.add(thrGroup);

  return{group:g,threads:thrGroup};
 }

 var rightRod=buildRod(true);
 var leftRod=buildRod(false);
 var assemblyGroup=new THREE.Group();
 assemblyGroup.add(rightRod.group);
 assemblyGroup.add(leftRod.group);
 scene.add(assemblyGroup);

 function screenToWorld(px,py){
  var vFov=THREE.MathUtils.degToRad(camera.fov);
  var h=2*Math.tan(vFov/2)*camera.position.z;
  var w=h*camera.aspect;
  return{x:(px/innerWidth-0.5)*w,y:-(py/innerHeight-0.5)*h};
 }

 var mx=0,my=0,tmx=0,tmy=0,sy=scrollY,dirty=true;
 if(!rm&&matchMedia("(hover:hover)").matches&&art){
  art.addEventListener("mousemove",function(e){
   var r=art.getBoundingClientRect();
   tmx=((e.clientX-r.left)/r.width-.5)*2;
   tmy=((e.clientY-r.top)/r.height-.5)*2;
   dirty=true;
  },{passive:true});
  art.addEventListener("mouseleave",function(){tmx=0;tmy=0;dirty=true;});
 }
 addEventListener("scroll",function(){dirty=true},{passive:true});

 return{
  resize:function(){
   var portraitDesk=innerWidth>=940&&innerHeight>innerWidth*1.15;
   camera.fov=portraitDesk?44:32;
   camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
   renderer.setSize(innerWidth,innerHeight);
   dirty=true;
  },
  render:function(){
   if(sceneHidden)return;
   var ds=scrollY-sy,dx=tmx-mx,dy=tmy-my;
   sy+=ds*(rm?1:0.14);
   mx+=dx*0.09;my+=dy*0.09;
   if(Math.abs(ds)<0.2&&Math.abs(dx)<0.002&&Math.abs(dy)<0.002){
    sy=scrollY;mx=tmx;my=tmy;dirty=false;
   }

   var y=sy,H=innerHeight,W=innerWidth,m=W<940,xs=W<560;
   var tallDesk=!m && H > W * 1.15;
   var targetFov=tallDesk?44:32;
   if(camera.fov!==targetFov){
    camera.fov=targetFov;
    camera.updateProjectionMatrix();
   }

   var ar=art.getBoundingClientRect();
   var asmTopDoc=asm.offsetTop,asmH=asm.offsetHeight,pinH=H-72;
   var apTop=asmTopDoc-y;
   var apBottom=asmTopDoc+asmH-y;
   var pinned=apTop<=72;
   var pastAsm=apBottom<H;
   var asmScale=xs?0.88:(m?0.96:(tallDesk?0.48:1.22));
var heroSc=xs?0.92:(m?0.96:(tallDesk?0.45:1.18));
var midSc1=xs?0.84:(m?0.88:(tallDesk?0.42:1.06));
var midSc2=xs?0.88:(m?0.94:(tallDesk?0.45:1.14));
   var asmCenterPy=72+pinH*0.5;

   if(!pinned){
    assemblyGroup.visible=false;
    coupler.visible=true;
    var A=Math.max(120,asmTopDoc-72);
    var rawHeroY=ar.top+ar.height/2+(scrollY-y);
    var heroX=xs?W*0.5:(ar.left+ar.width/2);
    var heroY=xs?Math.min(H*0.76,Math.max(H*0.62,rawHeroY)):rawHeroY;
    var k=[
     {s:0,px:heroX,py:heroY,sc:heroSc,rx:0.28,ry:0,rz:0},
     {s:Math.max(40,about.offsetTop-H*0.55),px:W*0.5,py:H*0.5,sc:midSc1,rx:Math.PI*0.65,ry:2.2,rz:0.55},
     {s:Math.max(80,prods.offsetTop-H*0.45),px:W*0.5,py:H*0.5,sc:midSc2,rx:Math.PI*1.55,ry:4.6,rz:-0.65},
     {s:A,px:W*0.5,py:asmCenterPy,sc:asmScale,rx:0.20+Math.PI*2,ry:Math.PI*2-0.32,rz:-Math.PI/2}
    ],i=0;
    while(i<2&&y>k[i+1].s)i++;
    var a=k[i],b=k[i+1],t=ease(seg(y,a.s,b.s));
    var wpos=screenToWorld(lerp(a.px,b.px,t),lerp(a.py,b.py,t));
    var hoverFade=1-seg(y,0,220);
    coupler.position.set(wpos.x,wpos.y,0);
    coupler.scale.setScalar(lerp(a.sc,b.sc,t));
    coupler.rotation.set(
     lerp(a.rx,b.rx,t)+my*0.22*hoverFade,
     lerp(a.ry,b.ry,t)+mx*0.28*hoverFade,
     lerp(a.rz,b.rz,t)
    );
    couplerSpin.rotation.y=0;
    var textFade=xs?0:seg(y,80,about.offsetTop-H*0.5)*(1-seg(y,A-H*0.45,A));
    canvas.style.opacity=lerp(1,0.38,textFade).toFixed(3);
   }else if(!pastAsm){
    canvas.style.opacity="1";
    assemblyGroup.visible=true;
    coupler.visible=true;
    var p=c01((72-apTop)/(asmH-pinH));

    var enter=ease(seg(p,0.00,0.16));
    var thr=ease(seg(p,0.14,0.28));
    var joint=ease(seg(p,0.28,0.54));
    var pan=ease(seg(p,0.54,0.64));

    var dejoint=ease(seg(p,0.66,0.86));
    var exitRods=ease(seg(p,0.84,1.00));

    var centerPos=screenToWorld(W*0.5,asmCenterPy);

    var hRx=0.20+my*0.04;
    var hRy=lerp(-0.32,0.20,pan)*(1-dejoint)+lerp(0,-0.32,dejoint)+mx*0.06;
    var hRz=-Math.PI/2;

    assemblyGroup.position.set(centerPos.x,centerPos.y,0);
    assemblyGroup.scale.setScalar(asmScale);
    assemblyGroup.rotation.set(hRx,hRy,hRz);

    var rodGap=lerp(9.5,1.55,enter);
    rodGap=lerp(rodGap,0.005,joint);
    rodGap=lerp(rodGap,1.55,dejoint);
    rodGap=lerp(rodGap,9.5,exitRods);
    leftRod.group.position.y=-rodGap;
    rightRod.group.position.y=rodGap;

    var thrVis=thr*(1-exitRods);
    leftRod.threads.visible=thrVis>0.01;
    rightRod.threads.visible=thrVis>0.01;
    leftRod.threads.scale.set(1,Math.max(0.001,thrVis),1);
    rightRod.threads.scale.set(1,Math.max(0.001,thrVis),1);

    coupler.position.set(centerPos.x,centerPos.y,0);
    coupler.scale.setScalar(asmScale);
    coupler.rotation.set(hRx,hRy,hRz);
    couplerSpin.rotation.y=(joint-dejoint)*Math.PI*3;
   }else{
    assemblyGroup.visible=false;
    var asmEnd=asmTopDoc+asmH-H;
    var bandStop=Math.max(asmEnd+140,band.offsetTop-H*0.35);
    var k2=[
     {s:asmEnd,px:W*0.5,py:asmCenterPy,sc:asmScale,rx:0.20,ry:-0.32,rz:-Math.PI/2},
     {s:Math.max(asmEnd+40,qual.offsetTop-H*0.25),px:W*0.5,py:H*0.5,sc:xs?0.82:(m?0.86:(tallDesk?0.68:1.02)),rx:Math.PI*1.15,ry:2.4,rz:-0.55},
     {s:Math.max(asmEnd+80,certs.offsetTop-H*0.25),px:W*0.5,py:H*0.5,sc:xs?0.86:(m?0.88:(tallDesk?0.72:1.10)),rx:Math.PI*2.25,ry:4.2,rz:0.55},
     {s:Math.max(asmEnd+120,apps.offsetTop-H*0.25),px:W*0.5,py:H*0.5,sc:xs?0.82:(m?0.86:(tallDesk?0.68:1.02)),rx:Math.PI*3.15,ry:5.6,rz:-0.35},
     {s:bandStop,px:W*0.5,py:H*0.5,sc:xs?0.86:(m?0.88:(tallDesk?0.74:1.14)),rx:0.22+Math.PI*4,ry:Math.PI*2,rz:0}
    ],j=0;
    while(j<3&&y>k2[j+1].s)j++;
    var a2=k2[j],b2=k2[j+1],t2=ease(seg(y,a2.s,b2.s));
    var wp2=screenToWorld(lerp(a2.px,b2.px,t2),lerp(a2.py,b2.py,t2));
    coupler.visible=y<bandStop+H*0.6;
    coupler.position.set(wp2.x,wp2.y,0);
    coupler.scale.setScalar(lerp(a2.sc,b2.sc,t2));
    coupler.rotation.set(lerp(a2.rx,b2.rx,t2),lerp(a2.ry,b2.ry,t2),lerp(a2.rz,b2.rz,t2));
    couplerSpin.rotation.y=0;
    var op=lerp(1,0.34,seg(y,asmEnd,asmEnd+H*0.4))*(1-seg(y,bandStop-H*0.2,bandStop+H*0.25));
    canvas.style.opacity=c01(op).toFixed(3);
   }
   if(coupler.visible||assemblyGroup.visible)renderer.render(scene,camera);
  }
 };
}

engine=init3D();
if(engine){
 engine.resize();
 addEventListener("resize",engine.resize);
 (function loop(){
  engine.render();
  requestAnimationFrame(loop);
 })();
}

/* ---------- EXISTING PAGE INTERACTIONS ---------- */
function frame(){
 updateSceneHideState();
 var y=scrollY,H=innerHeight,h=document.documentElement.scrollHeight-H;
 bar.style.width=(h>0?y/h*100:0)+"%";hd.classList.toggle("s",y>8);
 if(st&&fill){
  var s2=st.getBoundingClientRect(),q=c01((H*.65-s2.top)/s2.height);
  fill.style.height=q*(s2.height-12)+"px";
  $$(".stp").forEach(function(x){x.classList.toggle("on",x.getBoundingClientRect().top<H*.65)});
 }
}
addEventListener("scroll",frame,{passive:true});addEventListener("resize",frame);frame();

var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}})},{threshold:.02});
$$(".rv,footer").forEach(function(el,i){el.style.transitionDelay=(i%3)*90+"ms";io.observe(el)});

function count(el){var n=+el.dataset.n,s=el.dataset.s,c=el.dataset.c,t0=null;
 function fmt(v){return(c?v.toLocaleString("en-IN"):v)+s}
 if(rm){el.textContent=fmt(n);return}
 requestAnimationFrame(function f(t){t0=t0||t;var k=Math.min(1,(t-t0)/1600),e=1-Math.pow(1-k,3);el.textContent=fmt(Math.round(n*e));if(k<1)requestAnimationFrame(f)})}
var co=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){count(e.target);co.unobserve(e.target)}})},{threshold:.6});
$$("[data-n]").forEach(function(b){co.observe(b)});

$$("#tabs button").forEach(function(b){b.addEventListener("click",function(){
 $$("#tabs button").forEach(function(x){x.setAttribute("aria-selected",x===b)});
 moveTabPill(b);
 $$("#prods .pc").forEach(function(c,i){var show=b.dataset.f==="all"||c.dataset.c===b.dataset.f;
  c.classList.toggle("hide",!show);c.classList.remove("in");
  if(show){c.classList.add("rv");c.style.transitionDelay="0ms";void c.offsetWidth;c.style.animationDelay=i*70+"ms";c.classList.add("in")}})})});

function initPill(containerSel,itemSel,activeSel,pillClass){
 var wrap=$(containerSel);if(!wrap)return function(){};
 var pill=document.createElement("span");pill.className=pillClass;wrap.appendChild(pill);
 var pad=containerSel==="#tabs"?4:0;
 function move(el){
  if(!el||(innerWidth<940&&containerSel==="#nav ul")){pill.style.opacity="0";return}
  var wr=wrap.getBoundingClientRect(),er=el.getBoundingClientRect();
  var x=er.left-wr.left-wrap.clientLeft-pad;
  pill.style.opacity="1";
  pill.style.width=er.width+"px";
  pill.style.transform="translateX("+x+"px)";
 }
 var active=$(containerSel+" "+activeSel)||$(containerSel+" "+itemSel);
 setTimeout(function(){move(active)},30);
 if(document.fonts&&document.fonts.ready){document.fonts.ready.then(function(){move($(containerSel+" "+activeSel)||active)})}
 addEventListener("load",function(){move($(containerSel+" "+activeSel)||active)});
 $$(containerSel+" "+itemSel).forEach(function(el){
  el.addEventListener("mouseenter",function(){move(el)});
 });
 wrap.addEventListener("mouseleave",function(){
  move($(containerSel+" "+activeSel)||active);
 });
 addEventListener("resize",function(){move($(containerSel+" "+activeSel)||active)});
 return move;
}
initPill("#nav ul","> li > a","> li > a.on","nav-pill");
var moveTabPill=initPill("#tabs","button","button[aria-selected=true]","tab-pill");

var rolls=$$(".roll-slot div");
if(rolls.length&&!rm){
 var rStep=0;
 setInterval(function(){
  rStep=(rStep+1)%2;
  rolls.forEach(function(el,idx){
   setTimeout(function(){el.style.transform="translateY(-"+(rStep*28)+"px)"},idx*90);
  });
 },2600);
}

var lits=$$(".lit-copy");
if(lits.length){
 var lo=new IntersectionObserver(function(es){es.forEach(function(e){e.target.classList.toggle("lit",e.isIntersecting)})},{rootMargin:"-25% 0px -25% 0px",threshold:.2});
 lits.forEach(function(el){lo.observe(el)});
}

if(!rm&&matchMedia("(hover:hover)").matches){$$(".card:not(.pc),.ind").forEach(function(c){c.addEventListener("mousemove",function(e){var r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;c.style.transform="perspective(700px) rotateY("+x*5+"deg) rotateX("+(-y*5)+"deg) translateY(-5px)"});c.addEventListener("mouseleave",function(){c.style.transform=""})})}

var mb=$("#mb"),nav=$("#nav");
if(mb&&nav){
 mb.addEventListener("click",function(){
  var o=nav.classList.toggle("open");
  mb.setAttribute("aria-expanded",o);
  if(!o)$$("#nav li.has-drop").forEach(function(li){li.classList.remove("open")});
 });
}

/* Mobile tap toggle for Products & Certifications dropdowns */
$$("#nav li.has-drop").forEach(function(li){
 var trigger=li.querySelector(":scope > a");
 if(!trigger)return;
 trigger.addEventListener("click",function(e){
  if(innerWidth<=940){
   var href=trigger.getAttribute("href");
   var isOpen=li.classList.contains("open");
   $$("#nav li.has-drop").forEach(function(other){if(other!==li)other.classList.remove("open")});
   if(!isOpen||!href||href==="#"||href.endsWith("products.html")){
    e.preventDefault();
    li.classList.toggle("open");
   }
  }
 });
});

$$("#nav a").forEach(function(a){
 if(a.parentElement&&a.parentElement.matches("li.has-drop")&&a===a.parentElement.querySelector(":scope > a"))return;
 a.addEventListener("click",function(){
  if(nav)nav.classList.remove("open");
  $$("#nav li.has-drop").forEach(function(li){li.classList.remove("open")});
  if(mb)mb.setAttribute("aria-expanded","false");
 });
});

var links=$$("#nav ul a"),so=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){links.forEach(function(l){l.classList.toggle("on",l.getAttribute("href")==="#"+e.target.id)})}})},{rootMargin:"-40% 0px -55% 0px"});
$$("main section[id]").forEach(function(s){so.observe(s)});

/* Helper to submit any inquiry form to /api/inquiry */
async function submitInquiryForm(form,statusEl,onSuccess){
 var formData=new FormData(form);
 var product=(formData.get("t")||"").toString().trim();
 var reqText=(formData.get("message")||formData.get("r")||"").toString().trim();
 var payload={
  name:(formData.get("name")||formData.get("n")||"").toString().trim(),
  company:(formData.get("company")||formData.get("c")||"").toString().trim(),
  phone:(formData.get("phone")||formData.get("p")||"").toString().trim(),
  email:(formData.get("email")||formData.get("e")||"").toString().trim(),
  message:product?(reqText?"["+product+"] "+reqText:product):reqText
 };
 if(!payload.name||!/\S+@\S+\.\S+/.test(payload.email)||!payload.message){
  if(statusEl){
   statusEl.style.color="#B91C1C";
   statusEl.textContent="Please enter name, valid email and requirement.";
  }
  return;
 }
 if(statusEl){
  statusEl.style.color="#52525B";
  statusEl.textContent="Submitting...";
 }
 try{
  var res=await fetch("/api/inquiry",{
   method:"POST",
   headers:{"Content-Type":"application/json"},
   body:JSON.stringify(payload)
  });
  var data=await res.json();
  if(res.ok&&data.ok){
   if(statusEl){
    statusEl.style.color="#1a8a4a";
    statusEl.textContent="Thank you! Your inquiry has been received.";
   }
   form.reset();
   if(onSuccess)onSuccess();
  }else{
   if(statusEl){
    statusEl.style.color="#B91C1C";
    statusEl.textContent=(data.errors&&data.errors[0]&&data.errors[0].msg)||data.error||"Please fill required fields properly.";
   }
  }
 }catch(_err){
  if(statusEl){
   statusEl.style.color="#B91C1C";
   statusEl.textContent="Network error. Please try again.";
  }
 }
}

var form=$("#f");
if(form){
 function focusForm(){
  var inp=form.querySelector('input[name="n"]');
  if(inp)setTimeout(function(){inp.focus({preventScroll:true})},250);
 }
 if(location.hash==="#f")focusForm();
 $$('a[href$="#f"]').forEach(function(a){
  a.addEventListener("click",function(){
   if(location.pathname.indexOf("contact")!==-1||a.getAttribute("href")==="#f")focusForm();
  });
 });
 form.addEventListener("submit",function(e){
  e.preventDefault();
  submitInquiryForm(e.target,$("#ok"));
 });
}

/* Project Inquiry & Quotation Modal */
(function(){
 var onContact=location.pathname.indexOf("contact")!==-1;
 var bg=document.createElement("div");bg.className="qmodal-bg";bg.setAttribute("role","dialog");bg.setAttribute("aria-modal","true");
 bg.innerHTML='<div class="qmodal"><button class="qmodal-x" type="button" aria-label="Close">\u2715</button><form id="qf" novalidate><h3 class="full" style="font-size:18px;margin-bottom:2px">Project Inquiry &amp; Quotation Form</h3><label>Name *<input name="n" required autocomplete="name" placeholder="Enter your full name"></label><label>Company Name *<input name="c" autocomplete="organization" placeholder="Contractor or engineering firm"></label><label>Email Address *<input type="email" name="e" required autocomplete="email" placeholder="name@company.com"></label><label>Phone Number *<input type="tel" name="p" autocomplete="tel" placeholder="+91 phone number"></label><label class="full">Product Interest *<select name="t"><option>P-Bar Coupler \u2014 Parallel Thread (16-40 mm)</option><option>T-Bar Coupler \u2014 Taper Thread (16-40 mm)</option><option>R-B Coupler \u2014 Parallel Thread (16-40 mm)</option></select></label><label class="full">Project Requirements *<textarea name="r" rows="2" placeholder="Share bar diameters, estimated splice quantities and project location."></textarea></label><div class="full"><button class="btn p" type="submit">Submit Inquiry</button> <span id="qok" role="status" style="margin-left:8px;font-weight:700;font-size:13px"></span></div></form></div>';
 document.body.appendChild(bg);
 populateProductSelects();

 function openModal(){
  populateProductSelects();
  bg.classList.add("open");
  var inp=bg.querySelector('input[name="n"]');
  if(inp)setTimeout(function(){inp.focus({preventScroll:true})},250);
 }
 function closeModal(){
  bg.classList.remove("open");
 }

 var quoteShown=false;
 try{quoteShown=!!sessionStorage.getItem("ce_quote_shown");}catch(e){}
 if(!onContact&&!quoteShown){
  setTimeout(function(){
   try{
    if(sessionStorage.getItem("ce_quote_shown"))return;
    sessionStorage.setItem("ce_quote_shown","1");
   }catch(e){}
   openModal();
  },5000);
 }

 $$('a[href$="#f"]').forEach(function(a){
  a.addEventListener("click",function(e){
   e.preventDefault();
   try{sessionStorage.setItem("ce_quote_shown","1");}catch(e){}
   openModal();
  });
 });

 bg.querySelector(".qmodal-x").addEventListener("click",closeModal);
 bg.addEventListener("click",function(e){if(e.target===bg)closeModal()});
 addEventListener("keydown",function(e){if(e.key==="Escape")closeModal()});

 bg.querySelector("#qf").addEventListener("submit",function(e){
  e.preventDefault();
  submitInquiryForm(e.target,$("#qok"),function(){
   try{sessionStorage.setItem("ce_quote_shown","1");}catch(err){}
   setTimeout(closeModal,1400);
  });
 });
})();

/* Context-aware WhatsApp pre-filled messages */
(function(){
 function getWaMsg(a){
  var page=document.title.split("|")[0].trim()||"Chirag Enterprises";
  var h1=$("h1"),title=h1?h1.textContent.trim():page;
  var path=location.pathname.toLowerCase();
  if(path.indexOf("coupler-detail")!==-1){
   return "Hello Chirag Enterprises, I am interested in "+title+" and would like to request details and a quotation.";
  }
  if(a.closest("#contact")||path.indexOf("contact")!==-1){
   return "Hello Chirag Enterprises, I would like to inquire about rebar couplers and request a project quote.";
  }
  if(a.closest("footer")){
   return "Hello Chirag Enterprises, I visited your "+page+" page and would like to connect with your sales team.";
  }
  if(a.classList.contains("mob-wa")){
   return "Hello Chirag Enterprises, I am browsing "+page+" and would like information on your rebar couplers.";
  }
  return "Hello Chirag Enterprises, I would like to know more about your rebar couplers ("+page+").";
 }
 $$('a[href*="wa.me/919971888588"]').forEach(function(a){
  var update=function(){a.href="https://wa.me/919971888588?text="+encodeURIComponent(getWaMsg(a));};
  a.addEventListener("click",update);
  update();
 });
})();

/* Lightbox / Document Viewer Modal with Back button */
(function(){
 var links=$$('a[href*="files/"]').filter(function(a){
  return !a.hasAttribute("download")&&/\.(jpg|jpeg|png|webp|pdf)(\?.*)?$/i.test(a.getAttribute("href")||"");
 });
 if(!links.length)return;

 var bg=document.createElement("div");bg.className="docv-bg";bg.setAttribute("role","dialog");bg.setAttribute("aria-modal","true");
 bg.innerHTML='<div class="docv-bar"><button class="docv-back" type="button">\u2190 Back</button><span class="docv-title">Document Preview</span><a class="docv-dl" href="#" download>Download</a><button class="docv-x" type="button" aria-label="Close">\u2715</button></div><div class="docv-body"></div>';
 document.body.appendChild(bg);

 var body=bg.querySelector(".docv-body"),titleEl=bg.querySelector(".docv-title"),dlEl=bg.querySelector(".docv-dl");
 function closeDoc(){bg.classList.remove("open");body.innerHTML="";}

 links.forEach(function(a){
  a.addEventListener("click",function(e){
   e.preventDefault();
   var href=a.href,isPdf=/\.pdf(\?.*)?$/i.test(href);
   var card=a.closest(".card"),h=card&&card.querySelector("h3"),img=a.querySelector("img");
   var title=(h&&h.textContent.trim())||(img&&img.alt)||a.textContent.replace(/[\u2192\u2190]/g,"").trim()||"Document Preview";
   titleEl.textContent=title;
   dlEl.href=href;
   body.innerHTML=isPdf?'<iframe src="'+href+'" title="'+title+'"></iframe>':'<img src="'+href+'" alt="'+title+'">';
   bg.classList.add("open");
  });
 });

 bg.querySelector(".docv-back").addEventListener("click",closeDoc);
 bg.querySelector(".docv-x").addEventListener("click",closeDoc);
 body.addEventListener("click",function(e){if(e.target===body)closeDoc();});
 addEventListener("keydown",function(e){if(e.key==="Escape"&&bg.classList.contains("open"))closeDoc();});
})();
})();
document.addEventListener('DOMContentLoaded', () => {
  const toggleBtn = document.querySelector(
    '#menu-btn, #mobile-menu-btn, .menu-toggle, .hamburger, .nav-toggle, button[aria-label*="menu" i]'
  );
  const navMenu = document.querySelector(
    '#nav-links, #mobile-menu, .nav-links, .nav-menu, .mobile-menu, header nav ul'
  );

  if (toggleBtn && navMenu) {
    // Purane duplicate listeners hatane ke liye clone replace
    const freshBtn = toggleBtn.cloneNode(true);
    toggleBtn.parentNode.replaceChild(freshBtn, toggleBtn);

    freshBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      navMenu.classList.toggle('active');
      navMenu.classList.toggle('open');
      freshBtn.classList.toggle('active');
    });

    // Kisi link par click karne par menu band ho jaye
    navMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        navMenu.classList.remove('active', 'open');
        freshBtn.classList.remove('active');
      });
    });
  }
});