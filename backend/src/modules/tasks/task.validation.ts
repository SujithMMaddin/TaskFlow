import { z } from 'zod';
export const status = z.enum(['todo', 'in_progress', 'done']);
export const priority = z.enum(['low', 'medium', 'high']);
export const createTask = z.object({
  title: z.string().trim().min(1).max(150),
  summary: z.string().trim().max(5000).default(''),
  status: status.default('todo'),
  priority: priority.default('medium'),
  dueDate: z.iso.date().nullable().default(null)
}).strict();
export const updateTask = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  summary: z.string().trim().max(5000).optional(),
  status: status.optional(), priority: priority.optional(),
  dueDate: z.iso.date().nullable().optional()
}).strict().refine(v => Object.keys(v).length > 0, 'Provide at least one field');
export const listTasks = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  q: z.string().trim().max(150).default(''),
  priority: z.enum(['all', 'low', 'medium', 'high']).default('all'),
  scope: z.enum(['all', 'today', 'done']).default('all')
});
export type CreateTask = z.infer<typeof createTask>;
export type UpdateTask = z.infer<typeof updateTask>;
export type ListTasks = z.infer<typeof listTasks>;
