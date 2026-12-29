import { Component, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './header/header.component';
import { UserComponent } from './user/user.component';
import { DUMMY_USERS } from './user/dummy-users';
import { TasksComponent } from './tasks/tasks.component';
import { User } from './user/user.modal';
import { HealthService } from './core/services/health.service';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    HeaderComponent,
    UserComponent,
    TasksComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit {

  users = DUMMY_USERS;
  selectedUser?: User;

  private healthService = inject(HealthService);

  ngOnInit(): void {

    this.healthService.checkHealth().subscribe({

      next: (response) => {
        console.log('Backend response:', response);
      },

      error: (error) => {
        console.error('Backend connection failed:', error);
      }

    });
  }

  onUserSelect(user: User) {
    this.selectedUser = user;
  }

}