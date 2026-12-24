import test from 'node:test';
import assert from 'node:assert/strict';
import { prayerTimes, readPrayer } from '../src/prayer.mjs';

const clock = text => { const [h,m] = text.split(':').map(Number); return h*60+m; };
const paris = {name:'Paris',lat:48.8534,lon:2.3488,zone:'Europe/Paris'};
const angouleme = {name:'Angoulême',lat:45.65,lon:.16,zone:'Europe/Paris'};
// Published by bladi.net with the 12° method, read on 24 December 2026.
const published = [
    [paris,'2026-12-24','07:25 08:43 12:50 14:41 16:58 18:16'],
    [paris,'2026-12-30','07:27 08:44 12:53 14:45 17:02 18:20'],
    [angouleme,'2026-11-23','07:00 null 12:46 15:02 17:22 18:31']
];
test('times match a published timetable to the minute or so, winter time included',()=>{
    for(const [place,date,row] of published){
        const times = prayerTimes(date,{place,angle:12});
        row.split(' ').forEach((value,index)=>{
            if(value === 'null') return;
            const name = ['fajr','sunrise','dhuhr','asr','maghrib','isha'][index];
            assert.ok(Math.abs(times[name]-clock(value)) <= 1,date+' '+name+' '+times[name]+' / '+clock(value));
        });
    }
});
test('every day of the year has five ordered prayers, at every angle, overseas too',()=>{
    const places = [paris,{name:'Lille',lat:50.63,lon:3.06,zone:'Europe/Paris'},{name:'Saint-Denis',lat:-20.94,lon:55.44,zone:'Indian/Reunion'}];
    for(const place of places) for(const angle of [12,15,18]) for(let day = 0;day < 366;day += 5){
        const date = new Date(Date.UTC(2028,0,1+day)).toISOString().slice(0,10);
        const {fajr,sunrise,dhuhr,asr,maghrib,isha} = prayerTimes(date,{place,angle});
        assert.ok([fajr,sunrise,dhuhr,asr,maghrib,isha].every(Number.isInteger),date);
        assert.ok(fajr < sunrise && sunrise < dhuhr && dhuhr < asr && asr < maghrib,place.name+date);
        assert.ok(isha > maghrib || isha < 120,place.name+date+angle);
    }
});
test('adjustments, the Hanafi shadow and saved settings are checked',()=>{
    const base = prayerTimes('2026-06-01',{place:paris});
    const tuned = prayerTimes('2026-06-01',{place:paris,offsets:{fajr:-3,isha:5}});
    assert.deepEqual([tuned.fajr-base.fajr,tuned.isha-base.isha,tuned.asr-base.asr],[-3,5,0]);
    assert.ok(prayerTimes('2026-06-01',{place:paris,asr:2}).asr > base.asr+30);
    assert.deepEqual(readPrayer(undefined),{on:false,place:null,angle:12,asr:1,offsets:{}});
    assert.equal(readPrayer({on:true,place:{...paris,zone:'Nowhere'}}).on,false);
    assert.deepEqual(readPrayer({on:true,place:paris,offsets:{fajr:2,asr:900,x:1}}).offsets,{fajr:2});
});
