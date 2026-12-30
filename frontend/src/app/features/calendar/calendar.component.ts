import { Component, ChangeDetectionStrategy, computed, effect, inject, input, output, signal, ElementRef, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Status, Priority, Task } from '../workspace/task-api.service';
import { StatusHistoryComponent, browserTimeZone } from '../workspace/status-history.component';
import { StatusMenuComponent } from '../workspace/status-menu.component';
import { gsap } from 'gsap';

interface Preview {id:string;title:string;status:Status;priority:Priority;}
interface Day {day:string;total:number;done:number;active:number;previews:Preview[];}
interface ActivityDay {day:string;total:number;completed:number;active:number;returned:number;}
interface CalendarData {days:Day[];unscheduled:number;activity:ActivityDay[];}
interface DayData {tasks:Task[];pagination:{page:number;total:number;limit:number;totalPages:number};}
const key=(d:Date)=>d.toISOString().slice(0,10);
const date=(s:string)=>new Date(s+'T12:00:00Z');
const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const format=(d:Date,opts:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(undefined,{...opts,timeZone:'UTC'}).format(d);
const plusDays=(d:Date,days:number)=>{const copy=new Date(d);copy.setUTCDate(copy.getUTCDate()+days);return copy;};
@Component({
 selector:'app-calendar',standalone:true,imports:[StatusMenuComponent,StatusHistoryComponent],
 changeDetection:ChangeDetectionStrategy.OnPush,templateUrl:'./calendar.component.html',styleUrl:'./calendar.component.css'
})
export class CalendarComponent implements OnDestroy {
 private http=inject(HttpClient);private host=inject(ElementRef<HTMLElement>);private tween?:gsap.core.Tween;private frame=0;
 refresh=input(0);busy=input(false);mutationError=input('');
 newTask=output<string|null>();edit=output<Task>();openPage=output<Pick<Task,'id'|'title'>>();statusChange=output<{task:Task;status:Status}>();
 readonly today=localToday();
 readonly timeZone=browserTimeZone();
 readonly month=signal(this.today.slice(0,7));
 readonly selected=signal<string>(''+this.today);
 readonly page=signal(1);
 readonly reload=signal(0);
 readonly overview=signal<CalendarData>({days:[],unscheduled:0,activity:[]});
 readonly detail=signal<DayData|null>(null);
 readonly loading=signal(true);readonly detailLoading=signal(true);
 readonly error=signal('');readonly detailError=signal('');
 readonly weekday=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
 readonly monthLabel=computed(()=>format(date(this.month()+'-01'),{month:'long',year:'numeric'}));
 readonly dayLabel=computed(()=>this.selected()==='undated'?'Unscheduled tasks':format(date(this.selected()),{weekday:'long',month:'long',day:'numeric'}));
 readonly range=computed(()=>{const first=date(this.month()+'-01'),next=new Date(first);next.setUTCMonth(next.getUTCMonth()+1);const last=plusDays(next,-1),offset=(first.getUTCDay()+6)%7,start=plusDays(first,-offset),length=Math.ceil((offset+last.getUTCDate())/7)*7;return {from:key(start),to:key(plusDays(start,length-1)),length};});
 readonly cells=computed(()=>{
  const days=new Map(this.overview().days.map(d=>[d.day,d]));
  const activity=new Map(this.overview().activity.map(d=>[d.day,d]));
  const start=date(this.range().from);
  return Array.from({length:this.range().length},(_,i)=>{const d=plusDays(start,i),day=key(d);return {day,n:d.getUTCDate(),inMonth:day.startsWith(this.month()),label:format(d,{weekday:'long',month:'long',day:'numeric',year:'numeric'}),data:days.get(day),activity:activity.get(day)};});
 });
 readonly monthActivity=computed(()=>this.overview().activity.filter(d=>d.day.startsWith(this.month())).reduce((n,d)=>n+d.total,0));
 readonly monthStats=computed(()=>this.overview().days.filter(d=>d.day.startsWith(this.month())).reduce((a,d)=>({total:a.total+d.total,done:a.done+d.done,active:a.active+d.active}),{total:0,done:0,active:0}));
 constructor(){
  effect(onCleanup=>{
   const {from,to}=this.range();const params={from,to,timeZone:this.timeZone};this.refresh();this.reload();
   this.loading.set(true);this.error.set('');
   const sub=this.http.get<CalendarData>('/api/tasks/calendar',{params}).subscribe({next:v=>{this.overview.set(v);this.loading.set(false);},error:e=>{this.error.set(e?.error?.message||'Calendar could not load.');this.loading.set(false);}});
   onCleanup(()=>sub.unsubscribe());
  });
  effect(onCleanup=>{
   const day=this.selected(),page=this.page();this.refresh();this.reload();
   this.detailLoading.set(true);this.detailError.set('');
   const sub=this.http.get<DayData>('/api/tasks/calendar/day',{params:{date:day,page}}).subscribe({next:v=>{
    const last=Math.max(1,v.pagination.totalPages);
    if(page>last){this.page.set(last);return;}
    this.detail.set(v);this.detailLoading.set(false);
   },error:e=>{this.detailError.set(e?.error?.message||'Tasks could not load.');this.detailLoading.set(false);}});
   onCleanup(()=>sub.unsubscribe());
  });
 }
 select(day:string){this.selected.set(day);this.page.set(1);this.detail.set(null);if(day!=='undated'&&day.slice(0,7)!==this.month()){this.overview.set({days:[],unscheduled:this.overview().unscheduled,activity:[]});this.month.set(day.slice(0,7));this.animate();}}
 changeMonth(delta:number){const d=date(this.month()+'-01');d.setUTCMonth(d.getUTCMonth()+delta);this.overview.set({days:[],unscheduled:this.overview().unscheduled,activity:[]});this.month.set(key(d).slice(0,7));this.select(this.month()+'-01');this.animate();}
 goToday(){this.select(this.today);}
 add(){this.newTask.emit(this.selected()==='undated'?null:this.selected());}
 retry(){this.reload.update(x=>x+1);}
 private animate(){
  cancelAnimationFrame(this.frame);this.tween?.kill();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  this.frame=requestAnimationFrame(()=>{const grid=this.host.nativeElement.querySelector('.calendar-grid');if(grid)this.tween=gsap.fromTo(grid,{autoAlpha:.65,y:5},{autoAlpha:1,y:0,duration:.28,ease:'power2.out',overwrite:true,clearProps:'opacity,visibility,transform'});});
 }
 ngOnDestroy(){cancelAnimationFrame(this.frame);this.tween?.kill();}
}
