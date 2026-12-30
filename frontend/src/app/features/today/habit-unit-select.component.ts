import { Component, ElementRef, ViewChild, OnDestroy, input, output, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { OverlayModule, CdkConnectedOverlay } from '@angular/cdk/overlay';
import { gsap } from 'gsap';
import type { HabitUnit } from './expedition-api.service';

@Component({
 selector:'app-habit-unit-select',standalone:true,imports:[OverlayModule],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`
 <button #trigger type="button" class="unit-trigger" cdkOverlayOrigin #origin="cdkOverlayOrigin"
  role="combobox" aria-haspopup="listbox" [attr.aria-label]="'Unit: '+label()" [attr.aria-expanded]="open()"
  [attr.aria-controls]="open()?listId:null" [disabled]="disabled()" (click)="toggle()" (keydown)="triggerKey($event)">
  <span>{{label()}}</span><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" [class.turned]="open()" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>
 </button>
 <ng-template cdkConnectedOverlay [cdkConnectedOverlayOrigin]="origin" [cdkConnectedOverlayOpen]="open()"
 [cdkConnectedOverlayHasBackdrop]="true" cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
 [cdkConnectedOverlayPositions]="positions" [cdkConnectedOverlayWidth]="panelWidth()" (backdropClick)="close()" (attach)="attached()" (detach)="detached()">
  <div class="unit-panel" [id]="listId" role="listbox" aria-label="Habit unit" (keydown)="optionKey($event)">
   @for(unit of units;track unit.value;let i=$index){
    <button type="button" role="option" [attr.aria-selected]="value()===unit.value" [attr.data-unit]="unit.value" [attr.tabindex]="index()===i?0:-1" (focus)="index.set(i)" (click)="choose(unit.value)">
     <span>{{unit.label}}</span>@if(value()===unit.value){<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg>}
    </button>
   }
  </div>
 </ng-template>`,
 styles:[`
 :host{display:block;min-width:0}.unit-trigger{width:100%;display:flex;justify-content:space-between;align-items:center;gap:6px;padding:8px;border:1px solid var(--tf-line);border-radius:6px;background:var(--tf-surface);color:var(--tf-ink);font-size:12px;text-align:left}.unit-trigger:hover:not(:disabled){border-color:var(--tf-accent)}.unit-trigger svg{flex:none;transition:transform .2s}.turned{transform:rotate(180deg)}.unit-panel{background:var(--tf-surface);color:var(--tf-ink);border:1px solid var(--tf-line-strong);border-radius:9px;padding:4px;box-shadow:0 10px 26px #101c1640;transform-origin:top center}.unit-panel button{display:flex;justify-content:space-between;align-items:center;gap:5px;width:100%;padding:9px 8px;border:0;background:transparent;color:inherit;border-radius:5px;text-align:left;font-size:12px}.unit-panel button:hover,.unit-panel button:focus-visible{background:var(--tf-soft);outline-offset:-2px}.unit-panel button[aria-selected=true]{background:var(--tf-accent-soft);color:var(--tf-accent);font-weight:750}
 `]
})
export class HabitUnitSelectComponent implements OnDestroy {
 private static counter=0;
 readonly listId='habit-unit-'+(++HabitUnitSelectComponent.counter);
 readonly units:{value:HabitUnit;label:string}[]=[{value:'glasses',label:'Glasses'},{value:'pages',label:'Pages'},{value:'minutes',label:'Minutes'},{value:'times',label:'Times'}];
 readonly positions:CdkConnectedOverlay['positions']=[{originX:'start',originY:'bottom',overlayX:'start',overlayY:'top',offsetY:5},{originX:'start',originY:'top',overlayX:'start',overlayY:'bottom',offsetY:-5}];
 value=input.required<HabitUnit>();disabled=input(false);valueChange=output<HabitUnit>();
 open=signal(false);index=signal(0);panelWidth=signal(120);
 label=computed(()=>this.units.find(u=>u.value===this.value())?.label??'Times');
 @ViewChild('trigger',{static:true}) private trigger!:ElementRef<HTMLButtonElement>;
 private animation?:gsap.core.Tween;private raf=0;
 toggle(){if(this.open())this.close();else this.show();}
 private show(){if(this.disabled())return;this.index.set(Math.max(0,this.units.findIndex(u=>u.value===this.value())));this.panelWidth.set(this.trigger.nativeElement.getBoundingClientRect().width);this.open.set(true);}
 private panel(){return document.getElementById(this.listId);}
 private focusOption(){this.panel()?.querySelectorAll<HTMLButtonElement>('button')[this.index()]?.focus();}
 attached(){this.focusOption();this.raf=requestAnimationFrame(()=>{const panel=this.panel();if(!panel)return;if(!matchMedia('(prefers-reduced-motion: reduce)').matches)this.animation=gsap.fromTo(panel,{opacity:0,y:-5,scale:.98},{opacity:1,y:0,scale:1,duration:.22,ease:'power2.out',clearProps:'transform,opacity'});if(!panel.contains(document.activeElement))this.focusOption();});}
 detached(){cancelAnimationFrame(this.raf);this.animation?.kill();this.open.set(false);}
 close(returnFocus=true){this.open.set(false);if(returnFocus)this.trigger.nativeElement.focus();}
 choose(value:HabitUnit){this.valueChange.emit(value);this.close();}
 triggerKey(e:KeyboardEvent){
  if(this.open()){this.optionKey(e);return;}
  if(['ArrowDown','ArrowUp','Enter',' '].includes(e.key)){e.preventDefault();this.show();}
 }
 optionKey(e:KeyboardEvent){
  if(e.key==='Escape'){e.preventDefault();this.close();return;}
  if(e.key==='Tab'){this.close(true);return;}
  if(e.key==='Enter'||e.key===' '){e.preventDefault();this.choose(this.units[this.index()].value);return;}
  const last=this.units.length-1;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Home'||e.key==='End'){
   e.preventDefault();this.index.set(e.key==='Home'?0:e.key==='End'?last:(this.index()+(e.key==='ArrowDown'?1:-1)+this.units.length)%this.units.length);this.focusOption();
  }
 }
 ngOnDestroy(){cancelAnimationFrame(this.raf);this.animation?.kill();}
}
