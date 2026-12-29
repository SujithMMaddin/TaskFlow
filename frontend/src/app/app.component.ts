import { Component } from '@angular/core';
import { WorkspaceComponent } from './features/workspace/workspace.component';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [WorkspaceComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {}
