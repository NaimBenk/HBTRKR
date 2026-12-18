import test from 'node:test';
import assert from 'node:assert/strict';
import { bindHabitForm } from '../src/habit-form.mjs';

function fixture(mode) {
    const controls = {};
    let focus;
    function control(id) {
        return controls[id] ??= {
            id, dataset:{}, attrs:{},
            focus(){ focus = id; }, scrollIntoView(){},
            setAttribute(key,value){ this.attrs[key] = value; },
            removeAttribute(key){ delete this.attrs[key]; }
        };
    }
    const form = bindHabitForm({
        querySelector:selector=>control(selector.slice(1)), addEventListener(){}
    },{ t:text=>text, isValidDateKey:key=>key==='2026-12-17', bindModeToggleSwipe(){} });
    controls.habitNameInput.value = '  Lecture  ';
    controls.habitStartInput.value = '2026-12-17';
    controls.habitFrequency.dataset.selectedMode = mode;
    const days = [];
    controls.weeklyDaysRow.firstElementChild = control('monday');
    controls.weeklyDaysRow.querySelectorAll = selector=>{
        assert.equal(selector,'[aria-pressed=true]');
        return days.map(dow=>({dataset:{dow:String(dow)}}));
    };
    return {read:form.read, controls, days, focus:()=>focus};
}

test('habit form validates the name, date and weekdays and preserves Sunday as zero',()=>{
    const {read,controls,days,focus} = fixture('weekly');
    controls.habitNameInput.value = '  ';
    assert.equal(read(),null);
    assert.equal(focus(),'habitNameInput');
    controls.habitNameInput.value = ' Lecture ';
    controls.habitStartInput.value = '';
    assert.equal(read(),null);
    assert.equal(focus(),'habitStartInput');
    assert.equal(controls.habitNameInput.attrs['aria-invalid'],undefined);
    controls.habitStartInput.value = '2026-12-17';
    assert.equal(read(),null);
    assert.equal(focus(),'monday');
    days.push(1,0);
    assert.deepEqual(read(),{name:'Lecture',startDate:'2026-12-17',mode:'weekly',daysOfWeek:[1,0]});
    assert.equal(controls.habitError.textContent,'');
});

for(const [mode,field,key,valid,invalid] of [
    ['interval','everyXDaysInput','everyXDays',45,[NaN,0,-1,1.5,Infinity]],
    ['monthly','dayOfMonthInput','dayOfMonth',31,[NaN,0,-1,2.4,32]]
]){
    test(mode+' schedules reject fractional and out-of-range numbers without truncation',()=>{
        const {read,controls,focus} = fixture(mode);
        for(const n of invalid){
            controls[field].valueAsNumber = n;
            assert.equal(read(),null);
            assert.equal(focus(),field);
            assert.equal(controls[field].attrs['aria-describedby'],'habitError');
        }
        for(const n of [1,valid]){
            controls[field].valueAsNumber = n;
            assert.deepEqual(read(),{name:'Lecture',startDate:'2026-12-17',mode,[key]:n});
            assert.equal(controls[field].attrs['aria-invalid'],undefined);
        }
    });
}
