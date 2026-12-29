import { taskRepository } from './task.repository';
import { CreateTask, ListTasks, UpdateTask } from './task.validation';

export class TaskNotFound extends Error {}
export const taskService = {
  list: (query: ListTasks) => taskRepository.list(query),
  create: (task: CreateTask) => taskRepository.create(task),
  async update(id: string, task: UpdateTask) {
    const updated = await taskRepository.update(id, task);
    if (!updated) throw new TaskNotFound('Task not found');
    return updated;
  },
  async remove(id: string) {
    if (!await taskRepository.remove(id)) throw new TaskNotFound('Task not found');
  }
};
