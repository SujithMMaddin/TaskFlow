import { Component, ElementRef, ViewChild, AfterViewInit, OnDestroy, DestroyRef, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, Observable } from 'rxjs';
import { gsap } from 'gsap';
import { TaskApiService, Task, TaskInput, Priority, Status, Scope } from './task-api.service';

const blankTask = (status: Status = 'todo'): TaskInput => ({ title: '', summary: '', status, priority: 'medium', dueDate: null });

@Component({
  selector: 'app-workspace',
  standalone: true,
  imports: [FormsModule, DatePipe, DragDropModule],
  templateUrl: './workspace.component.html',
  styleUrl: './workspace.component.css'
})
export class WorkspaceComponent implements AfterViewInit, OnDestroy {
  private api = inject(TaskApiService);
  private destroyRef = inject(DestroyRef);
  private host = inject(ElementRef<HTMLElement>);
  @ViewChild('editor') editor!: ElementRef<HTMLDialogElement>;
  private media?: gsap.MatchMedia;
  private motion?: gsap.Context;
  private pending?: Subscription;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private frame = 0;
  private opener?: HTMLElement;

  readonly columns: { status: Status; label: string; hint: string }[] = [
    { status: 'todo', label: 'To do', hint: 'Ready when you are' },
    { status: 'in_progress', label: 'In progress', hint: 'Keep the momentum' },
    { status: 'done', label: 'Done', hint: 'Small wins add up' }
  ];
  readonly sections: { value: Scope; label: string; icon: string }[] = [
    { value: 'all', label: 'All tasks', icon: '▦' },
    { value: 'today', label: 'Due today', icon: '◷' },
    { value: 'done', label: 'Completed', icon: '✓' }
  ];
  tasks = signal<Task[]>([]);
  stats = signal<Record<Status, number>>({ todo: 0, in_progress: 0, done: 0 });
  scope = signal<Scope>('all');
  view = signal<'board' | 'list'>('board');
  total = signal(0);
  page = signal(1);
  totalPages = signal(0);
  loading = signal(true);
  busy = signal(false);
  error = signal('');
  toast = signal('');
  progress = computed(() => this.total() ? Math.round(this.stats().done / this.total() * 100) : 0);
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
    this.media = gsap.matchMedia();
    this.media.add('(prefers-reduced-motion: no-preference)', () => {
      this.motion = gsap.context(() => {
        gsap.from('.intro, .metric, .toolbar', { y: 12, opacity: 0, duration: 0.42, stagger: 0.055, ease: 'power2.out', clearProps: 'transform,opacity' });
      }, this.host.nativeElement);
      return () => { this.motion?.revert(); this.motion = undefined; };
    });
    // Defer signal changes until the initial view is complete.
    queueMicrotask(() => this.load());
  }
  ngOnDestroy() {
    this.media?.revert(); this.pending?.unsubscribe();
    clearTimeout(this.searchTimer); clearTimeout(this.toastTimer); cancelAnimationFrame(this.frame);
  }
  load() {
    clearTimeout(this.searchTimer);
    this.pending?.unsubscribe();
    this.loading.set(true); this.error.set('');
    this.pending = this.api.list(this.page(), this.q.trim(), this.priority, this.scope())
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: result => {
          if (this.page() > Math.max(1, result.pagination.totalPages)) {
            this.page.set(Math.max(1, result.pagination.totalPages)); this.load(); return;
          }
          this.tasks.set(result.tasks); this.stats.set(result.stats);
          this.total.set(result.pagination.total); this.totalPages.set(result.pagination.totalPages);
          this.loading.set(false); this.animate('.task-body', 8);
        },
        error: err => { this.loading.set(false); this.error.set(this.message(err)); }
      });
  }
  private animate(selector: string, distance = 8) {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      if (!this.motion) return;
      this.motion.add(() => {
        const nodes = this.host.nativeElement.querySelectorAll(selector);
        gsap.fromTo(nodes, { y: distance, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, stagger: 0.025, ease: 'power2.out', clearProps: 'transform,opacity', overwrite: 'auto' });
      });
    });
  }
  private message(err: any): string { return err?.error?.message || 'Could not reach TaskFlow. Check the backend and database, then retry.'; }
  search() { clearTimeout(this.searchTimer); this.searchTimer = setTimeout(() => { this.page.set(1); this.load(); }, 350); }
  filter() { this.page.set(1); this.load(); }
  selectScope(scope: Scope) { this.scope.set(scope); this.filter(); }
  setView(view: 'board' | 'list') { this.view.set(view); this.animate('.task-body'); }
  changePage(step: number) { this.page.update(p => p + step); this.load(); }
  openTask(task?: Task, status: Status = 'todo') {
    if (this.busy()) return;
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    this.editingId = task?.id ?? null;
    this.draft = task ? { title: task.title, summary: task.summary, status: task.status, priority: task.priority, dueDate: task.dueDate } : blankTask(status);
    this.formError = '';
    this.editor.nativeElement.showModal();
    this.animate('.editor-content', 14);
  }
  closeEditor() {
    if (this.busy()) return;
    this.editor.nativeElement.close();
    this.restoreFocus();
  }
  restoreFocus() { this.opener?.focus(); }
  cancelEditor(event: Event) { event.preventDefault(); this.closeEditor(); }
  save() {
    const input = { ...this.draft, title: this.draft.title.trim(), dueDate: this.draft.dueDate || null };
    if (!input.title) { this.formError = 'Please enter a task title.'; return; }
    const id = this.editingId;
    this.mutate(id ? this.api.update(id, input) : this.api.create(input), id ? 'Task updated' : 'Task created', true);
  }
  remove() {
    if (!this.editingId || !window.confirm('Delete this task permanently?')) return;
    this.mutate(this.api.remove(this.editingId), 'Task deleted', true);
  }
  move(task: Task, status: Status) {
    if (task.status === status || this.busy()) return;
    this.mutate(this.api.update(task.id, { status }), status === 'done' ? 'Nice work! Task completed.' : 'Task moved');
  }
  drop(event: CdkDragDrop<Status, Status, Task>) {
    this.move(event.item.data, event.container.data);
  }
  private mutate<T>(operation: Observable<T>, message: string, fromEditor = false) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.formError = '';
    operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        if (fromEditor) this.closeEditor();
        this.toast.set(message); this.animate('.toast');
        clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
        this.load();
      },
      error: err => {
        this.busy.set(false);
        if (fromEditor) this.formError = this.message(err); else this.error.set(this.message(err));
      }
    });
  }
}
