import { holidayName } from './holidays.mjs';
import { readTime, writeTime } from './task-time.mjs';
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

// Every shift added puts its line in the tasks of its day: « Boulangerie : 12h30 - 20h00 ».
export const shiftTaskId = key => 'shift-'+key;
export function shiftTaskName({terms,start,end},separator = 'h'){
    const clock = minutes=>timeText(minutes).replace(':',separator);
    return terms.name.trim().replace(/\s+/g,' ')+' : '+clock(start)+' - '+clock(end);
}
// The tasks once the shifts went from one state to the next. The line follows its shift, but a
// name rewritten by hand, a day chosen by hand or a line already deleted is left as it is.
export function followShifts(tasks,before,after,{today,separator = 'h'}){
    const shifts = work=>Object.entries(work).filter(([,item])=>item.type==='shift');
    let next = tasks;
    for(const [key,old] of shifts(before)){
        const id = shiftTaskId(key), task = next.find(item=>item.id===id), shift = after[key];
        if(!task || shift===old) continue;
        if(shift?.type!=='shift'){
            next = next.filter(item=>item!==task).map(item=>{
                if(item.parentId!==id) return item;
                const {parentId,...child} = item;
                return task.parentId ? {...child,parentId:task.parentId} : child;
            });
            continue;
        }
        const changed = {...task};
        if([':','h'].some(mark=>shiftTaskName(old,mark)===task.name)) changed.name = shiftTaskName(shift,separator);
        const moves = shift.date!==old.date && task.date===old.date;
        const group = new Set([id]);
        if(moves){
            changed.date = shift.date;
            delete changed.parentId;
            for(let level=0;level<2;level++) for(const item of next) if(group.has(item.parentId)) group.add(item.id);
        }
        next = next.map(item=>item===task ? changed : moves && group.has(item.id) ? {...item,date:shift.date} : item);
    }
    for(const [key,shift] of shifts(after)){
        const id = shiftTaskId(key);
        if(before[key]?.type==='shift' || next.some(item=>item.id===id)) continue;
        // Written down afterwards or just clocked out of, a shift has been worked already.
        next = [...next,shiftTask(key,shift,separator,shift.date<today || before.running?.entryId===key)];
    }
    return next;
}
const shiftTask = (key,shift,separator,worked) => ({id:shiftTaskId(key),name:shiftTaskName(shift,separator),date:shift.date,kind:'task',
    status:worked ? 'done' : 'pending',important:false,groupBreakBefore:false,rolloverFromId:null,rolloverRootId:null});

// A shift remembers that its line was written, on every device: deleting the line is final.
const unwritten = item=>item.type==='shift' && !item.task;
export function markShifts(work){
    if(!Object.values(work).some(unwritten)) return work;
    return Object.fromEntries(Object.entries(work).map(([key,item])=>[key,unwritten(item) ? {...item,task:true} : item]));
}
// The shifts saved before they had a line get theirs, once, unless the day already says it.
export function writeFormerShifts(tasks,work,{today,separator = 'h'}){
    const line = (date,name)=>date+' '+name.toLowerCase().replace(/\s+/g,'').replace(/(\d)h(?=\d\d)/g,'$1:');
    const known = new Set(tasks.map(task=>task.id)), written = new Set(tasks.map(task=>line(task.date,task.name)));
    const added = Object.entries(work).filter(([key,item])=>unwritten(item) && !known.has(shiftTaskId(key)) && !written.has(line(item.date,shiftTaskName(item,separator))))
        .sort(([,a],[,b])=>a.date.localeCompare(b.date) || a.start-b.start)
        .map(([key,shift])=>shiftTask(key,shift,separator,shift.date<today));
    return added.length ? [...tasks,...added] : tasks;
}

// Hours changed by hand in the line of a shift are the hours of the shift.
export function followShiftLine(work,task,former){
    const key = Object.keys(work).find(key=>shiftTaskId(key)===task.id), shift = work[key];
    const time = readTime(task.name), old = readTime(former);
    if(shift?.type!=='shift' || !time || time.single || (old && time.start===old.start && time.end===old.end)) return work;
    const next = {...shift,start:time.start,end:time.end};
    return validEntry(key,next) ? {...work,[key]:next} : work;
}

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

// Percentages keep the cents exact. Jobs saved before the multiplier existed pay ×2.
export const holidayPercent = terms => terms.hoursOnly || !terms.doubleHoliday ? 100 : terms.holidayPercent ?? 200;
export const payPercent = shift => shift.holiday !== false && holidayName(shift.date) ? holidayPercent(shift.terms) : 100;

export function paySummary(shifts){
    let regular = 0, night = 0, regularValue = 0, nightValue = 0;
    for(const shift of shifts){
        const part = payParts(shift);
        regular += part.regular;
        night += part.night;
        const percent = payPercent(shift);
        regularValue += part.regular*shift.terms.rate*percent;
        nightValue += part.night*shift.terms.premium*percent;
    }
    const basePay = Math.round(regularValue/6000), nightPay = Math.round(nightValue/6000);
    return {regular,night,total:regular+night,basePay,nightPay,pay:basePay+nightPay};
}

export function occurs(slot,date){
    if(slot.plan!==undefined) return slot.days.includes(weekday(date));
    if(!slot.days.length) return slot.date===date;
    return date>=slot.date && (!slot.until || date<=slot.until) && slot.days.includes(weekday(date));
}

// Shifts are dated. Project them onto the visible days without saving a
// second, weekly copy or including pay information in the grid.
export function scheduleShifts(shifts,dates){
    return project(shifts.map(([key,{date,start,end,terms}])=>[key,{type:'shift',date,name:terms.name,start,end}]),dates);
}
// After midnight, the rest goes to the next day.
function project(entries,dates){
    const days=new Map(dates.map(date=>[date,[]]));
    const first=offsetDate(dates[0],-1);
    for(const [key,entry] of entries){
        const {date,start,end}=entry;
        if(date<first || date>dates.at(-1)) continue;
        const add=(day,start,end)=>days.get(day)?.push([key,{...entry,start,end}]);
        if(end>start) add(date,start,end);
        else {
            add(date,start,1440);
            if(end) add(offsetDate(date,1),0,end);
        }
    }
    return days;
}

// A task that says its hours is in the planning too. The text of the task stays the only
// record: nothing to copy, nothing that can disagree. A shift already shows for its own line.
export function scheduleTasks(tasks,work,dates){
    const first=offsetDate(dates[0],-1), entries=[];
    const shifts=Object.entries(work).filter(([,item])=>item.type==='shift');
    const lines=new Set(shifts.map(([key])=>shiftTaskId(key)));
    const plain=text=>text.trim().toLowerCase().replace(/\s+/g,' ');
    for(const task of tasks){
        if(task.kind==='separator' || task.date<first || task.date>dates.at(-1) || lines.has(task.id)) continue;
        const time=readTime(task.name);
        if(!time) continue;
        const {date,id}=task, {start,end}=time, name=writeTime(task.name,null) || task.name;
        if(shifts.some(([,shift])=>shift.date===date && shift.start===start && shift.end===end && plain(shift.terms.name)===plain(name))) continue;
        entries.push([id,{type:'task',date,name,start,end,status:task.status,task:{id,name:task.name,date,start,end}}]);
    }
    return project(entries,dates);
}
// Where a task goes once its block was moved or stretched. A block cut at midnight moves whole.
export function moveTask({start,end,task},from,to,low,high){
    if(high-low!==end-start){
        const next={date:task.date,start:low===start ? task.start : low,end:high===end ? task.end : high%1440};
        return next.start===next.end ? null : next;
    }
    const at=task.start+low-start, length=(task.end-task.start+1440)%1440;
    const days=Math.round((Date.parse(to)-Date.parse(from))/86400000)+Math.floor(at/1440);
    const begin=(at+1440)%1440;
    if(!days && begin===task.start) return null;
    return {date:offsetDate(task.date,days),start:begin,end:(begin+length)%1440};
}

// Reuse a lane as soon as its previous appointment ends. Each connected
// group has its own width, so isolated appointments keep the entire column.
export function layoutSlots(entries){
    const result = [], ends = [];
    let first = 0, lastEnd = 0;
    function finish(){
        for(let i=first;i<result.length;i++) result[i].lanes=ends.length;
        first=result.length;
        ends.length=0;
    }
    for(const [key,slot] of [...entries].sort(([,a],[,b])=>a.start-b.start || b.end-a.end)){
        if(slot.start>=lastEnd) finish();
        const available = ends.findIndex(end=>end<=slot.start);
        const lane = available<0 ? ends.length : available;
        ends[lane]=slot.end;
        lastEnd=Math.max(lastEnd,slot.end);
        result.push({key,slot,lane});
    }
    finish();
    return result;
}

// Only the grabbed edge can move. A drag in the middle preserves duration.
export function slotRange(slot,edge,minute){
    const time=Math.round(minute/15)*15;
    if(edge==='start') return [Math.max(0,Math.min(time,slot.end-15)),slot.end];
    if(edge==='end') return [slot.start,Math.max(slot.start+15,Math.min(time,1440))];
    const length=slot.end-slot.start;
    const start=Math.max(0,Math.min(time,1440-length));
    return [start,start+length];
}

// A drag edits one weekday. Split it off so other repetitions keep their time.
export function moveSlot(slot,from,to,start,end=start+slot.end-slot.start){
    if(from===to && start===slot.start && end===slot.end) return [slot];
    const moved = {...slot,start,end};
    if(!slot.days.length) return [{...moved,date:to}];
    moved.days=[weekday(to)];
    if(slot.plan===undefined){
        const shift=Date.parse(to)-Date.parse(from);
        moved.date=offsetDate(slot.date,shift/86400000);
        if(slot.until) moved.until=offsetDate(slot.until,shift/86400000);
    }
    const days=slot.days.filter(day=>day!==weekday(from));
    return days.length ? [{...slot,days},moved] : [moved];
}

// Edit chosen weekly occurrences only. Other repetitions stay on their original plan.
export function editOccurrences(work,picks,{plan,days=0,minutes=0,copy=false,remove=false},id){
    const next={...work}, groups=new Map();
    for(const {key,date} of picks){
        const slot=work[key];
        if(slot?.type!=='slot' || slot.plan===undefined || !occurs(slot,date)) return null;
        if(!groups.has(key)) groups.set(key,new Set());
        groups.get(key).add(weekday(date));
    }
    for(const [key,chosen] of groups){
        const slot=work[key], remaining=slot.days.filter(d=>!chosen.has(d));
        if(!copy){
            if(remaining.length) next[key]={...slot,days:remaining};
            else delete next[key];
        }
        if(remove) continue;
        const dest=next[key]?id():key;
        const moved={...slot,plan,start:slot.start+minutes,end:slot.end+minutes,
            days:[...chosen].map(d=>(d+days+7)%7).sort()};
        if(next[dest] || !validEntry(dest,moved)) return null;
        next[dest]=moved;
    }
    return next;
}

const number = (v,max) => Number.isInteger(v) && v>=0 && v<=max;
const time = v => number(v,1439);
const dateKey = v => typeof v==='string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) && offsetDate(v,0)===v;
const name = v => typeof v==='string' && v.trim().length>0 && v.length<=100;
const terms = v => v && name(v.name) && (v.hoursOnly===undefined || typeof v.hoursOnly==='boolean') &&
    (!v.hoursOnly || (v.rate===0 && v.premium===0)) && number(v.rate,9999999) && number(v.premium,9999999) &&
    (v.doubleHoliday===undefined || typeof v.doubleHoliday==='boolean') &&
    (v.holidayPercent===undefined || (number(v.holidayPercent,1000) && v.holidayPercent>=100)) && time(v.from) && time(v.until) && v.from>v.until;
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
    return item.type==='shift' && (item.holiday===undefined || typeof item.holiday==='boolean') && time(item.end) && item.start!==item.end &&
        number(item.pause,1439) && item.pause<(item.end-item.start+1440)%1440;
}

export function validWork(work){
    return !!work && typeof work==='object' && !Array.isArray(work) &&
        Object.entries(work).every(([id,item])=>validEntry(id,item));
}

const letters = text=>globalThis.Intl?.Segmenter ? Array.from(new Intl.Segmenter().segment(text),part=>part.segment) : Array.from(text);
export const isEmoji = letter=>/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(letter);
// What the narrow column shows of a job or a plan, and what is left to say beside it:
// a name of two characters is already whole, an emoji stands for the rest of its name.
export function marks(names){
    const small = /^(de|du|des|la|le|les|et|en|of|the|and|y|el|los|las)$/i;
    const upper = list=>list.join('').toLocaleUpperCase();
    const parts = names.map(name=>{
        const all = letters(name.trim()), kept = all.filter(letter=>letter.trim());
        const text = all.filter(letter=>!isEmoji(letter)).join('').replace(/\s+/g,' ').trim();
        return {name:name.trim(),whole:kept.length<=2 ? kept.join('') : '',emoji:kept.find(isEmoji),text};
    });
    const words = parts.map(({name,text})=>{
        const list = (text || name).split(/[\s·,/-]+/u).map(word=>word.replace(/^\p{L}[’']/u,'')).filter(word=>word && !small.test(word));
        return list.length ? list : [text || name];
    });
    const starts = words.map(([first])=>upper(letters(first).slice(0,2)));
    const initials = words.map((list,index)=>list.length>1 ? upper(list.slice(0,2).map(word=>letters(word)[0])) : starts[index]);
    const alone = (list,index)=>list.indexOf(list[index])===list.lastIndexOf(list[index]);
    const emojis = parts.map(part=>part.whole || part.emoji);
    return parts.map(({name,whole,emoji,text},index)=>{
        if(whole) return {mark:whole,rest:''};
        // Two names under the same emoji are told apart by their letters.
        if(emoji && alone(emojis,index)) return {mark:emoji,rest:text || name};
        return {mark:alone(initials,index) ? initials[index] : alone(starts,index) ? starts[index] : letters(starts[index])[0]+(index+1),rest:text || name};
    });
}
