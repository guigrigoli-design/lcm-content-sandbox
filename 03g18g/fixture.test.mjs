import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const raw=readFileSync(new URL('./worker.mjs',import.meta.url));
const sha256=createHash('sha256').update(raw).digest('hex');
const gitBlob=createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
const known=[
  {marker:'baseline-v1',bytes:819,sha256:'918984a0bd822f6b456ca69980d944a625f68331ec25dc0bf135369941347280',gitBlob:'529665177e9d4d3b3ac20b1a2cd9b17041f6b2dd',workerVersion:'ab49ab34-ff16-492a-9ef1-a4c2a56393f1'},
  {marker:'candidate-v2',bytes:820,sha256:'c47b9a429908f66bc51f2df1f07a76486f430fe289c92b3b663f4ff3462ec765',gitBlob:'780e69f07052b056842a6d8ac8107f68f263b2c0',workerVersion:'41158c47-7a88-4b24-aebe-84c22213e434'}
];
const match=known.find(k=>k.sha256===sha256&&k.bytes===raw.length&&k.gitBlob===gitBlob);
assert.ok(match,'Reject unrecognized bytes before executing module');
const expected=process.env.EXPECTED_MARKER;
if(expected)assert.equal(match.marker,expected);
const {default:worker}=await import('data:text/javascript;base64,'+raw.toString('base64'));
const expectedBody={environment:'synthetic-release-sandbox',version:match.marker,content:'FICTITIOUS_ONLY',production:false};
const origin='https://fixture.invalid';
test('exact SHA-256, length and Git blob pinned by 03G.18F.1',()=>{assert.equal(sha256,match.sha256);assert.equal(gitBlob,match.gitBlob);assert.equal(raw.length,match.bytes);});
for(const path of ['/','/health'])test('GET '+path+' matches the exact synthetic body and headers',async()=>{
  const r=await worker.fetch(new Request(origin+path));
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),expectedBody);
  assert.equal(r.headers.get('x-lcm-sandbox-version'),match.marker);
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.equal(r.headers.get('x-content-type-options'),'nosniff');
});
test('POST rejected',async()=>{const r=await worker.fetch(new Request(origin+'/health',{method:'POST',body:'synthetic'}));assert.equal(r.status,405);assert.equal(r.headers.get('allow'),'GET');});
test('unknown path rejected',async()=>assert.equal((await worker.fetch(new Request(origin+'/unknown'))).status,404));
test('query never echoed',async()=>assert.deepEqual(await (await worker.fetch(new Request(origin+'/health?probe=untrusted'))).json(),expectedBody));
test('wrong marker is not equivalent',()=>assert.notEqual(match.marker,known.find(k=>k.marker!==match.marker).marker));
console.log('LCM_03G18G_FIXTURE '+JSON.stringify({...match,sourceCommit:process.env.CHECKED_COMMIT||null,production:false}));
