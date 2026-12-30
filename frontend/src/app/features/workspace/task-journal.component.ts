import { Component, Input, Output, EventEmitter, OnChanges, OnDestroy, ElementRef, DestroyRef, Injector, NgZone, inject, signal, afterNextRender, ViewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { gsap } from 'gsap';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import { StatusHistoryComponent } from './status-history.component';
import { StatusMenuComponent } from './status-menu.component';
import { TaskApiService, TaskJournal, Task, TaskAttachment, Status } from './task-api.service';
gsap.registerPlugin(DrawSVGPlugin, MotionPathPlugin);

@Component({
 selector:'app-task-journal',standalone:true,imports:[DatePipe,FormsModule,StatusMenuComponent,StatusHistoryComponent],
 templateUrl:'./task-journal.component.html',styleUrl:'./task-journal.component.css'
})
export class TaskJournalComponent implements OnChanges,OnDestroy {
  @Input({required:true}) taskId!: string;
  @Input() refresh = 0;
  @Output() edit = new EventEmitter<Task>();
  @Output() back = new EventEmitter<void>();
  @Output() changed = new EventEmitter<void>();
  private api=inject(TaskApiService);
  private destroyRef=inject(DestroyRef);
  private injector=inject(Injector);
  private zone=inject(NgZone);
  private host=inject<ElementRef<HTMLElement>>(ElementRef);
  private pending?:Subscription;
  private motion?:gsap.Context;
  private generation=0;
  private previousProgress=0;
  historyRefresh=signal(0);
  data=signal<TaskJournal|null>(null);
  loading=signal(true);saving=signal(false);error=signal('');notice=signal('');
  note='';progress=0;page=1;
  @ViewChild('fileInput') fileInput?:ElementRef<HTMLInputElement>;
  ngOnChanges(){this.page=1;this.previousProgress=0;this.note='';this.progress=0;this.notice.set('');this.saving.set(false);this.data.set(null);this.load();}
  ngOnDestroy(){this.generation++;this.pending?.unsubscribe();this.motion?.revert();}
  load(){
    this.pending?.unsubscribe();const id=this.taskId,g=++this.generation;this.loading.set(true);this.error.set('');
    this.pending=this.api.journal(id,this.page).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next:result=>{if(g!==this.generation)return;this.data.set(result);this.progress=result.progress;this.loading.set(false);this.animateProgress(result.progress,g);},
      error:err=>{if(g!==this.generation)return;this.loading.set(false);this.error.set(err?.error?.message||'Could not load this task page. Run the database migration and restart the API.');}
    });
  }
  private animateProgress(to:number,g:number){
    afterNextRender({write:()=>{
      if(g!==this.generation)return;
      this.zone.runOutsideAngular(()=>{
        this.motion?.revert();
        if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){this.previousProgress=to;return;}
        const from=this.previousProgress,root=this.host.nativeElement;
        const path=root.querySelector('.journal-progress-path'),dot=root.querySelector('.journal-progress-dot');
        this.motion=gsap.context(()=>{
          if(path)gsap.fromTo(path,{drawSVG:'0% '+from+'%'},{drawSVG:'0% '+to+'%',duration:.65,ease:'power3.out',clearProps:'strokeDasharray,strokeDashoffset'});
          if(dot)gsap.fromTo(dot,{x:276*(from-to)/100},{motionPath:{path:[{x:276*(from-to)/100,y:0},{x:0,y:0}]},duration:.65,ease:'power3.out',clearProps:'transform'});
        },root);
        this.previousProgress=to;
      });
    }},{injector:this.injector});
  }
  updateStatus(status:Status){
    if(this.saving()||this.loading()||!this.data()||this.data()!.task.status===status)return;
    const id=this.taskId;this.saving.set(true);this.error.set('');
    this.api.update(id,{status}).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next:task=>{if(id!==this.taskId)return;this.saving.set(false);this.data.update(v=>v?{...v,task}:v);this.notice.set('Task status updated');this.historyRefresh.update(v=>v+1);this.changed.emit();},
      error:e=>this.fail(id,e)
    });
  }
  add(){
    const text=this.note.trim();if(!text||this.saving()||this.loading())return;
    const id=this.taskId;this.saving.set(true);this.error.set('');this.notice.set('');
    this.api.addNote(id,text,Number(this.progress)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next:()=>{if(id!==this.taskId)return;this.saving.set(false);this.note='';this.page=1;this.notice.set('Progress update saved');this.load();},
      error:e=>this.fail(id,e)
    });
  }
  upload(event:Event){
    const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file||this.saving()||this.loading())return;
    if(file.size>5*1024*1024||file.size===0){this.error.set('Choose a file between 1 byte and 5 MB.');return;}
    const id=this.taskId;this.saving.set(true);this.error.set('');this.notice.set('');
    this.api.attach(id,file).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({next:()=>{if(id!==this.taskId)return;this.saving.set(false);this.notice.set('Attachment uploaded');this.load();},error:e=>this.fail(id,e)});
  }
  deleteFile(file:TaskAttachment){
    if(this.saving()||this.loading()||!window.confirm('Remove '+file.filename+' from this task?'))return;
    const id=this.taskId;this.saving.set(true);this.error.set('');this.api.removeFile(id,file.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({next:()=>{if(id!==this.taskId)return;this.saving.set(false);this.notice.set('Attachment removed');this.load();},error:e=>this.fail(id,e)});
  }
  private fail(id:string,e:any){if(id!==this.taskId)return;this.saving.set(false);this.error.set(e?.error?.message||'Request failed. Please retry.');}
  fileUrl(file:TaskAttachment){return this.api.attachmentUrl(this.taskId,file.id);}
  changePage(step:number){this.page+=step;this.load();}
  reset(){this.load();}
  size(bytes:number){return bytes<1024?bytes+' B':bytes<1048576?(bytes/1024).toFixed(1)+' KB':(bytes/1048576).toFixed(1)+' MB';}
}
