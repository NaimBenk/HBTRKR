import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupOf, toggleSelection, selectionHead } from '../src/selection.mjs';
import { shortId } from '../src/task-tree.mjs';
import { yearTrophies, goalNotes, goalPatch, validYearGoals } from '../src/year-goals.mjs';
import { forgetHabit, goalsByMonth, normalizeMonthlyGoals, updateGoals } from '../src/monthly-goals.mjs';

const row = (id,kind='task',parentId)=>({id,name:id,kind,...(parentId ? {parentId} : {})});
const rows = [row('Maison','separator'),row('courses'),row('ménage'),row('cuisine','task','ménage'),row('four','task','cuisine'),
    row('Travail','separator'),row('mail','task','Travail'),row('train')];
const ids = set=>[...set];

test('selecting a row takes what is indented below it, and a title nothing more',()=>{
    assert.deepEqual(ids(groupOf(rows,'ménage')),['ménage','cuisine','four']);
    assert.deepEqual(ids(groupOf(rows,'Maison')),['Maison']);
    assert.deepEqual(ids(groupOf(rows,'Travail')),['Travail','mail']);
    assert.deepEqual(ids(groupOf(rows,'mail')),['mail']);
});

test('a second tap keeps the title alone, a third one clears it',()=>{
    let selected = toggleSelection(rows,new Set(),'Travail');
    assert.equal(selected.size,2);
    assert.equal(selectionHead(rows,selected).id,'Travail');
    selected = toggleSelection(rows,selected,'Travail');
    assert.deepEqual(ids(selected),['Travail']);
    assert.equal(toggleSelection(rows,selected,'Travail').size,0);
});

test('a range selects everything between two rows, in either direction',()=>{
    const down = toggleSelection(rows,new Set(['courses']),'Travail','courses');
    assert.equal(down.size,6);
    assert.equal(down.has('Maison'),false);
    const up = toggleSelection(rows,new Set(['mail']),'courses','mail');
    assert.deepEqual(new Set(ids(up)),down);
    assert.deepEqual(ids(toggleSelection(rows,new Set(),'courses','deleted')),['courses']);
});

test('a yearly goal can leave the achievements and still survive every edit',()=>{
    const goals = {'2026-a':{text:'Santé',done:false,created:1},'2026-b':{text:'Courir',done:true,created:2,parent:'2026-a',trophy:false},
        '2026-c':{text:'Lire',done:false,created:3},'2025-d':{text:'Permis',done:true,created:4}};
    assert.equal(validYearGoals(goals),true);
    assert.equal(validYearGoals({'2026-b':{...goals['2026-b'],trophy:'no'}}),false);
    assert.deepEqual(yearTrophies(goals).map(({id,hidden})=>[id,!!hidden]),[['2026-b',true],['2025-d',false]]);
    const list = goalNotes(goals,'2026').map(note=>note.id === '2026-b' ? {...note,text:'Courir 10 km'} : note);
    assert.equal(goalPatch(goals,'2026',list)['2026-b'].trophy,false);
});

test('a monthly achievement can be taken down without touching its review',()=>{
    const review = {g:{success:true,carry:true}};
    const plans = normalizeMonthlyGoals({'2026-01':{entries:[{id:'g',title:'Lecture'}],review},'2026-02':{review},'2026-03':{review,hidden:['g']}});
    const [trophy] = goalsByMonth(plans,'2026-03').achievements;
    assert.deepEqual([trophy.id,trophy.month,trophy.hidden],['g','2026-03',true]);
    assert.deepEqual(updateGoals(plans['2026-03'],[],[]).hidden,['g']);
});

test('no stylesheet makes the browser recalculate the whole page for one change',()=>{
    for(const file of ['frost','work','desktop','controls']){
        const css = readFileSync(new URL('../src/'+file+'.css',import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
        // ":has(…) > *" and its positional cousins invalidate every element of the document.
        assert.doesNotMatch(css,/:root[^{},]*:has\([^{}]*\)[^{},]*\s(?:>\s*)?(?:\*|:first-child|:last-child|:not\()/,file+'.css');
    }
});

test('forgetting a habit removes its stars, reviews and achievements, and nothing else',()=>{
    const review = {g:{success:true,carry:true},k:{success:false,carry:false}};
    const plans = normalizeMonthlyGoals({'2026-01':{entries:[{id:'g',title:'Sport',habitId:'h1'},{id:'k',title:'Lire',habitId:'h2'}],review},
        '2026-02':{review:{g:{success:true,carry:true}}},'2026-03':{review:{g:{success:true}},hidden:['g']}});
    const left = forgetHabit(plans,{id:'h1',name:'Sport'});
    assert.deepEqual(left['2026-01'].entries.map(entry=>entry.id),['k']);
    assert.deepEqual(Object.keys(left['2026-01'].review),['k']);
    assert.equal(left['2026-03'].hidden,undefined);
    assert.deepEqual(goalsByMonth(left,'2026-03').achievements,[]);
    assert.equal(forgetHabit(plans,{id:'zz',name:'Autre'}),plans);
});

test('short ids are unique, compact and accepted everywhere an id is stored',()=>{
    const all = new Set(Array.from({length:20000},shortId));
    assert.equal(all.size,20000);
    for(const id of all) assert.match(id,/^[a-zA-Z0-9]{12}$/);
});
