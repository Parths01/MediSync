// Offline tracked rebuild source scan; never prints matched credential contents.
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
const files=execFileSync('git',['ls-files','-z','rebuild','README.md','rebuild.mk','.github/workflows/rebuild-ci.yml'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
const badPath=/(^|\/)(\.local-test|\.sample-local|node_modules|dist|backups|uploads|ci-previews|sample-previews|test-results)(\/|$)|(^|\/)\.env(\.demo)?$|\.(pem|key|p12|pfx|sql\.gz|tar\.xz)$/i;
const patterns=[
 ['github-token',new RegExp('gh'+'[pousr]_[A-Za-z0-9]{20,}')],
 ['google-key',new RegExp('AI'+'za[A-Za-z0-9_-]{30,}')],
 ['google-auth-key',new RegExp('A'+'Q\\.[A-Za-z0-9_-]{40,}')],
 ['aws-access-key',new RegExp('AK'+'IA[0-9A-Z]{16}')],
 ['private-key',new RegExp('-----BEGIN '+'(?:RSA |EC |OPENSSH )?PRIVATE KEY-----')],
 ['provider-secret',new RegExp('s'+'k-[A-Za-z0-9_-]{30,}')],
];
const violations=[];let scanned=0;
for(const path of files){if(badPath.test(path)){violations.push({path,rule:'private-artifact-path'});continue;}const full=join(root,path);if(!statSync(full).isFile())continue;const bytes=readFileSync(full);if(bytes.includes(0)||bytes.length>10*1024*1024)continue;scanned++;if(path.endsWith('/scan-source-secrets.mjs'))continue;const text=bytes.toString('utf8');for(const [rule,rx] of patterns)if(rx.test(text))violations.push({path,rule});}
console.log(JSON.stringify({scope:'tracked rebuild, README, make targets and rebuild CI',scanned,violationCount:violations.length,violations}));if(violations.length)process.exitCode=1;
