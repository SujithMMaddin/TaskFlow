import { Router } from 'express';

const router = Router();

router.get('/', (req, res) => {
    res.status(200).json({
        status: 'ok',
        message: 'TaskFlow backend is running'
    });
});

export default router;