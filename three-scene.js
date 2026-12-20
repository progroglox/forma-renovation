import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/environments/RoomEnvironment.js';

(() => {
  'use strict';
  const mount=document.getElementById('threeMount'), errorBox=document.getElementById('sceneError');
  if(!mount)return;
  let renderer,scene,camera,controls,raycaster,pointer,apartment,outside,sun,hemi,initialized=false,selectedHelper=null;
  let cameraMode='orbit',fpsYaw=0,fpsPitch=-.04,fpsInitialized=false,fpsDragging=null,rightWall=null,ceilingMesh=null,lookStickX=0,lookStickY=0,roomFill=null;
  const fpsPosition=new THREE.Vector3(1.12,1.62,2.55),heldMoves=new Set();
  let config=window.FORMA_APP?.getSnapshot?.()||{layout:1,repair:1,brightness:75,temperature:3000,hour:18,lightGroups:{living:true,kitchen:true,bath:true},roomTemperatures:{living:3000,kitchen:4000,bath:4000},style:{floorA:'#c7b995',cabinet:'#e8dfcb',sofa:'#9ca69a',rug:'#dcd4c2',tile:'#d8d8cf',accent:'#55d69a'}};
  const selectable=[],roomLights={},roomSwitches={},animatedDoors=new Map(),styledMaterials=[],sceneGroups={};
  let floorMaterial3D=null,tileMaterial3D=null,wallMaterial3D=null,appliedStyleSignature='',appliedWallSignature='';
  const palette={2200:0xffa45f,2700:0xffbd78,3000:0xffcf9a,3500:0xffdfbd,4000:0xffefd9,5000:0xe4f0ff,6500:0xc8ddff};

  function mat(color,roughness=.68,metalness=.02,extra={}){
    const material=new THREE.MeshStandardMaterial({color:new THREE.Color(color),roughness,metalness,...extra});
    const key=Object.keys(config.style||{}).find(k=>['floorA','floorB','cabinet','sofa','rug','tile','metal','accent'].includes(k)&&String(config.style[k]).toLowerCase()===String(color).toLowerCase());
    if(key){material.userData.styleKey=key;styledMaterials.push(material);}
    return material;
  }
  function updateStyleMaterials(){
    for(const material of styledMaterials){
      const key=material.userData.styleKey, value=config.style?.[key];
      if(value)material.color.set(value);
    }
    const signature=[config.style?.floorA,config.style?.tile].join('|');
    if(signature!==appliedStyleSignature){
      if(floorMaterial3D){floorMaterial3D.map?.dispose?.();floorMaterial3D.map=woodTexture(config.style?.floorA||'#c7b995');floorMaterial3D.needsUpdate=true;}
      if(tileMaterial3D){tileMaterial3D.map?.dispose?.();tileMaterial3D.map=tileTexture(config.style?.tile||'#d8d8cf');tileMaterial3D.needsUpdate=true;}
      appliedStyleSignature=signature;
    }
    updateWallFinish();
  }
  function addMesh(parent,geometry,material,position,options={}){const mesh=new THREE.Mesh(geometry,material);mesh.position.set(...position);mesh.castShadow=options.castShadow!==false;mesh.receiveShadow=options.receiveShadow!==false;if(options.rotation)mesh.rotation.set(...options.rotation);parent.add(mesh);return mesh;}
  function box(parent,w,h,d,material,position,options={}){return addMesh(parent,new THREE.BoxGeometry(w,h,d),material,position,options);}
  function cylinder(parent,r,h,material,position,rotation=[0,0,0],segments=32){return addMesh(parent,new THREE.CylinderGeometry(r,r,h,segments),material,position,{rotation});}
  function selectableGroup(parent,id,x=0,z=0){const g=new THREE.Group();g.userData.objectId=id;g.position.set(x,0,z);parent.add(g);selectable.push(g);if(!sceneGroups[id])sceneGroups[id]=[];sceneGroups[id].push(g);return g;}
  function woodTexture(base){const c=document.createElement('canvas');c.width=512;c.height=512;const ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,512,512);for(let i=0;i<42;i++){const y=i*13+Math.random()*5;ctx.strokeStyle=i%3?'rgba(75,53,31,.10)':'rgba(255,255,255,.13)';ctx.lineWidth=i%5===0?2:1;ctx.beginPath();ctx.moveTo(0,y);for(let x=0;x<=512;x+=32)ctx.lineTo(x,y+Math.sin((x+i)*.037)*2.1+Math.random()*1.2);ctx.stroke();}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2.4,3.8);return t;}
  function tileTexture(base){const c=document.createElement('canvas');c.width=512;c.height=512;const ctx=c.getContext('2d');ctx.fillStyle=base;ctx.fillRect(0,0,512,512);ctx.strokeStyle='rgba(70,80,74,.22)';ctx.lineWidth=3;for(let x=0;x<=512;x+=128){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,512);ctx.stroke();}for(let y=0;y<=512;y+=128){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(512,y);ctx.stroke();}ctx.strokeStyle='rgba(255,255,255,.17)';ctx.lineWidth=2;for(let x=4;x<512;x+=128)for(let y=4;y<512;y+=128){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+116,y+116);ctx.stroke();}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1.8,2.5);return t;}
  function wallFinishMaps(base,type){
    const c=document.createElement('canvas');c.width=512;c.height=512;const ctx=c.getContext('2d');
    ctx.fillStyle=base;ctx.fillRect(0,0,512,512);
    if(type==='limewash'||type==='plaster'){
      for(let i=0;i<190;i++){const x=Math.random()*512,y=Math.random()*512,r=8+Math.random()*65;ctx.fillStyle=i%2?'rgba(255,255,255,.035)':'rgba(78,66,51,.028)';ctx.beginPath();ctx.ellipse(x,y,r,r*(.25+Math.random()*.55),Math.random()*Math.PI,0,Math.PI*2);ctx.fill();}
      ctx.lineWidth=2;for(let i=0;i<85;i++){ctx.strokeStyle=i%2?'rgba(255,255,255,.045)':'rgba(92,78,59,.025)';ctx.beginPath();ctx.moveTo(Math.random()*512,Math.random()*512);ctx.bezierCurveTo(Math.random()*512,Math.random()*512,Math.random()*512,Math.random()*512,Math.random()*512,Math.random()*512);ctx.stroke();}
    }else if(type==='venetian'){
      for(let i=0;i<110;i++){ctx.strokeStyle=i%3?'rgba(255,255,255,.045)':'rgba(95,87,76,.035)';ctx.lineWidth=1+Math.random()*5;ctx.beginPath();const y=Math.random()*512;ctx.moveTo(0,y);ctx.bezierCurveTo(150,y-18,320,y+24,512,y-10);ctx.stroke();}
    }else if(type==='clay'){
      for(let i=0;i<230;i++){ctx.strokeStyle=i%2?'rgba(255,255,255,.045)':'rgba(83,48,35,.035)';ctx.lineWidth=3+Math.random()*9;ctx.lineCap='round';ctx.beginPath();const x=Math.random()*512,y=Math.random()*512;ctx.moveTo(x,y);ctx.lineTo(x+18+Math.random()*65,y-4+Math.random()*10);ctx.stroke();}
    }else if(type==='microcement'){
      for(let i=0;i<3600;i++){const v=Math.random();ctx.fillStyle=v>.5?'rgba(255,255,255,.035)':'rgba(50,55,54,.035)';ctx.fillRect(Math.random()*512,Math.random()*512,1+Math.random()*2,1+Math.random()*2);}
      for(let i=0;i<70;i++){ctx.strokeStyle='rgba(80,84,80,.035)';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(Math.random()*512,Math.random()*512);ctx.lineTo(Math.random()*512,Math.random()*512);ctx.stroke();}
    }
    const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(1.8,1.5);
    const b=document.createElement('canvas');b.width=256;b.height=256;const bx=b.getContext('2d');bx.fillStyle='#808080';bx.fillRect(0,0,256,256);
    for(let i=0;i<4000;i++){const v=90+Math.random()*75;bx.fillStyle='rgba('+Math.round(v)+','+Math.round(v)+','+Math.round(v)+',.12)';bx.fillRect(Math.random()*256,Math.random()*256,1+Math.random()*2,1+Math.random()*2);}
    const bump=new THREE.CanvasTexture(b);bump.wrapS=bump.wrapT=THREE.RepeatWrapping;bump.repeat.set(1.8,1.5);
    return {map,bump};
  }
  function updateWallFinish(){
    if(!wallMaterial3D)return;
    const base=config.style?.wallFinish||'#e4e4dc',type=config.style?.wallTexture||'paint',signature=base+'|'+type;
    if(signature===appliedWallSignature)return;
    wallMaterial3D.map?.dispose?.();wallMaterial3D.bumpMap?.dispose?.();wallMaterial3D.color.set(base);
    if(type==='paint'){wallMaterial3D.map=null;wallMaterial3D.bumpMap=null;wallMaterial3D.bumpScale=0;wallMaterial3D.roughness=.88;}
    else{const maps=wallFinishMaps(base,type);wallMaterial3D.map=maps.map;wallMaterial3D.bumpMap=maps.bump;wallMaterial3D.bumpScale=type==='venetian'?.012:.028;wallMaterial3D.roughness=type==='venetian'?.48:.91;}
    wallMaterial3D.needsUpdate=true;appliedWallSignature=signature;
  }
  function makeWardrobe(parent,finish){
    const g=selectableGroup(parent,'wardrobe',-1.68,-2.32),body=mat(finish,.42),inner=mat(0x5b5146,.8),handle=mat(0xb9a57e,.18,.82);
    g.rotation.y=Math.PI/2;
    box(g,1.22,2.32,.59,body,[0,1.16,0]);box(g,1.13,2.20,.025,inner,[0,1.16,.306],{castShadow:false});
    for(let i=0;i<2;i++){
      const hinge=new THREE.Group();hinge.position.set(i===0?-.61:0,1.16,.325);g.add(hinge);
      box(hinge,.605,2.19,.045,body,[.3025,0,0]);
      cylinder(hinge,.012,.06,handle,[i===0?.52:.085,0,.056],[Math.PI/2,0,0],20);
      for(const y of [-.84,.84]){
        cylinder(hinge,.018,.065,handle,[i===0?.055:.55,y,-.015],[Math.PI/2,0,0],18);
        box(hinge,.045,.07,.018,mat(0x7d8981,.26,.68),[i===0?.065:.54,y,.045],{castShadow:false});
      }
      animatedDoors.set(hinge,{open:false,target:0,openAngle:i===0?-1.12:1.12});
    }
    // Hanging rail and a quiet illuminated interior visible when the doors open.
    cylinder(g,.014,1.02,handle,[.13,2.04,-.11],[0,0,Math.PI/2],24);
    for(let i=0;i<4;i++){const hanger=new THREE.Group();g.add(hanger);hanger.position.set(-.34+i*.22,1.91,.05);const metal=mat(0xb8c1bc,.22,.78);cylinder(hanger,.008,.18,metal,[0,-.08,0],[0,0,Math.PI/2],12);box(hanger,.012,.20,.012,mat(0x9a8d7b,.8),[0,-.19,0]);}
    return g;
  }
  function makeKitchen(parent,finish){
    // Worktop is on the inner/right side of the left-hand kitchenette, as drawn.
    const g=selectableGroup(parent,'kitchen',-.493,-.435),base=mat(finish,.4),steel=mat(0x89928d,.24,.82),dark=mat(0x303a36,.22,.38);
    g.rotation.y=Math.PI/2;
    box(g,1.88,.86,.54,base,[0,.43,0]);box(g,1.92,.065,.59,mat(0xddd8cd,.25),[0,.89,0]);
    for(let i=0;i<4;i++){
      const door=new THREE.Group();door.position.set(-.82+i*.545,.44,.315);g.add(door);
      box(door,.53,.78,.035,base,[.265,0,0]);
      box(door,.012,.14,.012,steel,[.47,0,.027],{castShadow:false});
      for(const y of [-.29,.29])cylinder(door,.012,.045,steel,[.045,y,-.025],[0,0,Math.PI/2],12);
      animatedDoors.set(door,{open:false,target:0,openAngle:-.82});
    }
    const upper=new THREE.Group();g.add(upper);upper.position.set(0,1.84,-.10);
    box(upper,1.62,.62,.35,base,[0,0,0]);
    for(let i=0;i<3;i++){
      const door=new THREE.Group();door.position.set(-.81+i*.54,.30,.185);upper.add(door);
      box(door,.525,.59,.028,base,[.2625,0,0]);
      box(door,.014,.12,.012,steel,[.46,0,.025],{castShadow:false});
      animatedDoors.set(door,{open:false,target:0,openAngle:-.76});
    }
    // Sink toward the upper end of the run; four-burner hob toward its lower end.
    const sinkGroup=new THREE.Group();sinkGroup.userData.objectId='kitchenSink';sinkGroup.position.z=.081;g.add(sinkGroup);
    box(sinkGroup,.50,.018,.40,mat(0x8e9995,.2,.72),[.62,.995,.03]);
    box(sinkGroup,.42,.018,.30,mat(0x27332e,.17,.48),[.62,1.005,.03]);
    cylinder(sinkGroup,.014,.16,steel,[.80,1.08,-.07]);
    const faucetCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(.80,1.15,-.07),new THREE.Vector3(.80,1.25,-.04),new THREE.Vector3(.74,1.28,.04),new THREE.Vector3(.66,1.22,.04)]);
    addMesh(sinkGroup,new THREE.TubeGeometry(faucetCurve,24,.014,10,false),steel,[0,0,0]);
    const hobGroup=new THREE.Group();hobGroup.userData.objectId='cooktop';hobGroup.position.z=.06;g.add(hobGroup);
    box(hobGroup,.60,.035,.52,mat(0x202522,.12,.48),[-.32,.968,0]);
    for(const x of [-.45,-.19])for(const z of [-.13,.12])cylinder(hobGroup,.09,.007,mat(0x454a48,.16,.38),[x,.99,z],[0,0,0],40);
    // Hood sits immediately above the hob, following the same vertical line.
    const hood=selectableGroup(parent,'rangeHood',-.412,-.10);hood.rotation.y=Math.PI/2;
    const hoodMetal=mat(0xaeb8b3,.25,.72),hoodDark=mat(0x3b4540,.24,.42);
    box(hood,.58,.105,.34,hoodMetal,[0,1.48,.12]);
    box(hood,.52,.014,.28,hoodDark,[0,1.421,.12],{castShadow:false});
    for(let i=0;i<9;i++)box(hood,.012,.008,.20,mat(0x707b75,.32,.45),[-.23+i*.058,1.413,.12],{castShadow:false});
    box(hood,.18,.12,.12,hoodMetal,[0,1.60,-.04]);
    // Fridge/tall cold-storage column stands at the lower end of the kitchenette.
    const fridge=selectableGroup(parent,'fridge',.05,-.15),white=mat(0xe4e7e4,.31,.12),inner=mat(0xf7f7f1,.48),glass=mat(0xc9d8d3,.14,.22,{transparent:true,opacity:.58}),bin=mat(0xdce5df,.28,.12,{transparent:true,opacity:.88});
    fridge.rotation.y=Math.PI/2;
    box(fridge,.56,1.82,.045,white,[0,.94,-.305]);
    box(fridge,.045,1.82,.42,white,[-.28,.94,0]);box(fridge,.045,1.82,.42,white,[.28,.94,0]);
    box(fridge,.60,.055,.42,white,[0,.035,0]);box(fridge,.60,.055,.42,white,[0,1.845,0]);
    box(fridge,.56,1.70,.012,inner,[0,.94,-.185],{castShadow:false});
    for(const y of [.48,.91,1.31]){
      box(fridge,.55,.025,.38,glass,[0,y,0],{castShadow:false});
      box(fridge,.54,.014,.035,mat(0x9ca9a2,.18,.5),[0,y+.018,.17],{castShadow:false});
    }
    for(const y of [.16,.34]){
      box(fridge,.53,.13,.38,bin,[0,y,.045]);
      box(fridge,.53,.018,.025,mat(0x9daea7,.22,.24),[0,y+.065,.21],{castShadow:false});
    }
    const bottle=mat(0x8cb5a2,.2,.08),juice=mat(0xd6a15f,.24,.03),jar=mat(0xdce3dc,.22,.06),food=mat(0x9cae78,.8);
    for(const [x,z] of [[-.16,.08],[.05,.08],[.18,.08]]){
      cylinder(fridge,.045,.20,bottle,[x,.61,z],[0,0,0],20);
      cylinder(fridge,.018,.035,mat(0xe9eee9,.25),[x,.727,z],[0,0,0],16);
    }
    cylinder(fridge,.05,.22,juice,[-.15,1.02,.08],[0,0,0],24);
    cylinder(fridge,.05,.22,jar,[.02,1.02,.08],[0,0,0],24);
    for(const x of [-.15,0,.15])addMesh(fridge,new THREE.SphereGeometry(.055,16,12),food,[x,1.43,.08]);
    const fridgeLamp=new THREE.PointLight(0xffefcf,2.4,1.9,2);fridgeLamp.position.set(-.20,1.62,.12);fridge.add(fridgeLamp);
    const hinge=new THREE.Group();hinge.position.set(-.29,.94,.325);fridge.add(hinge);
    box(hinge,.42,1.82,.045,mat(0xf0f2ef,.24,.12),[.21,0,0]);
    box(hinge,.38,1.73,.012,mat(0xf8f8f3,.42),[.21,0,-.026],{castShadow:false});
    for(const y of [-.52,.02,.52]){
      box(hinge,.32,.10,.09,bin,[.20,y,-.075]);
      box(hinge,.32,.018,.018,steel,[.20,y-.04,-.12],{castShadow:false});
    }
    cylinder(hinge,.014,.58,steel,[.36,0,.045],[0,0,0],16);
    animatedDoors.set(hinge,{open:false,target:0,openAngle:-1.08});
    return g;
  }
  function makeBathroom(parent,finish){
    const porcelain=mat(0xf4f5f0,.18),steel=mat(0x89948e,.24,.68),wood=mat(finish,.43);
    const tub=selectableGroup(parent,'bathtub',1.60,-2.20),shell=mat(0xf0f2ed,.24,.08),water=mat(0x9fc3c5,.13,.32,{transparent:true,opacity:.8});
    tub.rotation.y=Math.PI/2;box(tub,1.60,.46,.65,shell,[0,.24,0]);box(tub,1.50,.055,.57,mat(0xdde8e6,.2),[0,.47,0]);box(tub,1.42,.018,.51,water,[0,.48,0],{castShadow:false});
    const bathTap=mat(0xbfc9c5,.13,.94);cylinder(tub,.014,.15,bathTap,[.60,.55,-.30]);const tubSpout=new THREE.CatmullRomCurve3([new THREE.Vector3(.60,.62,-.30),new THREE.Vector3(.60,.70,-.22),new THREE.Vector3(.56,.70,-.12),new THREE.Vector3(.48,.62,-.12)]);addMesh(tub,new THREE.TubeGeometry(tubSpout,18,.014,10,false),bathTap,[0,0,0]);cylinder(tub,.026,.018,bathTap,[.60,.56,-.30],[Math.PI/2,0,0]);
    const vanity=selectableGroup(parent,'vanity',1.02,-2.82);box(vanity,.50,.68,.40,wood,[0,.34,0]);box(vanity,.50,.075,.41,mat(0xf2f2eb,.2),[0,.72,0]);box(vanity,.36,.04,.25,mat(0xb4c4bf,.18,.28),[0,.77,.02]);
    const basin=mat(0xf5f5ef,.16,.08),mirror=mat(0xe4eeeb,.075,.94);addMesh(vanity,new THREE.SphereGeometry(.18,32,18,0,Math.PI*2,0,Math.PI/2),basin,[0,.79,.02]).scale.set(1,.34,.8);
    cylinder(vanity,.013,.095,steel,[0,.85,-.13]);const tapCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,.90,-.13),new THREE.Vector3(0,1.01,-.11),new THREE.Vector3(0,1.04,-.04),new THREE.Vector3(0,.94,.02)]);addMesh(vanity,new THREE.TubeGeometry(tapCurve,20,.013,10,false),steel,[0,0,0]);
    box(vanity,.48,.72,.035,mirror,[0,1.48,-.225],{castShadow:false});box(vanity,.03,.72,.025,steel,[-.25,1.48,-.205],{castShadow:false});box(vanity,.03,.72,.025,steel,[.25,1.48,-.205],{castShadow:false});
    for(const x of [-.12,.12]){const door=new THREE.Group();door.position.set(x-.12,.36,.235);vanity.add(door);box(door,.24,.59,.025,wood,[.12,0,0]);cylinder(door,.012,.045,steel,[.205,0,.027],[Math.PI/2,0,0],16);animatedDoors.set(door,{open:false,target:0,openAngle:-.78});}
    // Mirror frame and high-reflectance glass are modelled above the basin.
    const wc=selectableGroup(parent,'toilet',.50,-2.44);box(wc,.40,.28,.62,porcelain,[0,.14,0]);addMesh(wc,new THREE.SphereGeometry(.22,32,20),porcelain,[0,.45,-.08]);
    const seat=mat(0xffffff,.22),seatRing=addMesh(wc,new THREE.TorusGeometry(.165,.018,10,40),seat,[0,.59,.02],{rotation:[Math.PI/2,0,0]});seatRing.scale.set(1,1.28,1);
    box(wc,.39,.06,.12,mat(0xe2e7e2,.18),[0,.77,-.22]);box(wc,.38,.54,.12,porcelain,[0,.88,-.25]);box(wc,.20,.035,.025,steel,[0,1.17,-.18],{castShadow:false});
    const washer=selectableGroup(parent,'washer',.07,-2.90),body=mat(0xe7ebe8,.3,.1),dark=mat(0x283330,.16,.25),glass=mat(0x76908c,.14,.38,{transparent:true,opacity:.65});
    box(washer,.40,.84,.40,body,[0,.42,0]);box(washer,.38,.025,.38,mat(0xdfe6e2,.3),[0,.85,0]);cylinder(washer,.105,.012,dark,[0,.87,0],[0,0,0],40);cylinder(washer,.075,.014,glass,[0,.879,0],[0,0,0],40);
  }
  function makeSofa(parent,finish){
    const g=selectableGroup(parent,'sofa',.55,1.60),fabric=mat(finish,.91),dark=mat(0x464d47,.78),piping=mat(0xc8c1ad,.82),deck=mat(0x6a726a,.65),mattress=mat(finish,.88);
    box(g,1.80,.34,.86,fabric,[0,.39,0]);
    const cushions=new THREE.Group();cushions.userData.objectId='sofa';g.add(cushions);
    for(const x of [-.58,0,.58])box(cushions,.54,.20,.63,fabric,[x,.66,.07]);
    const backrest=new THREE.Group();backrest.position.set(0,.64,-.31);g.add(backrest);
    box(backrest,1.80,.57,.22,dark,[0,.14,0]);
    box(g,.13,.55,.88,dark,[-.84,.55,.02]);box(g,.13,.55,.88,dark,[.84,.55,.02]);
    for(const x of [-.64,.64])box(g,.03,.03,.34,piping,[x,.58,.37],{castShadow:false});
    const slide=new THREE.Group();slide.userData.objectId='sofa';slide.position.set(0,.12,-.45);slide.visible=Boolean(config.sofaExpanded);g.add(slide);
    box(slide,1.52,.11,1.92,deck,[0,0,.05]);
    box(slide,1.42,.19,1.82,mattress,[0,.15,.05]);
    for(const x of [-.38,.38])box(slide,.62,.10,.27,mat(0xe5dfd3,.92),[x,.28,-.63]);
    animatedDoors.set(slide,{open:Boolean(config.sofaExpanded),target:config.sofaExpanded?1:0,slide:true,closedZ:-.45,openZ:.42,backrest,cushions});
    return g;
  }
  function makeDining(parent,finish){
    const table=selectableGroup(parent,'diningTable',.58,-1.20),top=mat(finish,.35),legs=mat(0x514638,.5);
    box(table,.65,.07,.45,top,[0,.74,0]);for(const x of [-.25,.25])for(const z of [-.17,.17])box(table,.045,.72,.045,legs,[x,.36,z]);
    const makeChair=()=>{const chair=selectableGroup(parent,'diningChair',.35,-.62),fabric=mat(config.style?.sofa||0x99978c,.85);
      box(chair,.40,.12,.36,fabric,[0,.47,0]);box(chair,.40,.56,.08,fabric,[0,.78,-.14]);
      for(const x of [-.15,.15])for(const z of [-.13,.13])box(chair,.032,.45,.032,legs,[x,.22,z]);return chair;};
    makeChair();makeChair();
  }
  function makeCoffeeTable(parent,finish){
    const g=selectableGroup(parent,'coffeeTable',0,.48),wood=mat(finish,.34),metal=mat(0x554f43,.46,.38);
    box(g,.90,.065,.52,wood,[0,.43,0]);
    box(g,.82,.025,.44,mat(0xebe6db,.32),[0,.478,0]);
    for(const x of [-.36,.36])for(const z of [-.19,.19])box(g,.045,.40,.045,metal,[x,.20,z]);
    return g;
  }
  function makeMedia(parent,finish){
    const g=selectableGroup(parent,'tvConsole',.55,-.35),wood=mat(finish,.38),black=mat(0x111815,.16,.35),screen=mat(0x101715,.12,.24,{emissive:0x101715,emissiveIntensity:.18});
    box(g,1.18,.42,.40,wood,[0,.23,0]);box(g,1.12,.72,.055,black,[0,.88,-.14]);
    box(g,.98,.62,.025,screen,[0,.90,.02],{castShadow:false});box(g,1.22,.025,.42,mat(0xf0ede5,.35),[0,.46,0]);return g;
  }
  function makeShoeCabinet(parent,finish){
    const g=selectableGroup(parent,'shoeCabinet',-.45,-2.22),body=mat(finish,.48),handle=mat(0xb8a47f,.24,.7);
    g.rotation.y=-Math.PI/2;
    box(g,.82,.78,.30,body,[0,.39,0]);
    for(let i=0;i<2;i++){
      const door=new THREE.Group();door.position.set(i===0?-.41:0,.39,.19);g.add(door);
      box(door,.405,.72,.035,body,[.2025,0,0]);
      cylinder(door,.010,.05,handle,[i===0?.34:.06,0,.03],[Math.PI/2,0,0],16);
      animatedDoors.set(door,{open:false,target:0,openAngle:i===0?-1.05:1.05});
    }
    box(g,.74,.025,.27,mat(0x534c43,.78),[0,.79,0]);return g;
  }
  function makeAirConditioner(parent,finish){
    const g=selectableGroup(parent,'airConditioner',1.965,.74),body=mat(0xf1f2ed,.28,.08),accent=mat(finish,.35,.08),dark=mat(0x59645f,.34,.22),chrome=mat(0xb9c2bd,.2,.72);
    g.rotation.y=-Math.PI/2;g.position.y=2.18;
    box(g,.90,.25,.16,body,[0,0,0]);
    box(g,.82,.055,.018,mat(0xf8f8f3,.25),[0,.045,.091],{castShadow:false});
    box(g,.74,.032,.018,dark,[0,-.075,.092],{castShadow:false});
    for(let i=0;i<9;i++)box(g,.012,.018,.012,chrome,[-.33+i*.082,-.078,.105],{castShadow:false});
    box(g,.075,.018,.012,accent,[.34,.075,.094],{castShadow:false});
    // Condensate / refrigerant trunking is kept close to the wall.
    box(g,.035,.035,.22,body,[.39,-.14,-.16],{castShadow:false});
    box(g,.035,.52,.035,body,[.39,-.40,-.25],{castShadow:false});
    g.userData.detail='wall-mounted inverter split unit';return g;
  }
  function makePlant(parent){const g=selectableGroup(parent,'plant',1.58,-.75),pot=mat(0x9e8d77,.72),green=mat(0x477954,.84);cylinder(g,.18,.28,pot,[0,.14,0]);for(let i=0;i<7;i++){const a=i*Math.PI*2/7,leaf=addMesh(g,new THREE.SphereGeometry(.09,18,14),green,[Math.cos(a)*.14,.58+Math.sin(i*1.1)*.18,Math.sin(a)*.14]);leaf.scale.set(.65,1.9,.55);leaf.rotation.z=-Math.cos(a)*.65;leaf.rotation.x=Math.sin(a)*.65;}}
  function addWallControl(parent,id,room,x,y,z,rotationY){const g=selectableGroup(parent,id,x,z);g.userData.kind='switch';g.userData.room=room;g.position.y=y;g.rotation.y=rotationY;const plate=mat(0xf0f1ec,.28,.12),inset=mat(0xd2d8d3,.34,.12),glow=mat(0x65daa0,.26,.1,{emissive:0x175e3b,emissiveIntensity:.3});box(g,.15,.19,.026,plate,[0,0,0],{castShadow:false});const rocker=box(g,.092,.057,.018,inset,[0,.048,.024],{castShadow:false});rocker.userData={action:'toggle',room,objectId:id};const knob=cylinder(g,.025,.012,glow,[0,-.05,.027],[Math.PI/2,0,0]);knob.userData={action:'temperature',room,objectId:id};roomSwitches[room]={rocker,knob};}
  function addOutlet(parent,id,x,y,z,rotationY){const g=selectableGroup(parent,id,x,z);g.userData.kind='outlet';g.position.y=y;g.rotation.y=rotationY;const plate=mat(0xf0f1ec,.3,.08),dark=mat(0x303a35,.24,.35);box(g,.09,.09,.018,plate,[0,0,0],{castShadow:false});for(const yoff of [.014,-.014])for(const xoff of [-.012,.012]){const hole=cylinder(g,.004,.004,dark,[xoff,yoff,.012],[Math.PI/2,0,0],12);hole.userData.objectId=id;}g.userData.objectId=id;}
  function createScene(initial){if(initialized)return;initialized=true;scene=new THREE.Scene();scene.background=new THREE.Color(0x172b3b);camera=new THREE.PerspectiveCamera(42,1,.1,80);camera.position.set(7.5,5.8,8.6);
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.8));renderer.setSize(mount.clientWidth||720,mount.clientHeight||560);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;const pmrem=new THREE.PMREMGenerator(renderer);const envRoom=new RoomEnvironment();scene.environment=pmrem.fromScene(envRoom,.04).texture;scene.environmentIntensity=.62;envRoom.dispose();pmrem.dispose();renderer.domElement.setAttribute('aria-label','3D-модель квартиры; перетаскивайте для вращения');mount.appendChild(renderer.domElement);
    controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,1.0,.05);controls.enableDamping=true;controls.dampingFactor=.06;controls.enablePan=false;controls.minDistance=7.5;controls.maxDistance=15;controls.minPolarAngle=.32;controls.maxPolarAngle=1.36;controls.update();camera.rotation.order='YXZ';raycaster=new THREE.Raycaster();pointer=new THREE.Vector2();
    hemi=new THREE.HemisphereLight(0xe6efe8,0x485347,1.15);scene.add(hemi);scene.add(new THREE.AmbientLight(0xffffff,.34));sun=new THREE.DirectionalLight(0xffe2bf,2.1);sun.position.set(-4.5,8,5);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-7;sun.shadow.camera.right=7;sun.shadow.camera.top=8;sun.shadow.camera.bottom=-8;sun.shadow.bias=-.00015;scene.add(sun);
    addMesh(scene,new THREE.PlaneGeometry(30,30),mat(0x101713,.97),[0,-.08,0],{rotation:[-Math.PI/2,0,0],castShadow:false,receiveShadow:true});
    outside=new THREE.Group();scene.add(outside);const skyMat=new THREE.MeshBasicMaterial({color:0x9ab8c5});addMesh(outside,new THREE.PlaneGeometry(8,3.2),skyMat,[0,2.15,5.25],{castShadow:false});for(let i=0;i<8;i++){const h=.7+(i%4)*.43,b=box(outside,.42,h,.25,mat(0x52676b,.9),[-3+i*.86,h/2+.6,5.1],{castShadow:false});for(let yy=.75;yy<h+.45;yy+=.25)box(outside,.055,.07,.014,mat(0xd6cda8,.35,.1,{emissive:0x5f4b24,emissiveIntensity:.12}),[-3.15+i*.86,yy,4.96],{castShadow:false});}
    apartment=new THREE.Group();scene.add(apartment);const s=initial.style||{},woodMap=woodTexture(s.floorA||'#c7b995'),floorMat=new THREE.MeshStandardMaterial({map:woodMap,roughness:.7}),tileMap=tileTexture(s.tile||'#d8d8cf'),tileMat=new THREE.MeshStandardMaterial({map:tileMap,roughness:.32,metalness:.03}),wall=mat(s.wallFinish||'#e4e4dc',.88),trim=mat(0xf0eee7,.7),darkTrim=mat(0x3e4c45,.52);floorMaterial3D=floorMat;tileMaterial3D=tileMat;wallMaterial3D=wall;
    // One metric transform is shared with the left apartment in the supplied paired plan.
    // The drawing's exterior limits are x=15..410 and y=95..675; the balcony extends to y=790.
    const planX=px=>(px-212.5)*(4.1/395),planZ=py=>(py-385)*(6.24/580);
    const planHWall=(py,x1,x2,material=wall,height=2.65)=>{const ax=planX(x1),bx=planX(x2),z=planZ(py);return addWall(apartment,Math.abs(bx-ax),height,.13,[(ax+bx)/2,height/2,z],material);};
    const planVWall=(px,y1,y2,material=wall,height=2.65)=>{const az=planZ(y1),bz=planZ(y2),x=planX(px);return addWall(apartment,.13,height,Math.abs(bz-az),[x,height/2,(az+bz)/2],material);};
    box(apartment,4.1,.12,6.24,floorMat,[0,-.06,0]);
    // Tile floors stay in the exact service zones: kitchenette and bathroom.
    box(apartment,planX(410)-planX(212),.025,planZ(255)-planZ(95),tileMat,[(planX(410)+planX(212))/2,-.005,(planZ(255)+planZ(95))/2],{castShadow:false});
    box(apartment,planX(235)-planX(15),.018,planZ(435)-planZ(255),tileMat,[(planX(235)+planX(15))/2,-.015,(planZ(435)+planZ(255))/2],{castShadow:false});
    // Perimeter walls. Entry door is in the top wall; the lower opening leads to the balcony.
    planHWall(95,15,108,wall);planHWall(95,190,410,wall);
    planVWall(15,95,675,wall);
    rightWall=new THREE.Group();apartment.add(rightWall);
    addWall(rightWall,.13,2.65,6.24,[planX(410),1.325,0],wall);
    planHWall(675,15,108,wall);planHWall(675,300,410,wall);
    // Hall / kitchenette divider: preserve the door opening exactly as drawn.
    planHWall(255,15,70,wall);
    // Bathroom: left partition with doorway; bottom partition separates it from the living room.
    planVWall(212,95,185,wall);
    planHWall(255,212,410,wall);
    ceilingMesh=box(apartment,4.08,.12,6.22,mat(0xecebe4,.94),[0,2.66,0],{castShadow:false,receiveShadow:true});ceilingMesh.visible=false;
    const glass=new THREE.MeshPhysicalMaterial({color:0xa8c9cd,roughness:.08,metalness:.05,transparent:true,opacity:.22,transmission:.5,thickness:.02});
    // Balcony footprint and railing reproduce the lower-right projection in the original plan.
    const balconyWidth=planX(410)-planX(108),balconyDepth=planZ(790)-planZ(675),balconyCenterX=(planX(108)+planX(410))/2,balconyCenterZ=(planZ(790)+planZ(675))/2;
    box(apartment,balconyWidth,.10,balconyDepth,tileMat,[balconyCenterX,-.015,balconyCenterZ]);
    box(apartment,balconyWidth,.06,.055,trim,[balconyCenterX,.52,planZ(790)],{castShadow:false});
    box(apartment,.055,.52,balconyDepth,trim,[planX(108),.26,balconyCenterZ],{castShadow:false});
    box(apartment,.055,.52,balconyDepth,trim,[planX(410),.26,balconyCenterZ],{castShadow:false});
    for(let n=0;n<12;n++)box(apartment,.018,.48,.018,darkTrim,[planX(108)+.08+n*(balconyWidth-.16)/11,.25,planZ(790)],{castShadow:false});
    // Wide two-panel balcony glazing is set only in the opening, not across the whole lower wall.
    const balconyOpeningWidth=planX(300)-planX(127),balconyOpeningX=(planX(127)+planX(300))/2,balconyWallZ=planZ(675);
    box(apartment,balconyOpeningWidth,.055,.045,trim,[balconyOpeningX,.04,balconyWallZ],{castShadow:false});
    box(apartment,balconyOpeningWidth,.055,.045,trim,[balconyOpeningX,2.16,balconyWallZ],{castShadow:false});
    for(const x of [planX(127),planX(213),planX(300)])box(apartment,.035,2.08,.055,darkTrim,[x,1.10,balconyWallZ],{castShadow:false});
    const fixedPaneWidth=planX(300)-planX(213)-.035;
    box(apartment,fixedPaneWidth,2.03,.018,glass,[(planX(213)+planX(300))/2,1.10,balconyWallZ],{castShadow:false});
    roomFill=new THREE.PointLight(0xffe5c7,5.5,8,2);roomFill.position.set(0,2.25,.25);apartment.add(roomFill);
    apartment.scale.x=config.layout===2?-1:1;
    makeKitchen(apartment,s.cabinet||'#e8dfcb');makeBathroom(apartment,s.cabinet||'#e8dfcb');makeSofa(apartment,s.sofa||'#9ca69a');makeDining(apartment,s.cabinet||'#e8dfcb');makeCoffeeTable(apartment,s.cabinet||'#e8dfcb');makeMedia(apartment,s.cabinet||'#e8dfcb');makePlant(apartment);makeAirConditioner(apartment,s.accent||'#55d69a');
    const entryDoor=makeSwingDoor(apartment,'entranceDoor',planX(190),planZ(95),planX(190)-planX(108),2.08,mat(0x554b40,.55),1.25);entryDoor.scale.x=-1;
    const hallDoor=makeSwingDoor(apartment,'hallDoor',planX(140),planZ(185),planZ(255)-planZ(185),2.05,mat(s.cabinet||'#e8dfcb',.44),1.25);hallDoor.rotation.y=-Math.PI/2;
    const bathDoor=makeSwingDoor(apartment,'bathroomDoor',planX(212),planZ(185),planZ(255)-planZ(185),2.05,mat(s.cabinet||'#e8dfcb',.44),1.18);bathDoor.rotation.y=-Math.PI/2;
    const balconyLeaf=selectableGroup(apartment,'balconyDoor',planX(127),planZ(675)),balconyHinge=new THREE.Group();balconyLeaf.add(balconyHinge);
    const balconyLeafWidth=planX(213)-planX(127);
    const glassDoor=new THREE.Mesh(new THREE.BoxGeometry(balconyLeafWidth,2.08,.025),glass);glassDoor.position.set(balconyLeafWidth/2,1.04,0);glassDoor.material=glass;glassDoor.castShadow=false;balconyHinge.add(glassDoor);
    box(balconyHinge,.025,2.08,.045,darkTrim,[.0125,1.04,.008],{castShadow:false});
    cylinder(balconyHinge,.012,.09,mat(0x9aa9a2,.22,.65),[balconyLeafWidth-.10,1.04,.035],[Math.PI/2,0,0],18);
    animatedDoors.set(balconyHinge,{open:false,target:0,openAngle:1.05});
    const rug=selectableGroup(apartment,'rug',.55,1.12);box(rug,2.25,.025,1.65,mat(s.rug||'#dcd4c2',.98),[0,.018,0],{castShadow:false});
    const balcony=selectableGroup(apartment,'balconySet',.95,4.10);box(balcony,.92,.40,.43,mat(s.cabinet||'#d7ccb7',.5),[0,.20,0]);box(balcony,.72,.06,.36,mat(0x435047,.65),[0,.44,0]);
    function lamp(room,x,z){addMesh(apartment,new THREE.CylinderGeometry(.16,.18,.055,48),mat(0x242d28,.3,.65),[x,2.46,z]);const diffuser=addMesh(apartment,new THREE.CircleGeometry(.135,48),new THREE.MeshStandardMaterial({color:0xfff0d7,emissive:0xffd7a5,emissiveIntensity:1.3,roughness:.2}),[x,2.425,z],{rotation:[-Math.PI/2,0,0],castShadow:false});const light=new THREE.PointLight(0xffd0a0,12,5.2,2);light.position.set(x,2.24,z);apartment.add(light);if(!roomLights[room])roomLights[room]=[];roomLights[room].push({light,diffuser});}
    lamp('living',.55,1.0);lamp('living',.55,-.25);lamp('kitchen',-1.55,.03);lamp('bath',1.05,-2.1);cylinder(apartment,.018,.48,mat(0x4a5049,.25,.6),[-.78,2.18,-.55]);cylinder(apartment,.19,.10,mat(0x9e8a68,.3,.55),[-.78,1.92,-.55]);const pendant=new THREE.PointLight(0xffd4a3,10,3.4,2);pendant.position.set(-.78,1.84,-.55);apartment.add(pendant);roomLights.living.push({light:pendant,diffuser:null});
    addWallControl(apartment,'switchLiving','living',-2.005,1.03,2.28,Math.PI/2);addWallControl(apartment,'switchKitchen','kitchen',-2.005,1.03,-.25,Math.PI/2);addWallControl(apartment,'switchBath','bath',2.005,1.03,-1.30,-Math.PI/2);
    addOutlet(apartment,'outletTV',2.004,.30,-.85,-Math.PI/2);addOutlet(apartment,'outletSofa',-2.004,.30,1.85,Math.PI/2);addOutlet(apartment,'outletCounter',-2.005,1.04,-.15,Math.PI/2);addOutlet(apartment,'outletFridge',-2.005,.30,-1.02,Math.PI/2);addOutlet(apartment,'outletWasher',.75,.34,-.77,0);
    applyRepairLayout(initial.repair||1);if(initial.sofaExpanded)setSofaBedState(true);syncFromConfig(initial);if(initial.view==='firstPerson')setMode('firstPerson');renderer.domElement.addEventListener('pointerdown',onPointerDown);renderer.domElement.addEventListener('pointerdown',onLookStart);renderer.domElement.addEventListener('pointermove',onLookMove);renderer.domElement.addEventListener('pointerup',onLookEnd);renderer.domElement.addEventListener('pointercancel',onLookEnd);animate();resize();}
  function addWall(parent,w,h,d,pos,material){return box(parent,w,h,d,material,pos);}
  function makeSwingDoor(parent,id,x,z,width,height,material,openAngle){
    const g=selectableGroup(parent,id,x,z),hinge=new THREE.Group();g.add(hinge);
    box(hinge,width,height,.055,material,[width/2,height/2,0]);
    const handle=mat(0xb89c68,.22,.72);cylinder(hinge,.012,.09,handle,[width-.10,height*.49,.04],[Math.PI/2,0,0],18);
    animatedDoors.set(hinge,{open:false,target:0,openAngle});return g;
  }
  function onLookStart(e){if(cameraMode!=='firstPerson'||!renderer)return;fpsDragging={id:e.pointerId,x:e.clientX,y:e.clientY};try{renderer.domElement.setPointerCapture(e.pointerId);}catch(err){}}
  function onLookMove(e){if(!fpsDragging||fpsDragging.id!==e.pointerId||cameraMode!=='firstPerson')return;const dx=e.clientX-fpsDragging.x,dy=e.clientY-fpsDragging.y;fpsDragging.x=e.clientX;fpsDragging.y=e.clientY;fpsYaw-=dx*.0042;fpsPitch=Math.max(-1.05,Math.min(.95,fpsPitch-dy*.0036));camera.rotation.set(fpsPitch,fpsYaw,0,'YXZ');}
  function onLookEnd(e){if(fpsDragging&&fpsDragging.id===e.pointerId)fpsDragging=null;}
  function applyFpsCamera(){camera.position.copy(fpsPosition);camera.rotation.order='YXZ';camera.rotation.set(fpsPitch,fpsYaw,0,'YXZ');}
  function setMode(mode){
    const next=mode==='firstPerson'?'firstPerson':'orbit';
    if(next==='firstPerson'){
      if(!fpsInitialized){fpsPosition.set(config.layout===2 ? -.10 : .10,1.58,.05);fpsYaw=0;fpsPitch=-.10;fpsInitialized=true;}
      cameraMode='firstPerson';
      // The app can switch tabs before the lazy 3D scene has been created.
      // Keep the intended mode and apply it once createScene supplies the camera.
      if(!initialized||!camera)return;
      if(controls)controls.enabled=false;if(rightWall)rightWall.visible=true;if(ceilingMesh)ceilingMesh.visible=true;applyFpsCamera();
    }else{
      cameraMode='orbit';fpsDragging=null;heldMoves.clear();lookStickX=lookStickY=0;
      if(!initialized||!camera)return;
      if(controls){controls.enabled=true;camera.position.set(7.5,5.8,8.6);controls.target.set(0,1.0,.05);controls.update();}
      if(rightWall)rightWall.visible=false;if(ceilingMesh)ceilingMesh.visible=false;
    }
  }
  function resetView(){
    if(!initialized||!camera)return;
    heldMoves.clear();lookStickX=0;lookStickY=0;fpsDragging=null;
    if(cameraMode==='firstPerson'){
      fpsPosition.set(config.layout===2?-.10:.10,1.58,.05);fpsYaw=0;fpsPitch=-.10;applyFpsCamera();
    }else if(controls){
      controls.target.set(0,1.0,.05);camera.position.set(7.5,5.8,8.6);camera.up.set(0,1,0);controls.update();
    }
    if(selectedHelper){scene.remove(selectedHelper);selectedHelper=null;}
  }
  function startMove(direction){if(cameraMode==='firstPerson')heldMoves.add(direction);}
  function stopMove(direction){heldMoves.delete(direction);}
  function setLookStick(x,y){lookStickX=THREE.MathUtils.clamp(Number(x)||0,-1,1);lookStickY=THREE.MathUtils.clamp(Number(y)||0,-1,1);}
  function isBlocked(x,z){
    const localX=config.layout===2?-x:x;
    // Solid apartment perimeter; entrance and balcony openings remain traversable.
    if(localX< -1.96||localX>1.96||z< -3.20||z>4.55)return true;
    if(z< -3.02&&(localX< -1.12||localX>-.20))return true;
    if(z>3.03&&z<3.22&&(localX<-.90||localX>1.02))return true;
    // Short hall / kitchenette wall return on the left side of the door opening.
    if(Math.abs(z+1.40)<.09&&localX< -1.46)return true;
    // Bathroom left partition, with its door gap from z=-2.15 to z=-1.40.
    if(Math.abs(localX)<.09&&z< -2.15)return true;
    // Bathroom lower wall, x=0..right outer wall.
    if(Math.abs(z+1.40)<.09&&localX>.06)return true;
    // Balcony side walls and outside railing.
    if(z>3.20&&(localX< -1.12||localX>1.99))return true;
    if(z>4.48)return true;
    // Furniture and appliances remain pass-through; only architectural walls block movement.
    return false;
  }
  function updateFirstPerson(dt){
    if(cameraMode!=='firstPerson')return;
    if(Math.abs(lookStickX)>.025||Math.abs(lookStickY)>.025){fpsYaw-=lookStickX*1.75*dt;fpsPitch=THREE.MathUtils.clamp(fpsPitch+lookStickY*1.25*dt,-1.18,1.05);}
    const forward=(heldMoves.has('forward')?1:0)-(heldMoves.has('back')?1:0);
    const side=(heldMoves.has('right')?1:0)-(heldMoves.has('left')?1:0);
    if(forward||side){
      const fX=Math.sin(fpsYaw),fZ=-Math.cos(fpsYaw),rX=Math.cos(fpsYaw),rZ=Math.sin(fpsYaw);
      let dx=fX*forward+rX*side,dz=fZ*forward+rZ*side,len=Math.hypot(dx,dz)||1;
      dx=dx/len*1.65*dt;dz=dz/len*1.65*dt;
      const nx=fpsPosition.x+dx,nz=fpsPosition.z+dz;
      if(!isBlocked(nx,fpsPosition.z))fpsPosition.x=nx;
      if(!isBlocked(fpsPosition.x,nz))fpsPosition.z=nz;
    }
    applyFpsCamera();
  }
  function onPointerDown(e){if(!renderer)return;const rect=renderer.domElement.getBoundingClientRect();pointer.x=(e.clientX-rect.left)/rect.width*2-1;pointer.y=-(e.clientY-rect.top)/rect.height*2+1;raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObjects(apartment.children,true).find(h=>{let p=h.object;while(p&&p!==apartment){if(p.userData?.action||p.userData?.objectId)return true;p=p.parent;}return false;});if(!hit)return;let node=hit.object;while(node&&node!==apartment&&!node.userData?.action&&!node.userData?.objectId)node=node.parent;if(!node||node===apartment)return;const d=node.userData||{};if(d.action==='toggle'){window.FORMA_APP?.toggleLightGroup?.(d.room);return;}if(d.action==='temperature'){window.FORMA_APP?.cycleRoomTemperature?.(d.room);return;}if(d.objectId){window.FORMA_APP?.selectObject?.(d.objectId);showSelection(node);}}
  function showSelection(node){let root=node;while(root.parent&&root.parent!==apartment)root=root.parent;if(selectedHelper){scene.remove(selectedHelper);selectedHelper.geometry?.dispose?.();selectedHelper.material?.dispose?.();}selectedHelper=new THREE.BoxHelper(root,new THREE.Color(config.style?.accent||'#55d69a'));selectedHelper.material.depthTest=false;selectedHelper.material.transparent=true;selectedHelper.material.opacity=.85;scene.add(selectedHelper);}
  const repairLayoutFamilies=[
    {sofa:[.55,1.60,Math.PI],tv:[.55,-.35,0],coffee:[.55,.65],rug:[.55,1.08],table:[-1.25,1.30,0],chairs:[[-1.25,.70,0],[-1.25,1.90,Math.PI]],plant:[1.72,.80]},
    {sofa:[.45,1.55,Math.PI],tv:[.45,-.40,0],coffee:[.45,.62],rug:[.45,1.02],table:[-1.25,1.28,0],chairs:[[-1.25,.68,0],[-1.25,1.88,Math.PI]],plant:[1.72,.72]},
    {sofa:[.65,1.60,Math.PI],tv:[.65,-.35,0],coffee:[.65,.65],rug:[.65,1.08],table:[-1.30,1.34,0],chairs:[[-1.30,.74,0],[-1.30,1.94,Math.PI]],plant:[1.72,.88]},
    {sofa:[.55,1.72,Math.PI],tv:[.55,-.25,0],coffee:[.55,.72],rug:[.55,1.15],table:[-1.22,1.32,0],chairs:[[-1.22,.72,0],[-1.22,1.92,Math.PI]],plant:[1.74,.78]},
    {sofa:[.45,1.65,Math.PI],tv:[.45,-.30,0],coffee:[.45,.68],rug:[.45,1.12],table:[-1.28,1.26,0],chairs:[[-1.28,.66,0],[-1.28,1.86,Math.PI]],plant:[1.72,.72]},
    {sofa:[.60,1.55,Math.PI],tv:[.60,-.40,0],coffee:[.60,.62],rug:[.60,1.02],table:[-1.20,1.30,0],chairs:[[-1.20,.70,0],[-1.20,1.90,Math.PI]],plant:[1.74,.84]},
    {sofa:[.35,1.55,Math.PI],tv:[.35,-.40,0],coffee:[.35,.62],rug:[.35,1.02],table:[-1.28,1.28,0],chairs:[[-1.28,.68,0],[-1.28,1.88,Math.PI]],plant:[1.72,.90]},
    {sofa:[.70,1.62,Math.PI],tv:[.70,-.33,0],coffee:[.70,.67],rug:[.70,1.10],table:[-1.24,1.34,0],chairs:[[-1.24,.74,0],[-1.24,1.94,Math.PI]],plant:[1.74,.75]},
    {sofa:[.50,1.70,Math.PI],tv:[.50,-.27,0],coffee:[.50,.70],rug:[.50,1.14],table:[-1.30,1.30,0],chairs:[[-1.30,.70,0],[-1.30,1.90,Math.PI]],plant:[1.72,.82]},
    {sofa:[.60,1.48,Math.PI],tv:[.60,-.47,0],coffee:[.60,.58],rug:[.60,.98],table:[-1.22,1.26,0],chairs:[[-1.22,.66,0],[-1.22,1.86,Math.PI]],plant:[1.74,.88]},
    {sofa:[.38,1.48,Math.PI],tv:[.38,-.47,0],coffee:[.38,.55],rug:[.38,.98],table:[-1.30,1.22,0],chairs:[[-1.30,.62,0],[-1.30,1.82,Math.PI]],plant:[1.68,.70]},
    {sofa:[.75,1.50,Math.PI],tv:[.75,-.42,0],coffee:[.75,.60],rug:[.75,1.00],table:[-1.05,1.34,0],chairs:[[-1.05,.74,0],[-1.05,1.94,Math.PI]],plant:[1.70,.90]},
    {sofa:[.35,1.72,Math.PI],tv:[.35,-.25,0],coffee:[.35,.72],rug:[.35,1.14],table:[-1.30,1.24,0],chairs:[[-1.30,.64,0],[-1.30,1.84,Math.PI]],plant:[1.70,.72]},
    {sofa:[.82,1.70,Math.PI],tv:[.82,-.27,0],coffee:[.82,.70],rug:[.82,1.12],table:[-1.15,1.38,0],chairs:[[-1.15,.78,0],[-1.15,1.98,Math.PI]],plant:[1.75,.80]},
    {sofa:[.40,1.45,Math.PI],tv:[.40,-.50,0],coffee:[.40,.50],rug:[.40,.95],table:[-1.28,1.18,0],chairs:[[-1.28,.58,0],[-1.28,1.78,Math.PI]],plant:[1.72,.90]},
    {sofa:[.78,1.45,Math.PI],tv:[.78,-.50,0],coffee:[.78,.50],rug:[.78,.95],table:[-1.08,1.18,0],chairs:[[-1.08,.58,0],[-1.08,1.78,Math.PI]],plant:[1.70,.70]},
    {sofa:[.35,1.78,Math.PI],tv:[.35,-.18,0],coffee:[.35,.82],rug:[.35,1.20],table:[-1.30,1.42,0],chairs:[[-1.30,.82,0],[-1.30,2.02,Math.PI]],plant:[1.72,.88]},
    {sofa:[.85,1.78,Math.PI],tv:[.85,-.18,0],coffee:[.85,.82],rug:[.85,1.20],table:[-1.12,1.42,0],chairs:[[-1.12,.82,0],[-1.12,2.02,Math.PI]],plant:[1.72,.70]},
    {sofa:[.48,1.38,Math.PI],tv:[.48,-.57,0],coffee:[.48,.42],rug:[.48,.88],table:[-1.22,1.36,0],chairs:[[-1.22,.76,0],[-1.22,1.96,Math.PI]],plant:[1.72,.80]},
    {sofa:[.72,1.82,Math.PI],tv:[.72,-.14,0],coffee:[.72,.88],rug:[.72,1.24],table:[-1.28,1.18,0],chairs:[[-1.28,.58,0],[-1.28,1.78,Math.PI]],plant:[1.72,.90]}
  ]
  function setGroupPose(id,positions,rotations){(sceneGroups[id]||[]).forEach((g,i)=>{const p=positions[i]||positions[0],r=rotations[i]??rotations[0]??0;g.position.set(p[0],0,p[1]);g.rotation.y=r;});}
  function applyRepairLayout(repair){
    const index=(Math.max(1,Math.min(40,Number(repair)||1))-1)%20,p=repairLayoutFamilies[index];
    setGroupPose('sofa',[[p.sofa[0],p.sofa[1]]],[p.sofa[2]]);
    setGroupPose('tvConsole',[[p.tv[0],p.tv[1]]],[p.tv[2]]);
    setGroupPose('coffeeTable',[[p.coffee[0],p.coffee[1]]],[0]);
    setGroupPose('rug',[[p.rug[0],p.rug[1]]],[0]);
    setGroupPose('diningTable',[[.58,-1.20]],[0]);
    setGroupPose('diningChair',[[.39,-.62],[.84,-.62]],[Math.PI,Math.PI]);
    setGroupPose('plant',[[p.plant[0],p.plant[1]]],[0]);
  }
  function syncFromConfig(next){const previousLayout=config.layout,previousRepair=config.repair,previousSofaExpanded=config.sofaExpanded,previousView=config.view;config={...config,...next};if(!initialized||!scene)return;if(previousView!==config.view&&config.view)setMode(config.view==='firstPerson'?'firstPerson':'orbit');if(previousRepair!==config.repair)applyRepairLayout(config.repair);if(previousSofaExpanded!==config.sofaExpanded)setSofaBedState(config.sofaExpanded);if(previousLayout!==config.layout){if(apartment)apartment.scale.x=config.layout===2?-1:1;if(cameraMode==='firstPerson'){fpsPosition.x*=-1;fpsYaw*=-1;}else if(camera){camera.position.x*=-1;if(controls){controls.target.x*=-1;controls.update();}}}updateStyleMaterials();Object.entries(roomLights).forEach(([room,items])=>{const on=config.lightGroups?.[room]!==false,temp=config.roomTemperatures?.[room]||config.temperature||3000,color=new THREE.Color(palette[temp]||palette[3000]);items.forEach(item=>{item.light.color.copy(color);item.light.intensity=on?(room==='bath'?8:room==='kitchen'?10:13):0;if(item.diffuser){item.diffuser.material.emissive.copy(color);item.diffuser.material.emissiveIntensity=on?1.5:.03;}});const sw=roomSwitches[room];if(sw){sw.rocker.material.color.setHex(on?0x9be8bd:0xc4cbc6);sw.knob.material.color.copy(color);sw.knob.material.emissive.copy(color);sw.knob.material.emissiveIntensity=.22;}});const h=Number(config.hour??18),daylight=Math.max(0,Math.sin((h-6)/12*Math.PI)),night=h<5||h>=22,sky=night?0x15263a:h<7?0xc68a7a:h<11?0xa9d2dc:h<17?0x9dcbd7:h<20?0xd58b6d:0x3d4c73;scene.background.setHex(sky);if(outside?.children?.[0]?.material?.color)outside.children[0].material.color.setHex(sky);sun.intensity=night?.12:.35+daylight*2.15;sun.color.setHex(h<7||h>=17?0xffbd91:0xfff4df);hemi.intensity=night?.28:.48+daylight*.62;if(apartment)apartment.scale.x=config.layout===2?-1:1;if(cameraMode==='firstPerson')applyFpsCamera();const label=document.getElementById('sceneLayoutLabel');if(label)label.textContent='Планировка '+(config.layout||1);}
  function objectDoors(id){return [...animatedDoors.entries()].filter(([door])=>{let p=door;while(p){if(p.userData?.objectId===id)return true;p=p.parent;}return false;});}
  function setSofaBedState(open){const key=[...animatedDoors.keys()].find(o=>o.userData?.objectId==='sofa'&&animatedDoors.get(o)?.slide);if(key){const state=animatedDoors.get(key);state.open=Boolean(open);state.target=open?1:0;}const coffee=sceneGroups.coffeeTable?.[0];if(coffee)coffee.visible=!open;}
  function toggleObject(id){const list=objectDoors(id);if(!list.length)return;const open=!list[0][1].open;list.forEach(([door,d])=>{d.open=open;d.target=open?1:0;});if(id==='sofa')setSofaBedState(open);const btn=document.getElementById('objectAction');if(btn){const noun=id==='sofa'?'диван':id.toLowerCase().includes('door')?'дверь':id==='fridge'?'дверцу':id==='shoeCabinet'?'обувницу':'фасады';btn.textContent=open?(id==='sofa'?'Сложить диван':`Закрыть ${noun}`):(id==='sofa'?'Разложить диван':`Открыть ${noun}`);}}
  function isObjectOpen(id){return objectDoors(id).some(([,d])=>d.open||d.target>.5);}
  const clock=new THREE.Clock();
  function animate(){requestAnimationFrame(animate);if(!initialized)return;const dt=Math.min(clock.getDelta(),.05);animatedDoors.forEach((d,door)=>{if(d.slide){door.position.z=THREE.MathUtils.damp(door.position.z,d.target?d.openZ:d.closedZ,5.2,dt);door.visible=d.target>.02||d.open||Math.abs(door.position.z-d.closedZ)>.015;if(d.backrest)d.backrest.rotation.x=THREE.MathUtils.damp(d.backrest.rotation.x,d.target?-1.35:0,5.2,dt);if(d.cushions)d.cushions.visible=!(d.target>.5);}else door.rotation.y=THREE.MathUtils.damp(door.rotation.y,d.target*d.openAngle,5.2,dt);});if(selectedHelper)selectedHelper.update();if(cameraMode==='firstPerson')updateFirstPerson(dt);else controls?.update();renderer.render(scene,camera);}
  function resize(){if(!renderer||!mount)return;const w=mount.clientWidth||720,h=mount.clientHeight||560;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);}
  window.addEventListener('resize',resize);
  const moveKeys={ArrowUp:'forward',KeyW:'forward',ArrowDown:'back',KeyS:'back',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right'};
  window.addEventListener('keydown',e=>{const direction=moveKeys[e.code];if(direction&&cameraMode==='firstPerson'){e.preventDefault();startMove(direction);}});
  window.addEventListener('keyup',e=>{const direction=moveKeys[e.code];if(direction)stopMove(direction);});
  window.addEventListener('blur',()=>heldMoves.clear());
  window.addEventListener('forma:scene-update',e=>{const next=e.detail||{};if(!initialized&&!document.getElementById('threeRoot')?.hidden){config={...config,...next};createScene(config);}else syncFromConfig(next);});
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!initialized&&window.FORMA_APP?.getSnapshot){config=window.FORMA_APP.getSnapshot();createScene(config);}if(entries.some(e=>e.isIntersecting))resize();});
  observer.observe(document.getElementById('threeRoot'));
  if(!document.getElementById('threeRoot')?.hidden)createScene(config);
  window.FORMA3D={resize,toggleObject,isObjectOpen,setMode,startMove,stopMove,setLookStick,setSofaBedState,resetView};
  window.addEventListener('orientationchange',()=>setTimeout(resize,150));
  setTimeout(()=>{if(!initialized&&window.FORMA_APP)config=window.FORMA_APP.getSnapshot();},500);
})();
