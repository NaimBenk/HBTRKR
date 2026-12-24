import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { watchRelease } from '../src/release.mjs';

const fixture = () => {
    const listeners = new Map(), intervals = new Map(), storage = new Map();
    const env = {
        clock:10000, target:'build-2', busy:false, reloads:0, requests:0,
        document:{hidden:false,addEventListener:(type,fn)=>listeners.set(type,fn)},
        navigator:{onLine:true}, AbortSignal,
        Date:{now:()=>env.clock},
        window:{addEventListener:(type,fn)=>listeners.set(type,fn)},
        sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
        setInterval:(fn,delay)=>intervals.set(delay,fn),
        fetch:async (url,options)=>{
            env.requests++;
            assert.equal(url,'./release.json');
            assert.equal(options.cache,'no-store');
            if(env.fail) throw new Error('offline');
            return {ok:true,json:async()=>({id:env.target})};
        },
        ready:()=>!env.busy,reload:()=>env.reloads++,
        start:async()=>{
            runInNewContext('('+watchRelease.toString()+')({current:"build-1", ready, reload})',env);
            await new Promise(resolve=>setImmediate(resolve));
        },
        tick:async delay=>{ env.clock+=delay; await intervals.get(delay)(); },
        fire:(type,values={})=>listeners.get(type)({type,...values})
    };
    return env;
};

test('a new deployment waits for an editor, pointers and idle time before exactly one reload',async()=>{
    const app=fixture();
    app.busy=true;
    await app.start();
    await app.tick(2000);
    app.busy=false;
    app.fire('pointerdown',{pointerId:8});
    await app.tick(2000);
    assert.equal(app.reloads,0);
    app.fire('pointerup',{pointerId:8});
    app.fire('input');
    assert.equal(app.reloads,0);
    await app.tick(2000);
    await app.tick(2000);
    assert.equal(app.reloads,1);
    // A cached shell that did not upgrade cannot enter a refresh loop.
    await app.start();
    await app.tick(2000);
    assert.equal(app.reloads,1);
});

test('hidden and offline tabs wait for reconnect and recover from failed checks',async()=>{
    const app=fixture();
    app.document.hidden=true;
    await app.start();
    await app.tick(60000);
    app.document.hidden=false;
    app.navigator.onLine=false;
    await app.fire('visibilitychange');
    assert.equal(app.requests,0);
    app.navigator.onLine=true;
    app.fail=true;
    await app.fire('online');
    assert.equal(app.reloads,0);
    app.fail=false;
    await app.tick(60000);
    assert.equal(app.reloads,1);
});

test('matching builds and invalid responses never reload, focus detects a new build',async()=>{
    const app=fixture();
    app.target='build-1';
    await app.start();
    await app.tick(60000);
    app.target='<!doctype html>';
    await app.tick(60000);
    assert.equal(app.reloads,0);
    app.target='build-3';
    app.clock+=10000;
    await app.fire('focus');
    assert.equal(app.reloads,1);
});

test('the checked-in release matches the app shell and the logo uses the calendar action',()=>{
    const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
    const {id}=JSON.parse(read('release.json'));
    assert.ok(read('index.html').includes('data-release="'+id+'"'));
    const app=read('app.js');
    assert.match(app,/appTitle\.onclick = menuCalendar\.onclick;/);
    assert.doesNotMatch(app,/screen\.orientation\.lock|landscape\.toggle/);
});

test('the shell preloads exactly the modules that app.js imports, without a waterfall',()=>{
    const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
    const seen=new Set();
    (function walk(file){
        for(const [,path] of read(file).matchAll(/^import [^;]*?from '(\.[^']+)'/gm)){
            const target=new URL(path,'file:///'+file).pathname.slice(1);
            if(!seen.has(target)){ seen.add(target); walk(target); }
        }
    })('app.js');
    const listed=[...read('index.html').matchAll(/rel="modulepreload" href="\.\/([^"?]+)"/g)].map(m=>m[1]);
    assert.deepEqual(listed.sort(),[...seen].sort());
});
