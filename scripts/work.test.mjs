import test from 'node:test';
import assert from 'node:assert/strict';
import { editOccurrences, paySummary, payParts, occurs, validWork, offsetDate, timeText, asMinutes, layoutSlots, moveSlot, slotRange, scheduleShifts, marks, followShifts, followShiftLine, markShifts, moveTask, scheduleTasks, writeFormerShifts } from '../src/work.mjs';
import { changesBetween, applyChanges, inverseChanges } from '../src/sync-model.mjs';

const terms = {name:'A',rate:1800,premium:2400,from:1260,until:360};
const shift = {type:'shift',date:'2026-01-31',start:1080,end:1380,pause:30,terms,job:'job1'};
const slot = {type:'slot',name:'A',date:'2026-03-23',start:540,end:600,days:[0,2],until:'2026-04-06',color:1};

test('a shift writes its task, which follows it until someone takes it over',()=>{
    const bakery={...shift,date:'2026-03-10',start:750,end:1200,terms:{...terms,name:'Boulangerie'}};
    const go=(tasks,before,after,separator)=>followShifts(tasks,before,after,{today:'2026-03-09',separator});
    const mine={id:'t',name:'Lait',date:'2026-03-10'};
    const added=go([mine],{job:{type:'job'}},{job:{type:'job'},a:bakery});
    assert.deepEqual(added.map(({id,name,date,status})=>[id,name,date,status]),[['t','Lait','2026-03-10',undefined],['shift-a','Boulangerie : 12h30 - 20h00','2026-03-10','pending']]);
    assert.equal(go([],{},{a:bakery},':')[0].name,'Boulangerie : 12:30 - 20:00');
    assert.equal(go([],{},{a:{...bakery,date:'2026-03-02'}})[0].status,'done');
    assert.equal(go([],{running:{type:'running',entryId:'a'}},{a:bakery})[0].status,'done');
    // Moved with what was put below it, then renamed by hand: only the day still follows.
    const later={...bakery,date:'2026-03-12',end:1140};
    const moved=go([...added,{id:'sub',name:'Tablier',date:'2026-03-10',parentId:'shift-a'}],{a:bakery},{a:later});
    assert.deepEqual(moved.map(({name,date})=>[name,date]),[['Lait','2026-03-10'],['Boulangerie : 12h30 - 19h00','2026-03-12'],['Tablier','2026-03-12']]);
    const renamed=moved.map(task=>task.id==='shift-a' ? {...task,name:'Fournil'} : task);
    assert.deepEqual(go(renamed,{a:later},{a:bakery})[1].name,'Fournil');
    // Deleted on one side only, or on both.
    assert.deepEqual(go(moved,{a:later},{}).map(({id,parentId})=>[id,parentId]),[['t',undefined],['sub',undefined]]);
    const without=[mine];
    assert.equal(go(without,{a:bakery},{a:later}),without);
    assert.equal(go(without,{a:bakery},{a:bakery,slot}),without);
});

test('the shifts saved before get their task once, not over a line already written by hand',()=>{
    const bakery={...shift,start:750,end:1200,terms:{...terms,name:'Boulangerie'}}, job={type:'job',...terms};
    const work={job,b:{...bakery,date:'2026-03-10'},a:{...bakery,date:'2026-03-02'},c:{...bakery,date:'2026-03-03'},d:{...bakery,date:'2026-03-04'}};
    const mine={id:'t',name:'boulangerie: 12:30 - 20:00',date:'2026-03-03'}, known={id:'shift-d',name:'Fournil',date:'2026-03-04'};
    const options={today:'2026-03-09'}, tasks=writeFormerShifts([mine,known],work,options);
    assert.deepEqual(tasks.slice(2).map(({id,name,date,status})=>[id,name,date,status]),
        [['shift-a','Boulangerie : 12h30 - 20h00','2026-03-02','done'],['shift-b','Boulangerie : 12h30 - 20h00','2026-03-10','pending']]);
    // Marked with it, a shift never brings back a line that was deleted.
    const marked=markShifts(work);
    assert.ok(validWork(marked));
    assert.equal(marked.job,job);
    assert.equal(markShifts(marked),marked);
    const none=[];
    assert.equal(writeFormerShifts(none,marked,options),none);
});

test('shifts appear only on worked dates, share lanes and cross midnight without duplicate records',()=>{
    const next='2026-02-01',night={...shift,end:120};
    const entries=[['night',night],['part',{...shift,end:0}],['day',shift]];
    const days=scheduleShifts(entries,[shift.date,next]);
    assert.deepEqual(days.get(shift.date).map(([,s])=>s.end),[1440,1440,1380]);
    assert.ok(layoutSlots(days.get(shift.date)).every(item=>item.lanes===3));
    const following=[['night',{type:'shift',name:'A',date:shift.date,start:0,end:120}]];
    assert.deepEqual(days.get(next),following);
    assert.deepEqual(scheduleShifts(entries,[next]).get(next),following);
    assert.deepEqual(scheduleShifts(entries,['2026-02-07']).get('2026-02-07'),[]);
    assert.equal(night.end,120);
});

test('planning lanes handle chains, simultaneous starts and adjacent events independently',()=>{
    const entries = [[120,180],[0,60],[15,45],[45,90],[0,30],[60,120]].map(([start,end],i)=>[i,{start,end}]);
    const layout = layoutSlots(entries);
    assert.deepEqual(layout.map(({key,lane,lanes})=>[key,lane,lanes]),[
        [1,0,3],[4,1,3],[2,2,3],[3,1,3],[5,0,3],[0,0,1]
    ]);
    assert.deepEqual(layoutSlots([]),[]);
});

test('moving an activity splits only the grabbed weekday and keeps duration and newlines',()=>{
    const weekly={...slot,plan:1,name:'Cours\nB12',until:''};
    const [rest,moved]=moveSlot(weekly,slot.date,'2026-03-24',1380);
    assert.deepEqual(rest,{...weekly,days:[2]});
    assert.deepEqual(moved,{...weekly,start:1380,end:1440,days:[1]});
    assert.ok(validWork({rest,moved}));
    assert.deepEqual(moveSlot(weekly,slot.date,slot.date,540),[weekly]);
    assert.deepEqual(moveSlot(rest,'2026-03-25',slot.date,0),[{...rest,start:0,end:60,days:[0]}]);
    const once={...slot,days:[],until:''};
    assert.equal(moveSlot(once,slot.date,'2026-03-24',600)[0].date,'2026-03-24');
    assert.equal(moveSlot(slot,slot.date,'2026-03-24',600)[1].until,'2026-04-07');
});

test('dragging one edge snaps to quarters, keeps the other fixed and stays inside the day',()=>{
    assert.deepEqual(slotRange(slot,'start',517),[510,600]);
    assert.deepEqual(slotRange(slot,'end',623),[540,630]);
    assert.deepEqual(slotRange(slot,'start',750),[585,600]);
    assert.deepEqual(slotRange(slot,'end',430),[540,555]);
    assert.deepEqual(slotRange(slot,'start',-180),[0,600]);
    assert.deepEqual(slotRange(slot,'end',1550),[540,1440]);
    assert.deepEqual(slotRange(slot,null,1430),[1380,1440]);
    assert.deepEqual(slotRange(slot,null,-1),[0,60]);
});

test('changing only the finish time splits one weekday and is undone in a single action',()=>{
    const weekly={...slot,plan:0,until:''};
    const resize=minute=>moveSlot(weekly,slot.date,slot.date,...slotRange(weekly,'end',minute));
    const [unchanged]=resize(601);
    assert.equal(unchanged,weekly);
    const [rest,monday]=resize(660);
    assert.deepEqual(rest,{...weekly,days:[2]});
    assert.deepEqual(monday,{...weekly,days:[0],end:660});
    const before={work:{weekly}}, after={work:{weekly:rest,monday}};
    assert.ok(validWork(after.work));
    const changes=changesBetween(before,after);
    assert.deepEqual(applyChanges(after,inverseChanges(changes)).data.work,before.work);
});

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

test('the holiday multiplier is editable, defaults to double and can be waived for one shift',()=>{
    const holiday = {...shift,date:'2026-12-25'};
    const normal = paySummary([holiday]);
    const paid = (terms,more={})=>paySummary([{...holiday,...more,terms}]);
    const half = {...terms,doubleHoliday:true,holidayPercent:150};
    assert.equal(paid(half).basePay,Math.round(normal.basePay*1.5));
    assert.equal(paid({...terms,doubleHoliday:true}).pay,2*normal.pay);
    assert.deepEqual(paid(half,{holiday:false}),normal);
    assert.deepEqual(paid({...half,doubleHoliday:false}),normal);
    assert.equal(validWork({record:{...holiday,terms:half,holiday:false}}),true);
    assert.equal(validWork({record:{...holiday,terms:{...half,holidayPercent:50}}}),false);
    assert.equal(validWork({record:{...holiday,holiday:'no'}}),false);
});

test('permanent plans repeat before and after the edit date and stay independent',()=>{
    const template = {...slot,plan:0,until:''};
    assert.equal(occurs(template,'2026-03-16'),true);
    assert.equal(occurs(template,'2026-04-13'),true);
    assert.equal(occurs(template,'2026-04-14'),false);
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

test('overnight pay and calendar projection across weekends, leap days and year boundary',()=>{
    for(const [date,next] of [['2026-12-31','2027-01-01'],['2028-02-29','2028-03-01'],['2026-05-31','2026-06-01']]){
        for(const end of [0,120,165,180]){
            const record={...shift,date,start:1200,end,pause:30};
            const parts=paySummary([record]);
            assert.equal(parts.total,210+end);
            assert.equal(parts.regular,30);
            assert.equal(parts.night,180+end);
            const grid=scheduleShifts([['key',record]],[date,next]);
            assert.equal(grid.get(date)[0][1].end,1440);
            assert.equal(grid.get(next).length,end?1:0);
            if(end) assert.equal(grid.get(next)[0][1].end,end);
            assert.equal(grid.get(next)[0]?.[1].date,end?date:undefined);
        }
    }
});

test('bulk moves and copies preserve other repetitions, reject clipped times and protect salary',()=>{
    const work={s:{...slot,plan:0},job:shift,b:{...slot,plan:0,days:[2]}};
    const picks=[{key:'s',date:'2026-03-23'},{key:'b',date:'2026-03-25'}];
    const moved=editOccurrences(work,picks,{plan:1,days:-1,minutes:15},()=>'extra');
    assert.deepEqual(moved.s.days,[2]);
    assert.deepEqual(moved.extra.days,[6]);
    assert.equal(moved.b.start,555);
    assert.equal(moved.b.plan,1);
    let id=0;
    const copy=editOccurrences(work,picks,{plan:2,copy:true},()=>String(++id));
    assert.deepEqual(copy.s,work.s);
    assert.deepEqual(copy[1].days,[0]);
    assert.equal(copy[2].plan,2);
    assert.equal(editOccurrences(work,picks,{plan:0,minutes:900},()=>'extra'),null);
    assert.equal(editOccurrences(work,[{key:'job',date:shift.date}],{remove:true}),null);
    assert.deepEqual(Object.keys(editOccurrences(work,picks,{remove:true})),['s','job']);
});

test('holiday multiplier follows the start date of a night shift even across New Year',()=>{
    const night={...shift,start:1320,end:180,pause:15,terms:{...terms,doubleHoliday:true}};
    const eve=paySummary([{...night,date:'2026-12-31'}]);
    const holiday=paySummary([{...night,date:'2027-01-01'}]);
    assert.equal(eve.total,285);
    assert.equal(holiday.total,eve.total);
    assert.equal(holiday.pay,eve.pay*2);
});

test('a job or a plan shows its emoji, its initials, or itself when it is two characters long',()=>{
    const shown = (...names)=>marks(names).map(({mark,rest})=>[mark,rest]);
    assert.deepEqual(shown('Café du Port','Cours particuliers'),[['CA','Café du Port'],['CO','Cours particuliers']]);
    // Already whole: nothing is repeated beside the column.
    assert.deepEqual(shown('AB','☕','🍕🏠','A☕'),[['AB',''],['☕',''],['🍕🏠',''],['A☕','']]);
    // The emoji in the column, the words beside it, wherever the emoji stands.
    assert.deepEqual(shown('☕ Café du Port','Livraison 🛵','👨🏽‍🍳 Chef','🇫🇷 Paris'),[['☕','Café du Port'],['🛵','Livraison'],['👨🏽‍🍳','Chef'],['🇫🇷','Paris']]);
    // The same emoji twice would say nothing.
    assert.deepEqual(shown('☕ Port','☕ Gare'),[['PO','Port'],['GA','Gare']]);
    assert.deepEqual(shown('Planning 1','Vacances'),[['P1','Planning 1'],['VA','Vacances']]);
});

test('a break is taken from the normal hours, the majored ones stay whole',()=>{
    const day = {...shift,start:660,end:1410,pause:45};
    // 11:00 to 23:30 with 45 minutes at noon: 2 h 30 majored, whatever the break.
    assert.deepEqual(payParts(day),{regular:555,night:150});
    assert.equal(paySummary([day]).pay,Math.round(555*1800/60)+Math.round(150*2400/60));
    assert.equal(payParts({...day,pause:0}).night,payParts(day).night);
    // Only a shift without enough normal hours gives up majored ones.
    assert.deepEqual(payParts({...day,start:1230,pause:45}),{regular:0,night:135});
});

test('a task that says its hours is in the planning, a block moved gives the task its new hours',()=>{
    const terms={name:'Boulangerie',rate:1000,premium:1000,from:1260,until:360,doubleHoliday:false,hoursOnly:false};
    const work={s1:{type:'shift',job:'j',terms,date:'2026-12-29',start:750,end:1200,pause:0}};
    const task=(id,name,date='2026-12-29',more={})=>({id,name,date,kind:'task',status:'pending',...more});
    const tasks=[task('a','travail 14h00 - 21h20'),task('b','Nuit 22h - 6h'),task('c','Courir 2h'),task('d','Matin 9h - 12h','2026-12-29',{kind:'separator'}),
        task('shift-s1','Boulangerie : 12h30 - 20h00'),task('e','boulangerie 12h30 - 20h'),task('f','Dentiste 9h','2027-01-05')];
    const days=scheduleTasks(tasks,work,['2026-12-29','2026-12-30']);
    const seen=day=>days.get(day).map(([id,{name,start,end}])=>[id,name,start,end]);
    assert.deepEqual(seen('2026-12-29'),[['a','travail',840,1280],['b','Nuit',1320,1440]]);
    assert.deepEqual(seen('2026-12-30'),[['b','Nuit',0,360]]);
    // The line of a deleted shift speaks for itself again.
    assert.equal(scheduleTasks([tasks[4]],{},['2026-12-29']).get('2026-12-29').length,1);

    const [[,whole],[,night]]=days.get('2026-12-29'), [[,morning]]=days.get('2026-12-30');
    assert.deepEqual(moveTask(whole,'2026-12-29','2026-12-30',780,1220),{date:'2026-12-30',start:780,end:1220});
    assert.deepEqual(moveTask(whole,'2026-12-29','2026-12-29',840,1440),{date:'2026-12-29',start:840,end:0});
    assert.equal(moveTask(whole,'2026-12-29','2026-12-29',840,1280),null);
    assert.deepEqual(moveTask(night,'2026-12-29','2026-12-29',1200,1320),{date:'2026-12-29',start:1200,end:240});
    assert.deepEqual(moveTask(morning,'2026-12-30','2026-12-30',0,420),{date:'2026-12-29',start:1320,end:420});
    assert.deepEqual(moveTask(morning,'2026-12-30','2026-12-30',180,540),{date:'2026-12-30',start:60,end:540});
});

test('new hours typed in the line of a shift are the hours of the shift',()=>{
    const terms={name:'Boulangerie',rate:1000,premium:1000,from:1260,until:360,doubleHoliday:false,hoursOnly:false};
    const work={s1:{type:'shift',job:'j',terms,date:'2026-12-29',start:750,end:1200,pause:30}}, former='Boulangerie : 12h30 - 20h00';
    const line=name=>followShiftLine(work,{id:'shift-s1',name},former);
    assert.deepEqual(line('Boulangerie : 12h30 - 21h15').s1,{...work.s1,end:1275});
    for(const name of ['Boulot : 12h30 - 20h00','Boulangerie','Boulangerie 12h30','Boulangerie : 12h30 - 12h45']) assert.equal(line(name),work,name);
    assert.equal(followShiftLine(work,{id:'other',name:'Travail 9h - 12h'},'Travail'),work);
});
