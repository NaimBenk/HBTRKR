import { shiftMonth } from './monthly-goals.mjs';

const pad = number => String(number).padStart(2,'0');
const daysIn = key => {
    const [year,month] = key.split('-').map(Number);
    return new Date(Date.UTC(year,month,0)).getUTCDate();
};
const count = () => ({done:0,planned:0,percent:null});
function increment(total, done){
    total.planned++;
    if(done) total.done++;
}
function rate(total){
    if(total.planned) total.percent = Math.round(100 * total.done / total.planned);
    return total;
}
const change = (current,previous) => current.planned && previous.planned ? current.percent - previous.percent : null;

// Compare a live period to the same calendar cut-off, clamping the last day for shorter months.
function bounds(period, today, offset){
    const annual = period.length === 4;
    const start = annual ? (Number(period) + offset) + '-01' : shiftMonth(period, offset);
    const last = annual ? start.slice(0,4) + '-12' : start;
    const current = today.slice(0, period.length) === period;
    const through = current && annual ? start.slice(0,4) + today.slice(4,7) : last;
    const endDay = current ? Math.min(Number(today.slice(8)),daysIn(through)) : daysIn(through);
    return {start:start + '-01',end:through + '-' + pad(endDay),current};
}

export function buildRecap({period,today,habits,tasks,goals,yearGoals={},isActive,isDone}){
    const annual = period.length === 4;
    const future = period > today.slice(0,period.length);
    function collect(offset){
        const {start,end,current} = bounds(period,today,offset);
        const total = count();
        const rows = habits.map(habit => ({...count(),habit,run:0,best:0,months:[]}));
        const points = [];
        const weekdays = Array.from({length:7},() => count());
        const workweek = count(), weekend = count(), recovery = count();
        let plannedDays = 0, perfect = 0, run = 0, longest = 0;
        for(let i = 0; i < (annual ? 12 : 1); i++){
            const month = shiftMonth(start.slice(0,7),i);
            const bucket = {...count(),key:month};
            if(annual) points.push(bucket);
            for(const row of rows) row.months.push(count());
            const length = daysIn(month);
            for(let day = 1; day <= length; day++){
                const key = month + '-' + pad(day);
                const point = {...count(),key};
                if(!annual) points.push(point);
                if(future || key > end) continue;
                const date = new Date(key+'T00:00:00');
                const weekday = (date.getDay()+6)%7;
                for(const row of rows){
                    if(!isActive(row.habit,key,date)) continue;
                    const done = isDone(key,row.habit.name);
                    increment(weekdays[weekday],done);
                    increment(weekday < 5 ? workweek : weekend,done);
                    // A missed occurrence only enters the denominator once the next one is due.
                    if(row.planned && !row.run) increment(recovery,done);
                    increment(row,done);
                    increment(row.months[i],done);
                    increment(point,done);
                    increment(bucket,done);
                    increment(total,done);
                    row.run = done ? row.run + 1 : 0;
                    row.best = Math.max(row.best,row.run);
                }
                if(!point.planned) continue;
                plannedDays++;
                if(point.planned === point.done){
                    perfect++;
                    longest = Math.max(longest,++run);
                } else run = 0;
            }
        }
        for(const row of rows){
            rate(row);
            row.months.forEach(rate);
        }
        return {...rate(total),start,end,current,plannedDays,perfect,longest,rows,points:points.map(rate),
            recovery:rate(recovery),workweek:rate(workweek),weekend:rate(weekend),weekdays:weekdays.map(rate)};
    }
    const now = collect(0);
    const previous = collect(-1);
    const earlier = annual ? null : collect(-2);
    now.recovery.delta = change(now.recovery,previous.recovery);
    for(const [index,row] of now.rows.entries()){
        row.previous = previous.rows[index];
        row.earlier = earlier?.rows[index];
        row.delta = change(row,row.previous);
    }
    now.rows = now.rows.filter(row => row.planned);
    const comparable = now.rows.filter(row => row.planned >= 3 && row.previous.planned >= 3);
    const rise = comparable.filter(row => row.delta > 0).sort((a,b) => b.delta - a.delta)[0];
    const fall = comparable.filter(row => row.delta < 0).sort((a,b) => a.delta - b.delta)[0];
    const task = {...count(),missed:0,priority:count()};
    for(const item of tasks){
        if(future || item.kind !== 'task' || item.date < now.start || item.date > now.end) continue;
        const done = item.status === 'done';
        increment(task,done);
        if(item.important) increment(task.priority,done);
        if(!done) task.missed++;
    }
    rate(task.priority);
    const goal = {...count(),pending:0,achievements:[],activity:count()};
    const byHabit = new Map(now.rows.map(row=>[row.habit.id,row]));
    const lines = new Map();
    for(const [month,entries] of goals.periods){
        if(future || !month.startsWith(period) || month > today.slice(0,7)) continue;
        const counted = new Set();
        for(const entry of entries){
            const row = entry.habitId ? byHabit.get(entry.habitId)
                : now.rows.find(row=>row.habit.name.toLowerCase() === entry.title?.toLowerCase());
            const bucket = row?.months[annual ? Number(month.slice(5))-1 : 0];
            const id = row?.habit.id || entry.habitId || entry.id;
            const line = lines.get(id) || {...count(),id:entry.id,title:row?.habit.name || entry.title,months:0};
            if(!counted.has(id)){
                line.months++;
                counted.add(id);
                if(bucket){
                    line.done += bucket.done;
                    line.planned += bucket.planned;
                    goal.activity.done += bucket.done;
                    goal.activity.planned += bucket.planned;
                }
                lines.set(id,line);
            }
            if(entry.success === null) goal.pending++;
            else increment(goal,entry.success);
        }
    }
    goal.rows = [...lines.values()].map(rate);
    rate(goal.activity);
    goal.achievements = goals.achievements.filter(item => item.month.startsWith(period) && item.month <= today.slice(0,7));
    const stats={...now,annual,period,future,previous,earlier,delta:change(now,previous),task:rate(task),goal:rate(goal),rise,fall};
    // December closes the same year as the annual report, independently of next month's plan.
    if(annual || period.endsWith('-12')){
        const prefix=period.slice(0,4)+'-';
        stats.yearGoals=Object.entries(yearGoals).filter(([id])=>id.startsWith(prefix))
            .sort(([,a],[,b])=>a.created-b.created);
    }
    return stats;
}
