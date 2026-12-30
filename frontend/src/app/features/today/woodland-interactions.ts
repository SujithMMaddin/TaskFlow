import * as T from 'three';
export type ObjectKind='pip'|'tree'|'fern'|'rock'|'flower'|'grass'|'terrain'|'hill'|'water'|'camp'|'fire'|'bridge'|'sanctuary'|'summit'|'gate'|'trail'|'lantern'|'seal'|'waypoint'|'firefly';
const messages:Record<ObjectKind,string>={
 pip:'Pip says hello!',tree:'The woodland rustles.',fern:'A small fern unfurls.',rock:'A little stone shifts.',flower:'The flower awakens.',grass:'A breeze ripples through the grass.',
 terrain:'Follow the trail.',hill:'There is more beyond the horizon.',water:'Ripples spread across the water.',camp:'The campsite welcomes you.',fire:'The campfire dances.',
 bridge:'The bridge responds with a warm glow.',sanctuary:'The sanctuary answers.',summit:'The summit marker gleams.',gate:'Your tasks light the way through.',trail:'The way forward is glowing.',lantern:'A wayfinding lantern lights up.',seal:'A moment worth celebrating.',waypoint:'A little waypoint glows.',firefly:'A firefly darts away.'
};
type Effect={mesh?:T.Object3D;scale?:T.Vector3;instance?:T.InstancedMesh;index?:number;matrix?:T.Matrix4;ring:T.Mesh<T.RingGeometry,T.MeshBasicMaterial>;motes:T.Points<T.BufferGeometry,T.PointsMaterial>;origin:T.Vector3;age:number;kind:ObjectKind};
const clamp=T.MathUtils.clamp;
export class WoodlandInteractions {
 private ray=new T.Raycaster();
 private effect?:Effect;
 private temp=new T.Matrix4();
 private scale=new T.Vector3();
 constructor(private scene:T.Scene,private camera:T.Camera){}
 private kind(o:T.Object3D):ObjectKind{
  let item:T.Object3D|null=o;
  while(item){if(item.userData['kind'])return item.userData['kind'] as ObjectKind;item=item.parent;}
  return 'terrain';
 }
 pick(x:number,y:number,pip?:T.Group):{hit:T.Intersection;kind:ObjectKind;pipPart?:'head'|'hands'|'face'|'body'}|undefined{
  this.ray.setFromCamera(new T.Vector2(x,y),this.camera);
  this.ray.params.Points={threshold:.10};
  const hit=this.ray.intersectObjects(this.scene.children,true).find(h=>{if(!(h.object instanceof T.Mesh||h.object instanceof T.Points))return false;let o:T.Object3D|null=h.object;while(o){if(!o.visible||o.userData['pickIgnore'])return false;o=o.parent;}return true;});
  if(!hit)return;
  const kind=this.kind(hit.object);
  if(kind==='pip'&&pip){
   const p=pip.worldToLocal(hit.point.clone());
   return {hit,kind,pipPart:p.y>1.15?'head':Math.abs(p.x)>.45?'hands':p.z>.49&&p.y>.47?'face':'body'};
  }
  return {hit,kind};
 }
 react(hit:T.Intersection,kind:ObjectKind,animate:boolean){
  this.clear();
  if(!animate)return messages[kind];
  if(kind==='pip')return messages[kind];
  const watery=kind==='water',plant=['tree','fern','grass','flower'].includes(kind);
  const color=watery?0xa7e8df:plant?0xc9e8a2:kind==='fire'?0xffa851:0xffd58b;
  const distance=clamp(hit.distance/10,.65,2);
  const ring=new T.Mesh(new T.RingGeometry(.9,1,36),new T.MeshBasicMaterial({color,transparent:true,opacity:.95,side:T.DoubleSide,depthWrite:false}));
  ring.userData['pickIgnore']=true;ring.position.copy(hit.point);ring.position.y+=.045;
  // Water/ground rings lie flat; for tall objects orient to the clicked surface.
  if(watery||kind==='terrain'||kind==='trail')ring.rotation.x=-Math.PI/2;
  else ring.quaternion.copy(this.camera.quaternion);
  ring.scale.setScalar(.16*distance);this.scene.add(ring);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(new Float32Array(18*3),3));
  const motes=new T.Points(geo,new T.PointsMaterial({color,size:.065*distance,transparent:true,opacity:1,depthWrite:false,blending:T.AdditiveBlending}));
  motes.position.copy(hit.point);motes.frustumCulled=false;motes.userData['pickIgnore']=true;this.scene.add(motes);
  const e:Effect={ring,motes,origin:hit.point.clone(),age:0,kind};
  // Never deform large terrain/water planes or the sky. Local instance transforms affect only the chosen object.
  if(!['terrain','water','hill','trail','gate','seal','firefly'].includes(kind)&&hit.object instanceof T.Mesh){
   if(hit.object instanceof T.InstancedMesh&&hit.instanceId!==undefined){
    e.instance=hit.object;e.index=hit.instanceId;e.matrix=new T.Matrix4();e.instance.getMatrixAt(e.index,e.matrix);
   }else{
    let root:T.Object3D=hit.object;
    if(plant){while(root.parent&&root.parent!==this.scene&&root.parent.userData['kind']===kind)root=root.parent;}
    e.mesh=root;e.scale=root.scale.clone();
   }
  }
  this.effect=e;
  return messages[kind];
 }
 update(dt:number){
  const e=this.effect;if(!e)return;
  e.age+=dt;const t=e.age/1.20;if(t>=1){this.clear();return;}
  const pulse=Math.sin(Math.PI*t),shiver=Math.sin(t*7*Math.PI)*pulse;
  const strength=e.kind==='fire'?.4:e.kind==='rock'?.14:.15;
  if(e.mesh&&e.scale){e.mesh.scale.set(e.scale.x*(1+strength*shiver),e.scale.y*(1+strength*pulse),e.scale.z*(1+strength*shiver));}
  if(e.instance&&e.matrix&&e.index!==undefined){
   this.scale.set(1+strength*shiver,1+strength*pulse,1+strength*shiver);this.temp.copy(e.matrix).scale(this.scale);
   e.instance.setMatrixAt(e.index,this.temp);e.instance.instanceMatrix.needsUpdate=true;
  }
  e.ring.scale.setScalar(.15+t*(e.kind==='water'?1.65:.85));e.ring.material.opacity=(1-t)*.85;
  e.motes.material.opacity=(1-t)*(e.kind==='water'?.55:1);
  const attr=e.motes.geometry.getAttribute('position') as T.BufferAttribute;
  for(let i=0;i<attr.count;i++){
   const angle=i*2.4,spread=t*(.25+(i%7)*.11);
   attr.setXYZ(i,Math.cos(angle)*spread,t*(.38+(i%5)*.12)-t*t*.30,Math.sin(angle)*spread);
  }
  attr.needsUpdate=true;
 }
 clear(){
  const e=this.effect;if(!e)return;
  if(e.mesh&&e.scale)e.mesh.scale.copy(e.scale);
  if(e.instance&&e.matrix&&e.index!==undefined){e.instance.setMatrixAt(e.index,e.matrix);e.instance.instanceMatrix.needsUpdate=true;}
  this.scene.remove(e.ring,e.motes);e.ring.geometry.dispose();e.ring.material.dispose();e.motes.geometry.dispose();e.motes.material.dispose();this.effect=undefined;
 }
}
