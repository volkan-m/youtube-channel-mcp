import { db } from './config.mjs';

const [command, id] = process.argv.slice(2);
if (command === 'list') {
  console.log(JSON.stringify(db.prepare('SELECT id, channel, action, status, created FROM drafts ORDER BY created DESC LIMIT 50').all(), null, 2));
} else if (command === 'show' && id) {
  const row = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
  if (!row) throw new Error('Taslak bulunamadı.');
  console.log(JSON.stringify({ ...row, payload: JSON.parse(row.payload) }, null, 2));
} else if (command === 'approve' && id) {
  const { changes } = db.prepare("UPDATE drafts SET status='approved' WHERE id=? AND status='pending'").run(id);
  if (!changes) throw new Error('Onay bekleyen taslak bulunamadı.');
  console.log('Onay kaydedildi. MCP üzerinden execute_approved çağrılabilir.');
} else {
  throw new Error('Kullanım: npm run approval -- list | show <id> | approve <id>');
}
