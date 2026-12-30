import { Component, OnDestroy, ChangeDetectionStrategy, input, output, computed, effect, signal, ElementRef, inject, NgZone } from '@angular/core';
import { gsap } from 'gsap';
import type { TodayData } from './expedition-api.service';
import type { SceneChange } from './expedition-state.service';
import { LiveWoodlandComponent } from './live-woodland.component';
import type { WoodlandMood, WoodlandState, WoodlandPhase } from './world-state';
export const CHAPTERS=[
 {name:'The Campsite',xp:0},{name:'The Hidden Trail',xp:30},
 {name:'The Lost Sanctuary',xp:80},{name:'Beyond the Horizon',xp:160}
];
@Component({
 selector:'app-expedition-scene',standalone:true,imports:[LiveWoodlandComponent],changeDetection:ChangeDetectionStrategy.OnPush,
 templateUrl:'./expedition-scene.component.html',styleUrl:'./expedition-scene.component.css'
})
export class ExpeditionSceneComponent implements OnDestroy {
 data=input.required<TodayData>();change=input<SceneChange|null>(null);greeting=input.required<string>();compact=input(false);stale=input(false);
 viewJourney=output<void>();retry=output<void>();paused=signal(false);
 private host=inject<ElementRef<HTMLElement>>(ElementRef);private zone=inject(NgZone);
 private previous?:{chapter:number;id:number;active:number};private timer?:ReturnType<typeof setTimeout>;private animation?:gsap.core.Tween;
 private celebrate=signal(false);private unlocked=signal(false);private started=signal(false);private greetNonce=signal(0);
 chapters=CHAPTERS;
 xp=computed(()=>this.data().xp);
 chapterIndex=computed(()=>CHAPTERS.reduce((a,c,i)=>this.xp()>=c.xp?i:a,0));
 chapter=computed(()=>CHAPTERS[this.chapterIndex()]);
 next=computed(()=>CHAPTERS[this.chapterIndex()+1]);
 progress=computed(()=>{const n=this.next(),c=this.chapter();return n?Math.round((this.xp()-c.xp)/(n.xp-c.xp)*100):100;});
 phase=computed<WoodlandPhase>(()=>this.data().active>0?'active':this.data().open>0?'ready':'clear');
 focus=computed(()=>this.data().tasks[0]);
 overdue=computed(()=>this.data().overdue??0);
 status=computed(()=>this.phase()==='active'?'On the trail':this.phase()==='ready'?'Ready for the next step':'All clear today');
 workDetail=computed(()=>{
  const d=this.data();
  if(!d.open)return d.future||d.unscheduled?d.future+' upcoming · '+d.unscheduled+' unscheduled. Check future work.':'No due or active tasks. Take a breath.';
  return d.active+' in progress · '+d.queued+' waiting today';
 });
 mood=computed<WoodlandMood>(()=>this.celebrate()?'excited':this.overdue()>0?'sad':this.phase()==='active'?'focused':this.phase()==='clear'?'content':'curious');
 moodLabel=computed(()=>{
  switch(this.mood()){
   case 'excited':return this.unlocked()?'Pip · Chapter unlocked!':this.started()?'Pip · You’ve got this!':'Pip · Nice work!';
   case 'sad':return 'Pip · '+this.overdue()+' overdue. One step at a time.';
   case 'focused':return 'Pip · Let’s focus.';
   case 'content':return 'Pip · Enjoy the moment.';
   default:return 'Pip · Ready when you are.';
  }
 });
 worldState=computed<WoodlandState>(()=>({chapter:this.chapterIndex(),phase:this.phase(),mood:this.mood(),revision:this.change()?.id??0,delta:this.change()?.delta??0,greet:this.greetNonce(),compact:this.compact()}));
 constructor(){
  effect(()=>{
   const current={chapter:this.chapterIndex(),id:this.change()?.id??0,active:this.data().active};
   const previous=this.previous,event=this.change();this.previous=current;
   if(!previous)return;
   const newEvent=current.id!==previous.id;
   const started=newEvent&&(event?.delta??0)===0&&current.active>previous.active;
   if(current.chapter>previous.chapter||newEvent&&(event?.delta??0)>0||started){
    clearTimeout(this.timer);this.unlocked.set(current.chapter>previous.chapter);this.started.set(started);this.celebrate.set(true);
    this.timer=setTimeout(()=>{this.celebrate.set(false);this.unlocked.set(false);this.started.set(false);},4200);
   }else if(current.chapter<previous.chapter||newEvent&&(event?.delta??0)<0){
    clearTimeout(this.timer);this.celebrate.set(false);this.unlocked.set(false);this.started.set(false);
   }
   if(newEvent&&!this.paused()&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    this.zone.runOutsideAngular(()=>{
     this.animation?.kill();
     const element=this.host.nativeElement.querySelector('.scene-update');
     if(element)this.animation=gsap.fromTo(element,{opacity:.45,y:5},{opacity:1,y:0,duration:.38,ease:'power2.out',clearProps:'opacity,transform'});
    });
   }
  });
 }
 toggleMotion(){this.paused.update(p=>!p);if(this.paused())this.animation?.progress(1).kill();}
 greet(){this.greetNonce.update(v=>v+1);}
 ngOnDestroy(){clearTimeout(this.timer);this.animation?.progress(1).kill();}
}
