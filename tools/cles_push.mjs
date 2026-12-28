// À lancer une seule fois, sur votre Mac : node tools/cles_push.mjs
// Écrit la clé publique dans docs/config.js et copie la clé privée dans le presse-papiers, sans l'afficher.
import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../docs/config.js', import.meta.url);
const config = readFileSync(file, 'utf8');
if (config.includes('vapidPublicKey')) {
  console.log('Les clés existent déjà (docs/config.js). Pour les refaire, supprimez la ligne vapidPublicKey.');
  process.exit(0);
}
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const jwk = privateKey.export({ format: 'jwk' });
const pub = publicKey.export({ format: 'jwk' });
const point = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);
execFileSync('pbcopy', { input: jwk.d });
writeFileSync(file, config.replace(/\n\};\s*$/, `\n  vapidPublicKey: '${point.toString('base64url')}',\n};\n`));
console.log('Clé publique enregistrée dans docs/config.js.');
console.log('La clé PRIVÉE est dans le presse-papiers : ajoutez-la sur GitHub comme secret VAPID_PRIVATE_KEY, et ne la donnez à personne.');
