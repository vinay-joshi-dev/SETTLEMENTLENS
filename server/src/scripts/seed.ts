import { connectDatabase, disconnectDatabase } from '../config/db';
import { seedDemoWorkspace } from '../services/sampleDataService';

async function main() {
  await connectDatabase();
  const result = await seedDemoWorkspace();
  console.log('Seed completed successfully:');
  console.log(`  Demo User Email : ${result.demoUserEmail}`);
  console.log(`  Demo Password   : ${result.demoPassword}`);
  console.log(`  Workspace ID    : ${result.workspaceId}`);
  await disconnectDatabase();
}

main().catch((err) => {
  console.error('Seed script failed:', err);
  process.exit(1);
});
