// The journey is independent of permanent XP chapters. All props are real meshes.
import * as T from 'three';
import type { JourneyStage } from './world-state';

const clamp=T.MathUtils.clamp;
const lerp=T.MathUtils.lerp;
const goal:Record<JourneyStage,{gate:number;trail:number;arrival:number}>={
 departure:{gate:0,trail:0,arrival:0},
 travelling:{gate:1,trail:1,arrival:0},
 arrival:{gate:1,trail:1,arrival:1},
 rest:{gate:.85,trail:.18,arrival:0}
};
export class WoodlandJourney {
 readonly root=new T.Group();
 private doors:T.Group[]=[];
 private gems:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[];
 private path:T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
 private pathCount=0;
 private seal:T.Group;
 private sealMaterial=new T.MeshBasicMaterial({color:0xffd36f,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending});
 private halo:T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>;
 private rings:T.Mesh<T.RingGeometry,T.MeshBasicMaterial>[]=[];
 private celebration:T.Points<T.BufferGeometry,T.PointsMaterial>;
 private particles:number[]=[];
 private light=new T.PointLight(0xffdc91,0,7,2);
 private gateAmount=0;
 private trailAmount=0;
 private arrivalAmount=0;
 private celebrationAge=6;
 private lastStage:JourneyStage;
 private spin=0;
 private tint=new T.Color();
 private trailColor=new T.Color(0x83dcb1);
 private accentColor=new T.Color();
 private goldColor=new T.Color(0xffd36f);
 private restColor=new T.Color(0x8a9b6a);
 private readonly origin:T.Vector3;
 constructor(scene:T.Scene,pathX:(z:number)=>number,heightAt:(x:number,z:number)=>number,stage:JourneyStage){
  this.lastStage=stage;
  this.root.name='Journey wayfinding';this.root.userData['kind']='waypoint';scene.add(this.root);
  const g=goal[stage];this.gateAmount=g.gate;this.trailAmount=g.trail;this.arrivalAmount=g.arrival;
  const wood=new T.MeshStandardMaterial({color:0x75563b,roughness:.78,metalness:.03});
  const limestone=new T.MeshStandardMaterial({color:0xa4ab8f,roughness:.9,flatShading:true});
  const trim=new T.MeshStandardMaterial({color:0xb88d56,roughness:.55,metalness:.24});
  const box=new T.BoxGeometry(1,1,1);
  const mesh=<G extends T.BufferGeometry,M extends T.Material>(parent:T.Object3D,geo:G,mat:M,x:number,y:number,z:number,sx=1,sy=1,sz=1)=>{
   const obj=new T.Mesh(geo,mat);obj.position.set(x,y,z);obj.scale.set(sx,sy,sz);
   obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj;
  };
  // A carved threshold at the near end of every chapter; rest of the world stays recognizable.
  const z=.85,x=pathX(z),y=Math.max(-.12,heightAt(x,z));
  this.origin=new T.Vector3(x,y,z);
  const gate=new T.Group();gate.position.copy(this.origin);gate.userData['kind']='gate';gate.visible=stage==='departure';this.root.add(gate);
  for(const side of [-1,1]){
   const xx=side*1.06;
   mesh(gate,box,limestone,xx,.1,0,.48,.23,.52);
   mesh(gate,box,wood,xx,.72,0,.23,1.23,.26);
   mesh(gate,box,trim,xx,1.3,0,.34,.1,.37);
   const cap=mesh(gate,new T.OctahedronGeometry(.19),limestone,xx,1.47,0);cap.rotation.y=Math.PI/4;
   // Hinged lattice doors physically swing aside when the task begins.
   const hinge=new T.Group();hinge.position.set(xx,.51,0);gate.add(hinge);
   for(let r=0;r<3;r++)mesh(hinge,box,wood,-side*.47,r*.29,0,.96,.10,.10);
   for(let c=0;c<3;c++)mesh(hinge,box,trim,-side*(.15+c*.29),.28,0,.045,.68,.055);
   const brace=mesh(hinge,box,wood,-side*.47,.27,.03,1.06,.055,.07);brace.rotation.z=side*.52;
   this.doors.push(hinge);
  }
  // Glowing stepping ribbon follows the actual terrain, not a screen overlay.
  const positions:number[]=[],indices:number[]=[];
  const n=30;
  for(let i=0;i<=n;i++){
   const zz=5-i*4.15/n,xx=pathX(zz),yy=Math.max(-.13,heightAt(xx,zz))+.035;
   positions.push(xx-.34,yy,zz,xx+.34,yy,zz);
   if(i<n){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  const ribbon=new T.BufferGeometry();ribbon.setAttribute('position',new T.Float32BufferAttribute(positions,3));ribbon.setIndex(indices);ribbon.computeVertexNormals();
  this.pathCount=indices.length;
  this.path=mesh(this.root,ribbon,new T.MeshBasicMaterial({color:0x83dcb1,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide}),0,0,0);
  this.path.castShadow=false;this.path.userData['kind']='trail';this.path.renderOrder=1;
  // Each waypoint lights in sequence, visually mapping the journey.
  const gemGeometry=new T.OctahedronGeometry(.16);
  for(let i=0;i<5;i++){
   const zz=2.7-i*.62,xx=pathX(zz)+(i%2?-1.25:-.75),yy=Math.max(-.13,heightAt(xx,zz));
   const marker=new T.Group();marker.position.set(xx,yy,zz);marker.userData['kind']='lantern';this.root.add(marker);
   mesh(marker,new T.CylinderGeometry(.18,.25,.15,6),limestone,0,.075,0);
   mesh(marker,new T.CylinderGeometry(.055,.09,.45,6),wood,0,.31,0);
   mesh(marker,new T.CylinderGeometry(.17,.12,.09,6),trim,0,.55,0);
   const gem=mesh(marker,gemGeometry,new T.MeshStandardMaterial({color:0x8e9b79,emissive:0x284331,emissiveIntensity:.1,roughness:.38,metalness:.2}),0,.70,0);
   this.gems.push(gem);
  }
  // Achievement seal rises over the open threshold and emits rings & confetti-like motes.
  this.seal=new T.Group();this.seal.position.set(x,y+1.86,z);this.seal.userData['kind']='seal';this.root.add(this.seal);
  const central=mesh(this.seal,new T.OctahedronGeometry(.31,0),this.sealMaterial,0,0,0);central.castShadow=false;
  this.halo=mesh(this.seal,new T.TorusGeometry(.51,.024,8,40),new T.MeshBasicMaterial({color:0xffe2a5,transparent:true,opacity:0,depthWrite:false}),0,0,0);
  this.halo.castShadow=false;this.halo.rotation.y=.3;
  this.light.position.set(x,y+1.7,z+.25);this.root.add(this.light);
  for(let i=0;i<3;i++){
   const ring=mesh(this.root,new T.RingGeometry(.94,1,42),new T.MeshBasicMaterial({color:0xffd98a,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide}),x,y+.10,z);
   ring.rotation.x=-Math.PI/2;ring.castShadow=false;ring.userData['pickIgnore']=true;this.rings.push(ring);
  }
  const count=64;
  const position=new Float32Array(count*3);
  for(let i=0;i<count;i++){const angle=i*2.39996,rad=.5+(i%9)*.19;this.particles.push(Math.cos(angle)*rad, .7+(i%7)*.29, Math.sin(angle)*rad);}
  const particleGeometry=new T.BufferGeometry();particleGeometry.setAttribute('position',new T.BufferAttribute(position,3));
  this.celebration=new T.Points(particleGeometry,new T.PointsMaterial({color:0xffd77d,size:.105,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending}));
  this.celebration.frustumCulled=false;this.celebration.userData['pickIgnore']=true;this.root.add(this.celebration);
  this.update(stage,0,0,false);
 }
 update(stage:JourneyStage,time:number,dt:number,animate:boolean){
  const desired=goal[stage];
  if(stage!==this.lastStage){if(stage==='arrival')this.celebrationAge=0;this.lastStage=stage;}
  const a=animate?(dt?1-Math.exp(-dt*3.1):0):1;
  this.gateAmount=lerp(this.gateAmount,desired.gate,a);
  this.trailAmount=lerp(this.trailAmount,desired.trail,a);
  this.arrivalAmount=lerp(this.arrivalAmount,desired.arrival,a);
  this.celebrationAge+=dt;this.spin+=dt;
  this.doors.forEach((door,i)=>door.rotation.y=(i===0?1:-1)*this.gateAmount*1.48);
  this.tint.copy(this.trailColor).lerp(this.goldColor,this.arrivalAmount);
  if(stage==='rest')this.tint.lerp(this.restColor,.8);
  this.path.material.color.copy(this.tint);this.path.material.opacity=this.trailAmount*(.48+.18*Math.sin(time*2));
  this.path.visible=this.trailAmount>.015&&stage!=='arrival';
  this.path.geometry.setDrawRange(0,Math.min(this.pathCount,Math.floor(this.trailAmount*this.pathCount/6)*6));
  this.gems.forEach((gem,i)=>{
   if(gem.parent)gem.parent.visible=stage!=='arrival';
   const value=clamp(this.trailAmount*6-i,0,1);
   gem.material.color.set(0x8e9b79).lerp(this.tint,value);
   gem.material.emissive.copy(this.tint);gem.material.emissiveIntensity=.1+value*(.9+this.arrivalAmount*1.35);
   gem.rotation.y=animate?time*.35+i*.2:0;
  });
  this.seal.visible=this.arrivalAmount>.02&&stage!=='arrival';
  this.seal.scale.setScalar(.45+this.arrivalAmount*.55);this.seal.position.y=this.origin.y+1.66+this.arrivalAmount*.60+Math.sin(time*2)*.08;
  this.seal.rotation.y=this.spin*.7;this.sealMaterial.opacity=this.arrivalAmount*.9;this.halo.material.opacity=this.arrivalAmount*.85;
  this.light.color.copy(this.tint);this.light.intensity=this.trailAmount*3+this.arrivalAmount*12;
  const t=this.celebrationAge;
  this.rings.forEach((ring,i)=>{
   const f=clamp((t-i*.23)/1.6,0,1);
   ring.visible=animate&&stage==='arrival'&&t>=i*.23&&f<1;
   ring.scale.setScalar(.25+f*3.6);ring.material.opacity=(1-f)*.7;
  });
  const effect=animate&&stage==='arrival'&&t<3;
  this.celebration.visible=effect;this.celebration.material.opacity=effect?Math.min(1,t*4)*(1-t/3):0;
  if(effect){
   const attr=this.celebration.geometry.getAttribute('position') as T.BufferAttribute;
   for(let i=0;i<attr.count;i++){
    const s=i*3,spread=.4+t*.9;
    attr.setXYZ(i,this.origin.x+this.particles[s]*spread,this.origin.y+.8+this.particles[s+1]*t-.55*t*t,this.origin.z+this.particles[s+2]*spread);
   }
   attr.needsUpdate=true;
  }
 }
 setAccent(color:T.ColorRepresentation,a:number){this.trailColor.lerp(this.accentColor.set(color),a);}
 burst(){this.celebrationAge=0;}
 // Resources are owned/disposed by WoodlandWorld's scene traversal.
 get travel(){return this.gateAmount;}
 get arrival(){return this.arrivalAmount;}
}
