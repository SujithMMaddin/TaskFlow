import { Router } from 'express';
import { z } from 'zod';
import { createTask, updateTask, listTasks } from './task.validation';
import { taskService } from './task.service';

export const taskRouter = Router();
taskRouter.get('/', async (req, res) => {
  res.json(await taskService.list(listTasks.parse(req.query)));
});
taskRouter.post('/', async (req, res) => {
  res.status(201).json(await taskService.create({ ...createTask.parse(req.body), status: 'todo' }));
});
taskRouter.patch('/:id', async (req, res) => {
  res.json(await taskService.update(z.uuid().parse(req.params.id), updateTask.parse(req.body)));
});
taskRouter.delete('/:id', async (req, res) => {
  await taskService.remove(z.uuid().parse(req.params.id));
  res.status(204).end();
});
