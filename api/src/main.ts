import { createApp } from './app';
import { config } from './config';
import { prisma } from './db';
import { startTaskScheduler } from './taskScheduler';

const stopTaskScheduler = startTaskScheduler();
const server = createApp().listen(config.PORT, () => {
  console.log(`NandiVex API listening on :${config.PORT} (${config.NODE_ENV})`);
});

const shutdown = () => {
  const pending = stopTaskScheduler();
  server.close(() => {
    void Promise.resolve(pending).then(() => prisma.$disconnect()).finally(() => process.exit(0));
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
