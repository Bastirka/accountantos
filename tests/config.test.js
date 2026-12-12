import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const config=fs.readFileSync(new URL('../api/config.js',import.meta.url),'utf8');

test('browser gets Supabase settings from the deployment, not a hardcoded project',()=>{
 assert.match(html,/fetch\('\/api\/config'/);
 assert.doesNotMatch(html,/hoxwynoxgpayfvbszeeo\.supabase\.co/);
 assert.match(config,/SUPABASE_URL/);
 assert.match(config,/SUPABASE_PUBLISHABLE_KEY/);
 assert.doesNotMatch(config,/SUPABASE_SECRET/);
});
