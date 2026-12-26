import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMonthlyGoals, goalsByMonth, nextGoalPrompt, updateGoals, unstarFrom, hasHabitPeriod } from '../src/monthly-goals.mjs';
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
    const stats = period => buildRecap({period,today:'2026-03-10',habits:[{...habit,name:'Livres'}],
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
    assert.deepEqual(defaults.modes,['habits','tasks','notes','schedule','badging']);
    // The former order was saved without being chosen; the same one, chosen since, is kept.
    const former = ['badging','schedule','habits','tasks','notes'];
    assert.deepEqual(prefs({modeOrder:former,modes:['badging','habits']}).modes,['habits','badging']);
    assert.deepEqual(prefs({modeOrder:former,modes:former,orderChosen:true}).modes,former);
    assert.deepEqual(prefs({modes:['habits','tasks','notes']}).modes,defaults.modes);
    assert.deepEqual(prefs({modeOrder:['notes','schedule','notes','unknown'],modes:['tasks','notes']}).modes,['notes','tasks']);
    assert.deepEqual(defaults.jobOrder,[]);
    assert.deepEqual(prefs({jobOrder:['second',null,'first','second',42]}).jobOrder,['second','first']);
    assert.equal(defaults.palette,'graphite');
    assert.equal(defaults.font,'system');
    for(const font of ['geist','serif']) assert.equal(prefs({font}).font,font);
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
test('deleting a starred habit removes its goal from month and year, and undo restores both',()=>{
    const source = {tasks:[],habits:[habit],completions:{},dayColors:{},taskRolloverSkips:{},monthlyGoals:{'2026-01':plan}};
    const archived = {...source,habits:[{...habit,deletedAt:habit.startDate}],monthlyGoals:unstarFrom(source.monthlyGoals,habit,'2026-01')};
    const changes = changesBetween(source,archived);
    const saved = applyChanges(source,changes).data;
    assert.deepEqual(saved.monthlyGoals['2026-01'].entries,[]);
    const goals = goalsByMonth(saved.monthlyGoals,'2026-01',saved.habits);
    for(const period of ['2026-01','2026']){
        const recap = buildRecap({period,today:'2026-01-03',habits:saved.habits,goals,isActive:()=>false,isDone:()=>false});
        assert.equal(recap.goal.rows.length,0);
        assert.equal(recap.goal.pending,0);
    }
    const restored = applyChanges(saved,inverseChanges(changes)).data;
    assert.deepEqual(restored.monthlyGoals,source.monthlyGoals);
    assert.deepEqual(restored.habits,source.habits);
    const remote = {...source,monthlyGoals:{'2026-01':january}};
    assert.deepEqual(applyChanges(remote,changes).data,remote);
});

test('legacy empty goals are ignored, including reminders, without dropping historic activity',()=>{
    const old = {'2026-01':plan};
    const empty = {...habit,deletedAt:habit.startDate};
    assert.equal(hasHabitPeriod(empty,'2026-01'),false);
    assert.deepEqual(goalsByMonth(old,'2026-01',[empty]).periods.get('2026-01'),[]);
    assert.equal(nextGoalPrompt(old,'2026-02',new Set(['setup/2026-02']),{habits:[empty]}),null);
    const resumed = {...habit,startDate:'2026-03-01',periods:[{...habit,deletedAt:'2026-01-03'}]};
    assert.equal(hasHabitPeriod(resumed,'2026-01'),true);
    assert.equal(hasHabitPeriod(resumed,'2026-02'),false);
    assert.equal(goalsByMonth(old,'2026-01',[resumed]).periods.get('2026-01').length,1);
    assert.equal(old['2026-01'].entries.length,1);
});

test('archiving a carried habit keeps the review and unrelated stars, suppresses future carry',()=>{
    const other = {id:'goal-two',title:'Podcast',habitId:'podcast'};
    const plans = {'2026-01':january,'2026-02':{...plan,entries:[other]}};
    const next = unstarFrom(plans,habit,'2026-02');
    assert.deepEqual(next['2026-01'],january);
    assert.deepEqual(next['2026-02'].dismissed,[entry.id]);
    assert.deepEqual(goalsByMonth(next,'2026-02').periods.get('2026-02').map(row=>row.id),[other.id]);
});
test('usage hints are enabled by default and only an explicit false hides them',()=>{
    for(const value of [undefined,true,false,null,0,'false']){
        const prefs = readPreferences({getItem:()=>JSON.stringify({tutorial:value})});
        assert.equal(prefs.tutorial,value!==false);
    }
});

test('theme palettes stay separate and local appearance settings reject invalid values',()=>{
    const prefs = raw => readPreferences({getItem:()=>JSON.stringify(raw)});
    const saved = prefs({palette:'dracula',lightPalette:'mist',font:'cairo',compactDay:true,transparency:79.7});
    assert.equal(saved.palette,'dracula');
    assert.equal(saved.lightPalette,'mist');
    assert.equal(saved.transparency,80);
    assert.equal(saved.compactDay,true);
    assert.equal(saved.reverseScroll,false);
    assert.equal(saved.hideSalary,true);
    assert.equal(saved.scheduleExpanded,false);
    assert.equal(prefs({scheduleExpanded:true}).scheduleExpanded,true);
    assert.equal(prefs({scheduleExpanded:'true'}).scheduleExpanded,false);
    assert.equal(prefs({hideSalary:false}).hideSalary,false);
    assert.equal(prefs({hideSalary:'false'}).hideSalary,true);
    assert.equal(prefs({}).motion,'auto');
    assert.equal(prefs({motion:'invalid'}).motion,'auto');
    assert.equal(prefs({motion:'full'}).motion,'full');
    assert.equal(prefs({motion:'reduced'}).motion,'reduced');
    assert.equal(prefs({reverseScroll:true}).reverseScroll,true);
    assert.equal(prefs({reverseScroll:'false'}).reverseScroll,false);
    for(const font of ['cairo','atkinson','newsreader']) assert.equal(prefs({font}).font,font);
    // A font that left the list hands over to its neighbour.
    assert.equal(prefs({font:'playfair'}).font,'serif');
    // A free accent is a full code, anything else falls back.
    assert.equal(prefs({success:'#ff5fa2'}).success,'#ff5fa2');
    assert.equal(prefs({success:'#ff5f'}).success,'green');
    assert.equal(prefs({missed:'red;}'}).missed,'red');
    assert.equal(prefs({font:'toString'}).font,'system');
    assert.equal(prefs({transparency:120}).transparency,100);
    assert.equal(prefs({transparency:-1}).transparency,0);
    assert.deepEqual(prefs({palette:'mist',lightPalette:'black',font:'constructor',compactDay:'true',transparency:'80'}),prefs({}));
});
