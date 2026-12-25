import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

// The start of a session: the copy of this device first, the server after.
const source = readFileSync(new URL('../app.js',import.meta.url),'utf8');
const extract = name => source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n\\}`))[0];
const ada = {uid:'ada',email:'ada@example.org'}, bob = {uid:'bob',email:'bob@example.org'};
const cache = uid => 'hbtrk:sync:v3:'+uid+':cache-v4';

function app(stored = {}){
    const storage = new Map(Object.entries(stored)), log = [];
    const scope = createContext({JSON,Boolean,encodeURIComponent,console:{error(){}},navigator:{onLine:true},
        localStorage:{getItem:key=>storage.get(key) ?? null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
        extractLocalPart:email=>email.split('@')[0],normalizeData:value=>value,clearAllCaches(){},updateUndoButton(){},
        goalUI:{reset(){}},workUI:{clearSelection(){}},notesUI:{close(){}},clearHabitSelection(){},homePage:{},textDrafts:new Map(),t:key=>key,
        clearRealtimeSubscription(){},connectAttempt:0,connectionFailed:()=>log.push('échec'),showInitialSyncState:()=>log.push('attente'),setSyncStatus:state=>log.push('état '+state),
        setAuthedUI:on=>log.push(on ? 'connecté' : 'déconnecté'),
        loadFirestore:async()=>{ if(scope.broken) throw new Error('offline'); },
        initializeFirestore:()=>({}),memoryLocalCache(){},doc:(db,...path)=>path.join('/'),SYNC_DOCUMENT:'fourpill-v3',
        ensureRealtimeSubscription:()=>log.push('écoute '+scope.state().docRef),
        createSyncClient:(uid,send)=>{ log.push('journal '+uid); scope.shown(); return {uid,send,stop:()=>log.push('arrêt '+uid)}; }});
    runInContext(`let currentUser = null, syncClient = null, docRef = null, db = null, app = {}, data = {}, initialSynced = false, preferredNoteDay, focusedDateKey, persistTimer = null, persistSince = 0;
        const LAST_ACCOUNT = 'hbtrk:account';
        function clearTimeout(){}
        function cancelScheduledPersistence(){}
        function shown(){ initialSynced = true; }
        let authEpoch = 0;
        ${['resetScheduledPersistence','rememberAccount','openLocalCopy','openAccount'].map(extract).join('\n')}
        function state(){ return {currentUser,syncClient,docRef,initialSynced}; }`,scope);
    return {scope,storage,log,state:()=>scope.state()};
}
const returning = () => app({'hbtrk:account':JSON.stringify({uid:'ada',email:'ada'}),[cache('ada')]:'{}'});

test('a known device opens its copy at once and only then receives a sender',async()=>{
    const f = returning();
    f.scope.openLocalCopy();
    assert.equal(f.state().currentUser.uid,'ada');
    assert.equal(f.state().syncClient.send,null);
    const client = f.state().syncClient;
    await f.scope.openAccount(ada);
    assert.equal(f.state().syncClient,client);
    assert.equal(typeof client.send,'function');
    assert.equal(f.state().docRef,'users/ada/data/fourpill-v3');
    assert.deepEqual(f.log.filter(line=>/journal|attente|arrêt/.test(line)),['journal ada']);
});

test('another account never inherits the copy that was on screen',async()=>{
    const f = returning();
    f.scope.openLocalCopy();
    f.scope.textDrafts.set('Tâches','Pain');
    await f.scope.openAccount(bob);
    assert.equal(f.scope.textDrafts.size,0);
    assert.deepEqual(f.log.filter(line=>/journal|arrêt/.test(line)),['journal ada','arrêt ada','journal bob']);
    assert.equal(f.state().docRef,'users/bob/data/fourpill-v3');
    assert.equal(JSON.parse(f.storage.get('hbtrk:account')).uid,'bob');
});

test('an expired session closes the copy and forgets the account',async()=>{
    const f = returning();
    f.scope.openLocalCopy();
    await f.scope.openAccount(null);
    assert.equal(f.state().currentUser,null);
    assert.equal(f.state().syncClient,null);
    assert.equal(f.state().initialSynced,false);
    assert.equal(f.storage.has('hbtrk:account'),false);
    assert.equal(f.log.at(-1),'déconnecté');
});

test('without a copy, or with a broken one, the normal sign-in is used',async()=>{
    const f = app({'hbtrk:account':JSON.stringify({uid:'ada'})});
    f.scope.openLocalCopy();
    assert.equal(f.state().currentUser,null);
    const broken = app({'hbtrk:account':'{',[cache('ada')]:'{}'});
    broken.scope.openLocalCopy();
    assert.equal(broken.state().currentUser,null);
    await broken.scope.openAccount(ada);
    assert.equal(typeof broken.state().syncClient.send,'function');
});

test('a Firestore that does not load leaves the copy on screen, still without a sender',async()=>{
    const f = returning();
    f.scope.openLocalCopy();
    f.scope.broken = true;
    await f.scope.openAccount(ada);
    assert.equal(f.state().syncClient.send,null);
    assert.equal(f.state().docRef,null);
    assert.equal(f.state().initialSynced,true);
    f.scope.broken = false;
    await f.scope.openAccount(ada);
    assert.equal(typeof f.state().syncClient.send,'function');
});
