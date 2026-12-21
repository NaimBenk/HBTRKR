import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { equal } from '../src/sync-model.mjs';

const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))[0];

test('an initial access failure shows a visible explanation and prevents empty imports/exports',()=>{
    const context={initialSynced:false,localPreviewMode:false,
        syncStatus:{dataset:{},setAttribute(){}},syncStatusLabel:{},
        syncNotice:{hidden:true},syncNoticeMessage:{},addHabitBtn:{},dayAdd:{},menuImport:{},menuExport:{},
        t:value=>value, updateUndoButton(){},showInitialSyncState(){}};
    runInNewContext(`${extract('setSyncStatus')}\nsetSyncStatus('error','Accès Firebase refusé');`,context);
    assert.equal(context.syncNotice.hidden,false);assert.equal(context.syncNoticeMessage.textContent,'Accès Firebase refusé');
    assert.equal(context.dayAdd.disabled,true);assert.equal(context.addHabitBtn.disabled,true);assert.equal(context.menuImport.disabled,true);assert.equal(context.menuExport.disabled,true);
    context.initialSynced=true;
    runInNewContext("setSyncStatus('saved');",context);
    assert.equal(context.syncNotice.hidden,true);assert.equal(context.addHabitBtn.disabled,false);assert.equal(context.menuExport.disabled,false);
});

test('a cached calendar remains usable and exportable during an access error',()=>{
    const context={initialSynced:true,localPreviewMode:false,
        syncStatus:{dataset:{},setAttribute(){}},syncStatusLabel:{},
        syncNotice:{hidden:true},syncNoticeMessage:{},addHabitBtn:{},dayAdd:{},menuImport:{},menuExport:{},
        t:value=>value, updateUndoButton(){},showInitialSyncState(){throw Error('must not replace cached calendar');}};
    runInNewContext(`${extract('setSyncStatus')}\nsetSyncStatus('error','Accès Firebase refusé');`,context);
    assert.equal(context.syncNotice.hidden,false);assert.equal(context.menuExport.disabled,false);
});

test('Home and Day navigation cannot render a fake empty calendar before the first load',()=>{
    let placeholders=0;
    const context={initialSynced:false,localPreviewMode:false,showInitialSyncState(){placeholders++;}};
    runInNewContext(`${extract('router')}\n${extract('showDayPage')}\n${extract('goHome')}\nrouter();showDayPage('2026-09-09');goHome();`,context);
    assert.equal(placeholders,3);
});

test('a remote check updates in place and its acknowledgement does not replay the change',()=>{
    const habit={id:'a',name:'Lecture'},date='2026-09-09',ticks=[];
    const context={
        data:{tasks:[],habits:[habit],completions:{},dayColors:{},_rev:1},
        equal,normalizeData:value=>structuredClone(value),initialSynced:true,
        updateUndoButton(){},clearHabitCaches(){},updateDayCell(){},
        scheduleHabitRefresh:(h,key)=>ticks.push([h,key])
    };
    runInNewContext(['refreshSyncedChecks','receiveSyncedView'].map(extract).join('\n'),context);
    context.receiveSyncedView({...context.data,completions:{[date]:{Lecture:'done'}},_rev:2});
    context.receiveSyncedView({...context.data,_rev:3});
    assert.deepEqual(ticks,[[habit,date]]);
    assert.equal(context.data.habits[0],habit);
    context.receiveSyncedView({...context.data,completions:{},_rev:4});
    assert.equal(ticks.length,2);
});

test('remote task edits refresh only affected dates and keep other task controls bound to live objects',()=>{
    const first = { id:'first', date:'2026-09-09', status:'pending' };
    const second = { id:'second', date:'2026-09-10', status:'pending' };
    const refreshed = [];
    let summaries = 0;
    const context = {
        data:{ tasks:[first,second], habits:[], completions:{}, dayColors:{}, _rev:1 },
        equal, normalizeData:value => structuredClone(value),
        initialSynced:true, taskSelection:null, endTaskDrag(){}, updateUndoButton(){},
        rerenderTaskViews:date => refreshed.push(date), refreshOpenSummaries:() => summaries++
    };
    runInNewContext(['tasksByDate','reconcileTaskDays','receiveSyncedView'].map(extract).join('\n'),context);
    context.receiveSyncedView({ ...context.data, _rev:2, tasks:[{ ...first, status:'done' },second] });
    assert.deepEqual(refreshed,['2026-09-09']);
    assert.equal(context.data.tasks[0].status,'done');
    assert.equal(context.data.tasks[1],second);
    context.receiveSyncedView({ ...context.data, _rev:3 });
    assert.equal(context.data._rev,3);
    assert.equal(summaries,1);
    assert.deepEqual(refreshed,['2026-09-09']);
});
