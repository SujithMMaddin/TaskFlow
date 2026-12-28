import express from 'express';

const app = express();
const PORT = 3000;

app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        message: 'TaskFlow backend is running'
    });
});

app.listen(PORT, '127.0.0.1', () => {
    console.log(`Server running at http://127.0.0.1:${PORT}`);
});