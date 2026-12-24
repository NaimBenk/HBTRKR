import test from 'node:test';
import assert from 'node:assert/strict';
import { validYearGoals, yearRows, yearCount, goalNotes, goalPatch, applyGoalPatch } from '../src/year-goals.mjs';
import { noteDrop, noteStep, withoutNote, parseNotes } from '../src/notebook.mjs';

const goal = (text,created,extra={}) => ({text,done:false,created,...extra});
const start = () => ({
    '2027-a':goal('Santé',1), '2027-b':goal('Courir',2), '2027-c':goal('Dormir',3), '2027-d':goal('Lire',4),
    '2026-z':goal('Autre année',1)
});
const outline = (goals,year='2027') => yearRows(goals,year).map(({key,depth})=>'-'.repeat(depth)+key.slice(5)).join(' ');
// Every edit goes through the notebook, then only the differences are written.
function save(goals,list,now=100){
    const patch = goalPatch(goals,'2027',list,now);
    const next = applyGoalPatch(goals,patch);
    assert.ok(validYearGoals(next));
    assert.deepEqual(goalPatch(next,'2027',goalNotes(next,'2027')),{});
    return {next,keys:Object.keys(patch).sort()};
}
const step = (goals,id,direction) => {
    const plan = noteStep(goalNotes(goals,'2027'),new Set(['2027-'+id]),direction);
    return plan && save(goals,plan.list);
};

test('indenting like a note turns the goal above into a title that is not counted',()=>{
    let {next,keys} = step(start(),'b','indent');
    assert.deepEqual(keys,['2027-b']);
    next = step(next,'c','indent').next;
    assert.equal(outline(next),'a -b -c d');
    next['2027-a'].done = next['2027-b'].done = true;
    const rows = yearRows(next,'2027');
    assert.equal(rows[0].group,true);
    assert.deepEqual(yearCount(rows),{done:1,total:3});
    assert.deepEqual(yearCount(rows,'2027-a'),{done:1,total:2});
    assert.equal(step(next,'a','indent'),null);
    // Goals saved before groups existed stay valid and keep their order.
    assert.equal(outline(start()),'a b c d');
    assert.equal(outline(start(),'2026'),'z');
});

test('two levels, like the rest of the site, and counts include both',()=>{
    let goals = step(step(start(),'b','indent').next,'c','indent').next;
    goals = step(goals,'c','indent').next;
    assert.equal(outline(goals),'a -b --c d');
    assert.equal(step(goals,'c','indent'),null);
    goals['2027-c'].done = true;
    assert.deepEqual(yearCount(yearRows(goals,'2027'),'2027-a'),{done:1,total:1});
    goals = step(goals,'c','outdent').next;
    assert.equal(outline(goals),'a -b -c d');
});

test('a move writes one goal, or the smallest set when no rank is free',()=>{
    let {next,keys} = step(start(),'d','up');
    assert.equal(outline(next),'a b d c');
    assert.equal(keys.length,1);
    const plan = noteDrop(goalNotes(next,'2027'),new Set(['2027-c']),'2027-a',{before:false});
    next = save(next,plan.list).next;
    assert.equal(outline(next),'a c b d');
    for(let i=0;i<40;i++) next = step(next,'d',i%4<2 ? 'up' : 'down').next;
    assert.equal(outline(next),'a c b d');
    assert.equal(outline(next,'2026'),'z');
});

test('deleting a title keeps its goals, and an empty text removes the goal',()=>{
    let goals = step(step(start(),'b','indent').next,'c','indent').next;
    let {next,keys} = save(goals,withoutNote(goalNotes(goals,'2027'),'2027-a'));
    assert.equal(outline(next),'b c d');
    assert.deepEqual(keys,['2027-a','2027-b','2027-c']);
    const list = goalNotes(next,'2027').map(note=>note.id==='2027-c' ? {...note,text:'  '} : note);
    next = save(next,list).next;
    assert.equal(outline(next),'b d');
});

test('typed lines follow the notes: titles, groups, no blank goal',()=>{
    let n = 0;
    const added = parseNotes('Projet\n- Ouvrir la boutique\n-- Trouver un nom\n\nLire  24 livres\n. Santé',false,()=>'2027-n'+n++);
    const {next} = save(start(),[...goalNotes(start(),'2027'),...added],5000);
    assert.equal(outline(next),'a b c d n0 -n1 --n2 n4 n5');
    assert.equal(next['2027-n4'].text,'Lire 24 livres');
    assert.equal(yearRows(next,'2027').at(-1).group,true);
    assert.deepEqual(yearCount(yearRows(next,'2027')),{done:0,total:6});
});

test('broken links from another device never lose a goal',()=>{
    const goals = {
        '2027-a':goal('Orphelin',1,{parent:'2027-gone'}), '2027-b':goal('Boucle',2,{parent:'2027-c'}),
        '2027-c':goal('Boucle bis',3,{parent:'2027-b'}), '2027-d':goal('Autre année',4,{parent:'2026-z'}),
        '2027-e':goal('Trop profond',5,{parent:'2027-f'}), '2027-f':goal('F',6,{parent:'2027-g'}),
        '2027-g':goal('G',7,{parent:'2027-h'}), '2027-h':goal('H',8)
    };
    const keys = yearRows(goals,'2027').map(row=>row.key.slice(5)).sort().join('');
    assert.equal(keys,'abcdefgh');
    assert.ok(yearRows(goals,'2027').every(row=>row.depth<=2));
    assert.ok(!validYearGoals({'2027-a':goal('x'.repeat(201),1)}));
    assert.ok(!validYearGoals({'2027-a':{...goal('x',1),kind:'reflection'}}));
});
