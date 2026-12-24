import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../app.js',import.meta.url),'utf8');
const block = source.slice(source.indexOf('const GROUPED_DELAY'),source.indexOf('function resetScheduledPersistence'));

function fixture(){
    const env = {time:0,timer:null,flushes:[]};
    const scope = {Math,Date:{now:()=>env.time},persistTimer:null,
        clearTimeout:()=>{env.timer=null;},
        window:{setTimeout:(run,delay)=>{env.timer={run,at:env.time+delay};return 1;}},
        flushPersistence:()=>{scope.api.cancelScheduledPersistence();env.flushes.push(env.time);}};
    scope.api = runInNewContext(block+';({schedulePersistenceFlush,cancelScheduledPersistence,GROUPED_DELAY})',scope);
    env.advance = to=>{
        while(env.timer && env.timer.at<=to){ env.time=env.timer.at; env.timer.run(); }
        env.time=to;
    };
    env.check = ()=>scope.api.schedulePersistenceFlush(scope.api.GROUPED_DELAY);
    env.save = ()=>scope.api.schedulePersistenceFlush(0);
    return env;
}

test('checks made in a row leave in one transaction, never later than six seconds',()=>{
    const app = fixture();
    for(const at of [0,700,1500,2100]){ app.advance(at); app.check(); }
    app.advance(10000);
    assert.deepEqual(app.flushes,[3600]);
    for(let at=10000;at<=17000;at+=1000){ app.advance(at); app.check(); }
    app.advance(30000);
    assert.equal(app.flushes[1],16000);
    assert.equal(app.flushes.length,3);
});

test('an explicit save also carries the waiting checks at once',()=>{
    const app = fixture();
    app.check();
    app.advance(200);
    app.save();
    app.advance(201);
    assert.deepEqual(app.flushes,[200]);
});
