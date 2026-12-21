import test from 'node:test';
import assert from 'node:assert/strict';
import { paySummary, payParts, occurs, overlaps, validWork, offsetDate, timeText, asMinutes } from '../src/work.mjs';
import { changesBetween, applyChanges, inverseChanges } from '../src/sync-model.mjs';

const terms = {name:'A',rate:1800,premium:2400,from:1260,until:360};
const shift = {type:'shift',date:'2026-01-31',start:1080,end:1380,pause:30,terms,job:'job1'};
const slot = {type:'slot',name:'A',date:'2026-03-23',start:540,end:600,days:[0,2],until:'2026-04-06',color:1};

test('a break comes out of ordinary hours before premium hours',()=>{
    assert.deepEqual(paySummary([shift]),{regular:150,night:120,total:270,basePay:4500,nightPay:4800,pay:9300});
    assert.deepEqual(payParts({...shift,start:1250}),{regular:0,night:100});
    assert.deepEqual(payParts({...shift,end:1260}),{regular:150,night:0});
});

test('overnight shifts include the morning window exactly once',()=>{
    assert.deepEqual(payParts({...shift,end:420}),{regular:210,night:540});
    assert.deepEqual(payParts({...shift,start:1320,end:120}),{regular:0,night:210});
    assert.deepEqual(payParts({...shift,start:300,end:480}),{regular:90,night:60});
    assert.deepEqual(payParts({...shift,end:180,terms:{...terms,until:0}}),{regular:330,night:180});
    assert.equal(offsetDate(shift.date,1),'2026-02-01');
});

test('money is rounded per rate category after summing minutes, with historical rates',()=>{
    const minute = {...shift,end:1081,pause:0,terms:{...terms,rate:1000}};
    assert.equal(paySummary([minute,minute,minute]).pay,50);
    const other = {...shift,job:'job2',terms:{...terms,rate:1200,premium:1200}};
    assert.equal(paySummary([shift,other]).pay,14700);
    assert.equal(paySummary([]).total,0);
    assert.equal(asMinutes(timeText(1439)),1439);
});

test('invalid clock ranges, pauses, imports and broken slot times are rejected',()=>{
    assert.equal(validWork({shift,slot}),true);
    for(const override of [{date:'2026-02-30'},{start:-1},{start:1380},{pause:300},{pause:0.5},{end:1440},
        {terms:{...terms,rate:-1}},{terms:{...terms,until:1300}}]){
        assert.equal(validWork({shift:{...shift,...override}}),false);
    }
    for(const override of [{start:541},{end:540},{days:[7]},{until:'2025-01-01'}]){
        assert.equal(validWork({slot:{...slot,...override}}),false);
    }
    assert.equal(validWork({constructor:slot}),false);
});

test('weekly slots cross daylight saving time and respect inclusive date bounds',()=>{
    assert.equal(occurs(slot,'2026-03-16'),false);
    assert.equal(occurs(slot,'2026-03-25'),true);
    assert.equal(occurs(slot,'2026-03-29'),false);
    assert.equal(occurs(slot,'2026-03-30'),true);
    assert.equal(occurs(slot,'2026-04-06'),true);
    assert.equal(occurs(slot,'2026-04-08'),false);
});

test('collision detection distinguishes adjoining slots and one-off exceptions',()=>{
    const single = {...slot,date:'2026-03-30',days:[],until:''};
    assert.equal(overlaps(slot,single),true);
    assert.equal(overlaps(slot,{...single,start:600,end:615}),false);
    assert.equal(overlaps(slot,{...single,date:'2026-03-31'}),false);
    assert.equal(overlaps(slot,{...slot,days:[1,3]}),false);
    assert.equal(overlaps(slot,{...slot,date:'2026-04-01',days:[0]}),true);
});

test('a clock-out merges with an unrelated slot, undoes atomically and rejects a conflicting clock-out',()=>{
    const running = {type:'running',entryId:'one',date:shift.date,job:shift.job,terms,start:shift.start};
    const before = {habits:[],tasks:[],work:{running}};
    const changes = changesBetween(before,{...before,work:{one:shift}});
    const completed = applyChanges({...before,work:{running,slot}},changes);
    assert.deepEqual(completed.data.work,{one:shift,slot});
    assert.deepEqual(applyChanges(completed.data,inverseChanges(changes)).data.work,{running,slot});
    const remote = {...before,work:{one:{...shift,pause:0}}};
    const result = applyChanges(remote,changes);
    assert.equal(result.conflicts.length,1);
    assert.deepEqual(result.data.work,remote.work);
});

test('holiday option doubles pay, including night premiums, without changing hours',()=>{
    const holiday = {...shift,date:'2026-12-25'};
    const enabled = {...terms,doubleHoliday:true};
    const normal = paySummary([holiday]);
    const doubled = paySummary([{...holiday,terms:enabled}]);
    assert.equal(doubled.total,normal.total);
    assert.equal(doubled.basePay,2*normal.basePay);
    assert.equal(doubled.nightPay,2*normal.nightPay);
    assert.deepEqual(paySummary([{...shift,terms:enabled}]),normal);
});

test('permanent plans repeat before and after the edit date and stay independent',()=>{
    const template = {...slot,plan:0,until:''};
    assert.equal(occurs(template,'2026-03-16'),true);
    assert.equal(occurs(template,'2026-04-13'),true);
    assert.equal(occurs(template,'2026-04-14'),false);
    assert.equal(overlaps(template,slot),true);
    assert.equal(overlaps(template,{...template,plan:1}),false);
    assert.equal(validWork({template:{...template,plan:2}}),true);
    assert.equal(validWork({template:{...template,plan:3}}),false);
});

test('named weekly plans are limited to three distinct storage keys',()=>{
    const plan = {type:'plan',plan:1,name:'Cours'};
    assert.equal(validWork({'plan-1':plan}),true);
    assert.equal(validWork({'plan-2':plan}),false);
    assert.equal(validWork({'plan-3':{...plan,plan:3}}),false);
    assert.equal(validWork({'plan-1':{...plan,name:'  '}}),false);
});

test('hours-only jobs retain unpaid breaks and duration without generating holiday or premium pay',()=>{
    const hoursOnly = {...terms,hoursOnly:true,rate:0,premium:0,doubleHoliday:true};
    const record = {...shift,date:'2026-12-25',terms:hoursOnly};
    assert.equal(validWork({job:{type:'job',...hoursOnly},record}),true);
    assert.deepEqual(paySummary([record]),{regular:270,night:0,total:270,basePay:0,nightPay:0,pay:0});
    assert.equal(validWork({record:{...record,terms:{...terms,hoursOnly:true}}}),false);
});
