import { createApp } from './app';
import { connectDatabase } from './config/db';
import { env } from './config/env';
import { seedDemoWorkspace } from './services/sampleDataService';

async function startServer() {
  await connectDatabase();

  if (env.USE_IN_MEMORY_DB) {
    const info = await seedDemoWorkspace();
    console.log(`Seeded in-memory demo workspace (${info.demoUserEmail})`);
  }

  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`SettlementLens API server listening on http://localhost:${env.PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
