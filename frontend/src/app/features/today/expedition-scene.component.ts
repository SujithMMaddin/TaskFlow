import { Component, OnDestroy, ChangeDetectionStrategy, input, output, computed, effect, signal, ElementRef, inject, NgZone } from '@angular/core';
import { gsap } from 'gsap';
import type { TodayData } from './expedition-api.service';
import type { SceneChange } from './expedition-state.service';
import { LiveWoodlandComponent } from './live-woodland.component';
import { JOURNEY_LOCATIONS } from './world-state';
import type { WoodlandMood, WoodlandState, WoodlandPhase, JourneyStage, WorldTheme, WorldAccent } from './world-state';
export const CHAPTERS=[
 {name:'Trailhead',xp:0},{name:'Wayfinder',xp:30},
 {name:'Woodland Keeper',xp:80},{name:'Beyond the Horizon',xp:160}
];
@Component({
 selector:'app-expedition-scene',standalone:true,imports:[LiveWoodlandComponent],changeDetection:ChangeDetectionStrategy.OnPush,
 templateUrl:'./expedition-scene.component.html',styleUrl:'./expedition-scene.component.css'
})
export class ExpeditionSceneComponent implements OnDestroy {
 data=input.required<TodayData>();change=input<SceneChange|null>(null);greeting=input.required<string>();compact=input(false);stale=input(false);
 theme=input<WorldTheme>('dark');accent=input<WorldAccent>('sage');paused=input(false);
 viewJourney=output<void>();retry=output<void>();
 private host=inject<ElementRef<HTMLElement>>(ElementRef);private zone=inject(NgZone);
 private previous?:{chapter:number;id:number;active:number;completed:number};private timer?:ReturnType<typeof setTimeout>;private animation?:gsap.core.Tween;
 private celebrate=signal(false);private unlocked=signal(false);private started=signal(false);private taskVisit=signal<{stage:JourneyStage;label:string}|null>(null);private visitTimer?:ReturnType<typeof setTimeout>;private greetNonce=signal(0);
 private lastCompact=true;private hintTimer?:ReturnType<typeof setTimeout>;
 readonly hint=signal('');
 chapters=CHAPTERS;
 xp=computed(()=>this.data().xp);
 chapterIndex=computed(()=>CHAPTERS.reduce((a,c,i)=>this.xp()>=c.xp?i:a,0));
 chapter=computed(()=>CHAPTERS[this.chapterIndex()]);
 next=computed(()=>CHAPTERS[this.chapterIndex()+1]);
 progress=computed(()=>{const n=this.next(),c=this.chapter();return n?Math.round((this.xp()-c.xp)/(n.xp-c.xp)*100):100;});
 phase=computed<WoodlandPhase>(()=>this.data().active>0?'active':this.data().open>0?'ready':'clear');
 // Individual journey follows work; chapter continues to follow server-confirmed XP.
 stage=computed<JourneyStage>(()=>this.taskVisit()?.stage??(this.phase()==='active'?'travelling':this.phase()==='ready'?'departure':this.data().tasksCompletedToday>0?'arrival':'rest'));
 location=computed(()=>JOURNEY_LOCATIONS[this.stage()]);
 visitLabel=computed(()=>this.taskVisit()?.label??'');
 focus=computed(()=>this.data().tasks[0]);
 overdue=computed(()=>this.data().overdue??0);
 status=computed(()=>this.phase()==='clear'&&!this.taskVisit()?'All clear today':this.stage()==='arrival'?'Milestone reached':this.stage()==='travelling'?'On the trail':'Ready for the next step');
 storyText=computed(()=>{
  if(this.taskVisit()?.stage==='arrival')return 'A milestone reached · the next journey awaits';
  switch(this.stage()){
   case 'departure':return 'Begin a task to head out from camp';
   case 'travelling':return 'Cross the river and follow the mountain trail';
   case 'arrival':return 'A new milestone above the woodland';
   default:return 'A quiet clearing to rest and plan';
  }
 });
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
 worldState=computed<WoodlandState>(()=>({chapter:this.chapterIndex(),phase:this.phase(),stage:this.stage(),theme:this.theme(),accent:this.accent(),mood:this.mood(),revision:this.change()?.id??0,delta:this.change()?.delta??0,greet:this.greetNonce(),compact:this.compact()}));
 constructor(){
  effect(()=>{
   const compact=this.compact();
   if(!compact&&this.lastCompact){this.greetNonce.update(n=>n+1);this.showHint('Pip · Hello, adventurer!');}
   this.lastCompact=compact;
  });
  effect(()=>{
   const current={chapter:this.chapterIndex(),id:this.change()?.id??0,active:this.data().active,completed:this.data().tasksCompletedToday};
   const previous=this.previous,event=this.change();this.previous=current;
   if(!previous)return;
   const newEvent=current.id!==previous.id;
   const explicit=newEvent&&event?.cause?.kind==='task'?event.cause.status:undefined;
   const started=newEvent&&(event?.delta??0)>=0&&(explicit==='in_progress'||(!explicit&&current.active>previous.active));
   const arrived=newEvent&&(explicit==='done'||(!event?.cause&&(event?.delta??0)>0&&current.completed>previous.completed));
   if(explicit||arrived){
    clearTimeout(this.visitTimer);
    const stage:JourneyStage=arrived?'arrival':explicit==='in_progress'?'travelling':'departure';
    this.taskVisit.set({stage,label:event?.label??'Task updated'});
    // Let the changed task reach its location even when another task is waiting.
    // Then return to the real agenda, without awarding XP for animation.
    this.visitTimer=setTimeout(()=>this.taskVisit.set(null),9000);
   }else if(newEvent&&(event?.delta??0)<0){
    clearTimeout(this.visitTimer);this.taskVisit.set(null);
   }

   if(current.chapter>previous.chapter||newEvent&&(event?.delta??0)>0||started){
    clearTimeout(this.timer);this.unlocked.set(current.chapter>previous.chapter);this.started.set(started);this.celebrate.set(true);
    this.hint.set('');clearTimeout(this.hintTimer);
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
 showHint(message:string){
  clearTimeout(this.hintTimer);this.hint.set(message);
  this.hintTimer=setTimeout(()=>this.hint.set(''),3200);
 }
 ngOnDestroy(){clearTimeout(this.visitTimer);clearTimeout(this.timer);clearTimeout(this.hintTimer);this.animation?.progress(1).kill();}
}
