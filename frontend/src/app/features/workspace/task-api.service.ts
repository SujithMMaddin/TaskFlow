import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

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
  private url = '/api/tasks';
  list(page: number, q: string, priority: Priority | 'all', scope: Scope, limit = 24) {
    const params = new HttpParams({ fromObject: { page, limit, q, priority, scope } });
    return this.http.get<TaskPage>(this.url, { params });
  }
  create(task: TaskInput) { return this.http.post<Task>(this.url, task); }
  update(id: string, changes: Partial<TaskInput>) { return this.http.patch<Task>(this.url + '/' + id, changes); }
  journal(id:string,page=1){return this.http.get<TaskJournal>(this.url+'/'+id+'/page',{params:{page}});}
  addNote(id:string,body:string,progress:number){return this.http.post<TaskNote>(this.url+'/'+id+'/notes',{body,progress});}
  attach(id:string,file:File){return this.http.post<TaskAttachment>(this.url+'/'+id+'/files',file,{headers:{'Content-Type':'application/octet-stream'},params:{filename:file.name}});}
  attachmentUrl(id:string,fileId:string){return this.url+'/'+encodeURIComponent(id)+'/files/'+encodeURIComponent(fileId);}
  removeFile(id:string,fileId:string){return this.http.delete<void>(this.attachmentUrl(id,fileId));}
  remove(id: string) { return this.http.delete<void>(this.url + '/' + id); }
}

export interface TaskNote { id:string; body:string; progress:number; createdAt:string; }
export interface TaskAttachment { id:string; filename:string; sizeBytes:number; createdAt:string; }
export interface TaskJournal { task:Task; notes:TaskNote[]; files:TaskAttachment[]; progress:number; pagination:{page:number;total:number;totalPages:number}; }
