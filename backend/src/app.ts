import express, { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { pageRouter } from './modules/task-pages/page.routes';
import { expeditionRouter } from './modules/expedition/expedition.routes';
import { calendarRouter } from './modules/tasks/calendar.routes';
import { teamRouter, TeamError } from './modules/teams/team.routes';
import { taskRouter } from './modules/tasks/task.routes';
import { TaskNotFound } from './modules/tasks/task.service';

const app = express();
app.use(express.json({ limit: '32kb' }));
app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok', message: 'TaskFlow backend is running' });
});
app.use('/api/expedition', expeditionRouter);
app.use('/api/teams', teamRouter);
app.use('/api/tasks', calendarRouter);
app.use('/api/tasks', pageRouter);
app.use('/api/tasks', taskRouter);
app.use((_req, res) => { res.status(404).json({ message: 'Endpoint not found' }); });
const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof TeamError) {
    res.status(error.statusCode).json({message:error.message});
  } else if (error instanceof ZodError) {
    res.status(400).json({ message: error.issues.map(i => i.message).join('; ') });
  } else if (error instanceof TaskNotFound) {
    res.status(404).json({ message: error.message });
  } else if (error.status === 400 || error.status === 413) {
    res.status(error.status).json({ message: 'Invalid or oversized request body' });
  } else {
    console.error('Request failed:', error);
    res.status(500).json({ message: 'Server error. Please try again.' });
  }
};
app.use(errorHandler);
export default app;
