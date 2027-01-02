/**
 * Panel login sessions — server-side idle expiry.
 * Every panel token carries a session id. The session dies after
 * SESSION_IDLE_MINUTES (default 20, allowed 15–25) without real user activity,
 * or on logout. Only login and POST /api/session/activity refresh it, so the
 * panel's background polling cannot keep an abandoned browser signed in.
 */
const crypto = require('crypto');
const db = require('./db');

const minutes = parseInt(process.env.SESSION_IDLE_MINUTES || '20', 10) || 20;
const IDLE_MS = Math.min(25, Math.max(15, minutes)) * 60 * 1000;
/* The browser logs out at exactly IDLE_MS; the server allows a little longer
   because activity reports are sent at most every 30 seconds. */
const SERVER_LIMIT_MS = IDLE_MS + 60 * 1000;

function create(userId) {
  const sid = crypto.randomBytes(18).toString('hex');
  const now = Date.now();
  db.run('DELETE FROM user_sessions WHERE last_activity < ?', [now - SERVER_LIMIT_MS]);
  db.run('INSERT INTO user_sessions (sid,user_id,created_at,last_activity) VALUES (?,?,?,?)', [sid, userId, now, now]);
  return sid;
}

function destroy(sid) {
  if (sid) db.run('DELETE FROM user_sessions WHERE sid=?', [sid]);
}

function isAlive(sid, userId) {
  if (!sid) return false;
  const s = db.get('SELECT user_id,last_activity FROM user_sessions WHERE sid=?', [sid]);
  if (!s || s.user_id !== userId) return false;
  if (Date.now() - s.last_activity > SERVER_LIMIT_MS) { destroy(sid); return false; }
  return true;
}

function touch(sid) {
  db.run('UPDATE user_sessions SET last_activity=? WHERE sid=?', [Date.now(), sid]);
}

module.exports = { IDLE_MS, create, destroy, isAlive, touch };
