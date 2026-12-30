import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ExpeditionStateService } from '../today/expedition-state.service';

export type Status = 'todo' | 'in_progress' | 'done';
export type Priority = 'low' | 'medium' | 'high';
export type Scope = 'all' | 'today' | 'done';
export interface TaskInput {
  title: string; summary: string; status: Status; priority: Priority; dueDate: string | null;
}
export interface Task extends TaskInput {
  id: string; userId: string; createdAt: string; updatedAt: string;
}
export interface TaskPage {
  tasks: Task[];
  stats: Record<Status, number>;
  pagination: { page: number; limit: number; total: number; totalPages: number };
}
@Injectable({ providedIn: 'root' })
export class TaskApiService {
  private http = inject(HttpClient);
  private expedition = inject(ExpeditionStateService);
  private url = '/api/tasks';
  list(page: number, q: string, priority: Priority | 'all', scope: Scope, limit = 24) {
    const params = new HttpParams({ fromObject: { page, limit, q, priority, scope } });
    return this.http.get<TaskPage>(this.url, { params });
  }
  create(task: TaskInput) { return this.expedition.track(this.http.post<Task>(this.url, task), t=>'Task added: '+t.title,t=>({kind:'task',id:t.id})); }
  update(id: string, changes: Partial<TaskInput>) { return this.expedition.track(this.http.patch<Task>(this.url + '/' + id, changes), t=>changes.status?t.title+' · '+({todo:'to do',in_progress:'in progress',done:'completed'}[t.status]):'Task updated: '+t.title,t=>({kind:'task',id:t.id,status:changes.status?t.status:undefined})); }
  journal(id:string,page=1){return this.http.get<TaskJournal>(this.url+'/'+id+'/page',{params:{page}});}
  statusHistory(id:string,page=1){return this.http.get<StatusHistoryPage>(this.url+'/'+id+'/status-history',{params:{page}});}
  calendarStatusHistory(date:string,timeZone:string,page=1){return this.http.get<StatusHistoryPage>(this.url+'/calendar/status-history',{params:{date,timeZone,page}});}
  addNote(id:string,body:string,progress:number){return this.http.post<TaskNote>(this.url+'/'+id+'/notes',{body,progress});}
  attach(id:string,file:File){return this.http.post<TaskAttachment>(this.url+'/'+id+'/files',file,{headers:{'Content-Type':'application/octet-stream'},params:{filename:file.name}});}
  attachmentUrl(id:string,fileId:string){return this.url+'/'+encodeURIComponent(id)+'/files/'+encodeURIComponent(fileId);}
  removeFile(id:string,fileId:string){return this.http.delete<void>(this.attachmentUrl(id,fileId));}
  remove(id: string, title?:string) { return this.expedition.track(this.http.delete<void>(this.url + '/' + id),()=>title?'Task deleted: '+title:'Task deleted',()=>({kind:'task',id})); }
}

export interface TaskNote { id:string; body:string; progress:number; createdAt:string; }
export interface TaskAttachment { id:string; filename:string; sizeBytes:number; createdAt:string; }
export interface TaskJournal { task:Task; notes:TaskNote[]; files:TaskAttachment[]; progress:number; pagination:{page:number;total:number;totalPages:number}; }

export interface StatusHistoryEvent {id:string;taskId:string;taskTitle:string;fromStatus:Status;toStatus:Status;changedAt:string;}
export interface StatusHistoryPage {events:StatusHistoryEvent[];pagination:{page:number;limit:number;total:number;totalPages:number};}
