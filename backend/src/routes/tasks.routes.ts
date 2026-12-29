import { Router } from 'express';

const router = Router();

router.get('/', (req, res) => {
    res.status(200).json([
        {
            id: 't1',
            userId: 'u1',
            title: 'Learn Node.js',
            summary: 'Understand backend architecture',
            dueDate: '2027-01-10',
            status: 'todo',
            priority: 'high'
        },
        {
            id: 't2',
            userId: 'u1',
            title: 'Design TaskFlow dashboard',
            summary: 'Create an interactive Angular UI',
            dueDate: '2027-01-15',
            status: 'in_progress',
            priority: 'medium'
        }
    ]);
});

export default router;