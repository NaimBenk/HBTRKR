import test from 'node:test';
import assert from 'node:assert/strict';
import { insights } from '../src/insights.mjs';
import { translate } from '../src/preferences.mjs';

const base = {
    done:8, planned:13, previous:{planned:11}, delta:8,
    workweek:{planned:9,percent:84},weekend:{planned:4,percent:25},longest:3,
    goal:{planned:2,done:1,pending:1},recovery:{planned:4,percent:50},
    rise:{habit:{name:'Lecture <3'},delta:12},fall:{habit:{name:'Sport'},delta:-17}
};
test('recap prompts use observed counts, actual names and comparable periods',()=>{
    const {overview,rhythm}=insights(base,s=>s);
    assert.match(overview[0],/8 points/);
    assert.match(overview[1],/Lecture <3.*12 points/);
    assert.match(overview[2],/Sport.*17 points/);
    assert.match(rhythm[1],/59 points/);
    const few=insights({...base,done:1,planned:2,rise:null,fall:null},s=>s);
    assert.doesNotMatch(few.overview.join(' '),/points/);
    const days = [90,88,40,85,92,80,70].map(percent=>({planned:4,percent}));
    const more = insights({...base,weekdays:days,rows:[{habit:{name:'Lecture'},planned:30,done:29}]},s=>s,index=>'j'+index);
    assert.match(more.rhythm.join(' '),/j2, 40 %.*j4, 92 %/);
    assert.match(more.overview.join(' '),/Lecture.*29 sur 30/);
    assert.deepEqual(insights({future:true},s=>s).rhythm,[]);
});
const row = (name,done,planned,more={})=>({habit:{name},done,planned,percent:Math.round(100*done/planned),best:0,...more});
test('prompts notice trends, sleeping habits, a fading month and the goal that was missed',()=>{
    const rise = row('Lecture',20,25,{delta:20,previous:{planned:20,percent:60},earlier:{planned:20,percent:40}});
    const points = Array.from({length:30},(_,i)=>({planned:2,done:i<15 ? 2 : 1,percent:i<15 ? 100 : 50}));
    const stats = {...base,period:'2026-11',rise,fall:null,points,plannedDays:30,active:24,
        rows:[rise,row('Piano',0,8),row('Eau',29,30,{best:21})],goal:{planned:1,done:0,pending:0,rows:[{title:'Courir 40 km',success:false}]}};
    const {overview,rhythm} = insights(stats,s=>s);
    const all = overview.join(' ')+rhythm.join(' ');
    for(const seen of [/Lecture.*40 %, 60 %, 80 %/,/Piano.*pas été cochée/,/Courir 40 km/,/50 points sous le début/,/6 jours prévus/,/Eau.*21 fois de suite/]) assert.match(all,seen);
    const year = insights({...stats,annual:true,period:'2026',points:[60,82,41].map((percent,i)=>({key:'2026-0'+(i+1),planned:20,done:1,percent}))},s=>s,String,key=>'m'+key);
    assert.match(year.rhythm.join(' '),/m2026-02, 82 %.*m2026-03, 41 %/);
    assert.match(year.overview.join(' '),/dans cinq ans/);
});
test('the open questions differ from one month to the next, and every prompt asks something',()=>{
    let before = [];
    for(let i=0;i<36;i++){
        const period = 2025+Math.floor(i/12)+'-'+String(i%12+1).padStart(2,'0');
        const {overview,rhythm} = insights({...base,period},s=>s), now = overview.slice(-2);
        assert.equal(new Set(now).size,2,period);
        assert.ok(now.every(question=>!before.includes(question)),period);
        for(const question of [...overview,...rhythm]) assert.match(question,/\?$/);
        before = now;
    }
});
test('localized prompts cover no history, missing data, high and low recovery and goals',()=>{
    const months = Array.from({length:12},(_,i)=>({future:false,period:'2026-'+String(i+1).padStart(2,'0')}));
    const scenarios = [...months.map((extra,i)=>({...base,...extra,plannedDays:9,active:2,rise:{...base.rise,percent:9,previous:{planned:9,percent:5},earlier:{planned:9,percent:3}},fall:{...base.fall,percent:1,previous:{planned:9,percent:5},earlier:{planned:9,percent:8}},
        goal:{planned:1,done:0,pending:0,rows:[{title:'x',success:false}]},points:Array.from({length:30},(_,d)=>({planned:2,done:(d<15)===(i%2>0) ? 2 : 1})),
        rows:Array.from({length:8},(_,r)=>row('h'+r,r ? 8 : 0,30,{best:9}))})),
        {...base,annual:true,period:'2026',points:[60,82,41].map((percent,i)=>({key:'2026-0'+(i+1),planned:20,done:1,percent}))},{future:true},...Array.from({length:10},(_,i)=>({...base,planned:i,done:i<5?Math.min(i,1):i===5?5:i===6?0:4,
        delta:i===4?null:i===7?-14:i===8?3:12,goal:{planned:i,done:i%2?i:0,pending:i%3===0?1:0},
        recovery:{planned:i,percent:i*10},weekend:{planned:i,percent:i*11},weekdays:[90,88,40,85,92,80,70].map(percent=>({planned:4,percent})),rows:[{habit:{name:'x'},planned:30,done:29}]}))];
    for(const stats of scenarios){
        for(const language of ['en','es','ar']){
            const out=insights(stats,key=>{
                const localized=translate(key,language);
                assert.notEqual(localized,key,key);
                return localized;
            });
            assert.doesNotMatch(Object.values(out).flat().join(' '),/undefined|NaN|\{\w+\}/);
        }
    }
})
