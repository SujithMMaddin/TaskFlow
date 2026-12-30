import { Component, ChangeDetectionStrategy, effect, inject, input, output, signal } from '@angular/core';
import { TaskApiService, Status, Task, StatusHistoryPage } from './task-api.service';

export function browserTimeZone(){
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone==='UTC'||/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+$/.test(zone)?zone:'UTC';
}

@Component({
  selector:'app-status-history',
  standalone:true,
  changeDetection:ChangeDetectionStrategy.OnPush,
  templateUrl:'./status-history.component.html',
  styleUrl:'./status-history.component.css'
})
export class StatusHistoryComponent{
 private api=inject(TaskApiService);
 taskId=input<string|null>(null);day=input<string|null>(null);timeZone=input(browserTimeZone());
 refresh=input(0);busy=input(false);
 openTask=output<Pick<Task,'id'|'title'>>();
 page=signal(1);reload=signal(0);
 loading=signal(true);error=signal('');
 data=signal<StatusHistoryPage|null>(null);
 private lastTarget='';private lastRefresh=-1;
 constructor(){
   effect(onCleanup=>{
     const id=this.taskId(),day=this.day(),tz=this.timeZone(),refresh=this.refresh();
     this.reload(); const page=this.page();
     const target=id?'task:'+id:'day:'+day+':'+tz;
     if(target!==this.lastTarget||refresh!==this.lastRefresh){
       this.lastTarget=target;this.lastRefresh=refresh;
       this.data.set(null);
       if(page!==1){this.page.set(1);return;}
     }
     if(!id&&!day){this.loading.set(false);return;}
     this.loading.set(true);this.error.set('');
     const request=id?this.api.statusHistory(id,page):this.api.calendarStatusHistory(day!,tz,page);
     const sub=request.subscribe({next:r=>{
       const last=Math.max(1,r.pagination.totalPages);
       if(page>last){this.page.set(last);return;}
       this.data.set(r);this.loading.set(false);
     },error:e=>{this.error.set(e?.error?.message||'Could not load status history.');this.loading.set(false);}});
     onCleanup(()=>sub.unsubscribe());
   });
 }
 label(status:Status){return {todo:'To do',in_progress:'In progress',done:'Done'}[status];}
 timestamp(value:string){
   return new Intl.DateTimeFormat(undefined,{timeZone:this.timeZone(),...(this.day()?{}:{month:'short',day:'numeric',year:'numeric'}),hour:'numeric',minute:'2-digit',second:'2-digit'}).format(new Date(value));
 }
}
