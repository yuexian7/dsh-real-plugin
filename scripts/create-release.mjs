// Publish dsh-real-plugin from this repository: node scripts/create-release.mjs inspect|release|assets|publish|verify <dist-dir>.
// Only the named repository and official GitHub endpoints are accepted. Never print credentials.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
const owner = 'yuexian7';
const pack = JSON.parse(await readFile('package.json','utf8'));
if (pack.name !== 'dsh-real-plugin') throw Error('unexpected package');
const repo = pack.name, version = pack.version, tag = 'v' + version, mode = process.argv[2], dir = process.argv[3];
if (!/^\d+\.\d+\.\d+$/.test(version) || !['inspect','release','assets','publish','verify'].includes(mode)) throw Error('unexpected version or action');
const api = 'https://api.github.com', path = '/repos/' + owner + '/' + repo;
const git = (...args) => execFileSync('git', args, { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
const credential = execFileSync('git', ['credential','fill'], { input:'protocol=https\nhost=github.com\npath=' + owner + '/' + repo + '.git\n\n', encoding:'utf8', timeout:10000, stdio:['pipe','pipe','ignore'], env:{...process.env, GIT_TERMINAL_PROMPT:'0', GCM_INTERACTIVE:'never'} });
const secret = credential.split(/\r?\n/).find(s => s.startsWith('password='))?.slice(9);
if (!secret) throw Error('no GitHub credential');
async function call(endpoint, {method='GET', json, bytes, type, missing=false}={}) {
  const url = new URL(endpoint, api);
  if (![api,'https://uploads.github.com'].includes(url.origin)) throw Error('unexpected API origin');
  const response = await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(180000),headers:{Authorization:'Bearer '+secret,Accept:'application/vnd.github+json','User-Agent':'real-plugin-publisher','X-GitHub-Api-Version':'2022-11-28',...(type||json?{'Content-Type':type||'application/json'}:{})},body:bytes||(json?JSON.stringify(json):undefined)});
  if (missing && response.status===404) return null;
  if (!response.ok) throw Error(method+' '+url.pathname+' HTTP '+response.status);
  return response.json();
}
const account = await call('/user'); if (account.login !== owner) throw Error('authenticated account is not repository owner');
const remote = await call(path,{missing:true});
if (mode === 'inspect') { const latest = await call(path+'/releases/latest',{missing:true}); console.log(JSON.stringify({account:owner,repo,exists:!!remote,push:remote?.permissions?.push,latest:latest?.tag_name ?? null})); process.exit(0) }
if (remote?.permissions?.push !== true || git('remote','get-url','origin') !== 'https://github.com/'+owner+'/'+repo+'.git') throw Error('unexpected push target');
const head = git('rev-parse','HEAD'), tagged = git('rev-parse',tag+'^{commit}');
const ref = await call(path+'/git/ref/tags/'+tag);
const remoteCommit = ref.object.type === 'tag' ? (await call('/repos/'+owner+'/'+repo+'/git/tags/'+ref.object.sha)).object?.sha : ref.object.sha;
if (head !== tagged || remoteCommit !== head) throw Error('checks require a pushed tag pointing at local HEAD');
const bundle = repo + '-' + version + '.tgz', assets = [bundle, bundle + '.sha256'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const inspectAssets = async (rel, upload=false) => {
  if (!dir) throw Error('verified asset directory required');
  const report = JSON.parse(await readFile(join(dir,'verification.json'),'utf8'));
  if (!report.ok || !report.offlineInstall || !report.payloadMatchesSource || report.tarball !== bundle) throw Error('invalid package verification');
  const files = await call(path+'/releases/'+rel.id+'/assets');
  for (const name of assets) {
    const data = await readFile(join(dir,name)), hash = sha(data);
    if (name === bundle && (hash !== report.sha256 || data.length !== report.bytes)) throw Error('package no longer matches verification');
    if (name !== bundle && !data.toString('utf8').trim().startsWith(report.sha256+' ')) throw Error('checksum file mismatch');
    let asset = files.find(f => f.name === name);
    if (!asset && upload) {
      const url = new URL(rel.upload_url.split('{')[0]);
      if (url.origin !== 'https://uploads.github.com' || url.pathname !== path+'/releases/'+rel.id+'/assets') throw Error('unexpected asset endpoint');
      url.searchParams.set('name', basename(name));
      asset = await call(url.href,{method:'POST',bytes:data,type:name===bundle?'application/gzip':'text/plain'});
    }
    if (!asset || asset.state !== 'uploaded' || asset.size !== data.length || asset.digest !== 'sha256:'+hash) throw Error('remote asset missing or mismatched: '+name);
    console.log(name, asset.digest);
  }
};
const list = await call(path+'/releases?per_page=40'); let rel = list.find(r => r.tag_name === tag);
if (mode === 'release') {
  if (rel) throw Error('release already exists; inspect and resume without recreating');
  const body = await readFile('RELEASE-NOTES.md','utf8');
  rel = await call(path+'/releases',{method:'POST',json:{tag_name:tag,target_commitish:head,name:'Real Plugin '+version,body,draft:true,prerelease:false}});
}
if (!rel) throw Error('release not found');
if (mode === 'assets') { if (!rel.draft) throw Error('uploads require matching draft'); await inspectAssets(rel,true); }
if (mode === 'publish') { if (!rel.draft) throw Error('only publish matching draft'); await inspectAssets(rel); rel = await call(path+'/releases/'+rel.id,{method:'PATCH',json:{draft:false}}); }
if (mode === 'verify') { await inspectAssets(rel); const latest = await call(path+'/releases/latest'); if (latest.tag_name !== tag || rel.draft || rel.prerelease) throw Error('release is not the published latest version'); }
console.log(JSON.stringify({action:mode,tag,commit:head,draft:rel.draft,url:rel.html_url}));