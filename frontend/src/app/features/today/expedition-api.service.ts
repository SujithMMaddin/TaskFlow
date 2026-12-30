import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import type { Task } from '../workspace/task-api.service';
export type HabitUnit='glasses'|'pages'|'minutes'|'times';
export interface HabitInput { name:string;unit:HabitUnit;target:number; }
export interface Habit extends HabitInput { id:string;value:number; }
export interface TodayData {
  day:string;tasks:Task[];open:number;active:number;overdue:number;queued:number;future:number;unscheduled:number;habits:Habit[];
  xp:number;todayXp:number;tasksCompletedToday:number;
  week:{day:string;xp:number}[];
}
@Injectable({providedIn:'root'})
export class ExpeditionApiService {
  private http=inject(HttpClient);
  private base='/api/expedition';
  today(){return this.http.get<TodayData>(this.base+'/today');}
  createHabit(input:HabitInput){return this.http.post<Habit>(this.base+'/habits',input);}
  record(id:string,day:string,value:number){return this.http.put<Habit>(this.base+'/habits/'+id+'/today',{day,value});}
  archive(id:string){return this.http.delete<void>(this.base+'/habits/'+id);}
}
