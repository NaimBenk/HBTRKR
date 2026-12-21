import { holidayName } from './holidays.mjs';
// Wall-clock minutes, local ISO dates and integer euro cents. A shift belongs
// to the month it started in, even if it ends after midnight.
export const isWorkMode = mode => mode === 'schedule' || mode === 'badging';
export const weekday = date => (new Date(date+'T00:00:00Z').getUTCDay()+6)%7;
export const offsetDate = (date,days) => new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
export const timeText = minutes => String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
export const asMinutes = text => {
    const [hour,minute] = text.split(':').map(Number);
    return hour*60+minute;
};

export function payParts({start,end,pause,terms}){
    const finish = end>start ? end : end+1440;
    if(terms.hoursOnly) return {regular:finish-start-pause,night:0};
    const overlap = (a,b)=>Math.max(0,Math.min(finish,b)-Math.max(start,a));
    const nightMinutes = overlap(0,terms.until)+overlap(terms.from,1440+terms.until)+overlap(1440+terms.from,2880);
    // The reference sheet deducts the unpaid break from regular hours first.
    const total = finish-start-pause;
    const night = Math.min(total,nightMinutes);
    return {regular:total-night,night};
}

export function payFactor(shift){
    return !shift.terms.hoursOnly && shift.terms.doubleHoliday && holidayName(shift.date) ? 2 : 1;
}

export function paySummary(shifts){
    let regular = 0, night = 0, regularValue = 0, nightValue = 0;
    for(const shift of shifts){
        const part = payParts(shift);
        regular += part.regular;
        night += part.night;
        const factor = payFactor(shift);
        regularValue += part.regular*shift.terms.rate*factor;
        nightValue += part.night*shift.terms.premium*factor;
    }
    const basePay = Math.round(regularValue/60), nightPay = Math.round(nightValue/60);
    return {regular,night,total:regular+night,basePay,nightPay,pay:basePay+nightPay};
}

export function occurs(slot,date){
    if(slot.plan!==undefined) return slot.days.includes(weekday(date));
    if(!slot.days.length) return slot.date===date;
    return date>=slot.date && (!slot.until || date<=slot.until) && slot.days.includes(weekday(date));
}

export function overlaps(a,b){
    if((a.plan ?? 0)!==(b.plan ?? 0)) return false;
    if(a.start>=b.end || b.start>=a.end) return false;
    const first = a.plan!==undefined ? b.date : b.plan!==undefined ? a.date : a.date>b.date ? a.date : b.date;
    // Weekly patterns either meet in their first shared week, or never.
    for(let i=0;i<7;i++){
        const key = offsetDate(first,i);
        if(occurs(a,key) && occurs(b,key)) return true;
    }
    return false;
}

const number = (v,max) => Number.isInteger(v) && v>=0 && v<=max;
const time = v => number(v,1439);
const dateKey = v => typeof v==='string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) && offsetDate(v,0)===v;
const name = v => typeof v==='string' && v.trim().length>0 && v.length<=100;
const terms = v => v && name(v.name) && (v.hoursOnly===undefined || typeof v.hoursOnly==='boolean') &&
    (!v.hoursOnly || (v.rate===0 && v.premium===0)) && number(v.rate,9999999) && number(v.premium,9999999) &&
    (v.doubleHoliday===undefined || typeof v.doubleHoliday==='boolean') && time(v.from) && time(v.until) && v.from>v.until;
const recordId = id => typeof id==='string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) && !Object.hasOwn(Object.prototype,id) && !id.startsWith('__');

export function validEntry(id,item){
    if(!recordId(id) || !item || typeof item!=='object' || Array.isArray(item)) return false;
    if(item.type==='plan') return number(item.plan,2) && id==='plan-'+item.plan && name(item.name);
    if(item.type==='job') return id!=='running' && terms(item);
    if(!dateKey(item.date) || !time(item.start)) return false;
    if(item.type==='slot'){
        return id!=='running' && name(item.name) && number(item.color,5) && item.start%15===0 &&
            number(item.end,1440) && item.end%15===0 && item.start<item.end &&
            Array.isArray(item.days) && (item.plan===undefined || (number(item.plan,2) && item.days.length>0)) && item.days.length<=7 && item.days.every(d=>number(d,6)) &&
            (!item.until || (dateKey(item.until) && item.until>=item.date));
    }
    if(!recordId(item.job) || !terms(item.terms)) return false;
    if(id==='running') return item.type==='running' && recordId(item.entryId) && item.entryId!=='running';
    return item.type==='shift' && time(item.end) && item.start!==item.end &&
        number(item.pause,1439) && item.pause<(item.end-item.start+1440)%1440;
}

export function validWork(work){
    return !!work && typeof work==='object' && !Array.isArray(work) &&
        Object.entries(work).every(([id,item])=>validEntry(id,item));
}
