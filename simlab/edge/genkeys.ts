// Generates the offline-authorization key pair: OFFLINE_SIGNING_JWK (secret, edge functions) and offlinePublicJwk (config.js).
import { generateKeys } from '../../supabase/functions/_shared/offline.ts';
const k = await generateKeys();
console.log(JSON.stringify({ OFFLINE_SIGNING_JWK: k.privateJwk, offlinePublicJwk: k.publicJwk }));
