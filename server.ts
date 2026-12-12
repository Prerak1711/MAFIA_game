import { createMafiaServer } from './src/server/appFactory.ts';
import { loadPersistedState, savePersistedState } from './src/server/store.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  const persisted = loadPersistedState();
  const instance = await createMafiaServer({
    isProduction,
    mountFrontend: true,
    initialState: persisted,
    onPersist: (state) => savePersistedState(state),
  });

  instance.server.listen(PORT, '0.0.0.0', () => {
    console.log(`MAFIA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'fatal',
      event: 'server_boot_failed',
      errorName: err instanceof Error ? err.name : 'UnknownError',
      errorMessage: err instanceof Error ? err.message : 'Unexpected startup error',
    })
  );
  process.exit(1);
});
