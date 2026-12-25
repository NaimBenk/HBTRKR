import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { translate } from '../src/preferences.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const known=text=>['en','ar','es'].some(language=>translate(text,language)!==text);
// The same word or a brand in every language.
const same=new Set(['HBTRK','OK','Total','Notes','Android','Ctrl + ↵','FR · Français','EN · English','العربية','ES · Español']);

test('every literal passed to t() has its translations',()=>{
    const missing=[];
    for(const file of ['app.js',...readdirSync(new URL('../src/',import.meta.url)).filter(name=>name.endsWith('.mjs') && name!=='studio.mjs').map(name=>'src/'+name)]){
        for(const [,a,b] of read(file).matchAll(/\bt\((?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")\)/g)){
            const text=(a ?? b).replace(/\\(.)/g,'$1');
            if(text && !same.has(text) && !known(text)) missing.push(file+' : '+text);
        }
    }
    assert.deepEqual(missing,[]);
});

test('every text written in the page has its translations',()=>{
    const html=read('index.html').replace(/<(style|script|svg)[\s\S]*?<\/\1>/g,'').replace(/<!--[\s\S]*?-->/g,'');
    const body=html.slice(html.indexOf('<body'));
    const texts=[...body.matchAll(/>([^<>]+)</g),...body.matchAll(/(?:aria-label|placeholder|title)="([^"]+)"/g)]
        .map(match=>match[1].replace(/&amp;/g,'&').trim()).filter(text=>/\p{L}{3}/u.test(text));
    assert.deepEqual([...new Set(texts)].filter(text=>!same.has(text) && !known(text)),[]);
});
