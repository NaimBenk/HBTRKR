import { validYearGoals } from '../src/year-goals.mjs';
import { retryDelay } from '../src/sync-errors.mjs';
import { validWork } from '../src/work.mjs';
import { validEpisodes } from '../src/episode.mjs';
import { holidayName } from '../src/holidays.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SyncClient } from '../src/sync-client.mjs';
import { documentPatch, encodeDocument, storageBytes, storageBreakdown } from '../src/firestore-storage.mjs';
import { equal } from '../src/sync-model.mjs';
import { syncErrorMessage } from '../src/sync-errors.mjs';
import { applyChanges, changesBetween, inverseChanges, commitBatch, initializeDocument, habitId, clone, SYNC_DOCUMENT, SYNC_VERSION } from '../src/sync-model.mjs';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { duplicateTaskGroup, groupTaskRows, parseTaskLines, planTaskDrop, repairTaskParents, restoreNestedParents, taskParent } from '../src/task-tree.mjs';
import { goalsByMonth, normalizeMonthlyGoals } from '../src/monthly-goals.mjs';

// Exercise the actual app's normalization/backup code, not a copy of its schema.
const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const pureApp = appSource.slice(appSource.indexOf('const HABIT_STATUS'), appSource.indexOf('function showToast'));
const functions = ['normalizeHabitName','nextDateKey'].map(name => appSource.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))[0]).join('\n');
const dates = appSource.split('\n').filter(line => /^const (formatDateKey|parseDateKey) =/.test(line)).join('\n');
const appModel = runInNewContext(`${pureApp}\n${dates}\n${functions}\n({normalizeData,exportableData,validateBackupData,resumeHabit})`, { habitId, repairTaskParents, restoreNestedParents, taskParent, normalizeMonthlyGoals, validWork, validEpisodes, validYearGoals });
const normalize = raw => clone(appModel.normalizeData(raw));

test('merged tasks retain their line breaks in backups and on reload',()=>{
    const name='First\nSecond\nThird';
    const data=normalize({tasks:[{id:'merged',date:'2026-12-25',name}]});
    assert.equal(normalize(appModel.exportableData(data)).tasks[0].name,name);
});

test('monthly episode drafts survive backup, sync across months, clearing and undo',()=>{
    const episodes={'2026-11':{income:0,steps:320,includeNotes:false,mood:'Bien'}};
    const backup=clone(appModel.exportableData({episodes}));
    assert.equal(appModel.validateBackupData(backup),true);
    assert.deepEqual(normalize(backup).episodes,episodes);
    const other={'2026-12':{sport:4}};
    const merged=applyChanges({episodes:other},changesBetween({},backup)).data;
    assert.deepEqual(merged.episodes,{...episodes,...other});
    const clear=changesBetween(merged,{...merged,episodes:other});
    const result=applyChanges(merged,clear).data;
    assert.deepEqual(result.episodes,other);
    assert.deepEqual(applyChanges(result,inverseChanges(clear)).data.episodes,merged.episodes);
    assert.equal(appModel.validateBackupData({...backup,episodes:{'2026-12':{steps:-10}}}),false);
    const accepted=episodes=>validEpisodes(episodes);
    // The year has its own record, and a field of a later version never locks the account.
    assert(accepted({'2026':{word:'Élan',q1:'Reprendre le sport',lesson:'x'.repeat(80),win1:'x'.repeat(80),win20:'Passer le code'},'2026-12':{worked:'Oui',failed:'Non',later:'un champ à venir'}}));
    for(const wrong of [{'2026':{win1:'x'.repeat(81)}},{'2026':{win1:3}},{'2026':{later:'x'.repeat(201)}},{'2026-13':{}},{'2026-12':{mood:3}},{'2026-12':{sport:'3'}},{'2026-12':{sport:1.5}},{'2026-12':{mood:true}},{'2026-12':{later:{}}},{'2026-12':null},[]])
        assert.equal(accepted(wrong),false,JSON.stringify(wrong));
});

test('monthly goals carry forward and unlock after three consecutive successful reviews', () => {
    const goal = { id:'goal-1',title:'Préparer le podcast' };
    const passed = { [goal.id]:{ success:true, carry:true } };
    const missed = { [goal.id]:{ success:false, carry:true } };
    const december = { configured:true,entries:[goal],review:passed };
    const january = { configured:true,entries:[],review:passed };
    const february = { configured:true,entries:[],review:passed };
    const plans = { '2026-12':december,'2027-01':january,'2027-02':february };
    const result = goalsByMonth(plans,'2027-03');
    assert.deepEqual(result.achievements,[{...goal,month:'2027-02',streak:3}]);
    assert.deepEqual(result.periods.get('2027-03'),[]);
    assert.deepEqual(goalsByMonth({...plans,'2027-01':{...january,review:missed}},'2027-03').achievements,[]);
    const saved = normalize({monthlyGoals:plans});
    assert.deepEqual(clone(appModel.exportableData(saved).monthlyGoals),plans);
    const changes = changesBetween({},saved);
    assert.deepEqual(applyChanges({},changes).data.monthlyGoals,plans);
});

test('normalization and JSON backup keep monthly goal links, dates and explicit opt-outs',()=>{
    const habit = {id:'legacy:lecture',name:'Livres',startDate:'2026-03-10',frequency:'daily'};
    const plan = {configured:true,entries:[{id:'one',habitId:habit.id,title:'Lecture'}],review:{},dismissed:['two']};
    const original = {habits:[habit],monthlyGoals:{'2026-03':plan},completions:{'2026-03-11':{Livres:'done'}}};
    const restored = normalize(clone(appModel.exportableData(normalize(original))));
    assert.deepEqual(restored.monthlyGoals,original.monthlyGoals);
    assert.deepEqual(restored.completions,original.completions);
    assert.equal(restored.habits.length,1);
    assert.equal(restored.habits[0].startDate,habit.startDate);
    assert.equal(restored.habits[0].id,plan.entries[0].habitId);
});

const task = (id, extra={}) => ({ id, name:id, date:'2026-09-07', kind:'task', status:'pending', important:false, rolloverFromId:null, rolloverRootId:null, ...extra });
const habit = { id:'h1', name:'Lecture', startDate:'2026-09-01', mode:'weekly', daysOfWeek:[0,1,2,3,4,5,6] };
const base = () => ({ habits:[clone(habit)], tasks:[task('one'),task('two')], completions:{}, dayColors:{}, taskRolloverSkips:{}, _rev:1, _syncVersion:SYNC_VERSION });
const edit = (state, action) => { const result=clone(state); action(result); return result; };
const merge = (remote, before, after) => applyChanges(remote, changesBetween(before,after));

test('compact storage round-trips through v4, preserving rollovers, nested items and backups',()=>{
    const source=base();
    source.tasks.push(task('child',{parentId:'one'}),task('grand',{parentId:'child',important:true}),
        task('split',{kind:'separator',name:''}),task('copy',{date:'2026-09-08',rolloverFromId:'one',rolloverRootId:'one'}));
    source.permanentNotes=[{id:'p',text:'p'},{id:'c',text:'c',parentId:'p'},{id:'g',text:'g',parentId:'c'}];
    const original=normalize(source);
    const wire=encodeDocument(original);
    assert.deepEqual(normalize(wire),original);
    assert.equal(wire.tasks.find(row=>row.id==='copy').rolloverRootId,'one');
    assert.equal(wire.nestedParents['permanent/g'],'c');
    assert.equal(wire.nestedParents['tasks/grand'],'child');
    assert.deepEqual(normalize(appModel.exportableData(wire)),normalize(appModel.exportableData(original)));
    assert.deepEqual(original,normalize(source));
});

test('a habit check sends one day and revision on a large compact calendar',t=>{
    const source=base();
    source.tasks=Array.from({length:2000},(_,i)=>task('task-'+i,{name:'Révision '+i,status:i%2?'done':'pending'}));
    const original={...normalize(source),_syncVersion:3,_writerVersion:4};
    const wire=encodeDocument(original);
    const next={...wire,_rev:2,completions:{'2026-09-07':{'Lecture.📖':'done'}}};
    const patch=documentPatch(wire,next,equal);
    assert.deepEqual(patch,{'completions.2026-09-07':{'Lecture.📖':'done'},_rev:2});
    const bytes=value=>Buffer.byteLength(JSON.stringify(value));
    t.diagnostic(JSON.stringify({expanded:storageBytes(original),compact:storageBytes(wire),fullJSON:bytes(original),patchJSON:bytes(patch)}));
    assert.ok(storageBytes(wire)<storageBytes(original)*.7);
    assert.ok(bytes(patch)<100);
    assert.deepEqual(documentPatch(next,wire,equal),{completions:{},_rev:1});
    assert.deepEqual(documentPatch({work:{}},{work:{'a.b':1}},equal),{work:{'a.b':1}});
});

test('subtasks group with their parent and survive backup and replay', () => {
    const before = normalize(base());
    const after = normalize(edit(before, state => {
        state.tasks.push(task('child', { parentId:'one' }));
        state.tasks.push(task('orphan', { parentId:'missing' }));
    }));
    const merged = merge(before, before, after).data;
    const backup = clone(appModel.exportableData(merged));
    const restored = normalize(backup);
    assert.deepEqual(groupTaskRows(restored.tasks).map(task => task.id), ['one','child','two','orphan']);
    assert.equal(restored.tasks.find(task => task.id === 'child').parentId, 'one');
    assert.equal(restored.tasks.find(task => task.id === 'orphan').parentId, undefined);
    const deleted = edit(before, state => { state.tasks.shift(); });
    const concurrent = merge(merged, before, deleted).data;
    assert.equal(concurrent.tasks.find(task => task.id === 'child').parentId, undefined);
});

test('task input recognizes titles, groups consecutive subtasks and resets at spacers', () => {
    const entries = parseTaskLines(' . Travail\r\nEnvoyer le dossier\r\n-Préparer les pièces\r\n-Relire\r\n\r\n-Sans parent\r\n');
    assert.deepEqual(entries, [
        { kind:'separator',name:'Travail' }, { kind:'task',name:'Envoyer le dossier' },
        { kind:'task',name:'Préparer les pièces',parentIndex:1 }, { kind:'task',name:'Relire',parentIndex:1 },
        { kind:'separator',name:'' }, { kind:'task',name:'Sans parent',parentIndex:null }
    ]);
    const source = normalize({ ...base(), tasks:entries.slice(0,-1).map(({parentIndex,...entry},i) =>
        task(String(i), { ...entry, ...(parentIndex === undefined ? {} : { parentId:String(parentIndex) }) })) });
    const backup = clone(appModel.exportableData(source));
    assert.ok(appModel.validateBackupData(backup));
    assert.deepEqual(normalize(backup).tasks, source.tasks);
});

test('a calendar drop can land before another day’s rows or on an empty day', () => {
    const previous = normalize({ ...base(), tasks:[
        task('root',{status:'done'}), task('child',{parentId:'root'}),
        task('target',{date:'2026-09-08',name:'root'})
    ] });
    const origin = previous.tasks.slice(0,2);
    const destination = previous.tasks.slice(2);
    const drop = planTaskDrop(origin, new Set(['root']), 'target', { before:true, destination });
    assert.deepEqual(drop.order, ['root','child','target']);
    const moved = drop.moved.map(({task,parentId}) => ({...task,parentId,date:'2026-09-08'}));
    const changes = changesBetween(previous, { ...previous, tasks:[...moved,...destination] });
    const result = applyChanges(previous, changes);
    assert.deepEqual(result.conflicts, []);
    assert.deepEqual(result.data.tasks.map(item => [item.id,item.date,item.parentId,item.status]), [
        ['root','2026-09-08',undefined,'done'],['child','2026-09-08','root','pending'],['target','2026-09-08',undefined,'pending']
    ]);
    const empty = planTaskDrop(origin, new Set(['child']), null, { destination:[] });
    assert.deepEqual(empty.order, ['child']);
    assert.equal(empty.moved[0].parentId, undefined);
});

test('dropping a selection under another task preserves its order and supports outdenting', () => {
    const tasks = [task('root'),task('existing',{parentId:'root'}),task('first'),task('second'),task('tail')];
    const ids = new Set(['second','first']);
    const nested = planTaskDrop(tasks, ids, 'root', { indent:true });
    assert.deepEqual(nested.order, ['root','first','second','existing','tail']);
    assert.deepEqual(nested.moved.map(({task,parentId}) => [task.id,parentId]), [['first','root'],['second','root']]);

    const state = tasks.map(item => ids.has(item.id) ? { ...item, parentId:'root' } : item);
    const outdented = planTaskDrop(groupTaskRows(state), ids, 'existing');
    assert.deepEqual(outdented.order, ['root','existing','first','second','tail']);
    assert.equal(outdented.lineId, 'existing');
    assert.ok(outdented.moved.every(item => !item.parentId));
    const branch = planTaskDrop(state, new Set(['root']), 'tail', { indent:true });
    assert.deepEqual(branch.moved.map(item=>item.parentId),['tail','root','root','root']);
});

test('the exported two-child grouping shape replays atomically on the latest task state', () => {
    const previous = normalize({ ...base(), tasks:['target','other','a','b'].map(id => task(id)) });
    const grouped = edit(previous, state => {
        for(const child of state.tasks.slice(2)) child.parentId = 'target';
        state.tasks.push(state.tasks.splice(1,1)[0]);
    });
    const changes = changesBetween(previous, grouped);
    const concurrent = edit(previous, state => { state.tasks[2].status = 'done'; });
    const result = applyChanges(concurrent, changes);
    assert.deepEqual(result.conflicts, []);
    assert.deepEqual(result.data.tasks.map(item => [item.id,item.parentId]), [
        ['target',undefined],['a','target'],['b','target'],['other',undefined]
    ]);
    assert.equal(result.data.tasks[1].status, 'done');

    const missing = edit(previous, state => { state.tasks.shift(); });
    const rejected = applyChanges(missing, changes);
    assert.deepEqual(rejected.data, missing);
    assert.deepEqual(rejected.conflicts.map(change => change.reason), ['task-parent-missing','task-parent-missing']);
});

test('duplicating a parent creates fresh linked tasks tomorrow and undo only removes the copies', () => {
    const source = normalize({ ...base(), tasks:[
        task('root',{status:'done',important:true}),task('child',{parentId:'root',status:'skipped'}),
        task('existing',{date:'2026-09-08'})
    ] });
    let id = 0;
    const copies = duplicateTaskGroup(source.tasks, new Set(['root']), '2026-09-08', () => `copy-${++id}`);
    const changes = changesBetween(source, { ...source, tasks:[...source.tasks,...copies] });
    const result = applyChanges(source, changes);
    assert.deepEqual(result.conflicts, []);
    assert.deepEqual(result.data.tasks.slice(0,3), source.tasks);
    assert.deepEqual(result.data.tasks.slice(3).map(item => [item.id,item.status,item.parentId,item.important]), [
        ['copy-1','pending',undefined,true],['copy-2','pending','copy-1',false]
    ]);
    assert.deepEqual(applyChanges(result.data, inverseChanges(changes)).data, source);
});

test('merging old duplicate rollovers retains children attached to either recorded parent id', () => {
    const state = { ...base(), tasks:[
        task('kept',{rolloverFromId:'origin',rolloverRootId:'origin'}),
        task('merged',{rolloverFromId:'origin',rolloverRootId:'origin'}),
        task('child',{parentId:'merged'})
    ] };
    assert.deepEqual(normalize(state).tasks.map(item => [item.id,item.parentId]), [
        ['kept',undefined],['child','kept']
    ]);
});

test('moving a group to tomorrow preserves order, concurrent status changes and undo', () => {
    const tomorrow = '2026-09-08';
    const previous = { ...base(), tasks:[task('root'),task('child',{parentId:'root'}),task('other'),task('destination',{date:tomorrow})] };
    const target = { ...previous, tasks:[previous.tasks[2],previous.tasks[3],...previous.tasks.slice(0,2).map(item => ({...item,date:tomorrow}))] };
    const concurrent = edit(previous, state => { state.tasks[1].status = 'done'; });
    const changes = changesBetween(previous, target);
    const moved = applyChanges(concurrent, changes);
    assert.equal(moved.conflicts.length, 0);
    assert.deepEqual(moved.data.tasks.map(item => item.id), ['other','destination','root','child']);
    assert.equal(moved.data.tasks.at(-1).parentId, 'root');
    assert.equal(moved.data.tasks.at(-1).status, 'done');
    const undone = applyChanges(moved.data, inverseChanges(changes));
    assert.equal(undone.conflicts.length, 0);
    assert.deepEqual(undone.data.tasks, concurrent.tasks);

    const newerChild = edit(previous, state => state.tasks.push(task('new child',{parentId:'root'})));
    const rejected = applyChanges(newerChild, changes);
    assert.ok(rejected.conflicts.length);
    assert.deepEqual(rejected.data, newerChild);
});

test('backup preserves completions for habit names inherited from Object.prototype', () => {
    const state = base();
    state.habits[0].name = '__proto__';
    state.completions['2026-09-07'] = { ['__proto__']:'done' };
    const backup = clone(appModel.exportableData(normalize(state)));
    assert.deepEqual(backup.completions, state.completions);
});
class Storage {
    values=new Map(); fail=false;
    get length(){return this.values.size;}
    key(index){return [...this.values.keys()][index];}
    getItem(key){return this.values.get(key) ?? null;}
    setItem(key,value){if(this.fail) throw new Error('quota'); this.values.set(key,value);}
    removeItem(key){this.values.delete(key);}
}

test('recovery exports one entry per rejected batch even when several tabs receive its receipt', () => {
    const storage = new Storage();
    const sync = new SyncClient({ uid:'test', storage, id:() => 'stream' });
    const first = { batch:{ id:'rejected-batch' }, conflicts:[{ field:'parentId' }] };
    const other = { undo:{ id:'undo' }, conflicts:[{ field:'status' }] };
    sync.write('conflicts', [first,other,first]);
    assert.deepEqual(sync.savedConflicts(), [first,other]);
    sync.stop();
});

// Optimistic transaction harness: a conflicting commit retries against fresh
// server state, just as Firestore does. No account or production writes involved.
class Server {
    docs=new Map([[SYNC_DOCUMENT,base()]]); versions=new Map(); retries=0;
    snapshot(key){const value=this.docs.get(key); return { exists:()=>value!==undefined, data:()=>value===undefined ? undefined : clone(value) };}
    run=async callback => {
        for(let attempt=0;attempt<30;attempt++){
            const reads=new Map(), writes=new Map();
            const result=await callback({
                get:async key=>{reads.set(key,this.versions.get(key)||0); await Promise.resolve(); return this.snapshot(key);},
                set:(key,value)=>writes.set(key,clone(value)),
                update:(key,patch)=>{
                    const data=clone(this.docs.get(key));
                    for(const [path,value] of Object.entries(patch)){
                        const [field,bucket]=path.split('.');
                        if(bucket) data[field][bucket]=clone(value);
                        else data[field]=clone(value);
                    }
                    writes.set(key,data);
                }
            });
            if([...reads].some(([key,version])=>(this.versions.get(key)||0)!==version)){this.retries++;continue;}
            for(const [key,value] of writes){this.docs.set(key,value);this.versions.set(key,(this.versions.get(key)||0)+1);}
            return result;
        }
        throw new Error('contention');
    };
    // Synthetic clients use identity normalization, including non-app statuses.
    send=batch=>commitBatch({run:this.run,target:SYNC_DOCUMENT,receipt:'receipt:'+batch.stream,batch,normalize:clone,encode:clone});
    get value(){return this.docs.get(SYNC_DOCUMENT);}
}
function client(server, {storage=new Storage(),uid='alice',online=()=>true,send=server.send}={}){
    const states=[], conflicts=[], views=[];
    const result=new SyncClient({uid,storage,send,normalize:clone,online,
        onStatus:state=>states.push(state),onConflict:value=>conflicts.push(value),onView:view=>views.push(view)});
    result.receive(server.value,true);
    return Object.assign(result,{states,conflicts,views});
}

test('oversized changes never enter the outbox, shrinking a full calendar remains possible',()=>{
    const server=new Server(), tab=client(server);
    const large=edit(tab.view,d=>d.tasks[0].name='é'.repeat(510000));
    assert.throws(()=>tab.record(large),/calendar-full/);
    assert.equal(tab.batches().length,0);
    tab.receive({...large,_rev:2});
    assert.equal(tab.record(edit(tab.view,d=>d.tasks[0].name='é'.repeat(505000))),true);
    tab.stop();
});

test('a storage race keeps the complete batch recoverable, acknowledges once and allows subsequent changes',async()=>{
    const server=new Server(), tab=client(server);
    tab.record(edit(tab.view,d=>d.tasks[0].name='x'.repeat(20000)));
    const batch=tab.batches()[0];
    server.value.tasks[1].name='y'.repeat(990000);
    server.value._rev++;
    await tab.flush();
    assert.equal(tab.batches().length,0);
    assert.equal(tab.savedConflicts()[0].conflicts[0].reason,'calendar-full');
    assert.deepEqual(tab.savedConflicts()[0].batch,batch);
    assert.equal(server.value.tasks[0].name,'one');
    assert.equal((await server.send(batch)).conflicts[0].reason,'calendar-full');
    tab.record(edit(tab.view,d=>d.tasks[1].name='short'));
    await tab.flush();
    assert.equal(server.value.tasks[1].name,'short');
    tab.stop();
});

test('reproduces old full-document loss; targeted transaction preserves PC + stale phone changes',async()=>{
    const server=new Server(), pc=client(server), phone=client(server);
    pc.record(edit(pc.view,d=>{d.tasks.push(task('PC-new'));d.tasks[0].status='done';d.dayColors['2026-09-07']='purple';}));
    await pc.flush();
    phone.record(edit(phone.view,d=>d.tasks[1].important=true));
    await phone.flush();
    assert.equal(server.value.tasks.find(t=>t.id==='one').status,'done');
    assert.ok(server.value.tasks.some(t=>t.id==='PC-new'));
    assert.equal(server.value.tasks.find(t=>t.id==='two').important,true);
    assert.equal(server.value.dayColors['2026-09-07'],'purple');
    pc.stop();phone.stop();
});
test('simultaneous transactions retry and preserve edits to different fields of the same task',async()=>{
    const server=new Server(), a=client(server), b=client(server);
    a.record(edit(a.view,d=>d.tasks[0].status='done'));
    b.record(edit(b.view,d=>d.tasks[0].name='renamed'));
    await Promise.all([a.flush(),b.flush()]);
    assert.ok(server.retries>0);
    assert.equal(server.value.tasks[0].status,'done');assert.equal(server.value.tasks[0].name,'renamed');
    a.stop();b.stop();
});
test('offline queue survives browser shutdown and merges into the latest server',async()=>{
    const server=new Server(), storage=new Storage(), phone=client(server,{storage,online:()=>false}), pc=client(server);
    phone.record(edit(phone.view,d=>d.tasks[1].status='later'));
    await phone.flush();assert.equal(phone.states.at(-1),'offline');phone.stop();
    pc.record(edit(pc.view,d=>d.tasks.push(task('PC-offline-new'))));await pc.flush();
    const reopened=client(server,{storage});await reopened.flush();
    assert.ok(server.value.tasks.some(t=>t.id==='PC-offline-new'));
    assert.equal(server.value.tasks.find(t=>t.id==='two').status,'later');
    assert.equal(reopened.batches().length,0);pc.stop();reopened.stop();
});
test('duplicate confirmed revisions save one cache write without skipping an outbox acknowledgement',async()=>{
    const server=new Server(), storage=new Storage();
    const tab=client(server,{storage});
    const remote={...server.value,_writerVersion:4,_rev:2};
    tab.record(edit(tab.view,d=>d.tasks[0].status='done'));
    const batch=tab.batches()[0];
    remote.tasks[0].status='done';
    let writes=0;
    const write=storage.setItem.bind(storage);
    storage.setItem=(key,value)=>{ if(key.endsWith('cache-v4')) writes++; write(key,value); };
    tab.receive(remote,true);
    tab.receive(remote,true,batch.storageKey);
    tab.receive(remote,true);
    assert.equal(writes,1);
    assert.equal(tab.batches().length,0);
    assert.equal(tab.view.tasks[0].status,'done');
    tab.receive({...remote,_rev:3},false);
    tab.receive({...remote,_rev:3},true);
    assert.equal(writes,2);
    storage.fail=true;
    tab.receive({...remote,_rev:4},true);
    storage.fail=false;
    tab.receive({...remote,_rev:4},true);
    assert.equal(tab.read('cache-v4')._rev,4);
    tab.stop();
});

test('remote snapshots during a local pending write are rebased, never ignored',async()=>{
    const server=new Server(), a=client(server), b=client(server);
    a.record(edit(a.view,d=>d.tasks[0].important=true));
    b.record(edit(b.view,d=>d.tasks.push(task('remote'))));await b.flush();
    a.receive(server.value,true);
    assert.ok(a.view.tasks.some(t=>t.id==='remote'));assert.equal(a.view.tasks[0].important,true);
    await a.flush();assert.ok(server.value.tasks.some(t=>t.id==='remote'));a.stop();b.stop();
});
test('lost acknowledgement retries once logically, including after a later delete',async()=>{
    const server=new Server(), storage=new Storage();let drop=true;
    const a=client(server,{storage,send:async batch=>{const result=await server.send(batch);if(drop){drop=false;throw new Error('lost ack');}return result;}});
    a.record(edit(a.view,d=>d.tasks.push(task('new'))));await a.flush();a.stop();
    const b=client(server);b.record(edit(b.view,d=>d.tasks=d.tasks.filter(t=>t.id!=='new')));await b.flush();
    const replay=client(server,{storage});await replay.flush();
    assert.ok(!server.value.tasks.some(t=>t.id==='new'));assert.equal(replay.batches().length,0);b.stop();replay.stop();
});
test('a stale edit never resurrects a deleted task; conflict remains locally recoverable',async()=>{
    const server=new Server(), a=client(server), b=client(server);
    a.record(edit(a.view,d=>d.tasks=d.tasks.filter(t=>t.id!=='one')));await a.flush();
    b.record(edit(b.view,d=>d.tasks[0].status='done'));await b.flush();
    assert.ok(!server.value.tasks.some(t=>t.id==='one'));assert.equal(b.states.at(-1),'conflict');
    assert.equal(b.read('conflicts')[0].conflicts[0].after,'done');a.stop();b.stop();
});
test('same-field conflict preserves server progress and retains the other edit',async()=>{
    const server=new Server(), a=client(server), b=client(server);
    a.record(edit(a.view,d=>d.tasks[0].status='done'));await a.flush();
    b.record(edit(b.view,d=>d.tasks[0].status='skipped'));await b.flush();
    assert.equal(server.value.tasks[0].status,'done');assert.equal(b.read('conflicts')[0].conflicts[0].after,'skipped');
    a.stop();b.stop();
});
test('new actions while a transaction is in flight are drained and acknowledged',async()=>{
    const server=new Server();let release;
    const gate=new Promise(r=>release=r);let first=true;
    const a=client(server,{send:async batch=>{if(first){first=false;await gate;}return server.send(batch);}});
    a.record(edit(a.view,d=>d.tasks[0].status='done'));const saving=a.flush();
    a.record(edit(a.view,d=>d.tasks[1].status='done'));release();await saving;
    assert.equal(a.batches().length,0);assert.ok(server.value.tasks.every(t=>t.status==='done'));a.stop();
});
test('another tab never sees the previous habit state between journal removal and acknowledgement',async()=>{
    const server=new Server(),storage=new Storage();
    Object.assign(server.value,normalize(server.value));
    const a=client(server,{storage}),b=client(server,{storage});
    b.normalize=raw=>({...clone(raw),...normalize(raw)});
    const date='2026-09-07';
    a.record(edit(a.view,d=>d.completions[date]={Lecture:'done'}));
    b.rebase();
    assert.equal(b.view.completions[date].Lecture,'done');
    b.views.length=0;
    const remove=storage.removeItem.bind(storage);
    storage.removeItem=key=>{
        remove(key);
        if(key.includes(':op4:')) b.receive(b.read('cache-v4'),false);
    };
    await a.flush();
    b.receive(b.read('cache-v4'),false);
    assert.deepEqual(b.views.map(v=>v.completions[date]?.Lecture),[]);
    a.stop();b.stop();
});
test('two tabs share durable immutable batches without overwriting each other',async()=>{
    const server=new Server(),storage=new Storage(),a=client(server,{storage}),b=client(server,{storage});
    a.record(edit(a.view,d=>d.tasks[0].status='done'));b.record(edit(b.view,d=>d.tasks[1].important=true));
    await Promise.all([a.flush(),b.flush()]);
    assert.equal(server.value.tasks[0].status,'done');assert.equal(server.value.tasks[1].important,true);
    assert.equal(a.batches().length,0);a.stop();b.stop();
});
test('habit rename on phone retains concurrent PC completions under the new name',async()=>{
    const server=new Server(),a=client(server),b=client(server);
    a.record(edit(a.view,d=>d.completions['2026-09-07']={Lecture:'done'}));await a.flush();
    b.record(edit(b.view,d=>d.habits[0].name='Lire'));await b.flush();
    assert.deepEqual(server.value.completions,{'2026-09-07':{Lire:'done'}});a.stop();b.stop();
});
const named = (id,name)=>({...clone(habit),id,name});
test('a name released by a rename is free for another habit of the same change',()=>{
    const before=edit(base(),d=>{d.habits=[named('h1','Course')];d.completions={'2026-09-07':{Course:'done'}};});
    const after=edit(base(),d=>{d.habits=[named('h1','Sport'),named('h3','Course')];d.completions={'2026-09-07':{Course:'done'}};});
    const restored=merge(before,before,after);
    assert.equal(restored.conflicts.length,0);
    assert.deepEqual(restored.data.habits.map(h=>h.id+h.name).sort(),['h1Sport','h3Course']);
    assert.deepEqual(restored.data.completions,{'2026-09-07':{Course:'done'}});
    const swapped=edit(after,d=>{d.habits=[named('h1','Course'),named('h3','Sport')];d.completions={};});
    assert.deepEqual(merge(edit(after,d=>{d.completions={};}),edit(after,d=>{d.completions={};}),swapped).data.habits.map(h=>h.id+h.name).sort(),['h1Course','h3Sport']);
});
test('two habits never share a name, whatever was renamed meanwhile',()=>{
    const initial=edit(base(),d=>d.habits=[named('h1','Course')]);
    const local=edit(base(),d=>d.habits=[named('h1','Sport'),named('h3','Course')]);
    // The other device renamed the same habit, took the target name, or added the name back.
    for(const remote of [[named('h1','Marche')],[named('h1','Course'),named('h9','Sport')],[named('h1','Marche'),named('h9','Course')]]){
        const {data,conflicts}=merge(edit(base(),d=>d.habits=remote),initial,local);
        const names=data.habits.map(h=>h.name);
        assert.equal(new Set(names).size,names.length,names.join());
        assert.ok(conflicts.length);
        for(const {id} of remote) assert.ok(data.habits.some(h=>h.id===id));
    }
});
test('completion from an old habit name is applied to the renamed stable habit id',()=>{
    const initial=base(),remote=edit(initial,d=>d.habits[0].name='Lire');
    const local=edit(initial,d=>d.completions['2026-09-07']={Lecture:'done'});
    assert.deepEqual(merge(remote,initial,local).data.completions,{'2026-09-07':{Lire:'done'}});
});
test('independent completion dates, colors and skip markers merge without replacing maps',()=>{
    const initial=base();
    const pc=edit(initial,d=>{d.completions['2026-09-06']={Lecture:'done'};d.dayColors['2026-09-06']='green';d.taskRolloverSkips['2026-09-07']=['a'];});
    const phone=edit(initial,d=>{d.completions['2026-09-07']={Lecture:'done'};d.dayColors['2026-09-07']='red';d.taskRolloverSkips['2026-09-07']=['b'];});
    const result=merge(pc,initial,phone).data;
    assert.equal(Object.keys(result.completions).length,2);assert.equal(Object.keys(result.dayColors).length,2);
    assert.deepEqual(new Set(result.taskRolloverSkips['2026-09-07']),new Set(['a','b']));
});
test('concurrent rollover generation is idempotent and cannot resurrect a skipped copy',()=>{
    const initial=base();initial.tasks=[task('root',{date:'2026-09-06',status:'later'})];
    const rolled=edit(initial,d=>d.tasks.push(task('rollover:root:2026-09-07',{status:'later',rolloverRootId:'root',rolloverFromId:'root'})));
    assert.equal(merge(rolled,initial,rolled).data.tasks.length,2);
    const deleted=edit(initial,d=>d.taskRolloverSkips['2026-09-07']=['root']);
    assert.equal(merge(deleted,initial,rolled).data.tasks.length,1);
    const completed=edit(initial,d=>d.tasks[0].status='done');
    assert.equal(merge(completed,initial,rolled).data.tasks.length,1);
});
test('a restored backup keeps the tasks once carried over, even without their origin',async()=>{
    const server=new Server(),a=client(server);
    const backup=edit(a.view,d=>d.tasks.push(task('carried',{rolloverFromId:'gone',rolloverRootId:'gone'})));
    a.record(backup,{restoring:true});await a.flush();
    assert.ok(server.value.tasks.some(t=>t.id==='carried'));assert.equal(a.conflicts.length,0);a.stop();
});
test('undo restores a deleted task without removing a newer remote task',async()=>{
    const server=new Server(),a=client(server),b=client(server);
    a.record(edit(a.view,d=>d.tasks=d.tasks.filter(t=>t.id!=='one')));await a.flush();
    b.receive(server.value,true);b.record(edit(b.view,d=>d.tasks.push(task('remote-new'))));await b.flush();
    a.receive(server.value,true);a.undo();await a.flush();
    assert.deepEqual(server.value.tasks.map(t=>t.id),['one','two','remote-new']);a.stop();b.stop();
});
test('undo cannot erase a concurrent edit to an item created locally',async()=>{
    const server=new Server(),a=client(server),b=client(server);
    a.record(edit(a.view,d=>d.tasks.push(task('new'))));await a.flush();
    b.receive(server.value,true);b.record(edit(b.view,d=>d.tasks.find(t=>t.id==='new').status='done'));await b.flush();
    a.receive(server.value,true);a.undo();await a.flush();
    assert.equal(server.value.tasks.find(t=>t.id==='new').status,'done');assert.ok(a.conflicts.length);a.stop();b.stop();
});
test('order edits keep concurrent additions, deletions and intrinsic habit order',()=>{
    const initial=base(),reordered=edit(initial,d=>d.tasks.reverse());
    const remote=edit(initial,d=>d.tasks.push(task('new')));
    assert.deepEqual(merge(remote,initial,reordered).data.tasks.map(t=>t.id),['two','one','new']);
});
test('quota failure does not advance local baseline or pretend an edit was queued',()=>{
    const server=new Server(),storage=new Storage(),a=client(server,{storage});storage.fail=true;
    assert.throws(()=>a.record(edit(a.view,d=>d.tasks[0].status='done')),/quota/);
    assert.equal(a.view.tasks[0].status,'pending');assert.equal(a.batches().length,0);a.stop();
});
test('history is bounded to 20 changes; metadata-only ack does not rerender UI',async()=>{
    const server=new Server(),a=client(server);const views=a.views.length;
    for(let i=0;i<25;i++) a.record(edit(a.view,d=>d.tasks[0].name='name-'+i));
    await a.flush();assert.equal(a.history().length,20);assert.equal(a.views.length,views);a.stop();
});
test('an older transaction response cannot roll the visible state backwards',()=>{
    const server=new Server(),a=client(server),newer=edit(server.value,d=>{d._rev=20;d.tasks.push(task('new'));});
    a.receive(newer,true);a.receive(server.value,true);assert.ok(a.view.tasks.some(t=>t.id==='new'));a.stop();
});
test('account switch cannot replay one user queue for another user',async()=>{
    const storage=new Storage(),server=new Server(),a=client(server,{storage,uid:'alice'});
    a.record(edit(a.view,d=>d.tasks.push(task('alice-secret'))));a.stop();
    const b=client(server,{storage,uid:'bob'});assert.equal(b.batches().length,0);await b.flush();
    assert.ok(!server.value.tasks.some(t=>t.id==='alice-secret'));b.stop();
});
test('an old app full overwrite is isolated from canonical v3 progress',async()=>{
    const server=new Server(),a=client(server);a.record(edit(a.view,d=>d.tasks.push(task('protected'))));await a.flush();
    server.docs.set('fourpill',base());assert.ok(server.value.tasks.some(t=>t.id==='protected'));a.stop();
});
test('a missing server document is never re-created from a stale client snapshot',async()=>{
    const server=new Server(),a=client(server);a.record(edit(a.view,d=>d.tasks[0].status='done'));
    server.docs.delete(SYNC_DOCUMENT);await a.flush();
    assert.ok(!server.docs.has(SYNC_DOCUMENT));assert.equal(a.batches().length,1);assert.equal(a.states.at(-1),'error');a.stop();
});

test('bulk delete undo restores task order and separators exactly',()=>{
    const initial=base();initial.tasks=[task('a'),task('space',{kind:'separator',name:''}),task('b'),task('c')];
    const deleted=edit(initial,d=>d.tasks=[]);
    assert.deepEqual(applyChanges(deleted,inverseChanges(changesBetween(initial,deleted))).data.tasks,initial.tasks);
});

test('undo archival restores both the habit and its checked days',()=>{
    const initial=base();initial.completions={'2026-09-07':{Lecture:'done'}};
    const archived=edit(initial,d=>{d.habits[0].deletedAt='2026-09-07';d.completions={};});
    const restored=applyChanges(archived,inverseChanges(changesBetween(initial,archived)));
    assert.equal(restored.conflicts.length,0);assert.deepEqual(restored.data,initial);
});

test('stale archival or import removal cannot silently discard newly checked habits',()=>{
    const initial=base(),remote=edit(initial,d=>d.completions['2026-09-07']={Lecture:'done'});
    for(const local of [edit(initial,d=>d.habits[0].deletedAt='2026-09-07'),edit(initial,d=>d.habits=[])]){
        const result=merge(remote,initial,local);
        assert.equal(result.conflicts.length,1);assert.equal(result.data.completions['2026-09-07'].Lecture,'done');
        assert.equal(result.data.habits[0].deletedAt,undefined);
    }
});

test('late rejected acknowledgement removes the optimistic overlay after a newer snapshot',async()=>{
    const server=new Server();let a;
    a=client(server,{send:async batch=>{
        server.docs.set(SYNC_DOCUMENT,edit(server.value,d=>{d.tasks[0].status='done';d._rev++;}));
        const result=await server.send(batch);
        server.docs.set(SYNC_DOCUMENT,edit(server.value,d=>{d.tasks.push(task('newer'));d._rev++;}));
        a.receive(server.value,true);
        return result;
    }});
    a.record(edit(a.view,d=>d.tasks[0].status='skipped'));await a.flush();
    assert.equal(a.view.tasks[0].status,'done');assert.ok(a.view.tasks.some(t=>t.id==='newer'));a.stop();
});

test('migration is transactional, preserves legacy, and is performed only once',async()=>{
    const server=new Server();server.docs.delete(SYNC_DOCUMENT);server.docs.set('fourpill',base());
    const migrate=()=>initializeDocument({run:server.run,target:SYNC_DOCUMENT,legacy:'fourpill',marker:'migration',normalize});
    await Promise.all([migrate(),migrate()]);
    assert.deepEqual(server.docs.get('fourpill'),base());assert.equal(server.value._syncVersion,SYNC_VERSION);
    const a=client(server);a.record(edit(a.view,d=>d.tasks.push(task('protected'))));await a.flush();
    server.docs.set('fourpill',base());await migrate();assert.ok(server.value.tasks.some(t=>t.id==='protected'));
    server.docs.delete(SYNC_DOCUMENT);await assert.rejects(migrate(),/sync-document-missing/);a.stop();
});

test('real normalizer/export retain stable ids, same-name independent tasks, colors, flags and history',()=>{
    const raw=base();raw.habits[0].bestStreak=11;raw.habits[0].deletedAt='2026-09-09';
    raw.tasks=[task('a',{name:'Same',important:true,status:'done'}),task('b',{name:'Same',status:'later'}),task('s',{kind:'separator',name:''})];
    raw.dayColors={'2026-09-07':'orange'};raw.completions={'2026-09-07':{Lecture:'done'}};raw.taskRolloverSkips={'2026-09-07':['root']};
    const canonical=normalize(raw),backup=clone(appModel.exportableData(canonical));
    assert.ok(appModel.validateBackupData(backup));assert.deepEqual(clone(appModel.exportableData(normalize(backup))),backup);
    assert.equal(backup.tasks.length,3);assert.equal(backup.habits[0].id,'h1');assert.equal(backup.habits[0].bestStreak,11);
    assert.equal(backup.tasks[0].important,true);assert.equal(backup.tasks[1].status,'pending');assert.equal(backup.dayColors['2026-09-07'],'orange');
});

test('real app normalizer and transaction preserve PC edits when offline phone renames',async()=>{
    const server=new Server();server.docs.set(SYNC_DOCUMENT,{...normalize(base()),_syncVersion:SYNC_VERSION});
    const send=batch=>commitBatch({run:server.run,target:SYNC_DOCUMENT,receipt:'receipt:'+batch.stream,batch,normalize});
    const a=client(server,{send}),b=client(server,{send});
    a.record(edit(a.view,d=>{d.tasks[0].status='done';d.completions['2026-09-07']={Lecture:'done'};}));await a.flush();
    b.record(edit(b.view,d=>{d.habits[0].name='Lire';d.tasks[1].name='New';}));await b.flush();
    assert.equal(server.value.tasks[0].status,'done');assert.equal(server.value.completions['2026-09-07'].Lire,'done');a.stop();b.stop();
});

test('Undo of deleted rollover remains an explicit restoration even if origin was completed elsewhere',async()=>{
    const server=new Server();server.docs.set(SYNC_DOCUMENT,edit(base(),d=>d.tasks=[task('root',{date:'2026-09-06',status:'later'}),
        task('copy',{status:'later',rolloverRootId:'root',rolloverFromId:'root'})]));
    const a=client(server),b=client(server);
    a.record(edit(a.view,d=>{d.tasks=d.tasks.filter(t=>t.id!=='copy');d.taskRolloverSkips['2026-09-07']=['root'];}));await a.flush();
    b.receive(server.value,true);b.record(edit(b.view,d=>d.tasks[0].status='done'));await b.flush();
    a.receive(server.value,true);a.undo();await a.flush();
    assert.equal(server.value.tasks.find(t=>t.id==='root').status,'done');assert.ok(server.value.tasks.some(t=>t.id==='copy'));
    a.stop();b.stop();
});

test('unusual imported ids do not collide with object prototype properties',()=>{
    const initial=base(),local=edit(initial,d=>d.tasks.push(task('toString'),task('__proto__')));
    assert.equal(merge(initial,initial,local).data.tasks.length,4);
});

test('permission denied during the first load never seeds or writes an empty calendar',async()=>{
    const writes=[];
    await assert.rejects(initializeDocument({target:'current',legacy:'legacy',marker:'migration',normalize,
        run:callback=>callback({get:async()=>{throw Object.assign(new Error('blocked'),{code:'permission-denied'});},set:(...args)=>writes.push(args)})
    }),{code:'permission-denied'});
    assert.equal(writes.length,0);
});

test('listener permission error cannot turn into Saved when a timer flushes an empty queue',async()=>{
    const server=new Server(),a=client(server);
    a.failRead(Object.assign(new Error('blocked'),{code:'permission-denied'}));
    await a.flush();a.status();
    assert.equal(a.states.at(-1),'error');assert.deepEqual(a.view,server.value);
    a.receive(server.value,false);assert.equal(a.states.at(-1),'error');
    a.receive(server.value,true);assert.equal(a.states.at(-1),'saved');a.stop();
});

test('write permission failure preserves the journal until rules are corrected',async()=>{
    const server=new Server();let allowed=false;
    const a=client(server,{send:batch=>{
        if(!allowed) throw Object.assign(new Error('blocked'),{code:'permission-denied'});
        return server.send(batch);
    }});
    a.record(edit(a.view,d=>d.tasks[0].status='done'));await a.flush();
    assert.equal(a.batches().length,1);assert.equal(a.view.tasks[0].status,'done');assert.equal(a.states.at(-1),'error');
    a.receive(server.value,true);assert.equal(a.states.at(-1),'error');
    allowed=true;await a.flush();assert.equal(server.value.tasks[0].status,'done');assert.equal(a.states.at(-1),'saved');a.stop();
});

test('permission denial identifies the right Firebase project, distinct from expired auth',()=>{
    assert.match(syncErrorMessage({code:'permission-denied'}),/Firestore/);
    assert.match(syncErrorMessage({code:'firestore/permission-denied'}),/refuse/);
    assert.match(syncErrorMessage({code:'unauthenticated'}),/session Firebase/);
    assert.match(syncErrorMessage({code:'invalid-argument'}),/archive tes anciennes tâches/);
    assert.equal(retryDelay({code:'invalid-argument'},0),60000);
});
test('monthly notes survive backup including paragraphs, Arabic, punctuation and empty months',()=>{
    const notes={'2026-12':[{id:'one',text:'Question ?\n\nUne réponse. 🎙️'},{id:'two',text:'فكرة جميلة'}]};
    const backup = clone(appModel.exportableData({...base(),monthlyNotes:notes}));
    assert.ok(appModel.validateBackupData(backup));
    assert.deepEqual(normalize(backup).monthlyNotes,notes);
    assert.deepEqual(normalize({...backup,monthlyNotes:{'2026-12':[]}}).monthlyNotes,{});
    assert.equal('monthlyNotes' in normalize(base()),false);
    const entry = notes['2026-12'][0];
    for(const monthlyNotes of [null,[],{'2025-13':[entry]},{'2026-02':{}},{'2026-02':[entry,entry]},
        {'2026-02':[null]},{'2026-02':[{id:'null',text:'\n'}]},{'2026-02':[{id:'a/b',text:'👋'}]}]){
        assert.equal(appModel.validateBackupData({...backup,monthlyNotes}),false);
    }
});

test('moving a note and concurrently editing its paragraphs preserves both, including on undo',()=>{
    const month='2026-12';
    const original = {...base(),monthlyNotes:{[month]:['a','b','c'].map(id=>({id,text:id})), '2027-01':[{id:'a',text:'janvier'}]}};
    const moved=edit(original,d=>d.monthlyNotes[month].reverse());
    const changed=edit(original,d=>d.monthlyNotes[month][2].text='version 2\n\nfin');
    const changes=changesBetween(original,moved);
    assert.deepEqual(changes.map(c=>c.kind),['order']);
    const result=applyChanges(changed,changes);
    assert.deepEqual(result.conflicts,[]);
    assert.deepEqual(result.data.monthlyNotes[month].map(n=>n.text),['version 2\n\nfin','b','a']);
    assert.deepEqual(applyChanges(result.data,inverseChanges(changes)).data.monthlyNotes,changed.monthlyNotes);
    const remove=changesBetween(original,edit(original,d=>d.monthlyNotes[month].pop()));
    const deleted=applyChanges(original,remove).data;
    assert.deepEqual(applyChanges(deleted,inverseChanges(remove)).data.monthlyNotes,original.monthlyNotes);
    assert.equal(applyChanges(changed,remove).conflicts.length,1);
    assert.equal(merge(changed,original,edit(original,d=>d.monthlyNotes[month][2].text='concurrent')).conflicts.length,1);
    assert.equal(merge(deleted,original,changed).conflicts.length,1);
});

test('offline note merges with a different note from another device in the same month',async()=>{
    const server=new Server(), storage=new Storage(), phone=client(server,{storage,online:()=>false}), pc=client(server);
    const add=(id)=>d=>d.monthlyNotes={'2026-12':[{id,text:id}]};
    phone.record(edit(phone.view,add('phone')));phone.stop();
    pc.record(edit(pc.view,add('desktop')));await pc.flush();
    const reopened=client(server,{storage});await reopened.flush();
    assert.deepEqual(server.value.monthlyNotes['2026-12'].map(n=>n.text).sort(),['desktop','phone']);
    assert.equal(reopened.conflicts.length,0);
    reopened.undo();await reopened.flush();
    assert.deepEqual(server.value.monthlyNotes['2026-12'],[{id:'desktop',text:'desktop'}]);
    assert.deepEqual(server.value.tasks,base().tasks);
    pc.stop();reopened.stop();
});
test('an older client omitting notes leaves a recovery copy, an explicit empty notebook does not',()=>{
    for(const removed of [false,true]){
        const server = new Server(), tab = client(server);
        const monthlyNotes={'2026-12':[{id:'n',text:'une longue réflexion'}]};
        tab.receive({...base(),monthlyNotes,_rev:2});
        tab.receive({...base(),...(removed ? {monthlyNotes:{}} : {}),_rev:3});
        const copies = tab.savedConflicts();
        assert.equal(copies.length,removed ? 0 : 1);
        if(!removed) assert.deepEqual(copies[0].conflicts[0].before,monthlyNotes);
        assert.equal(tab.batches().length,0);
        tab.stop();
    }
});
test('structured monthly notes survive export, offline rebase, undo and simultaneous edits',()=>{
    const month='2026-12';
    const rows=[{id:'title',kind:'separator',text:'Épisode'},{id:'a',text:'Studio'},
        {id:'b',text:'Séquence',parentId:'a',important:true},{id:'break',text:'',kind:'separator'},
        {id:'c',kind:'reflection',text:'Un\n\ndeux'}];
    const doc=normalize({...base(),monthlyNotes:{[month]:rows}});
    const exported=clone(appModel.exportableData(doc));
    assert.equal(appModel.validateBackupData(exported),true);
    assert.deepEqual(normalize(exported).monthlyNotes[month],rows);
    assert.deepEqual(merge(base(),base(),doc).data.monthlyNotes[month],rows);
    const other=edit(doc,d=>d.monthlyNotes[month][2].text='Intro');
    const changed=edit(doc,d=>delete d.monthlyNotes[month][2].important);
    const result=merge(other,doc,changed);
    assert.deepEqual(result.data.monthlyNotes[month][2],{id:'b',text:'Intro',parentId:'a'});
    assert.deepEqual(applyChanges(result.data,inverseChanges(changesBetween(doc,changed))).data.monthlyNotes,other.monthlyNotes);
});

test('an offline move cannot orphan a new child or partly delete a selection',()=>{
    const before={...base(),monthlyNotes:{'2026-12':[{id:'a',text:'root'},{id:'b',text:'next'}]}};
    const remote=edit(before,d=>d.monthlyNotes['2026-12'].push({id:'c',text:'new',parentId:'a'}));
    const local=edit(before,d=>delete d.monthlyNotes['2026-12']);
    const result=merge(remote,before,local);
    assert.equal(result.conflicts[0].reason,'note-parent-invalid');
    assert.deepEqual(result.data,remote);
});

test('a writer preserves unknown server fields and refuses a future writer version',async()=>{
    const server=new Server();
    server.value.extra={stable:true};
    const batch={sequence:1,changes:changesBetween(base(),edit(base(),d=>d.tasks[0].name='new'))};
    const commit=()=>commitBatch({run:server.run,target:SYNC_DOCUMENT,receipt:'r',batch,normalize});
    await commit();
    assert.equal(server.value._writerVersion,4);
    assert.equal(server.value._rev,2);
    assert.deepEqual(server.value.extra,{stable:true});
    server.value._writerVersion=5;
    await assert.rejects(commit,/unsupported-sync-version/);
    assert.equal(server.value._rev,2);
});
test('old tabs cannot consume current operations, legacy offline operations replay once',async()=>{
    const server=new Server(), storage=new Storage(), tab=client(server,{storage});
    const old={id:'old',stream:'old',sequence:1,createdAt:1,
        changes:changesBetween(base(),edit(base(),d=>d.tasks[1].status='done'))};
    tab.write('op:old',old);
    tab.record(edit(tab.view,d=>d.tasks[0].status='done'));
    assert.equal(tab.batches().length,2);
    assert.equal([...storage.values.keys()].filter(k=>k.startsWith(tab.prefix+'op:')).length,1);
    await tab.flush();
    assert.deepEqual(server.value.tasks.map(t=>t.status),['done','done']);
    assert.equal(tab.batches().length,0);
    tab.stop();
});

test('legacy tab cache is isolated and an obsolete server write leaves the previous verified copy',()=>{
    const server=new Server(), storage=new Storage(), tab=client(server,{storage});
    const good={...base(),_rev:4,_writerVersion:4,monthlyNotes:{'2026-12':[{id:'test',text:'intro',important:true}]}};
    tab.receive(good);
    assert.equal(tab.read('cache'),null);
    tab.write('cache',{...base(),_rev:5});
    assert.deepEqual(normalize(tab.read('cache-v4')),normalize(good));
    assert.ok(JSON.stringify(tab.read('cache-v4')).length < JSON.stringify(good).length);
    tab.receive({...base(),_rev:5});
    assert.deepEqual(tab.savedConflicts()[0].conflicts[0].before,good);
    tab.stop();
});
test('resuming a habit keeps its id, name, past schedule and completions through export and cloud writes',async()=>{
    const server = new Server();
    Object.assign(server.value.habits[0],{daysOfWeek:[2,4],deletedAt:'2026-09-10',bestStreak:7});
    server.value.completions['2026-09-01'] = {Lecture:'done'};
    const before = normalize(server.value);
    const start = {name:'lecture',startDate:'2026-12-01',frequency:'daily'};
    const resumed = clone(appModel.resumeHabit(before.habits[0],start));
    assert.equal(resumed.id,habit.id);
    assert.equal(resumed.name,habit.name);
    assert.equal(resumed.bestStreak,7);
    assert.equal(resumed.deletedAt,undefined);
    assert.deepEqual(resumed.periods[0].daysOfWeek,[2,4]);
    assert.equal(resumed.daysOfWeek.length,7);
    assert.equal(appModel.resumeHabit(resumed,start),null);
    const after = {...before,habits:[resumed]};
    const backup = clone(appModel.exportableData(after));
    assert.ok(appModel.validateBackupData(backup));
    assert.deepEqual(normalize(backup).habits,after.habits);
    const broken = edit(backup,d=>d.habits[0].periods[0].deletedAt='2027-01-01');
    assert.equal(appModel.validateBackupData(broken),false);
    const batch = {sequence:1,changes:changesBetween(before,after)};
    await commitBatch({run:server.run,target:SYNC_DOCUMENT,receipt:'r',batch,normalize});
    // A previous v4 release writes known fields and preserves unknown top-level keys.
    assert.equal(server.value.habits[0].periods,undefined);
    assert.deepEqual(normalize(server.value).habits,after.habits);
    assert.deepEqual(normalize(server.value).completions,before.completions);
    const stale = edit(base(),d=>d.completions['2026-11-03']={Lecture:'done'});
    const blocked = merge(after,base(),stale);
    assert.equal(blocked.conflicts.length,1);
    assert.deepEqual(blocked.data.completions,after.completions);
    const correction = edit(after,d=>d.completions['2026-09-03']={Lecture:'done'});
    assert.deepEqual(merge(after,after,correction).data.completions,correction.completions);
    await commitBatch({run:server.run,target:SYNC_DOCUMENT,receipt:'r',batch:{sequence:2,changes:inverseChanges(batch.changes)},normalize});
    assert.deepEqual(server.value.habitPeriods,{});
    assert.deepEqual(normalize(server.value).habits,before.habits);
});

test('a goal inserted into an earlier gap preserves later routines and cannot undo a remote check',()=>{
    const current = {...habit,startDate:'2026-12-01',periods:[{...habit,deletedAt:'2026-09-10'}]};
    const before = normalize({...base(),habits:[current]});
    const gap = {frequency:'daily',startDate:'2026-10-01',deletedAt:'2026-11-01'};
    const inserted = clone(appModel.resumeHabit(before.habits[0],gap));
    assert.equal(inserted.startDate,current.startDate);
    assert.equal(inserted.periods.length,2);
    assert.equal(appModel.resumeHabit(inserted,gap),null);
    const after = {...before,habits:[inserted]};
    const remote = edit(after,d=>d.completions['2026-10-03']={Lecture:'done'});
    const undo = merge(remote,after,before);
    assert.equal(undo.conflicts.length,1);
    assert.deepEqual(undo.data,remote);
});

test('redo only replays the local edit, keeps remote tasks and clears after a new edit',async()=>{
    const server=new Server(),a=client(server),b=client(server);
    a.record(edit(a.view,d=>d.tasks[0].status='done'));await a.flush();
    assert.ok(a.undo());await a.flush();
    b.receive(server.value,true);
    b.record(edit(b.view,d=>d.tasks.push(task('remote'))));await b.flush();
    a.receive(server.value,true);
    assert.ok(a.redo());await a.flush();
    assert.equal(server.value.tasks[0].status,'done');
    assert.equal(server.value.tasks.at(-1).id,'remote');
    assert.ok(a.undo());await a.flush();
    assert.equal(a.history('redo').length,1);
    a.record(edit(a.view,d=>d.tasks[1].important=true));await a.flush();
    assert.equal(a.redo(),false);
    assert.equal(server.value.tasks[0].status,'pending');
    a.stop();b.stop();
});
test('permanent notes are independent of monthly IDs and round-trip in JSON backups',()=>{
    const permanentNotes = [
        {id:'a',text:'Générique',important:true},
        {id:'b',text:'Crédits',parentId:'a'},
        {id:'z',text:'Texte\n\nDeuxième partie',kind:'reflection'}
    ];
    const monthlyNotes = {'2027-01':[{id:'a',text:'Janvier'}]};
    const doc = {...base(),permanentNotes,monthlyNotes};
    const backup = clone(appModel.exportableData(doc));
    assert.ok(appModel.validateBackupData(backup));
    assert.deepEqual(normalize(backup).permanentNotes,permanentNotes);
    assert.deepEqual(normalize(backup).monthlyNotes,monthlyNotes);
    assert.equal('permanentNotes' in normalize(base()),false);
    for(const invalid of [null,{},'test',[permanentNotes[1]],[permanentNotes[0],permanentNotes[0]]]){
        assert.equal(appModel.validateBackupData({...backup,permanentNotes:invalid}),false);
    }
    const result = merge(base(),base(),doc);
    assert.deepEqual(result.conflicts,[]);
    assert.deepEqual(result.data.permanentNotes,permanentNotes);
    assert.deepEqual(result.data.monthlyNotes,monthlyNotes);
    const removed = edit(doc,d=>{ d.permanentNotes=[]; });
    const changes = changesBetween(doc,removed);
    assert.deepEqual(applyChanges(doc,changes).data.permanentNotes,[]);
    assert.deepEqual(applyChanges(removed,inverseChanges(changes)).data.permanentNotes,permanentNotes);
});

test('permanent notes merge across offline sessions, preserve independent lists and support undo/redo',async()=>{
    const server = new Server(), storage = new Storage();
    const phone = client(server,{storage,online:()=>false}), pc = client(server);
    phone.record(edit(phone.view,d=>{ d.permanentNotes=[{id:'one',text:'Mobile'}]; }));
    phone.stop();
    pc.record(edit(pc.view,d=>{
        d.monthlyNotes={'2027-01':[{id:'one',text:'Mois'}]};
        d.permanentNotes=[{id:'two',text:'Ordinateur'}];
    }));
    await pc.flush();
    const reopened = client(server,{storage});
    await reopened.flush();
    assert.deepEqual(server.value.permanentNotes.map(n=>n.id).sort(),['one','two']);
    assert.equal(reopened.conflicts.length,0);
    reopened.undo(); await reopened.flush();
    assert.deepEqual(server.value.permanentNotes,[{id:'two',text:'Ordinateur'}]);
    reopened.redo(); await reopened.flush();
    assert.deepEqual(server.value.permanentNotes.map(n=>n.id).sort(),['one','two']);
    assert.deepEqual(server.value.monthlyNotes,{'2027-01':[{id:'one',text:'Mois'}]});
    pc.stop();reopened.stop();
});

test('concurrent permanent edits cannot overwrite text or leave orphaned subnotes',()=>{
    const before = {...base(),permanentNotes:[{id:'a',text:'Base'},{id:'b',text:'Suite'}]};
    const remote = edit(before,d=>d.permanentNotes[0].text='Nouveau');
    const local = edit(before,d=>d.permanentNotes[0].text='Autre');
    const conflict = merge(remote,before,local);
    assert.equal(conflict.conflicts.length,1);
    assert.deepEqual(conflict.data,remote);
    const reordered = edit(before,d=>d.permanentNotes.reverse());
    assert.deepEqual(merge(remote,before,reordered).data.permanentNotes,[remote.permanentNotes[1],remote.permanentNotes[0]]);
    const withChild = edit(before,d=>d.permanentNotes[1].parentId='a');
    const deleted = edit(before,d=>d.permanentNotes.shift());
    assert.equal(merge(withChild,before,deleted).conflicts[0].reason,'note-parent-invalid');
});

test('omitted permanent notes get a recovery copy, an explicit empty list stays empty',()=>{
    for(const removed of [false,true]){
        const tab = client(new Server());
        const permanentNotes=[{id:'a',text:'À conserver'}];
        tab.receive({...base(),permanentNotes,_rev:2});
        tab.receive({...base(),...(removed ? {permanentNotes:[]} : {}),_rev:3});
        const copies = tab.savedConflicts();
        assert.equal(copies.length,removed ? 0 : 1);
        if(!removed) assert.deepEqual(copies[0].conflicts[0].before,permanentNotes);
        assert.equal(tab.batches().length,0);
        tab.stop();
    }
});
test('second-level links survive a v4 rewrite, JSON backup, restore and undo across notebooks',async()=>{
    const server = new Server();
    const before = normalize(server.value);
    const notes = [{id:'a',text:'Studio'},{id:'b',text:'Son',parentId:'a'},{id:'c',text:'Micro',parentId:'b'}];
    const after = normalize({...before,permanentNotes:notes,monthlyNotes:{'2027-01':notes},
        tasks:[...before.tasks,task('sub',{parentId:'one'}),task('leaf',{parentId:'sub'})]});
    const changes = changesBetween(before,after);
    const send = (sequence,changes)=>commitBatch({run:server.run,target:SYNC_DOCUMENT,receipt:'r',batch:{sequence,changes},normalize});
    const result = await send(1,changes);
    assert.deepEqual(result.conflicts,[]);
    const legacy = clone(server.value);
    const {nestedParents,...flat} = legacy;
    assert.equal(flat.tasks.at(-1).parentId,undefined);
    assert.equal(flat.permanentNotes.at(-1).parentId,undefined);
    assert.equal(flat.monthlyNotes['2027-01'].at(-1).parentId,undefined);
    const rewritten = {...legacy,...normalize(flat)};
    const backup = clone(appModel.exportableData(normalize(rewritten)));
    assert.equal(appModel.validateBackupData(backup),true);
    assert.equal(backup.nestedParents,undefined);
    const restored = normalize(backup);
    assert.deepEqual(restored.tasks,after.tasks);
    assert.deepEqual(restored.monthlyNotes,after.monthlyNotes);
    assert.deepEqual(restored.permanentNotes,after.permanentNotes);
    assert.deepEqual((await send(2,inverseChanges(changes))).conflicts,[]);
    assert.deepEqual(server.value.nestedParents,{});
    assert.deepEqual(normalize(server.value).tasks,before.tasks);
});

test('moving an ancestor and concurrently adding a leaf cannot create a third level or detach the leaf',()=>{
    for(const table of ['tasks','permanentNotes']){
        const row = (id,parentId)=>table === 'tasks' ? task(id,parentId ? {parentId} : {}) :
            {id,text:id,...(parentId ? {parentId} : {})};
        const before = {...base(),[table]:[row('x'),row('a'),row('b','a')]};
        const nested = edit(before,state=>state[table][1].parentId='x');
        const added = edit(before,state=>state[table].push(row('c','b')));
        for(const [remote,local] of [[nested,added],[added,nested]]){
            const result = merge(remote,before,local);
            assert.equal(result.conflicts.length,1);
            assert.deepEqual(result.data,remote);
        }
    }
});

test('duplicating a folded branch remaps both levels and dragging the middle row carries its descendants',()=>{
    const tasks=[task('a'),task('b',{parentId:'a'}),task('c',{parentId:'b'}),task('d')];
    let id=0;
    const copies=duplicateTaskGroup(tasks,new Set(['a','c']),'2026-09-08',()=>String(++id));
    assert.deepEqual(copies.map(item=>item.parentId),[undefined,'1','2']);
    const moved=planTaskDrop(tasks,new Set(['b']),'d',{indent:true});
    assert.deepEqual(moved.order,['a','d','b','c']);
    assert.deepEqual(moved.moved.map(item=>item.parentId),['d','b']);
    assert.equal(planTaskDrop(tasks,new Set(['a']),'d',{indent:true}),null);
    assert.equal(planTaskDrop(tasks,new Set(['b']),'c',{indent:true}),null);
    assert.equal(planTaskDrop(tasks,new Set(['d']),'b',{indent:true,depth:1}).moved[0].parentId,'a');
    assert.equal(planTaskDrop(tasks,new Set(['d']),'b',{indent:true,depth:2}).moved[0].parentId,'b');
});

test('temporary notes can be cleared and restored independently of other scopes',()=>{
    const entry = {id:'same',text:'Note'};
    const source = {...base(),temporaryNotes:[entry],permanentNotes:[entry],monthlyNotes:{'2026-03':[entry]}};
    const backup = clone(appModel.exportableData(source));
    assert.equal(appModel.validateBackupData(backup),true);
    assert.deepEqual(normalize(backup).temporaryNotes,[entry]);
    const changes = changesBetween(source,{...source,temporaryNotes:[]});
    const {data} = applyChanges(source,changes);
    assert.deepEqual(data.temporaryNotes,[]);
    assert.deepEqual(data.permanentNotes,[entry]);
    assert.deepEqual(data.monthlyNotes,source.monthlyNotes);
    assert.deepEqual(applyChanges(data,inverseChanges(changes)).data.temporaryNotes,[entry]);
});

test('French national holidays include the moving dates across DST',()=>{
    assert.equal(holidayName('2026-04-06'),'Lundi de Pâques');
    assert.equal(holidayName('2026-05-14'),'Ascension');
    assert.equal(holidayName('2026-05-25'),'Lundi de Pentecôte');
    assert.equal(holidayName('2027-03-29'),'Lundi de Pâques');
    assert.equal(holidayName('2027-07-14'),'Fête nationale');
    assert.equal(holidayName('2027-07-15'),undefined);
});

test('jobs and schedule survive a JSON backup and invalid shifts fail validation',()=>{
    const work = {
        job:{type:'job',name:'B',rate:1500,premium:1800,from:1200,until:0},
        slot:{type:'slot',date:'2026-05-01',start:480,end:540,name:'Test',days:[1,3],until:'',color:2}
    };
    const backup = clone(appModel.exportableData({...base(),work}));
    assert.equal(appModel.validateBackupData(backup),true);
    assert.deepEqual(normalize(backup).work,work);
    backup.work.slot.end = 460;
    assert.equal(appModel.validateBackupData(backup),false);
});

test('yearly checklist and nested headings survive sync, export and undo',()=>{
    const before=base(), after=structuredClone(before);
    after.yearGoals={'2027-abc':{text:'Voyage',done:false,created:123}};
    after.tasks=[task('title',{kind:'separator',name:'Cycle'}),task('nested',{kind:'separator',name:'Phase',parentId:'title'}),task('step',{parentId:'nested'})];
    const changes=changesBetween(before,after);
    const saved=normalize(applyChanges(before,changes).data);
    assert.deepEqual(saved.yearGoals,after.yearGoals);
    assert.equal(saved.tasks.find(t=>t.id==='step').parentId,'nested');
    assert.deepEqual(clone(appModel.exportableData(saved)).yearGoals,after.yearGoals);
    assert.deepEqual(applyChanges(saved,inverseChanges(changes)).data.yearGoals,{});
    assert.throws(()=>normalize({...before,yearGoals:{bad:{}}}));
});

test('direct check journal matches full diff, coalesces independent gestures and keeps separate undo',async()=>{
    const server=new Server(), storage=new Storage();
    let sends=0, reads=0;
    const raw=storage.getItem.bind(storage);
    storage.getItem=key=>{if(key.includes('op4:')) reads++;return raw(key);};
    const tab=client(server,{storage,send:(batch,following)=>{
        sends++;
        return commitBatch({run:server.run,receipt:'r',target:SYNC_DOCUMENT,batch,following,normalize:clone,encode:clone});
    }});
    const before=clone(tab.view);
    const one=edit(before,d=>d.tasks[0].status='done');
    tab.record(one,{check:{task:'one'}});
    const two=edit(one,d=>d.completions['2026-09-09']={Lecture:'done'});
    tab.record(two,{check:{date:'2026-09-09',name:'Lecture'}});
    assert.deepEqual(tab.batches().map(b=>b.changes),[changesBetween(before,one),changesBetween(one,two)]);
    assert.equal(await tab.flush(),true);
    assert.equal(tab.batches().length,0);
    assert.equal(sends,1);
    assert.equal(reads,0);
    assert.equal(server.value._rev,2);
    assert.equal(tab.undo(),true);
    assert.equal(tab.view.tasks[0].status,'done');
    assert.deepEqual(tab.view.completions,{});
    assert.equal(tab.undo(),true);
    assert.equal(tab.view.tasks[0].status,'pending');
    await tab.flush();
    tab.stop();
});

test('group conflicts, sequence gaps and competing streams fall back to one receipt',async()=>{
    for(const mode of ['conflict','gap','stream']){
        const server=new Server();
        const original=base(), one=edit(original,d=>d.tasks[0].status='done');
        const two=edit(one,d=>d.tasks[1].status='skipped');
        if(mode==='conflict') server.docs.set(SYNC_DOCUMENT,edit(original,d=>d.tasks[1].status='done'));
        const batch={stream:'a',sequence:1,changes:changesBetween(original,one)};
        const next={stream:mode==='stream'?'b':'a',sequence:mode==='gap'?3:2,changes:changesBetween(one,two)};
        const result=await commitBatch({run:server.run,target:SYNC_DOCUMENT,receipt:'r',batch,following:[next],normalize:clone,encode:clone});
        assert.equal(result.accepted,undefined);
        assert.equal(server.docs.get('r').sequence,1);
        assert.equal(server.value.tasks[0].status,'done');
        assert.equal(server.value.tasks[1].status,mode==='conflict'?'done':'pending');
    }
});

test('edits of any kind made in a row share one transaction and stop at the first conflict',async()=>{
    const original=base(), steps=[original];
    const next=change=>steps.push(edit(steps.at(-1),change));
    next(d=>d.tasks.push(task('new')));
    next(d=>d.tasks[0].status='done');
    next(d=>d.tasks[0].status='skipped');
    next(d=>{d.tasks.find(t=>t.id==='new').name='Renommée';});
    const batches=steps.slice(1).map((step,index)=>({stream:'a',sequence:index+1,changes:changesBetween(steps[index],step)}));
    const send=server=>commitBatch({run:server.run,target:SYNC_DOCUMENT,receipt:'r',batch:batches[0],following:batches.slice(1),normalize:clone,encode:clone});
    const server=new Server();
    assert.equal((await send(server)).accepted,4);
    assert.equal(server.docs.get('r').sequence,4);
    assert.equal(server.value._rev,2);
    assert.deepEqual(clone(server.value.tasks),clone(steps.at(-1).tasks));
    // The lost acknowledgement is sent again and changes nothing.
    await send(server);
    assert.equal(server.value._rev,2);
    const other=new Server();
    other.docs.set(SYNC_DOCUMENT,edit(original,d=>d.tasks[0].name='Ailleurs'));
    other.docs.set(SYNC_DOCUMENT,edit(other.value,d=>d.tasks[0].status='done'));
    const partial=await send(other);
    assert.ok(partial.accepted>=2);
});

test('an edit made before the session is confirmed waits in the journal',async()=>{
    const server=new Server(), tab=client(server,{});
    const send=tab.send;
    tab.send=null;
    tab.record(edit(tab.view,d=>d.tasks[0].status='done'));
    assert.equal(await tab.flush(),false);
    assert.equal(tab.batches().length,1);
    tab.send=send;
    assert.equal(await tab.flush(),true);
    assert.equal(server.value.tasks[0].status,'done');
    tab.stop();
});

test('storage families include all compact bytes without exposing values',()=>{
    const stats=storageBreakdown(base());
    assert.equal(stats.size,storageBytes(encodeDocument(base())));
    assert.equal(stats.groups.reduce((n,[,size])=>n+size,0),stats.size);
});

test('yearly goals of a group are independent edits and exhausted quotas are not hammered',()=>{
    const before=normalize({habits:[],tasks:[],completions:{},yearGoals:{'2027-a':{text:'Santé',done:false,created:1}}});
    const after=clone(before);
    after.yearGoals['2027-b']={text:'Courir',done:true,created:2,parent:'2027-a',order:5};
    const changes=changesBetween(before,after);
    assert.equal(changes.length,1);
    assert.deepEqual(applyChanges(before,changes).data.yearGoals,after.yearGoals);
    assert.throws(()=>normalize({...before,yearGoals:{'2027-a':{text:'x',done:false,created:1,parent:3}}}));
    assert.equal(retryDelay(new Error('network'),0),1000);
    assert.equal(retryDelay({code:'unavailable'},9),30000);
    assert.equal(retryDelay({code:'resource-exhausted'},0),60000);
    assert.equal(retryDelay({code:'firestore/permission-denied'},9),900000);
});
