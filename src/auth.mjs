import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { db, oauth, scopes, saveToken } from './config.mjs';

const client = oauth();
const state = randomBytes(32).toString('hex');
const pkce = await client.generateCodeVerifierAsync();
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const code = url.searchParams.get('code');
  if (url.pathname !== '/oauth' || url.searchParams.get('state') !== state || !code) {
    res.writeHead(400).end('Geçersiz OAuth yanıtı.');
    return;
  }
  try {
    const { tokens } = await client.getToken({ code, codeVerifier: pkce.codeVerifier, redirect_uri: redirect });
    if (!tokens.refresh_token) throw new Error('Yenileme tokenı alınamadı.');
    db.prepare('DELETE FROM credentials WHERE id=1').run();
    saveToken(tokens);
    res.end('YouTube bağlantısı tamamlandı. Bu pencereyi kapatabilirsiniz.');
  } catch {
    res.writeHead(500).end('YouTube bağlantısı kurulamadı.');
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const redirect = `http://127.0.0.1:${server.address().port}/oauth`;
console.log(client.generateAuthUrl({
  redirect_uri: redirect, access_type: 'offline', prompt: 'consent', scope: scopes, state,
  code_challenge_method: 'S256', code_challenge: pkce.codeChallenge,
}));
server.setTimeout(30000);
setTimeout(() => server.close(), 300000).unref();
