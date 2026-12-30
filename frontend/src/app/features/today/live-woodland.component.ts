import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, ViewChild, computed, effect, inject, input, signal } from '@angular/core';
import type { WoodlandState } from './world-state';
import type { WoodlandWorld } from './woodland-world';

@Component({selector:'app-live-woodland',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,templateUrl:'./live-woodland.component.html',styleUrl:'./live-woodland.component.css'})
export class LiveWoodlandComponent implements AfterViewInit,OnDestroy {
 state=input.required<WoodlandState>(); paused=input(false);
 status=signal<'loading'|'webgl'|'fallback'>('loading');
 reduce=signal(false);wave=signal(false);private greeting=0;private waveTimer?:ReturnType<typeof setTimeout>;
 still=computed(()=>this.paused()||this.reduce()||!this.visibleSignal());
 private visibleSignal=signal(true);
 @ViewChild('surface',{static:true}) private surface!:ElementRef<HTMLCanvasElement>;
 private host=inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
 private zone=inject(NgZone);
 private engine?:WoodlandWorld;
 private observer?:IntersectionObserver;
 private resizeObserver?:ResizeObserver;
 private media?:MediaQueryList;
 private region?:HTMLElement;
 private visible=true;
 private destroyed=false;
 constructor(){
  effect(()=>{const state=this.state(),paused=this.paused(),reduce=this.reduce();
   if(state.greet!==this.greeting){this.greeting=state.greet;clearTimeout(this.waveTimer);this.wave.set(!paused&&!reduce);this.waveTimer=setTimeout(()=>this.wave.set(false),1200);}
   this.zone.runOutsideAngular(()=>{const run=this.canRun(paused,reduce);this.engine?.setRunning(run);this.engine?.setState(state,run);});
  });
 }
 private canRun(paused=this.paused(),reduce=this.reduce()){return !paused&&!reduce&&!document.hidden&&this.visible;}
 private size=()=>{const {width,height}=this.host.getBoundingClientRect();this.engine?.resize(width,height);};
 private sync=()=>{this.engine?.setRunning(this.canRun());this.zone.run(()=>this.visibleSignal.set(this.visible&&!document.hidden));};
 private mediaChange=()=>{this.zone.run(()=>this.reduce.set(!!this.media?.matches));this.sync();};
 private pointer=(e:PointerEvent)=>{
  if(!this.canRun()||e.pointerType==='touch')return;
  const r=this.host.getBoundingClientRect();
  this.engine?.point((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);
 };
 private leave=()=>this.engine?.point(0,0);
 private failure=(e:Event)=>{e.preventDefault();this.useFallback();};
 private useFallback(){
  this.surface.nativeElement.removeEventListener('webglcontextlost',this.failure);
  this.engine?.dispose();this.engine=undefined;
  if(!this.destroyed)this.zone.run(()=>this.status.set('fallback'));
 }
 ngAfterViewInit(){
  this.zone.runOutsideAngular(async()=>{
   this.media=matchMedia('(prefers-reduced-motion: reduce)');this.mediaChange();this.media.addEventListener('change',this.mediaChange);
   this.region=this.host.closest<HTMLElement>('.scene')??this.host;
   this.region.addEventListener('pointermove',this.pointer,{passive:true});this.region.addEventListener('pointerleave',this.leave);
   document.addEventListener('visibilitychange',this.sync);
   this.observer=new IntersectionObserver(entries=>{this.visible=entries.some(x=>x.isIntersecting);this.sync();},{threshold:.01});
   this.observer.observe(this.host);
   this.resizeObserver=new ResizeObserver(this.size);this.resizeObserver.observe(this.host);
   const canvas=this.surface.nativeElement;
   try{
    const {WoodlandWorld}=await import('./woodland-world');
    if(this.destroyed)return;
    this.engine=new WoodlandWorld(canvas,this.state());
    canvas.addEventListener('webglcontextlost',this.failure);
    this.size();this.sync();this.zone.run(()=>this.status.set('webgl'));
   }catch(error){console.warn('TaskFlow: using the lightweight woodland renderer.',error);this.useFallback();}
  });
 }
 ngOnDestroy(){
  this.destroyed=true;clearTimeout(this.waveTimer);this.observer?.disconnect();this.resizeObserver?.disconnect();this.media?.removeEventListener('change',this.mediaChange);
  this.region?.removeEventListener('pointermove',this.pointer);this.region?.removeEventListener('pointerleave',this.leave);
  document.removeEventListener('visibilitychange',this.sync);
  this.surface.nativeElement.removeEventListener('webglcontextlost',this.failure);this.engine?.dispose();
 }
}
