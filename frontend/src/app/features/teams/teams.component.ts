import { Component, ChangeDetectionStrategy, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { Observable, forkJoin, finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

interface Account{id:string;name:string;email:string;}
interface Team{id:string;name:string;role:'owner'|'member';}
interface Member{id:string;name:string;role:'owner'|'member';}
type IssueStatus='todo'|'in_progress'|'review'|'done';
interface Issue{id:string;teamId:string;title:string;summary:string;assigneeId:string|null;createdBy:string;status:IssueStatus;progress:number;dueDate:string|null;}
interface Update{id:string;kind:string;body:string;progress:number|null;createdAt:string;authorId:string;author:string;}
interface IssueList{issues:Issue[];stats:Record<IssueStatus,number>;pagination:{page:number;total:number;totalPages:number};}
interface IssueDetail{issue:Issue;updates:Update[];more:boolean;page:number;}
type Action={action:string;[key:string]:unknown};
@Component({selector:'app-teams',standalone:true,imports:[FormsModule,DatePipe],templateUrl:'./teams.component.html',styleUrl:'./teams.component.css',changeDetection:ChangeDetectionStrategy.OnPush})
export class TeamsComponent {
 private http=inject(HttpClient);private destroy=inject(DestroyRef);private url='/api/teams';private epoch=0;private detailEpoch=0;private refreshing=false;private detailsLoading=false;
 readonly account=signal<Account|null>(null);readonly boot=signal(true);
 readonly teams=signal<Team[]>([]);readonly team=signal<Team|null>(null);readonly members=signal<Member[]>([]);
 readonly list=signal<IssueList|null>(null);readonly detail=signal<IssueDetail|null>(null);readonly selected=signal<string|null>(null);
 readonly busy=signal(false);readonly loading=signal(false);readonly error=signal('');readonly note=signal('');
 readonly register=signal(false);readonly invite=signal('');readonly showCreate=signal(false);
 readonly page=signal(1);readonly detailPage=signal(1);
 readonly columns:{id:IssueStatus;label:string}[]=[{id:'todo',label:'To do'},{id:'in_progress',label:'In progress'},{id:'review',label:'In review'},{id:'done',label:'Done'}];
 readonly groups=computed(()=>{const items=this.list()?.issues??[];return Object.fromEntries(this.columns.map(c=>[c.id,items.filter(i=>i.status===c.id)])) as Record<IssueStatus,Issue[]>;});
 name='';email='';password='';teamName='';joinCode='';title='';summary='';dueDate='';assigneeId='';assignment='';updateText='';progress=0;
 constructor(){
  this.http.get<Account>(this.url+'/me').pipe(takeUntilDestroyed(this.destroy)).subscribe({next:u=>{this.account.set(u);this.boot.set(false);this.loadTeams();},error:e=>{this.boot.set(false);if(e.status!==401)this.error.set(this.message(e));}});
  const id=setInterval(()=>{if(!document.hidden&&this.account()&&this.team()&&!this.busy()&&!this.loading())this.refresh(false);},15000);
  this.destroy.onDestroy(()=>clearInterval(id));
 }
 private message(e:any){return e?.error?.message||'Could not reach Teams. Check the backend and database.';}
 private onError(e:any){this.error.set(this.message(e));if(e.status===401){this.epoch++;this.detailEpoch++;this.account.set(null);this.teams.set([]);this.team.set(null);this.selected.set(null);this.detail.set(null);this.list.set(null);this.invite.set('');this.loading.set(false);this.refreshing=false;this.detailsLoading=false;}}
 private run<T>(request:Observable<T>,success:(r:T)=>void){if(this.busy())return;this.busy.set(true);this.error.set('');this.note.set('');request.pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.busy.set(false))).subscribe({next:success,error:e=>this.onError(e)});}
 toggleRegister(){this.register.update(v=>!v);this.error.set('');}
 selectTeamId(id:string){const t=this.teams().find(t=>t.id===id);if(t)this.selectTeam(t);}
 authenticate(){
  const mode=this.register()?'register':'login',body={email:this.email.trim(),password:this.password,...(this.register()?{name:this.name.trim()}:{})};
  this.run(this.http.post<Account>(this.url+'/'+mode,body),u=>{this.account.set(u);this.password='';this.loadTeams();});
 }
 logout(){this.run(this.http.post<void>(this.url+'/logout',{}),()=>{this.epoch++;this.detailEpoch++;this.account.set(null);this.teams.set([]);this.team.set(null);this.selected.set(null);this.detail.set(null);this.invite.set('');this.list.set(null);this.loading.set(false);this.refreshing=false;this.detailsLoading=false;});}
 loadTeams(preferred?:string){
  const version=++this.epoch;
  this.http.get<Team[]>(this.url).pipe(takeUntilDestroyed(this.destroy)).subscribe({next:teams=>{if(version!==this.epoch)return;this.teams.set(teams);const selected=teams.find(t=>t.id===(preferred??this.team()?.id))??teams[0];if(selected)this.selectTeam(selected);else{this.team.set(null);this.list.set(null);}},error:e=>{if(version===this.epoch)this.onError(e);}});
 }
 createTeam(){if(!this.teamName.trim())return;this.run(this.http.post<Team>(this.url,{name:this.teamName.trim()}),t=>{this.teamName='';this.loadTeams(t.id);});}
 join(){if(!this.joinCode.trim())return;this.run(this.http.post<Team>(this.url+'/join',{code:this.joinCode.trim()}),t=>{this.joinCode='';this.loadTeams(t.id);});}
 selectTeam(t:Team){
  this.epoch++;this.detailEpoch++;this.refreshing=false;this.detailsLoading=false;this.team.set(t);this.invite.set('');this.note.set('');this.error.set('');this.selected.set(null);this.detail.set(null);this.members.set([]);this.list.set(null);this.page.set(1);this.showCreate.set(false);this.assigneeId='';this.title='';this.summary='';this.dueDate='';this.refresh(true);
 }
 private teamUrl(){return this.url+'/'+this.team()?.id;}
 refresh(showLoading=true){
  const team=this.team();if(!team||this.refreshing)return;
  const version=this.epoch;this.refreshing=true;if(showLoading)this.loading.set(true);
  forkJoin({members:this.http.get<Member[]>(this.teamUrl()+'/members'),list:this.http.get<IssueList>(this.teamUrl()+'/issues',{params:{page:this.page()}})})
   .pipe(takeUntilDestroyed(this.destroy)).subscribe({next:r=>{
    if(version!==this.epoch)return;this.refreshing=false;this.loading.set(false);this.members.set(r.members);this.list.set(r.list);
    const last=Math.max(r.list.pagination.totalPages,1);if(this.page()>last){this.page.set(last);this.refresh(showLoading);return;}
    if(this.selected())this.loadIssue(this.selected()!,false);
   },error:e=>{if(version===this.epoch){this.refreshing=false;this.loading.set(false);this.onError(e);}}});
 }
 changePage(delta:number){if(this.loading()||this.busy())return;this.page.update(p=>p+delta);this.refresh(true);}
 makeInvite(){this.run(this.http.post<{code:string;expiresInDays:number}>(this.teamUrl()+'/invites',{}),r=>{this.invite.set(r.code);this.note.set('Single-use invite created. Share it privately.');});}
 async copyInvite(){try{await navigator.clipboard.writeText(this.invite());this.note.set('Invite copied');}catch{this.note.set('Select and copy the code manually.');}}
 createIssue(){
  if(!this.title.trim())return;
  this.run(this.http.post<Issue>(this.teamUrl()+'/issues',{title:this.title.trim(),summary:this.summary.trim(),dueDate:this.dueDate||null,assigneeId:this.assigneeId||null}),i=>{
   this.showCreate.set(false);this.title='';this.summary='';this.dueDate='';this.assigneeId='';this.page.set(1);this.openIssue(i);this.refresh();this.note.set('Issue created.');
  });
 }
 openIssue(i:Issue){
  this.selected.set(i.id);this.detail.set(null);this.detailPage.set(1);this.updateText='';this.assignment=i.assigneeId??'';this.progress=i.progress;this.loadIssue(i.id,true);
 }
 loadIssue(id:string,resetForm:boolean){
  if(!this.team())return;
  if(this.detailsLoading&&!resetForm)return;
  const version=++this.detailEpoch,team=this.team()?.id;this.detailsLoading=true;
  this.http.get<IssueDetail>(this.teamUrl()+'/issues/'+id,{params:{page:this.detailPage()}}).pipe(takeUntilDestroyed(this.destroy)).subscribe({next:r=>{
   if(version!==this.detailEpoch||team!==this.team()?.id||id!==this.selected())return;
   this.detailsLoading=false;this.detail.set(r);
   if(resetForm){this.progress=r.issue.progress;this.assignment=r.issue.assigneeId??'';}
  },error:e=>{if(version===this.detailEpoch){this.detailsLoading=false;this.onError(e);}}});
 }
 closeIssue(){this.detailEpoch++;this.detailsLoading=false;this.selected.set(null);this.detail.set(null);}
 updatePage(d:number){const id=this.selected();if(!id)return;this.detailPage.update(p=>p+d);this.loadIssue(id,true);}
 perform(action:Action){
  const id=this.selected();if(!id)return;
  this.run(this.http.post<Issue>(this.teamUrl()+'/issues/'+id+'/actions',action),i=>{
   this.updateText='';this.progress=i.progress;this.assignment=i.assigneeId??'';this.detailPage.set(1);this.note.set('Issue updated.');this.loadIssue(id,true);this.refresh(false);
  });
 }
 assign(){this.perform({action:'assign',assigneeId:this.assignment||null});}
 progressUpdate(){this.perform({action:'progress',progress:Number(this.progress),body:this.updateText.trim()});}
 comment(){this.perform({action:'comment',body:this.updateText.trim()});}
 review(action:'approve'|'changes'|'reopen'){this.perform({action,body:this.updateText.trim()});}
 label(status:IssueStatus){return this.columns.find(c=>c.id===status)?.label??status;}
 memberName(id:string|null){return this.members().find(m=>m.id===id)?.name??'Unassigned';}
 mine(i:Issue){return i.assigneeId===this.account()?.id;}
}
