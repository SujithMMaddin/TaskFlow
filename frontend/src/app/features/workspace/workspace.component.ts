import { Component, ElementRef, ViewChild, AfterViewInit, OnDestroy, DestroyRef, HostListener, NgZone, Injector, afterNextRender, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { ScrollingModule } from '@angular/cdk/scrolling';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, Observable, from, mergeMap, toArray } from 'rxjs';
import { gsap } from 'gsap';
import { Flip } from 'gsap/Flip';
import { SplitText } from 'gsap/SplitText';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import { Physics2DPlugin } from 'gsap/Physics2DPlugin';
import { LucideDynamicIcon, LucideLayers, LucideLayoutGrid, LucideCalendarDays, LucideCircleCheck, LucideClock3, LucideCircleDot, LucideSearch, LucidePlus, LucideChevronLeft, LucideChevronRight, LucideList, LucideMousePointer2, LucideArrowUpRight, LucideInbox, LucidePencil, LucideX, LucideLoaderCircle, LucideCircle, LucideArrowUp } from '@lucide/angular';
import { CalendarComponent } from '../calendar/calendar.component';
import { TeamsComponent } from '../teams/teams.component';
import { TodayComponent } from '../today/today.component';
import { ExpeditionSceneComponent } from '../today/expedition-scene.component';
import { ExpeditionStateService } from '../today/expedition-state.service';
import { PriorityFilterComponent } from './priority-filter.component';
import { StatusMenuComponent } from './status-menu.component';
import { TaskJournalComponent } from './task-journal.component';
import { TaskApiService, Task, TaskInput, Priority, Status, Scope } from './task-api.service';

gsap.registerPlugin(Flip, SplitText, DrawSVGPlugin, ScrollTrigger, ScrollToPlugin, Physics2DPlugin);

const blankTask = (status: Status = 'todo'): TaskInput => ({ title: '', summary: '', status, priority: 'medium', dueDate: null });

@Component({
  selector: 'app-workspace',
  standalone: true,
  imports: [FormsModule, DatePipe, DragDropModule, ScrollingModule, LucideDynamicIcon, PriorityFilterComponent, StatusMenuComponent, TaskJournalComponent, TodayComponent, ExpeditionSceneComponent, CalendarComponent, TeamsComponent],
  templateUrl: './workspace.component.html',
  styleUrls: ['./workspace.component.css','./workspace.interactions.css','./workspace.expedition.css']
})
export class WorkspaceComponent implements AfterViewInit, OnDestroy {
  private api = inject(TaskApiService);
  readonly expedition=inject(ExpeditionStateService);
  private destroyRef = inject(DestroyRef);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private zone = inject(NgZone);
  private injector = inject(Injector);
  private headingEpoch = 0;
  private sidebarRequest?: Subscription;
  private settingsKey = 'taskflow.workbench.preferences.v1';
  private initialPrefs = this.readPrefs();
  theme = signal<'light'|'dark'>(this.initialPrefs.theme);
  accent = signal<'blue'|'teal'|'sage'>(this.initialPrefs.accent);
  compact = signal(this.initialPrefs.compact);
  sceneMotion = signal(this.initialPrefs.sceneMotion);
  focusMode = signal(false);
  showSettings = signal(false);
  journalId = signal<string|null>(this.pageIdFromUrl());
  calendarView = signal(location.hash==='#calendar');
  teamsView = signal(location.hash==='#teams');
  calendarRefresh = signal(0);
  todayView = signal(!this.journalId() && !this.workspaceScopeFromUrl() && !this.calendarView() && !this.teamsView());
  greeting=(()=>{const h=new Date().getHours();return h<12?'Good morning':h<18?'Good afternoon':'Good evening';})();
  journalTitle = signal('');
  journalRefresh = signal(0);
  sidebarTasks = signal<Task[]>([]);
  private readonly sidebarBatch = 18;
  sidebarPage = signal(0);
  @ViewChild('pageScroller') pageScroller?: ElementRef<HTMLElement>;
  private sidebarFrame=0;
  private sidebarRetryMode: 'refresh'|'append'='refresh';
  sidebarTotalPages = signal(0);
  sidebarLoading = signal(false);
  sidebarError = signal(false);
  @ViewChild('editor') editor!: ElementRef<HTMLDialogElement>;
  private media?: gsap.MatchMedia;
  private motion?: gsap.Context;
  private titleSplit?: SplitText;
  private titleTween?: gsap.core.Tween;
  private ringValue = 0;
  private layoutTween?: gsap.core.Timeline;
  private pending?: Subscription;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private frames = new Map<string, number>();
  private opener?: HTMLElement;
  private suppressClickUntil = 0;
  private closing = false;
  private destroyed = false;
  private entryAnimated = false;
  readonly icons = {
    logo: LucideLayers, board: LucideLayoutGrid, date: LucideCalendarDays, done: LucideCircleCheck,
    clock: LucideClock3, doing: LucideCircleDot, search: LucideSearch, plus: LucidePlus,
    previous: LucideChevronLeft, next: LucideChevronRight, list: LucideList, pointer: LucideMousePointer2,
    progress: LucideArrowUpRight, empty: LucideInbox, edit: LucidePencil, close: LucideX,
    loading: LucideLoaderCircle, todo: LucideCircle, up: LucideArrowUp
  };
  readonly columns: { status: Status; label: string }[] = [
    { status: 'todo', label: 'To do' }, { status: 'in_progress', label: 'In progress' }, { status: 'done', label: 'Done' }
  ];
  readonly sections: { value: Scope; label: string }[] = [
    { value: 'all', label: 'All tasks' }, { value: 'today', label: 'Due today' }, { value: 'done', label: 'Completed' }
  ];
  readonly dragDelay = { mouse: 0, touch: 180 };
  tasks = signal<Task[]>([]);
  stats = signal<Record<Status, number>>({ todo: 0, in_progress: 0, done: 0 });
  scope = signal<Scope>(this.workspaceScopeFromUrl()??'all');
  view = signal<'board' | 'list'>(this.initialPrefs.view);
  total = signal(0);
  page = signal(1);
  pageSize = 24;
  totalPages = signal(0);
  loading = signal(true);
  busy = signal(false);
  error = signal('');
  toast = signal('');
  celebrating = signal(false);
  dragTarget = signal<Status | null>(null);
  dragging = signal(false);
  progress = computed(() => this.total() ? Math.round(this.stats().done / this.total() * 100) : 0);
  openCount = computed(() => this.stats().todo + this.stats().in_progress);
  today = new Date();
  q = '';
  priority: Priority | 'all' = 'all';
  editingId: string | null = null;
  draft: TaskInput = blankTask();
  formError = '';
  get title() { return this.sections.find(s => s.value === this.scope())?.label ?? 'All tasks'; }
  grouped = computed(() => ({
    todo: this.tasks().filter(t => t.status === 'todo'),
    in_progress: this.tasks().filter(t => t.status === 'in_progress'),
    done: this.tasks().filter(t => t.status === 'done')
  }));

  ngAfterViewInit() {
    this.applyPrefs();
    this.zone.runOutsideAngular(() => {
      this.media = gsap.matchMedia();
      this.media.add('(prefers-reduced-motion: no-preference)', () => {
        this.motion = gsap.context(() => {
          // One choreographed entry, rather than a separate animation on every element.
          this.animateTitle();
          if(!this.journalId()&&!this.todayView()&&!this.calendarView()&&!this.teamsView())gsap.timeline({ defaults: { ease: 'power3.out', duration: .55 } })
            .from('.metric', { y: 22, opacity: .35, stagger: .075, clearProps: 'transform,opacity' })
            .from('.toolbar, .column', { y: 16, opacity: .55, stagger: .065, clearProps: 'transform,opacity' }, '-=.32');
        }, this.host.nativeElement);
        this.drawRing();
        return () => {
          this.resetTitle();
          this.layoutTween = undefined;
          this.motion?.revert();
          this.motion = undefined;
        };
      });
      this.media.add('(min-width: 821px) and (prefers-reduced-motion: no-preference)', () => {
        const scroller = this.host.nativeElement.querySelector<HTMLElement>('.content');
        const bar = this.host.nativeElement.querySelector<HTMLElement>('.scroll-progress');
        if (!scroller || !bar) return;
        // Native scroll remains the source of truth (including CDK autoscroll).
        gsap.fromTo(bar, { scaleX: 0 }, {
          scaleX: 1, ease: 'none',
          scrollTrigger: { scroller, start: 0, end: 'max', scrub: .22, invalidateOnRefresh: true }
        });
      });
    });
    queueMicrotask(() => { if (!this.destroyed) { this.load(); this.loadSidebar(); this.expedition.refresh(); } });
  }
  ngOnDestroy() {
    this.destroyed = true;
    this.media?.revert(); this.pending?.unsubscribe(); this.sidebarRequest?.unsubscribe(); cancelAnimationFrame(this.sidebarFrame);
    clearTimeout(this.searchTimer); clearTimeout(this.toastTimer);
    this.frames.forEach(frame => cancelAnimationFrame(frame)); this.frames.clear();
  }
  load(animateCards = false) {
    clearTimeout(this.searchTimer);
    this.pending?.unsubscribe();
    this.loading.set(true); this.error.set('');
    this.pending = this.api.list(this.page(), this.q.trim(), this.priority, this.scope(), this.pageSize)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: result => {
          if (this.page() > Math.max(1, result.pagination.totalPages)) {
            this.page.set(Math.max(1, result.pagination.totalPages)); this.load(animateCards); return;
          }
          this.tasks.set(result.tasks); this.stats.set(result.stats);
          this.total.set(result.pagination.total); this.totalPages.set(result.pagination.totalPages);
          this.loading.set(false);
          this.drawRing(); this.refreshScroll();
          if (!this.entryAnimated || animateCards) { this.animate('.task-body', { y: 14, opacity: .2 }, { duration: .35, stagger: { each: .035, amount: .22 } }); this.entryAnimated = true; }
        },
        error: err => { this.loading.set(false); this.error.set(this.message(err)); }
      });
  }
  private animate(selector: string, from: gsap.TweenVars = { y: 10, opacity: .25 }, options: gsap.TweenVars = {}) {
    const previous = this.frames.get(selector);
    if (previous !== undefined) cancelAnimationFrame(previous);
    this.zone.runOutsideAngular(() => {
      this.frames.set(selector, requestAnimationFrame(() => {
        this.frames.delete(selector);
        if (!this.motion || this.destroyed) return;
        this.motion.add(() => {
          const nodes = this.host.nativeElement.querySelectorAll(selector);
          if (!nodes.length) return;
          gsap.fromTo(nodes, from, { x: 0, y: 0, scale: 1, opacity: 1, duration: .35, ease: 'power3.out', clearProps: 'transform,opacity', overwrite: 'auto', ...options });
        });
      }));
    });
  }
  // Wait until Angular has committed the new DOM before measuring or animating it.
  private afterPaint(key: string, work: () => void) {
    const old = this.frames.get(key);
    if (old !== undefined) cancelAnimationFrame(old);
    this.zone.runOutsideAngular(() => {
      this.frames.set(key, requestAnimationFrame(() => {
        this.frames.delete(key);
        if (!this.destroyed && this.motion) this.motion.add(work);
      }));
    });
  }
  private resetTitle() {
    this.titleTween?.kill();
    this.titleSplit?.revert();
    this.titleTween = undefined; this.titleSplit = undefined;
    const original = this.host.nativeElement.querySelector<HTMLElement>('.heading-text');
    const overlay = this.host.nativeElement.querySelector<HTMLElement>('.heading-motion');
    original?.style.removeProperty('opacity');
    if (overlay) { overlay.hidden = true; overlay.textContent = ''; }
  }
  private animateTitle(nextTitle = this.title) {
    this.resetTitle();
    const original = this.host.nativeElement.querySelector<HTMLElement>('.heading-text');
    const overlay = this.host.nativeElement.querySelector<HTMLElement>('.heading-motion');
    if (!original || !overlay) return;
    // Split a decorative copy, not Angular's bound text node. The real heading
    // stays in the DOM and remains accessible throughout the animation.
    overlay.textContent = nextTitle;
    overlay.hidden = false; original.style.opacity = '0';
    const split = SplitText.create(overlay, { type: 'words,chars', aria: 'none' });
    this.titleSplit = split;
    this.titleTween = gsap.from(split.chars, {
      yPercent: 30, opacity: .18, duration: .36, stagger: .018,
      ease: 'power3.out', onComplete: () => {
        split.revert();
        if (this.titleSplit !== split) return;
        this.titleSplit = undefined;
        original.style.removeProperty('opacity'); overlay.hidden = true;
        overlay.textContent = '';
      }
    });
  }
  private drawRing() {
    this.afterPaint('ring', () => {
      const arc = this.host.nativeElement.querySelector<SVGCircleElement>('.progress-arc');
      if (!arc) return;
      const target = this.progress();
      gsap.fromTo(arc, { drawSVG: '0% ' + this.ringValue + '%' }, {
        drawSVG: '0% ' + target + '%', duration: .85, ease: 'power3.inOut', overwrite: 'auto',
        onComplete: () => { this.ringValue = target; gsap.set(arc, { clearProps: 'strokeDasharray,strokeDashoffset' }); }
      });
    });
  }
  private refreshScroll() {
    this.afterPaint('scroll', () => ScrollTrigger.refresh());
  }
  private captureLayout() {
    if (!this.motion || this.dragging()) return undefined;
    this.layoutTween?.progress(1).kill();
    return Flip.getState(this.host.nativeElement.querySelectorAll('[data-flip-id]'));
  }
  private playLayout(state: ReturnType<typeof Flip.getState> | undefined) {
    if (!state) return;
    this.afterPaint('flip', () => {
      // Stable IDs connect cards and rows even though Angular replaces the DOM nodes.
      const targets = this.host.nativeElement.querySelectorAll('[data-flip-id]');
      if (!targets.length) return;
      this.layoutTween = Flip.from(state, {
        targets, duration: .58, ease: 'power3.inOut', scale: true, absolute: false,
        onEnter: elements => gsap.fromTo(elements, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: .35, clearProps: 'opacity,transform' })
      });
    });
  }
  backToTop() {
    const scroller = window.matchMedia('(min-width: 821px)').matches
      ? this.host.nativeElement.querySelector<HTMLElement>('.content') : window;
    if (!scroller) return;
    if (this.motion) this.zone.runOutsideAngular(() => this.motion?.add(() =>
      gsap.to(scroller, { scrollTo: { y: 0, autoKill: true }, duration: .55, ease: 'power3.inOut', overwrite: 'auto' })
    ));
    else scroller.scrollTo(0, 0);
  }
  private celebrate() {
    this.afterPaint('celebration', () => {
      const particles = this.host.nativeElement.querySelectorAll('.celebration i');
      gsap.set(particles, { opacity: 1 });
      gsap.to(particles, { physics2D: { velocity: (i: number) => 90 + i * 14, angle: (i: number) => 205 + i * 30, gravity: 115 },
        rotation: (i: number) => 80 + i * 25, opacity: 0, duration: .65, ease: 'none' });
    });
  }
  private readPrefs(): {theme:'light'|'dark';accent:'blue'|'teal'|'sage';compact:boolean;sceneMotion:boolean;view:'board'|'list'} {
    try { const v=JSON.parse(localStorage.getItem(this.settingsKey)||'{}'); return {theme:v.theme==='light'?'light':'dark',accent:v.accent==='teal'?'teal':v.accent==='blue'?'blue':'sage',compact:v.compact!==false,sceneMotion:v.sceneMotion!==false,view:v.view==='list'?'list':'board'}; }
    catch {return {theme:'dark',accent:'sage',compact:true,sceneMotion:true,view:'board'};}
  }
  private applyPrefs() {
    document.documentElement.dataset['taskflowTheme']=this.theme();
    document.documentElement.dataset['taskflowAccent']=this.accent();
    try {localStorage.setItem(this.settingsKey,JSON.stringify({theme:this.theme(),accent:this.accent(),compact:this.compact(),sceneMotion:this.sceneMotion(),view:this.view()}));}catch{}
  }
  setTheme(theme:'light'|'dark'){this.theme.set(theme);this.applyPrefs();}
  setAccent(accent:'blue'|'teal'|'sage'){this.accent.set(accent);this.applyPrefs();}
  toggleSceneMotion(){this.sceneMotion.update(v=>!v);this.applyPrefs();}
  toggleCompact(){this.compact.update(v=>!v);this.applyPrefs();this.refreshScroll();}
  toggleFocus(){if(this.todayView()||this.calendarView()||this.teamsView())this.selectScope('all');this.focusMode.update(v=>!v);this.refreshScroll();}
  toggleSettings(){this.showSettings.update(v=>!v);if(this.showSettings())this.animate('.preferences',{y:6,opacity:0},{duration:.23});this.scheduleSidebarCheck();}
  // Offset pagination remains on the server. The sidebar loads the next batch
  // only near the scroll boundary, preserving the accumulated list and focus.
  private sidebarLoad(page:number){return this.api.list(page,'','all','all',this.sidebarBatch);}
  private dedupePages(tasks:Task[]){const byId=new Map<string,Task>();for(const task of tasks)byId.set(task.id,task);return [...byId.values()];}
  private scheduleSidebarCheck(){
    cancelAnimationFrame(this.sidebarFrame);
    this.sidebarFrame=requestAnimationFrame(()=>{if(!this.destroyed)this.loadMoreIfNear();});
  }
  loadSidebar(reset=false) {
    this.sidebarRequest?.unsubscribe();this.sidebarLoading.set(true);this.sidebarError.set(false);this.sidebarRetryMode='refresh';
    const count=reset?1:Math.max(1,this.sidebarPage());
    if(reset){this.sidebarPage.set(0);this.pageScroller?.nativeElement.scrollTo({top:0,left:0});}
    // Refresh the already-visible window after edits, not just its first page.
    // Cap parallel API requests even if the user scrolled through many batches.
    this.sidebarRequest=from(Array.from({length:count},(_,i)=>i+1)).pipe(mergeMap(page=>this.sidebarLoad(page),3),toArray(),takeUntilDestroyed(this.destroyRef)).subscribe({
      next:pages=>{
        pages.sort((a,b)=>a.pagination.page-b.pagination.page);
        const total=pages[0].pagination.totalPages;
        this.sidebarTasks.set(this.dedupePages(pages.flatMap(p=>p.tasks)));
        this.sidebarPage.set(Math.min(count,total));this.sidebarTotalPages.set(total);this.sidebarLoading.set(false);
        this.scheduleSidebarCheck();
      },
      error:()=>{this.sidebarError.set(true);this.sidebarLoading.set(false);}
    });
  }
  loadMoreIfNear(){
    const el=this.pageScroller?.nativeElement;
    if(!el||this.sidebarLoading()||this.sidebarError()||this.sidebarPage()>=this.sidebarTotalPages())return;
    const horizontal=matchMedia('(max-width: 820px)').matches;
    const distance=horizontal?el.scrollWidth-el.clientWidth-el.scrollLeft:el.scrollHeight-el.clientHeight-el.scrollTop;
    if(distance<140)this.loadNextSidebar();
  }
  loadNextSidebar(){
    if(this.sidebarLoading()||this.sidebarPage()>=this.sidebarTotalPages())return;
    const page=this.sidebarPage()+1;this.sidebarLoading.set(true);this.sidebarError.set(false);this.sidebarRetryMode='append';
    this.sidebarRequest=this.sidebarLoad(page).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next:r=>{
        this.sidebarTasks.update(tasks=>this.dedupePages([...tasks,...r.tasks]));
        this.sidebarPage.set(page);this.sidebarTotalPages.set(r.pagination.totalPages);this.sidebarLoading.set(false);
        this.scheduleSidebarCheck();
      },
      error:()=>{this.sidebarError.set(true);this.sidebarLoading.set(false);}
    });
  }
  retrySidebar(){if(this.sidebarRetryMode==='append')this.loadNextSidebar();else this.loadSidebar();}
  openPage(task:Pick<Task,'id'|'title'>){
    if(this.busy())return;
    clearTimeout(this.toastTimer);this.toast.set('');this.celebrating.set(false);
    if(this.journalId()!==task.id)history.pushState(null,'','#task/'+task.id);
    this.resetTitle();this.headingEpoch++;this.todayView.set(false);this.calendarView.set(false);this.teamsView.set(false);this.journalId.set(task.id);this.journalTitle.set(task.title);this.backToTop();
  }
  private pageIdFromUrl(){return typeof location==='undefined'?null:(/^#task\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(location.hash)?.[1]??null);}
  private workspaceScopeFromUrl():Scope|null{
    const hash=typeof location==='undefined'?'':location.hash;
    return ({'#workspace/all':'all','#workspace/today':'today','#workspace/done':'done'} as Record<string,Scope>)[hash]??null;
  }
  selectToday(){
    if(this.todayView()&&!this.journalId())return;
    this.resetTitle();this.headingEpoch++;history.pushState(null,'','#today');
    this.journalId.set(null);this.calendarView.set(false);this.teamsView.set(false);this.todayView.set(true);this.backToTop();if(!this.expedition.loading())this.expedition.refresh();
  }
  selectCalendar(){
    if(this.calendarView())return;this.resetTitle();this.headingEpoch++;history.pushState(null,'','#calendar');
    this.journalId.set(null);this.todayView.set(false);this.teamsView.set(false);this.calendarView.set(true);this.error.set('');this.backToTop();
  }
  selectTeams(){
    if(this.teamsView())return;this.resetTitle();this.headingEpoch++;history.pushState(null,'','#teams');
    this.journalId.set(null);this.todayView.set(false);this.calendarView.set(false);this.teamsView.set(true);this.backToTop();
  }
  calendarMove(task:Task,status:Status){if(task.status===status||this.busy())return;this.mutate(this.api.update(task.id,{status}),status==='done'?'Nice work! Task completed.':'Task moved');}
  @HostListener('window:popstate')
  restorePageFromUrl(){
    const id=this.pageIdFromUrl(), scope=this.workspaceScopeFromUrl();
    this.resetTitle();this.headingEpoch++;
    this.calendarView.set(location.hash==='#calendar');this.teamsView.set(location.hash==='#teams');
    if(this.calendarView()||this.teamsView()){this.todayView.set(false);this.journalId.set(null);this.error.set('');}
    else if(id){this.todayView.set(false);this.journalId.set(id);}
    else if(scope){this.todayView.set(false);this.calendarView.set(false);this.teamsView.set(false);this.journalId.set(null);this.scope.set(scope);this.q='';this.priority='all';this.filter();this.animateSectionHeading(this.title);}
    else {this.journalId.set(null);this.todayView.set(true);}
    this.backToTop();
  }
  refreshWorkspace(){this.load();this.loadSidebar();this.calendarRefresh.update(v=>v+1);}

  private animateSectionHeading(nextTitle:string){
    const version=++this.headingEpoch;
    // The render callback is tied to Angular's commit, not an arbitrary animation frame.
    afterNextRender({write:()=>{
      if(this.destroyed||version!==this.headingEpoch||this.journalId()||this.todayView()||this.calendarView()||this.teamsView()||!this.motion)return;
      this.zone.runOutsideAngular(()=>this.motion?.add(()=>this.animateTitle(nextTitle)));
    }},{injector:this.injector});
  }
  private message(err: any): string { return err?.error?.message || 'Could not reach TaskFlow. Check the backend and database, then retry.'; }
  search() { clearTimeout(this.searchTimer); this.searchTimer = setTimeout(() => { this.page.set(1); this.load(true); }, 350); }
  filter() { this.page.set(1); this.load(true); }
  clearFilters() { this.q = ''; this.priority = 'all'; this.filter(); }
  selectScope(scope: Scope) {
    if (scope===this.scope() && !this.journalId() && !this.todayView() && !this.calendarView() && !this.teamsView()) return;
    this.resetTitle();history.pushState(null,'','#workspace/'+scope);this.todayView.set(false);this.calendarView.set(false);this.teamsView.set(false);this.journalId.set(null);this.scope.set(scope);this.q='';this.priority='all';
    this.filter();this.animateSectionHeading(this.title);this.backToTop();
  }
  setView(view: 'board' | 'list') { if (this.view() === view || this.dragging()) return; const state = this.captureLayout(); this.view.set(view); this.applyPrefs(); this.playLayout(state); this.refreshScroll(); }
  changePage(step: number) { this.page.update(p => p + step); this.load(true); this.backToTop(); }
  @HostListener('document:keydown', ['$event'])
  keyboard(event: KeyboardEvent) {
    const el = event.target instanceof HTMLElement ? event.target : null;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!this.editor?.nativeElement.open){
      event.preventDefault();
      if(this.journalId()||this.todayView()||this.calendarView()||this.teamsView()){this.selectScope('all');afterNextRender({write:()=>this.host.nativeElement.querySelector<HTMLInputElement>('.search input')?.focus()},{injector:this.injector});}
      else this.host.nativeElement.querySelector<HTMLInputElement>('.search input')?.focus();return;
    }
    if (this.teamsView() || event.key.toLowerCase() !== 'n' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat || this.editor?.nativeElement.open || this.busy() || el?.closest('input, textarea, select, [contenteditable=true]')) return;
    event.preventDefault(); this.openTask();
  }
  cardClick(task: Task) {
    if (!this.dragging() && Date.now() >= this.suppressClickUntil) this.openPage(task);
  }
  dragStart(task: Task) { this.dragging.set(true); this.dragTarget.set(task.status); }
  dragEnd() { this.dragging.set(false); this.dragTarget.set(null); this.suppressClickUntil = Date.now() + 250; }
  openTask(task?: Task, todayDate?:string|null) {
    if (this.busy() || this.editor.nativeElement.open) return;
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    this.editingId = task?.id ?? null;
    this.draft = task ? { title: task.title, summary: task.summary, status: task.status, priority: task.priority, dueDate: task.dueDate } : blankTask('todo');
    if(!task && (this.scope()==='today'||this.todayView())){const d=new Date();this.draft.dueDate=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
    if(!task&&(todayDate||this.scope()==='today'||this.todayView()))this.draft.dueDate=todayDate??this.expedition.data()?.day??this.draft.dueDate;
    if(!task&&this.calendarView())this.draft.dueDate=todayDate??null;
    this.formError = ''; this.closing = false;
    this.editor.nativeElement.showModal();
    this.animate('.editor-content', { y: 18, scale: .975, opacity: .2 }, { duration: .4 });
  }
  closeEditor() {
    if (this.busy() || this.closing || !this.editor.nativeElement.open) return;
    this.closing = true;
    const close = () => {
      if (this.destroyed) return;
      this.zone.run(() => { this.editor.nativeElement.close(); this.closing = false; this.restoreFocus(); });
    };
    const pending = this.frames.get('.editor-content');
    if (pending !== undefined) { cancelAnimationFrame(pending); this.frames.delete('.editor-content'); }
    if (this.motion) {
      this.zone.runOutsideAngular(() => this.motion?.add(() => {
        gsap.to(this.editor.nativeElement.querySelector('.editor-content'), { y: 10, scale: .985, opacity: 0, duration: .17, ease: 'power2.in', overwrite: 'auto', clearProps: 'transform,opacity', onComplete: close });
      }));
    } else close();
  }
  restoreFocus() { this.opener?.focus(); }
  cancelEditor(event: Event) { event.preventDefault(); this.closeEditor(); }
  save() {
    const input = { ...this.draft, status: this.editingId ? this.draft.status : 'todo' as Status, title: this.draft.title.trim(), dueDate: this.draft.dueDate || null };
    if (!input.title) { this.formError = 'Please enter a task title.'; return; }
    const id = this.editingId;
    const {status:_status,...editable}=input;
    this.mutate(id ? this.api.update(id, editable) : this.api.create(input), id ? 'Task updated' : 'Task created', true);
  }
  remove() {
    if (!this.editingId || !window.confirm('Delete this task, its progress notes and attachments permanently? Any XP awarded for it will be removed.')) return;
    if(this.journalId()===this.editingId) this.selectScope('all');
    this.mutate(this.api.remove(this.editingId,this.draft.title), 'Task deleted', true);
  }
  move(task: Task, status: Status, fromDrag = false) {
    if (task.status === status || this.busy() || this.loading()) return;
    const beforeTasks = this.tasks(); const beforeStats = this.stats();
    const state = fromDrag ? undefined : this.captureLayout();
    // Optimistic feedback is only applied to All tasks, where a status move cannot change filter membership.
    const optimistic = this.scope() === 'all';
    if (optimistic) {
      this.tasks.update(tasks => tasks.map(t => t.id === task.id ? { ...t, status } : t));
      this.stats.update(s => ({ ...s, [task.status]: Math.max(0, s[task.status] - 1), [status]: s[status] + 1 }));
      if (fromDrag) this.animate('[data-task-id="' + task.id + '"] .task-body', { y: 8, scale: .96, opacity: .5 }, { duration: .45, ease: 'back.out(1.35)' });
      else this.playLayout(state);
      this.drawRing(); this.refreshScroll();
    }
    this.mutate(this.api.update(task.id, { status }), status === 'done' ? 'Nice work! Task completed.' : 'Task moved', false, () => {
      if (optimistic) { this.tasks.set(beforeTasks); this.stats.set(beforeStats); this.drawRing(); this.refreshScroll(); }

    });
  }
  drop(event: CdkDragDrop<Status, Status, Task>) {
    this.move(event.item.data, event.container.data, true);
  }
  private mutate<T>(operation: Observable<T>, message: string, fromEditor = false, rollback?: () => void) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.formError = '';
    operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        if (fromEditor) this.closeEditor();
        if(message==='Task created'){
          if(this.journalId()||(!this.todayView()&&!this.calendarView()&&!this.teamsView()&&this.scope()==='done'))this.selectScope('all');
          this.page.set(1);this.q='';this.priority='all';
        }
        this.celebrating.set(message === 'Nice work! Task completed.'); this.toast.set(message); if (this.celebrating()) this.celebrate(); this.animate('.toast', { x: 20, opacity: 0, scale: .96 }, { duration: .42, ease: 'back.out(1.5)' });
        clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => { this.toast.set(''); this.celebrating.set(false); }, 3500);
        this.load(fromEditor); this.loadSidebar(message==='Task created');this.calendarRefresh.update(v=>v+1);  if(this.journalId())this.journalRefresh.update(v=>v+1);
      },
      error: err => {
        this.busy.set(false);
        rollback?.();
        if (fromEditor) this.formError = this.message(err); else this.error.set(this.message(err));
      }
    });
  }
}
