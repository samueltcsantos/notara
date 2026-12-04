// Boot do NOTARA: prepara o administrador e a faxina de sessões, depois sobe o HTTP.
import { buildApp } from './app.ts';
import { ensureAdminUser } from './services/auth.ts';
import { purgeExpiredSessions } from './services/sessions.ts';

const port = Number(process.env.PORT ?? 3000);
await ensureAdminUser();
await purgeExpiredSessions();
buildApp().listen(port, () => console.log(`Notara em http://localhost:${port}`));
