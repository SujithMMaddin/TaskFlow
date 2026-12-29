import express from 'express';
import healthRoutes from './routes/health.routes';
import tasksRoutes from './routes/tasks.routes';

const app = express();

app.use('/api/health', healthRoutes);
app.use('/api/tasks', tasksRoutes);

export default app;