import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRecap } from '../src/recap.mjs';
import { colorPalettes, statusColors } from '../src/preferences.mjs';
import { fromHsv, toHsv } from '../src/color-picker.mjs';

const recap = options => buildRecap({
    period:'2026-03',today:'2026-03-16',habits:[{name:'Lecture'}],
    goals:{periods:new Map(),achievements:[]},isActive:() => true,isDone:() => true,...options
});

test('live months use matching cutoffs and distinguish future days from zero completions',()=>{
    const result = recap({isDone:key => key !== '2026-03-03'});
    assert.equal(result.previous.end,'2026-02-16');
    assert.equal(result.earlier.end,'2026-01-16');
    assert.equal(result.planned,16);
    assert.equal(result.points.length,31);
    assert.equal(result.points[2].percent,0);
    assert.equal(result.points[16].percent,null);
    assert.equal(result.delta,-6);
    assert.equal(result.perfect,15);
    assert.equal(result.longest,13);
    assert.equal(recap({today:'2026-03-31'}).previous.end,'2026-02-28');
});

test('comparisons cross New Year and respect leap days without inventing February 29',()=>{
    const january = recap({period:'2026-01',today:'2026-01-11'});
    assert.equal(january.previous.end,'2025-12-11');
    const leap = recap({period:'2024',today:'2024-02-29'});
    assert.equal(leap.previous.end,'2023-02-28');
    assert.equal(leap.planned,60);
    assert.equal(leap.previous.planned,59);
    assert.equal(leap.points[1].planned,29);
    assert.equal(leap.points[2].percent,null);
    assert.equal(recap({period:'2024'}).planned,366);
    assert.equal(recap({period:'2025'}).planned,365);
    assert.equal(recap({period:'2025-02'}).previous.planned,31);
});

test('recap schedules receive the same local calendar date across all habits',()=>{
    const result = recap({
        today:'2026-03-31',habits:[{name:'A'},{name:'B'}],
        isActive(habit,key,date){
            assert.deepEqual([date.getFullYear(),date.getMonth()+1,date.getDate()],key.split('-').map(Number));
            return habit.name === 'A' ? date.getDay() === 0 : date.getDate() === 29;
        }
    });
    assert.equal(result.planned,6);
    assert.equal(result.points[28].planned,2);
    assert.equal(result.previous.planned,4);
});

test('weekday, weekend and overall rates weight scheduled occurrences, not daily percentages',()=>{
    const result = recap({today:'2026-03-02',habits:[{name:'A'},{name:'B'}],
        isActive:(habit,key) => habit.name === 'A' || key.endsWith('-01'),
        isDone:key => key.endsWith('-02')});
    assert.equal(result.weekdays[6].planned,2);
    assert.equal(result.weekdays[0].done,1);
    assert.equal(result.weekend.percent,0);
    assert.equal(result.workweek.percent,100);
    assert.equal(result.percent,33);
    assert.equal(result.perfect,1);
    assert.equal(result.recovery.planned,1);
    assert.equal(result.recovery.percent,100);
});

test('a rest day does not break a streak and a trailing miss has no next opportunity yet',()=>{
    const result = recap({isActive:(_,key) => /-(01|03|05|07|09)$/.test(key),isDone:key=>/-(05|07)$/.test(key)});
    assert.equal(result.plannedDays,5);
    assert.equal(result.longest,2);
    assert.equal(result.rows[0].best,2);
    assert.equal(result.recovery.planned,2);
    assert.equal(result.recovery.done,1);
    assert.equal(recap({}).recovery.percent,null);
});

test('a new or rarely scheduled habit is never presented as a big gain or loss',()=>{
    const result = recap({habits:['new','rare','rise','fall'].map(name=>({name})),
        isActive:({name},key) => name==='new' ? key.startsWith('2026-03') : name!=='rare' || key.endsWith('01'),
        isDone:(key,name) => name==='fall' ? !key.startsWith('2026-03') : key.startsWith('2026-03')});
    assert.equal(result.rise.habit.name,'rise');
    assert.equal(result.fall.habit.name,'fall');
    assert.equal(result.rows[0].delta,null);
    assert.equal(result.rise.delta,100);
    assert.equal(result.fall.delta,-100);
});

test('a goal of the month keeps its verdict for the show',()=>{
    const goals = {periods:new Map([['2026-03',[{id:'a',title:'Lire',success:true},{id:'b',title:'Courir',success:false},{id:'c',title:'Dormir',success:null}]]]),achievements:[]};
    assert.deepEqual(recap({habits:[],goals}).goal.rows.map(row=>[row.title,row.success]),[['Lire',true],['Courir',false],['Dormir',null]]);
});

test('a goal is missed after three unticked months in a row, unless it was held in the year',()=>{
    const months=(title,results)=>results.map((success,index)=>[String(index+1).padStart(2,'0'),{id:title+index,title,success}]);
    const periods=new Map();
    for(const [month,entry] of [...months('Marche',[false,false,false]),...months('Lire',[false,false,null,false]),...months('Sport',[false,false,false])])
        periods.set('2026-'+month,[...(periods.get('2026-'+month) || []),entry]);
    const goals={periods,achievements:[{month:'2026-03',title:'Sport'}]};
    const missed=options=>recap({habits:[],goals,today:'2026-12-31',...options}).goal.missed;
    assert.deepEqual(missed({period:'2026'}),['Marche']);
    assert.deepEqual(missed({period:'2026',today:'2026-02-10'}),[]);
    assert.deepEqual(missed({period:'2027',today:'2027-01-10'}),[]);
});

test('unreviewed and future goals are excluded from assessed counts',()=>{
    const goals = {periods:new Map([['2026-03',[{success:true},{success:false},{success:null}]],['2026-04',[{success:true}]]]),
        achievements:[{month:'2026-03'},{month:'2026-04'}]};
    const result=recap({habits:[],goals});
    assert.equal(result.percent,null);
    assert.equal(result.task,undefined);
    assert.equal(result.goal.planned,2);
    assert.equal(result.goal.percent,50);
    assert.equal(result.goal.pending,1);
    assert.equal(result.goal.achievements.length,1);
    const future=recap({period:'2026-04',goals});
    assert.ok(future.future);
    assert.equal(future.percent,null);
    assert.equal(future.delta,null);
    assert.equal(future.goal.planned,0);
});

function luminance(hex){
    const channels=hex.slice(1).match(/../g).map(value=>parseInt(value,16)/255)
        .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
    return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
}
function contrast(a,b){
    const [low,high] = [luminance(a),luminance(b)].sort((x,y)=>x-y);
    return (high+.05)/(low+.05);
}
test('all accent palettes have legible text on filled controls in both themes',()=>{
    for(const [name,variants] of Object.entries(colorPalettes)){
        for(const [theme,[bg,ink,edge]] of Object.entries(variants)){
            assert.ok(contrast(bg,ink)>=4.5,name+' '+theme);
            assert.ok((theme==='dark'?contrast(edge,'#101113'):contrast(ink,'#ffffff'))>=4.5,name+' '+theme);
            assert.ok(contrast(edge,theme==='dark'?'#222225':'#ffffff')>=3,name+' '+theme);
        }
    }
});

test('any free accent stays legible, and the picker gives back the colour it was given',()=>{
    for(let hue=0;hue<360;hue+=15) for(const [s,v] of [[1,1],[.6,.8],[1,.2],[.1,1],[0,0],[0,1],[.4,.5]]){
        const hex = fromHsv(hue,s,v), {dark,light} = statusColors(hex);
        assert.match(hex,/^#[0-9a-f]{6}$/);
        assert.equal(fromHsv(...toHsv(hex)),hex);
        for(const color of [...dark,...light]) assert.match(color,/^#[0-9a-f]{6}$/,hex);
        assert.ok(contrast(dark[0],dark[1])>=4.5 && contrast(light[0],light[1])>=4.5,hex);
        assert.ok(contrast(dark[2],'#101113')>=4.5 && contrast(light[1],'#ffffff')>=4.5,hex);
        assert.ok(contrast(dark[2],'#222225')>=3 && contrast(light[2],'#ffffff')>=3,hex);
    }
    assert.equal(statusColors('green'),colorPalettes.green);
});

test('legacy green is not tied to weekly selection or used outside the independent day palette',()=>{
    const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
    const source = read('../app.js') + read('../src/habit-form.mjs') + read('../index.html').split('\n').filter(line=>!line.includes('data-day-color')&&!line.includes('data-color=')).join('\n');
    assert.doesNotMatch(source,/#31d874|#68ef9c|49,216,116|--green\b/i);
    assert.ok(source.includes("weekdays.querySelectorAll('[aria-pressed=true]')"));
});

test('December and annual reports share a chronologically ordered checklist, even when empty',()=>{
    const yearGoals={
        '2027-next':{created:3,text:'Next year',done:false},
        '2026-later':{created:2,text:'Second',done:false},
        '2026-first':{created:1,text:'First',done:true}
    };
    const december=recap({period:'2026-12',yearGoals});
    assert.deepEqual(december.yearGoals.map(({key})=>key),['2026-first','2026-later']);
    assert.deepEqual(december.yearGoals,recap({period:'2026',yearGoals}).yearGoals);
    assert.deepEqual(recap({period:'2025-12',yearGoals}).yearGoals,[]);
    assert.equal(recap({period:'2026-11',yearGoals}).yearGoals,undefined);
    assert.equal(recap({period:'2027-01',yearGoals}).yearGoals,undefined);
});
