import * as THREE from 'three';

// Original procedural characters. No downloaded likenesses, textures or models.
export function buildCareerWorld(variant = 'work') {
  const root = new THREE.Group();
  const materials = new Map();
  const mat = color => {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: .7 }));
    return materials.get(color);
  };
  function mesh(parent, geometry, color, x=0,y=0,z=0) {
    const object = new THREE.Mesh(geometry,mat(color));
    object.position.set(x,y,z);object.castShadow=true;object.receiveShadow=true;parent.add(object);return object;
  }
  const sphere=(p,c,x,y,z,r,sx=1,sy=1,sz=1)=>{const m=mesh(p,new THREE.SphereGeometry(r,20,14),c,x,y,z);m.scale.set(sx,sy,sz);return m;};
  const box=(p,c,x,y,z,w,h,d)=>mesh(p,new THREE.BoxGeometry(w,h,d),c,x,y,z);
  const capsule=(p,c,x,y,z,r,h)=>mesh(p,new THREE.CapsuleGeometry(r,h,6,14),c,x,y,z);
  function limb(p,a,b,color,r=.075) {
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),delta=end.clone().sub(start);
    const m=capsule(p,color,...start.clone().add(end).multiplyScalar(.5).toArray(),r,Math.max(.01,delta.length()-r*2));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());return m;
  }
  function character({x,z,color,skin,hair,long=false,yaw=0,pose='wave'}) {
    const person=new THREE.Group();person.position.set(x,.13,z);person.rotation.y=yaw;root.add(person);
    capsule(person,color,0,1.04,0,.23,.4).scale.z=.72;
    for(const side of [-1,1]) {
      limb(person,[side*.13,.8,0],[side*.15,.2,.05],'#413b59',.09);
      sphere(person,'#f5f1fa',side*.15,.07,.12,.12,1,.65,1.65);
    }
    const head=new THREE.Group();head.position.y=1.62;person.add(head);
    sphere(head,skin,0,0,0,.29,1,1.1,.94);
    sphere(head,hair,0,.17,-.055,.29,1,.72,1);
    if(long) sphere(head,hair,0,-.08,-.17,.29,1,1.3,.55);
    else {sphere(head,hair,-.16,.2,.1,.15);sphere(head,hair,.06,.24,.08,.16);}
    for(const side of [-1,1]) {
      sphere(head,skin,side*.285,0,0,.06,.65,1,.7);
      sphere(head,'#30213f',side*.095,.01,.25,.025,1,1.3,.6);
    }
    sphere(head,skin,0,-.055,.28,.05,.7,.9,.7);
    const smile=mesh(head,new THREE.TorusGeometry(.065,.009,6,16,Math.PI),'#6b4052',0,-.075,.258);smile.rotation.z=Math.PI;
    limb(person,[-.24,1.25,0],[-.36,.95,.14],color,.085);
    sphere(person,skin,-.35,.88,.18,.08);
    const arm=new THREE.Group();arm.position.set(.24,1.26,0);person.add(arm);
    const end=pose==='wave'?[.3,.38,.13]:[.34,-.16,.26];
    limb(arm,[0,0,0],[.16,.05,.08],color,.085);limb(arm,[.16,.05,.08],end,color,.075);
    sphere(arm,skin,...end,.09,1,1.25,.75);
    return {person,head,arm};
  }
  mesh(root,new THREE.CylinderGeometry(2.55,2.65,.18,64),'#e2d7f0',0,0,0);
  mesh(root,new THREE.CylinderGeometry(2.36,2.36,.018,64),'#f7f3fb',0,.1,0);
  const people=[
    character({x:-1.25,z:.3,color:'#9672c8',skin:'#ad754f',hair:'#30213f',yaw:.25}),
    character({x:1.15,z:.2,color:'#7fb7a3',skin:'#ce9569',hair:'#292335',long:true,yaw:-.25,pose:'talk'}),
  ];
  // Shared table: the job is collaboration, with tools between the people.
  mesh(root,new THREE.CylinderGeometry(.85,.85,.12,48),'#c3a2e6',0,.98,.5);
  mesh(root,new THREE.CylinderGeometry(.095,.16,.83,16),'#79618f',0,.52,.5);
  mesh(root,new THREE.CylinderGeometry(.45,.45,.06,32),'#79618f',0,.14,.5);
  const laptop=new THREE.Group();laptop.position.set(-.15,1.06,.55);laptop.rotation.y=-.2;root.add(laptop);
  box(laptop,'#59446e',0,.015,0,.55,.035,.36);
  const screen=box(laptop,'#443354',0,.21,-.16,.55,.39,.035);screen.rotation.x=-.13;
  box(laptop,'#d5f1e6',0,.21,-.133,.47,.3,.01);
  for(let i=0;i<3;i++) box(laptop,i===0?'#a17bc9':'#84b8a7',-.04,.29-i*.07,-.122,.26-i*.04,.025,.012);
  box(root,'#fbf9fc',.42,1.06,.75,.28,.02,.3).rotation.y=.2;
  mesh(root,new THREE.CylinderGeometry(.07,.07,.16,16),'#f3c98f',.48,1.14,.36);
  // Friendly assistant with antenna and clearly non-human face.
  const bot=new THREE.Group();bot.position.set(0,1.78,-.7);root.add(bot);
  sphere(bot,'#bca1e1',0,0,0,.32,1,.9,.8);
  sphere(bot,'#3a2a50',0,.01,.23,.23,1,.62,.23);
  for(const x of [-.09,.09]) sphere(bot,'#cef6e5',x,.02,.282,.035,1,1.4,.5);
  limb(bot,[0,.25,0],[0,.43,0],'#9572c1',.025);sphere(bot,'#eec78f',0,.47,0,.06);
  for(const x of [-.39,.39]) sphere(bot,'#bca1e1',x,-.04,0,.075);
  mesh(root,new THREE.CylinderGeometry(.3,.36,.22,24),'#b295cd',-1.65,.23,-.85);
  limb(root,[-1.65,.33,-.85],[-1.65,1,-.85],'#568d79',.025);
  for(let i=0;i<5;i++) {
    const angle=i*2.4,leaf=sphere(root,i%2?'#89bba4':'#699d88',-1.65+Math.cos(angle)*.13,.55+i*.1,-.85+Math.sin(angle)*.13,.15,.55,1.65,.4);
    leaf.rotation.z=Math.sin(angle)*.6;
  }
  const cards=[];
  for(let i=0;i<3;i++) {
    const card=new THREE.Group();card.position.set(-.7+i*.7,2.55+(i===1?.13:0),-.7);root.add(card);
    box(card,['#d8c2ed','#bed6ec','#bfe0d0'][i],0,0,0,.46,.32,.06);
    for(let j=0;j<2;j++)box(card,'#fffafa',-.02,.055-j*.1,.036,.28-j*.07,.027,.015);
    card.rotation.z=(i-1)*-.12;cards.push(card);
  }
  if(variant==='consult') {people[0].person.rotation.y=.5;people[1].person.rotation.y=-.5;}
  root.rotation.y=-.12;
  return {root,people,bot,cards,materials};
}

export function mountCareerWorld({canvas,host,variant='work',onFailure}) {
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene();
  const world=buildCareerWorld(variant);scene.add(world.root);
  scene.add(new THREE.HemisphereLight('#fff8ef','#b6a0c8',2.3));
  const light=new THREE.DirectionalLight('#fff6e9',3.1);light.position.set(-3,6,5);light.castShadow=true;
  light.shadow.mapSize.set(1024,1024);Object.assign(light.shadow.camera,{left:-4,right:4,top:4,bottom:-4});light.shadow.normalBias=.04;scene.add(light);
  const fill=new THREE.DirectionalLight('#c4dbfa',1.6);fill.position.set(3,3,-2);scene.add(fill);
  const camera=new THREE.OrthographicCamera(-3.1,3.1,2.4,-2.4,.1,40);camera.position.set(4,3.8,7);camera.lookAt(0,1.1,0);
  let disposed=false,paused=false,visible=false,frame=0,time=0,last=0,px=0,py=0;
  function render(){if(!disposed)renderer.render(scene,camera);}
  function resize(){const {width,height}=host.getBoundingClientRect();if(!width||!height)return;const aspect=width/height;const halfH=Math.max(2.05,3/aspect);camera.left=-halfH*aspect;camera.right=halfH*aspect;camera.top=halfH;camera.bottom=-halfH;camera.updateProjectionMatrix();renderer.setSize(width,height,false);render();}
  function tick(now){frame=0;if(disposed||paused||!visible||document.hidden){last=0;return;}time+=last?Math.min((now-last)/1000,.05):0;last=now;
    world.people.forEach((p,i)=>{p.head.rotation.z=Math.sin(time*.8+i)*.045;p.arm.rotation.z=Math.sin(time*1.5+i)*.12;p.person.position.y=.13+Math.sin(time*1.1+i)*.012;});
    world.bot.position.y=1.78+Math.sin(time*1.2)*.065;world.bot.rotation.y=Math.sin(time*.6)*.15;
    world.cards.forEach((c,i)=>{c.position.y=2.55+(i===1?.13:0)+Math.sin(time*.9+i)*.04;});
    world.root.rotation.y+=(-.12+px*.12-world.root.rotation.y)*.05;world.root.rotation.x+=(py*.035-world.root.rotation.x)*.05;
    render();frame=requestAnimationFrame(tick);
  }
  function sync(){cancelAnimationFrame(frame);frame=0;last=0;if(!disposed&&!paused&&visible&&!document.hidden)frame=requestAnimationFrame(tick);else render();}
  const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync();});observer.observe(host);
  const sizeObserver=new ResizeObserver(resize);sizeObserver.observe(host);
  const pointer=e=>{if(paused)return;const r=host.getBoundingClientRect();px=(e.clientX-r.left)/r.width-.5;py=(e.clientY-r.top)/r.height-.5;};
  const leave=()=>{px=0;py=0;};
  const lost=e=>{e.preventDefault();cancelAnimationFrame(frame);onFailure?.();};
  host.addEventListener('pointermove',pointer,{passive:true});host.addEventListener('pointerleave',leave);
  canvas.addEventListener('webglcontextlost',lost);document.addEventListener('visibilitychange',sync);resize();
  return {setPaused(value){paused=value;sync();},dispose(){if(disposed)return;disposed=true;cancelAnimationFrame(frame);observer.disconnect();sizeObserver.disconnect();host.removeEventListener('pointermove',pointer);host.removeEventListener('pointerleave',leave);canvas.removeEventListener('webglcontextlost',lost);document.removeEventListener('visibilitychange',sync);const geometries=new Set();world.root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);});geometries.forEach(g=>g.dispose());world.materials.forEach(m=>m.dispose());renderer.dispose();renderer.forceContextLoss();}};
}
