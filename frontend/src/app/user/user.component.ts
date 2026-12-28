import {
  Component,
  computed,
  EventEmitter,
  Input,
  Output,
  signal,
} from '@angular/core';

import { DUMMY_USERS } from './dummy-users';
import { User } from './user.modal';
import { CardComponent } from '../shared/card/card.component';

const randomIndex = Math.floor(Math.random() * DUMMY_USERS.length);

@Component({
  selector: 'app-user',
  imports: [CardComponent],
  templateUrl: './user.component.html',
  styleUrl: './user.component.css',
})
export class UserComponent {
  @Input({ required: true }) user!: User;
  @Input({ required: true }) selected!: boolean;

  @Output() selectUser = new EventEmitter<User>();

  get imgPath() {
    return 'assets/users/' + this.user.avatar;
  }

  onUserClick() {
    this.selectUser.emit(this.user);
  }
}
