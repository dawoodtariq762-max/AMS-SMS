/* Read-only: prints totals that explain the Earning / Payout / Provider Cost cards.
   No numbers, messages, usernames or passwords are printed.
   Run from the project folder:  node scripts/dashboard-diagnose.js */
'use strict';
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const Database = require('better-sqlite3');
const db = new Database(process.env.DB_FILE || path.join(__dirname, '..', 'backend', 'data.sqlite'), { readonly: true });
const show = (title, sql) => { console.log('\n== ' + title); console.table(db.prepare(sql).all()); };
const real = 'COALESCE(is_test,0)=0';
const paid = "CAST(COALESCE(NULLIF(payout_amount,''),'0') AS REAL)";
show('SMS totals', `SELECT COUNT(*) sms, SUM(agent_id IS NOT NULL) with_agent, SUM(manager_id IS NOT NULL) with_manager,
  SUM(${paid}>0) paid, ROUND(SUM(${paid}),4) payout, SUM(range_id IS NULL) no_range, MIN(received_at) first, MAX(received_at) last FROM sms_records WHERE ${real}`);
show('Why payout is zero', `SELECT COALESCE(NULLIF(limit_reason,''),'(no reason)') reason, COUNT(*) sms FROM sms_records WHERE ${real} AND ${paid}=0 GROUP BY 1`);
show('This month (UTC)', `SELECT COUNT(*) sms, ROUND(SUM(${paid}),4) payout FROM sms_records WHERE ${real} AND received_at >= strftime('%Y-%m-01','now')`);
show('Payment ledger (Manager/Agent earning)', `SELECT COUNT(*) rows_, ROUND(SUM(CAST(amount AS REAL)),4) amount FROM payment_ledger`);
show('Daily stats table (Payout cards)', `SELECT SUM(sms_count) sms, ROUND(SUM(payout_sum),4) payout, SUM(CASE WHEN manager_id=-1 AND agent_id<>-1 THEN sms_count ELSE 0 END) agent_sms_without_manager FROM sms_daily_stats`);
show('Range rates', `SELECT id range_id, rate_1_1, rate_7_1, rate_7_7, rate_30_45, provider_rate_1_1, provider_rate_7_1, provider_rate_7_7, provider_rate_30_45 FROM ranges`);
