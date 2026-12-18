import test from 'node:test';
import assert from 'node:assert/strict';
import { shiftSelection } from '../src/selection.mjs';
import { groupTaskRows, planTreeStep } from '../src/task-tree.mjs';

const rows = ['a','b','c','d','e'].map(id=>({id,kind:'task',date:'2026-12-17'}));
const ids = items => items.map(item=>item.id);

test('habit selection keeps relative order and never wraps past the edge',()=>{
    const chosen = new Set(['c','b']);
    const up = shiftSelection(rows,chosen,'up');
    assert.deepEqual(ids(up),['b','c','a','d','e']);
    assert.equal(shiftSelection(up,chosen,'up'),null);
    const down = shiftSelection(rows,chosen,'down');
    assert.deepEqual(ids(down),['a','d','b','c','e']);
    assert.deepEqual(ids(shiftSelection(down,chosen,'up')),ids(rows));
    assert.deepEqual(ids(rows),['a','b','c','d','e']);
    assert.equal(shiftSelection(rows,new Set(['e']),'down'),null);
});

test('moving separate habits by one position preserves the intervening order',()=>{
    const chosen = new Set(['b','d']);
    assert.deepEqual(ids(shiftSelection(rows,chosen,'up')),['b','a','d','c','e']);
    assert.deepEqual(ids(shiftSelection(rows,chosen,'down')),['a','c','b','e','d']);
    assert.equal(shiftSelection(rows,new Set(),'down'),null);
});

test('task toolbar carries children, including when a child is also selected',()=>{
    const tasks = groupTaskRows(rows.map(row=>row.id === 'c' ? {...row,parentId:'b'} : row));
    const selected = new Set(['b','c']);
    const plan = planTreeStep(tasks,selected,'down');
    assert.deepEqual(plan.order,['a','d','b','c','e']);
    assert.equal(plan.moved[1].parentId,'b');
    assert.deepEqual(planTreeStep(tasks,selected,'up').order,['b','c','a','d','e']);
    const nested = planTreeStep(tasks,selected,'indent');
    assert.deepEqual(nested.moved.map(item=>item.parentId),['a','b']);
});

test('task toolbar indents beneath the preceding root and outdents in place',()=>{
    const selected = new Set(['c']);
    const indent = planTreeStep(rows,selected,'indent');
    assert.equal(indent.moved[0].parentId,'b');
    const tasks = rows.map(row=>row.id === 'c' ? {...row,parentId:'b'} : row);
    const outdent = planTreeStep(tasks,selected,'outdent');
    assert.equal(outdent.moved[0].parentId,undefined);
    assert.deepEqual(outdent.order,ids(rows));
    const titled = rows.map(row=>row.id === 'b' ? {...row,kind:'separator'} : row);
    assert.equal(planTreeStep(titled,selected,'indent'),null);
    assert.equal(planTreeStep(titled,new Set(['b']),'indent'),null);
});
