import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReviewDiff,collectReviewDiff} from '../src/review-context.mjs';

const sample=`diff --git a/src/payment.js b/src/payment.js
index 1111111..2222222 100644
--- a/src/payment.js
+++ b/src/payment.js
@@ -10,2 +10,3 @@ export function settle(order) {
   return total;
+  if (!order.authorized) throw new Error('forbidden');
+  const token = 'sk-12345678901234567890';
 }
diff --git a/.env b/.env
index 1111111..2222222 100644
--- a/.env
+++ b/.env
@@ -1 +1 @@
-API_KEY=oldsecret
+API_KEY=newsecret
`;

test('review diff parser returns bounded changed-line evidence and redacts secret-like lines',()=>{
 const result=parseReviewDiff(sample);
 assert.equal(result.status,'available');
 assert.deepEqual(result.changed_files,['src/payment.js']);
 assert.equal(result.summary.files,1);
 assert.equal(result.summary.additions,2);
 assert.equal(result.summary.deletions,0);
 const changes=result.files[0].hunks.flatMap(h=>h.changes);
 assert.ok(changes.some(x=>x.kind==='added'&&x.text.includes('forbidden')));
 assert.ok(changes.some(x=>x.text.includes('[redacted possible secret-bearing diff line]')));
 assert.equal(JSON.stringify(result).includes('12345678901234567890'),false);
 assert.equal(result.omitted_sensitive_files,1);
 assert.equal(result.evidence_scope,'read_only_diff_context_not_a_review_verdict');
});

test('review diff parser handles empty and truncated input explicitly',()=>{
 assert.equal(parseReviewDiff('').status,'no_changes');
 const result=parseReviewDiff(sample,{maxOutputChars:200});
 assert.equal(result.truncated,true);
});

test('review diff parser retains deleted tracked files in the review scope',()=>{
 const diff=`diff --git a/src/legacy.js b/src/legacy.js
deleted file mode 100644
--- a/src/legacy.js
+++ /dev/null
@@ -1,1 +0,0 @@
-export const legacy = true;
`;
 const result=parseReviewDiff(diff);
 assert.deepEqual(result.changed_files,['src/legacy.js']);
 assert.equal(result.summary.deletions,1);
 assert.equal(result.files[0].hunks[0].changes[0].kind,'removed');
});

test('review collector uses read-only git diff flags and returns parsed context',()=>{
 let observed=null;
 const result=collectReviewDiff('/workspace',{exec:(command,args,options)=>{
  observed={command,args,options};
  return {status:0,stdout:sample};
 }});
 assert.equal(observed.command,'git');
 assert.ok(observed.args.includes('--no-ext-diff'));
 assert.ok(observed.args.includes('HEAD'));
 assert.equal(observed.options.cwd,'/workspace');
 assert.equal(result.status,'available');
 assert.deepEqual(result.changed_files,['src/payment.js']);
});

test('review collector never treats git errors as an empty clean diff',()=>{
 const result=collectReviewDiff('/workspace',{exec:()=>({status:128,stdout:'',stderr:'not a git repository'})});
 assert.equal(result.status,'unavailable');
 assert.equal(result.reason,'Git diff is unavailable for this workspace.');
});
