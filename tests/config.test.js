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

test('auth confirmation returns to the current deployment, not a stale Preview alias',()=>{
 assert.match(html,/const authReturnUrl=window\.location\.origin\+'\/'/);
 assert.doesNotMatch(html,/const authReturnUrl='https:\/\/accountantos-chi\.vercel\.app\/'/);
});

import handler from '../api/config.js';
test('configuration rejects a secret accidentally assigned as publishable key',()=>{const old={...process.env};try{process.env.SUPABASE_URL='https://example.supabase.co';process.env.SUPABASE_PUBLISHABLE_KEY='sb_secret_example';const res={status(n){this.code=n;return this},json(x){this.body=x;return this},setHeader(){}};handler({method:'GET'},res);assert.equal(res.code,503);assert.equal(res.body.key,undefined)}finally{process.env=old}});
