import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Observable, Subscription, shareReplay, tap } from 'rxjs';
import { ExpeditionApiService, Habit, HabitInput, TodayData } from './expedition-api.service';
export interface SceneChange { id:number; label:string; delta:number; }
@Injectable({providedIn:'root'})
export class ExpeditionStateService {
 private api=inject(ExpeditionApiService);
 private destroy=inject(DestroyRef);
 private request?:Subscription;
 private queuedLabel='';
 private sequence=0;
 private channel?:BroadcastChannel;
 readonly data=signal<TodayData|null>(null);
 readonly loading=signal(true);
 readonly error=signal('');
 readonly change=signal<SceneChange|null>(null);
 constructor(){
  const refreshVisible=()=>{if(!document.hidden&&!this.loading())this.refresh();};
  if(typeof BroadcastChannel!=='undefined'){
   this.channel=new BroadcastChannel('taskflow-expedition-v2');
   this.channel.onmessage=()=>this.refresh();
  }
  window.addEventListener('focus',refreshVisible);
  document.addEventListener('visibilitychange',refreshVisible);
  const timer=setInterval(refreshVisible,60000);
  this.destroy.onDestroy(()=>{clearInterval(timer);window.removeEventListener('focus',refreshVisible);document.removeEventListener('visibilitychange',refreshVisible);this.channel?.close();this.request?.unsubscribe();});
 }
 refresh(label?:string){
  if(label)this.queuedLabel=label;
  this.request?.unsubscribe();this.loading.set(true);this.error.set('');
  this.request=this.api.today().subscribe({
   next:d=>{
    const previous=this.data(),cause=this.queuedLabel;this.queuedLabel='';
    this.data.set(d);this.loading.set(false);
    if(previous && (cause||previous.xp!==d.xp||previous.active!==d.active||previous.overdue!==d.overdue||previous.open!==d.open||previous.future!==d.future||previous.unscheduled!==d.unscheduled||previous.tasks[0]?.id!==d.tasks[0]?.id||previous.day!==d.day)){
     this.change.set({id:++this.sequence,label:cause||'Expedition updated',delta:d.xp-previous.xp});
    }
   },
   error:e=>{this.loading.set(false);this.error.set(e?.error?.message||'Expedition refresh failed. Retry to see current progress.');}
  });
 }
 changed(label:string){this.refresh(label);this.channel?.postMessage('refresh');}
 // Continue an already-submitted mutation across route changes, and notify only
 // after the server confirms the write. No client-side XP calculations.
 track<T>(request:Observable<T>,label:(value:T)=>string){return request.pipe(tap(value=>this.changed(label(value))),shareReplay({bufferSize:1,refCount:false}));}
 createHabit(input:HabitInput){return this.track(this.api.createHabit(input),h=>'Habit added: '+h.name);}
 record(h:Habit,day:string,value:number){return this.track(this.api.record(h.id,day,value),v=>v.name+(v.value>=v.target?' · target reached':' · progress updated'));}
 archive(h:Habit){return this.track(this.api.archive(h.id),()=>h.name+' · archived');}
}
