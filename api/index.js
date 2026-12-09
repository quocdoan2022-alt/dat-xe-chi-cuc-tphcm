import express from 'express';
import { apiRouter } from '../server/routes.js';

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use('/api', apiRouter);
app.use('/', apiRouter);

export default app;
