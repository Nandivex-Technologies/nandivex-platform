import { createApp } from './app';
import { config } from './config';
import { prisma } from './db';
import { startFileSweeper } from './fileSweeper';
import { startLoadRecorder } from './serverLoad';
import { startTaskScheduler } from './taskScheduler';

const stopTaskScheduler = startTaskScheduler();
const stopFileSweeper = config.NODE_ENV === 'production' ? startFileSweeper() : undefined;
const stopLoadRecorder = startLoadRecorder();
const server = createApp().listen(config.PORT, () => {
  console.log("NandiVex API started.");
});

const shutdown = () => {
  const pending = stopTaskScheduler();
  stopFileSweeper?.();
  stopLoadRecorder();
  server.close(() => {
    void Promise.resolve(pending).then(() => prisma.$disconnect()).finally(() => process.exit(0));
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
