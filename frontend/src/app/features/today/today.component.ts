import { Component, ChangeDetectionStrategy, DestroyRef, inject, output, computed, signal } from '@angular/core';
import { HabitUnitSelectComponent } from './habit-unit-select.component';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { Habit, HabitInput } from './expedition-api.service';
import { ExpeditionStateService } from './expedition-state.service';
import { TaskApiService, Task } from '../workspace/task-api.service';

@Component({
 selector:'app-today',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
 imports:[FormsModule,DatePipe,HabitUnitSelectComponent],templateUrl:'./today.component.html',styleUrl:'./today.component.css'
})
export class TodayComponent {
 private api=inject(ExpeditionStateService);
 private taskApi=inject(TaskApiService);
 private destroyRef=inject(DestroyRef);
 newTask=output<string>();
 openTask=output<Task>();
 openBoard=output<void>();
 taskChanged=output<void>();
 data=this.api.data;
 loading=this.api.loading;
 saving=signal(false);
 localError=signal('');
 error=computed(()=>this.localError()||this.api.error());
 notice=signal('');
 formOpen=signal(false);
 draft:HabitInput={name:'',target:1,unit:'times'};
 completedHabits=computed(()=>this.data()?.habits.filter(h=>h.value>=h.target).length??0);
 weekMax=computed(()=>Math.max(5,...(this.data()?.week.map(d=>d.xp)??[])));
 weekXp=computed(()=>this.data()?.week.reduce((a,b)=>a+b.xp,0)??0);
 load(){this.localError.set('');this.api.refresh();}
 private mutate<T>(request:Observable<T>,message:string,onSuccess?:()=>void){
  if(this.saving()||this.loading())return;
  this.saving.set(true);this.localError.set('');this.notice.set('');
  request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
   next:()=>{this.saving.set(false);this.notice.set(message);onSuccess?.();},
   error:e=>{this.saving.set(false);this.localError.set(e?.error?.message||'Could not save your changes. Please retry.');}
  });
 }
 advance(task:Task){if(task.status==='done')return;const status=task.status==='todo'?'in_progress':'done';this.mutate(this.taskApi.update(task.id,{status}),status==='in_progress'?'Task started. Your trail is open.':'Task completed. Progress saved.',()=>this.taskChanged.emit());}
 changeHabit(habit:Habit,delta:number){
  const d=this.data();if(!d)return;
  const value=Math.max(0,Math.min(10000,habit.value+delta));if(value===habit.value)return;
  this.mutate(this.api.record(habit,d.day,value),value>=habit.target && habit.value<habit.target?'Habit target reached!':'Habit updated.');
 }
 setTarget(h:Habit){this.changeHabit(h,h.target-h.value);}
 archive(h:Habit){if(confirm('Archive "'+h.name+'"? Its history and earned achievements are preserved.'))this.mutate(this.api.archive(h),'Habit archived.');}
 preset(name:string,unit:HabitInput['unit'],target:number){this.draft={name,unit,target};this.formOpen.set(true);}
 addHabit(){
  const name=this.draft.name.trim();if(!name||!Number.isInteger(this.draft.target)||this.draft.target<1||this.draft.target>1000){this.localError.set('Enter a habit name and an integer target from 1 to 1000.');return;}
  this.mutate(this.api.createHabit({...this.draft,name}),'Habit created.',()=>{this.formOpen.set(false);this.draft={name:'',unit:'times',target:1};});
 }
 percent(h:Habit){return Math.min(100,Math.round(h.value/h.target*100));}
}
