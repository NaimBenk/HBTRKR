import { readFileSync, writeFileSync } from 'node:fs';

// Netlify publishes these files atomically. Local development uses the checked-in id.
const id = process.env.COMMIT_REF;
if(id && /^[a-f0-9]{40,64}$/i.test(id)){
    const html = readFileSync('index.html','utf8');
    const old = JSON.parse(readFileSync('release.json','utf8')).id;
    if(!html.includes('data-release="' + old + '"')) throw new Error('inconsistent release ID');
    const worker = readFileSync('sw.js','utf8');
    if(!worker.includes("RELEASE = '" + old + "'")) throw new Error('inconsistent offline copy');
    writeFileSync('index.html',html.replaceAll(old,id));
    writeFileSync('sw.js',worker.replaceAll(old,id));
    writeFileSync('release.json', JSON.stringify({id})+'\n');
}
