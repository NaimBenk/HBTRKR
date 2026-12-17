import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMonthlyGoals, goalsByMonth, nextGoalPrompt, updateGoals } from '../src/monthly-goals.mjs';
import { changesBetween, applyChanges, inverseChanges } from '../src/sync-model.mjs';
import { buildRecap } from '../src/recap.mjs';
import { gestureAction, readPreferences } from '../src/preferences.mjs';

const habit = {id:'legacy:lecture',name:'Lecture',startDate:'2026-01-01',mode:'weekly',daysOfWeek:[1,3,5]};
const entry = {id:'goal-one',title:habit.name,habitId:habit.id};
const plan = {configured:true,entries:[entry],review:{}};
const passed = {'goal-one':{success:true,carry:true}};
const january = {...plan,review:passed};

test('an open session asks for the review even when the setup was already shown',()=>{
    const seen = new Set(['setup/2026-01']);
    const plans = {'2026-01':plan};
    assert.equal(nextGoalPrompt(plans,'2026-01',seen),null);
    assert.deepEqual(nextGoalPrompt(plans,'2026-02',seen),{kind:'review',month:'2026-01'});
    seen.add('review/2026-01');
    assert.deepEqual(nextGoalPrompt(plans,'2026-02',seen),{kind:'setup',month:'2026-02'});
    seen.add('setup/2026-02');
    assert.equal(nextGoalPrompt(plans,'2026-02',seen),null);
    assert.deepEqual(nextGoalPrompt(plans,'2026-02',seen,{manual:true}),{kind:'review',month:'2026-01'});
});

test('a starred habit keeps its stable id across a carry and a skipped setup month',()=>{
    const plans = normalizeMonthlyGoals({'2026-01':january});
    const result = goalsByMonth(plans,'2026-03');
    const feb = result.periods.get('2026-02');
    assert.equal(feb[0].habitId,habit.id);
    assert.equal(feb[0].success,null);
    assert.equal(feb[0].streak,1);
    assert.deepEqual(result.periods.get('2026-03'),[]);
    plans['2026-02'] = updateGoals(undefined,feb,[]);
    const later = goalsByMonth(normalizeMonthlyGoals(plans),'2026-03');
    assert.deepEqual(later.periods.get('2026-02'),[]);
    assert.equal(later.periods.get('2026-01')[0].success,true);
    assert.deepEqual(plans['2026-01'],january);
});

test('a late review cannot double-count a habit or resurrect its removed star',()=>{
    const feb = {...plan,entries:[{...entry,id:'new-id'}]};
    const plans = {'2026-01':january,'2026-02':feb};
    const current = goalsByMonth(plans,'2026-02').periods.get('2026-02');
    assert.equal(current.length,1);
    assert.equal(current[0].streak,1);
    plans['2026-02'] = updateGoals(feb,current,[]);
    assert.deepEqual(goalsByMonth(plans,'2026-02').periods.get('2026-02'),[]);
});

test('goal activity counts only scheduled days in starred months through today, separately from reviews',()=>{
    const plans = {'2026-01':{...plan,review:{'goal-one':{success:true,carry:false}}},'2026-03':plan,'2026-04':plan};
    const stats = period => buildRecap({period,today:'2026-03-10',tasks:[],habits:[{...habit,name:'Livres'}],
        goals:goalsByMonth(plans,'2026-04'),isActive:(_,day)=>[5,10,15].includes(+day.slice(-2)),
        isDone:(day,name)=>name === 'Livres' && day.endsWith('05')});
    const month = stats('2026-03'), year = stats('2026');
    assert.deepEqual(month.goal.activity,{done:1,planned:2,percent:50});
    assert.equal(month.planned,2);
    assert.deepEqual(year.goal.activity,{done:2,planned:5,percent:40});
    assert.equal(year.goal.rows.length,1);
    assert.equal(year.goal.rows[0].title,'Livres');
    assert.equal(year.goal.rows[0].months,2);
    assert.equal(year.goal.pending,1);
    assert.equal(year.goal.done,1);
    assert.equal(year.goal.planned,1);
});

test('adding a habit and a star is atomic across devices and undo',()=>{
    const action = changesBetween({},{habits:[habit],monthlyGoals:{'2026-01':plan}});
    const fresh = applyChanges({},action);
    assert.deepEqual(fresh.conflicts,[]);
    const undone = applyChanges(fresh.data,inverseChanges(action));
    assert.deepEqual(undone.conflicts,[]);
    assert.deepEqual(undone.data.habits,[]);
    assert.deepEqual(undone.data.monthlyGoals,{});
    for(const remote of [{habits:[{...habit,id:'other'}]},{monthlyGoals:{'2026-01':{...plan,entries:[]}}}]){
        const result = applyChanges(remote,action);
        assert.ok(result.conflicts.length);
        assert.deepEqual(result.data,remote);
    }
    const withLaterGoal = {...fresh.data,monthlyGoals:{...fresh.data.monthlyGoals,'2026-02':plan}};
    assert.deepEqual(applyChanges(withLaterGoal,inverseChanges(action)).data,withLaterGoal);
    const starOnly = changesBetween({habits:[habit]},fresh.data);
    assert.ok(applyChanges({},starOnly).conflicts.length);
});

test('display preferences always leave a visible mode and unsupported gestures are inert',()=>{
    const prefs = raw => readPreferences({getItem:()=>JSON.stringify(raw)});
    const defaults = prefs({modes:[],swipeLeft:'bad',palette:'bad'});
    assert.deepEqual(defaults.modes,['habits','tasks','notes']);
    assert.equal(defaults.palette,'graphite');
    assert.equal(defaults.font,'system');
    for(const font of ['sans','serif']) assert.equal(prefs({font}).font,font);
    assert.equal(prefs({font:'unknown'}).font,'system');
    assert.equal(gestureAction(defaults,'left','task'),'flag');
    assert.equal(gestureAction(defaults,'left','habit'),'none');
    assert.equal(gestureAction(defaults,'left','separator'),'none');
    const custom = prefs({modes:['tasks','hidden','tasks'],palette:'navy',swipeLeft:'delete',swipeRight:'edit'});
    assert.deepEqual(custom.modes,['tasks']);
    assert.equal(custom.palette,'navy');
    assert.equal(gestureAction(custom,'right','habit'),'edit');
    assert.equal(gestureAction(custom,'left','note'),'delete');
});
