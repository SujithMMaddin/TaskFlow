import { Component, ElementRef, ViewChild, Input, Output, EventEmitter, OnDestroy, signal } from '@angular/core';
import { OverlayModule, ConnectedPosition } from '@angular/cdk/overlay';
import { gsap } from 'gsap';
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin';
import { Status } from './task-api.service';

gsap.registerPlugin(MorphSVGPlugin);
@Component({
  selector: 'app-status-menu', standalone: true, imports: [OverlayModule],
  template: `
    <button #trigger cdkOverlayOrigin #origin="cdkOverlayOrigin" class="status-trigger" type="button"
      [attr.data-status]="status" [attr.aria-label]="'Change status of '+title" aria-haspopup="menu"
      [attr.aria-expanded]="open()" [disabled]="disabled"
      (pointerdown)="$event.stopPropagation()" (mousedown)="$event.stopPropagation()" (touchstart)="$event.stopPropagation()"
      (click)="$event.stopPropagation(); toggle()" (keydown)="triggerKey($event)">
      <span class="status-mark"></span>{{label(status)}}
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path #chevron d="M6 9 L12 15 L18 9" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <ng-template cdkConnectedOverlay [cdkConnectedOverlayOrigin]="origin" [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions" [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (backdropClick)="close(true)" (detach)="close(false)" (overlayKeydown)="menuKey($event)" (attach)="attached()">
      <div #menu class="task-status-menu" role="menu" aria-label="Task status" (click)="$event.stopPropagation()">
        @for (option of options; track option.value) {
          <button type="button" role="menuitemradio" [attr.aria-checked]="status===option.value" [attr.data-status]="option.value"
            (click)="choose(option.value)" [class.selected]="status===option.value">
            <span class="status-mark"></span>{{option.label}}
            @if(status===option.value){<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 8l3 3 7-7" stroke-linecap="round" stroke-linejoin="round"/></svg>}
          </button>
        }
      </div>
    </ng-template>`,
  styles: [`
    :host{display:inline-flex;min-width:0;flex:none}.status-trigger,.task-status-menu button{display:flex;align-items:center;gap:7px;white-space:nowrap;border:1px solid var(--tf-line,#dfe4eb);color:var(--tf-ink,#243347);background:var(--tf-surface,#fff);font:600 11px 'Manrope Variable',system-ui,sans-serif;border-radius:6px;padding:6px 8px;cursor:pointer}.status-trigger svg{opacity:.7}.status-trigger:disabled{opacity:.5;cursor:default}.status-trigger:hover:not(:disabled){border-color:var(--tf-accent,#205d77)}.status-mark{width:7px;height:7px;border-radius:50%;background:#8492a6;flex:none}[data-status=in_progress] .status-mark{background:#bd8c2d}[data-status=done] .status-mark{background:#23866a}.task-status-menu{background:var(--tf-surface,#fff);color:var(--tf-ink,#243347);border:1px solid var(--tf-line,#dfe4eb);box-shadow:0 14px 35px #0f203733;border-radius:9px;padding:5px;min-width:160px;transform-origin:top right}.task-status-menu button{width:100%;font-size:12px;border:0;padding:9px 10px;justify-content:flex-start;text-align:left}.task-status-menu button svg{margin-left:auto}.task-status-menu button:hover,.task-status-menu button:focus-visible,.task-status-menu button.selected{background:var(--tf-soft,#edf3f7);outline:none}.task-status-menu button.selected{color:var(--tf-accent,#205d77)}
  `]
})
export class StatusMenuComponent implements OnDestroy {
  @Input({required:true}) status!: Status;
  @Input({required:true}) title!: string;
  @Input() disabled = false;
  @Output() changed = new EventEmitter<Status>();
  @ViewChild('trigger') trigger!: ElementRef<HTMLButtonElement>;
  @ViewChild('chevron') chevron!: ElementRef<SVGPathElement>;
  @ViewChild('menu') menu?: ElementRef<HTMLElement>;
  open = signal(false);
  private tween?: gsap.core.Tween;
  private frame = 0;
  readonly options: {value:Status;label:string}[] = [{value:'todo',label:'To do'},{value:'in_progress',label:'In progress'},{value:'done',label:'Done'}];
  readonly positions: ConnectedPosition[] = [
    {originX:'end',originY:'bottom',overlayX:'end',overlayY:'top',offsetY:5},
    {originX:'end',originY:'top',overlayX:'end',overlayY:'bottom',offsetY:-5}
  ];
  label(status: Status) { return this.options.find(o=>o.value===status)?.label ?? status; }
  private reduced(){return window.matchMedia('(prefers-reduced-motion: reduce)').matches;}
  private arrow(up:boolean){
    const d=up?'M6 15 L12 9 L18 15':'M6 9 L12 15 L18 9';
    if(this.reduced()) this.chevron.nativeElement.setAttribute('d',d);
    else gsap.to(this.chevron.nativeElement,{morphSVG:d,duration:.22,ease:'power2.out',overwrite:true});
  }
  toggle(){if(this.open())this.close(true);else{this.open.set(true);this.arrow(true);}}
  triggerKey(e:KeyboardEvent){if(e.key==='ArrowDown' || e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();if(!this.open())this.toggle();}}
  attached(){
    cancelAnimationFrame(this.frame);
    this.frame=requestAnimationFrame(()=>{
      const el=this.menu?.nativeElement;if(!el||!this.open())return;
      if(!this.reduced())this.tween=gsap.fromTo(el,{opacity:0,y:-5,scale:.96},{opacity:1,y:0,scale:1,duration:.21,ease:'power3.out',clearProps:'transform,opacity'});
      (el.querySelector<HTMLButtonElement>('[aria-checked=true]')??el.querySelector<HTMLButtonElement>('button'))?.focus();
    });
  }
  menuKey(e:KeyboardEvent){
    if(e.key==='Escape'||e.key==='Tab'){if(e.key==='Escape')e.preventDefault();this.close(e.key==='Escape');return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    const buttons=Array.from(this.menu?.nativeElement.querySelectorAll('button')??[]);if(!buttons.length)return;
    e.preventDefault();const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
  }
  close(focus:boolean){if(!this.open())return;this.open.set(false);cancelAnimationFrame(this.frame);this.tween?.kill();this.arrow(false);if(focus)this.trigger.nativeElement.focus();}
  choose(status:Status){this.close(true);if(status!==this.status)this.changed.emit(status);}
  ngOnDestroy(){cancelAnimationFrame(this.frame);this.tween?.kill();if(this.chevron)gsap.killTweensOf(this.chevron.nativeElement);}
}
