import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { Database } from './db/database.ts';
import { createProvider } from './llm/index.ts';

const config = loadConfig();
const database = new Database(config.databasePath);
const provider = createProvider(config);

const server = createApp(config, database, provider).listen(config.port, config.host, (error) => {
  if (error) {
    console.error(`Could not listen on port ${config.port}: ${error.message}`);
    process.exit(1);
  }
  console.log(
    `Assay API on http://${config.host}:${config.port} using ${provider.name} (${provider.model})`,
  );
});

const stop = () => {
  server.close(() => {
    database.close();
    process.exit(0);
  });
  server.closeAllConnections();
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
