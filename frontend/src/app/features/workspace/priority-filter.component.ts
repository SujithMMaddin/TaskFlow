import { Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild, signal } from '@angular/core';
import { OverlayModule, ConnectedPosition } from '@angular/cdk/overlay';
import { gsap } from 'gsap';
import { Priority } from './task-api.service';
type Filter=Priority|'all';

@Component({
 selector:'app-priority-filter',standalone:true,imports:[OverlayModule],
 templateUrl:'./priority-filter.component.html',styleUrl:'./priority-filter.component.css'
})
export class PriorityFilterComponent implements OnDestroy {
 @Input({required:true}) value:Filter='all';
 @Input() disabled=false;
 @Output() changed=new EventEmitter<Filter>();
 @ViewChild('trigger') trigger!:ElementRef<HTMLButtonElement>;
 @ViewChild('menu') menu?:ElementRef<HTMLElement>;
 readonly open=signal(false);
 readonly options:{value:Filter;label:string}[]=[{value:'all',label:'All priorities'},{value:'high',label:'High priority'},{value:'medium',label:'Medium priority'},{value:'low',label:'Low priority'}];
 readonly positions:ConnectedPosition[]=[
  {originX:'end',originY:'bottom',overlayX:'end',overlayY:'top',offsetY:6},
  {originX:'end',originY:'top',overlayX:'end',overlayY:'bottom',offsetY:-6}
 ];
 private frame=0;private tween?:gsap.core.Tween;
 get label(){return this.options.find(x=>x.value===this.value)?.label??'All priorities';}
 toggle(){if(this.disabled)return;if(this.open())this.close(true);else this.open.set(true);}
 triggerKey(event:KeyboardEvent){if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();if(!this.open())this.toggle();}}
 attached(){
  cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>{
    const el=this.menu?.nativeElement;if(!el||!this.open())return;
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)this.tween=gsap.fromTo(el,{opacity:0,y:-7,scale:.97},{opacity:1,y:0,scale:1,duration:.22,ease:'power3.out',clearProps:'transform,opacity,visibility'});
    (el.querySelector<HTMLButtonElement>('[aria-checked=true]')??el.querySelector<HTMLButtonElement>('button'))?.focus();
  });
 }
 close(focus:boolean){
   if(!this.open())return;this.open.set(false);cancelAnimationFrame(this.frame);this.tween?.kill();
   if(focus)this.trigger.nativeElement.focus();
 }
 choose(value:Filter){this.close(true);if(value!==this.value)this.changed.emit(value);}
 menuKey(event:KeyboardEvent){
  if(event.key==='Escape'){event.preventDefault();this.close(true);return;}
  if(event.key==='Tab'){this.close(true);return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  const buttons=Array.from(this.menu?.nativeElement.querySelectorAll('button')??[]);if(!buttons.length)return;
  event.preventDefault();const i=buttons.indexOf(document.activeElement as HTMLButtonElement);
  buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(i+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
 }
 ngOnDestroy(){cancelAnimationFrame(this.frame);this.tween?.kill();}
}
