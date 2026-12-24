import test from 'node:test';
import assert from 'node:assert/strict';
import { validYearGoals, yearRows, yearCount, addGoals, indentGoal, outdentGoal, stepGoal, dropGoal, removeGoal, applyGoalPatch } from '../src/year-goals.mjs';

const goal = (text,created,extra={}) => ({text,done:false,created,...extra});
const start = () => ({
    '2027-a':goal('Santé',1), '2027-b':goal('Courir',2), '2027-c':goal('Dormir',3), '2027-d':goal('Lire',4),
    '2026-z':goal('Autre année',1)
});
const outline = (goals,year='2027') => yearRows(goals,year).map(({key,parent})=>(parent ? '-' : '')+key.slice(5)).join(' ');
const run = (goals,change,...args) => {
    const patch = change(goals,...args);
    assert.ok(patch);
    const next = applyGoalPatch(goals,patch);
    assert.ok(validYearGoals(next));
    return next;
};

test('indenting turns the goal above into a title that is not counted',()=>{
    let goals = run(start(),indentGoal,'2027-b');
    goals = run(goals,indentGoal,'2027-c');
    assert.equal(outline(goals),'a -b -c d');
    goals['2027-a'].done = goals['2027-b'].done = true;
    const rows = yearRows(goals,'2027');
    assert.equal(rows[0].group,true);
    assert.deepEqual(yearCount(rows),{done:1,total:3});
    assert.deepEqual(yearCount(rows,'2027-a'),{done:1,total:2});
    assert.equal(indentGoal(goals,'2027-a'),null);
    // Goals saved before groups existed stay valid and keep their order.
    assert.equal(outline(start()),'a b c d');
    assert.equal(outline(goals,'2026'),'z');
});

test('outdenting lands below the group, the last child frees the title',()=>{
    let goals = run(run(start(),indentGoal,'2027-b'),indentGoal,'2027-c');
    goals = run(goals,outdentGoal,'2027-b');
    assert.equal(outline(goals),'a -c b d');
    assert.equal('parent' in goals['2027-b'],false);
    goals = run(goals,outdentGoal,'2027-c');
    assert.equal(outline(goals),'a c b d');
    assert.equal(yearRows(goals,'2027')[0].group,false);
});

test('a group joining another group stays one level deep, moves keep groups together',()=>{
    let goals = run(run(start(),indentGoal,'2027-b'),indentGoal,'2027-d');
    assert.equal(outline(goals),'a -b c -d');
    goals = run(goals,stepGoal,'2027-c','up');
    assert.equal(outline(goals),'c -d a -b');
    assert.equal(stepGoal(goals,'2027-c','up'),null);
    assert.equal(stepGoal(goals,'2027-d','down'),null);
    goals = run(goals,indentGoal,'2027-a');
    assert.equal(outline(goals),'c -d -a -b');
    goals = run(goals,stepGoal,'2027-b','up');
    assert.equal(outline(goals),'c -d -b -a');
});

test('dropping handles both sides, groups and refuses its own children',()=>{
    let goals = run(start(),dropGoal,'2027-d','2027-a',{before:true});
    assert.equal(outline(goals),'d a b c');
    goals = run(goals,dropGoal,'2027-c','2027-d',{indent:true});
    assert.equal(outline(goals),'d -c a b');
    goals = run(goals,dropGoal,'2027-b','2027-c',{before:true});
    assert.equal(outline(goals),'d -b -c a');
    assert.equal(dropGoal(goals,'2027-d','2027-c'),null);
    assert.equal(dropGoal(goals,'2027-d','2027-d'),null);
    goals = run(goals,dropGoal,'2027-c','2027-a');
    assert.equal(outline(goals),'d -b a c');
});

test('repeated moves survive exhausted ranks',()=>{
    let goals = start();
    for(let i=0;i<40;i++){
        const keys = yearRows(goals,'2027').map(row=>row.key);
        const expected = [keys[1],keys[2],keys[0],keys[3]];
        goals = run(goals,dropGoal,keys[0],keys[2]);
        assert.deepEqual(yearRows(goals,'2027').map(row=>row.key),expected);
    }
});

test('adding lines, removing a title and broken links never lose a goal',()=>{
    let id = 0;
    let goals = applyGoalPatch({},addGoals({},'2027','Santé\n- Courir\n-- Dormir\n\nLire',()=>'n'+id++,100));
    assert.equal(outline(goals),'n0 -n1 -n2 n3');
    goals = applyGoalPatch(goals,addGoals(goals,'2027','- Relire',()=>'n4',50));
    assert.equal(outline(goals),'n0 -n1 -n2 n3 -n4');
    assert.equal(goals['2027-n1'].text,'Courir');
    assert.deepEqual(addGoals({},'2027',' \n- ',()=>'x'),{});
    goals = applyGoalPatch(goals,removeGoal(goals,'2027-n0'));
    assert.equal(outline(goals),'n1 n2 n3 -n4');
    let grouped = run(run(start(),indentGoal,'2027-b'),dropGoal,'2027-d','2027-a',{indent:true});
    assert.equal(outline(grouped),'a -b -d c');
    grouped = applyGoalPatch(grouped,removeGoal(grouped,'2027-a'));
    assert.equal(outline(grouped),'b d c');
    // Two devices can delete the title or link two goals to each other.
    delete goals['2027-n3'];
    goals['2027-n1'].parent = '2027-n2';
    goals['2027-n2'].parent = '2027-n1';
    assert.equal(outline(goals),'n1 n2 n4');
    // A chain made of two concurrent edits flattens under its surviving title.
    const chain = {'2027-a':goal('A',1),'2027-b':goal('B',2,{parent:'2027-a'}),'2027-c':goal('C',3,{parent:'2027-b'})};
    assert.equal(outline(chain),'a -b -c');
    assert.equal(validYearGoals({'2027-a':goal('A',1,{parent:4})}),false);
    assert.equal(validYearGoals({'2027-a':goal('A',1,{order:.5})}),false);
});
