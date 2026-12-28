// Aperçu local avec des données d'exemple, effacées à chaque arrêt : node dev/server.mjs
import { createDatabase, startServer } from './backend.mjs';
import { seed } from './seed.mjs';

const db = await createDatabase();
const server = await startServer(db, 4310);
const url = `http://127.0.0.1:${server.address().port}`;
await seed(db, url);
console.log(`Consilium (aperçu local) : ${url}`);
