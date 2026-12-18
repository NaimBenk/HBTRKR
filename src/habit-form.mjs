import { feedback, move } from './motion.mjs';

export function bindHabitForm(form,{t,locale,isValidDateKey,bindModeToggleSwipe,syncModeToggleVisual}){
    const find = id=>form.querySelector('#'+id);
    const name = find('habitNameInput'), start = find('habitStartInput');
    const frequency = find('habitFrequency'), weekdays = find('weeklyDaysRow');
    const interval = find('everyXDaysInput'), monthly = find('dayOfMonthInput');
    const error = find('habitError');
    const panels = {weekly:find('freqWeeklyBlock'),interval:find('freqIntervalBlock'),monthly:find('freqMonthlyBlock')};
    let invalid;

    function clearError(){
        if(!invalid) return;
        invalid.removeAttribute('aria-invalid');
        invalid.removeAttribute('aria-describedby');
        invalid = null;
        error.textContent = '';
    }
    function report(message,control=name){
        clearError();
        invalid = control;
        error.textContent = message;
        control.setAttribute('aria-invalid','true');
        control.setAttribute('aria-describedby',error.id);
        control.focus();
        control.scrollIntoView({block:'nearest'});
        return null;
    }
    function setFrequency(mode,animate=true){
        clearError();
        syncModeToggleVisual(frequency,mode);
        for(const [key,panel] of Object.entries(panels)) panel.hidden = key !== mode;
        if(animate) move(panels[mode],[{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],165);
    }
    bindModeToggleSwipe(frequency,setFrequency);
    form.addEventListener('input',clearError);
    weekdays.onclick = event=>{
        const button = event.target.closest('button');
        if(!button) return;
        clearError();
        button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed') !== 'true'));
        feedback(button);
    };

    function resumeChoices(archived){
        const choices = find('habitResume');
        choices.open = false;
        const available = archived.filter(habit=>habit.deletedAt <= start.value);
        choices.hidden = !available.length;
        const buttons = available.map(habit=>{
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'goal-choice';
            button.textContent = habit.name;
            button.dir = 'auto';
            button.onclick = ()=>{
                name.value = habit.name;
                for(const day of weekdays.children){
                    day.setAttribute('aria-pressed',String(!habit.daysOfWeek || habit.daysOfWeek.includes(Number(day.dataset.dow))));
                }
                interval.value = habit.everyXDays ?? interval.defaultValue;
                monthly.value = habit.dayOfMonth ?? monthly.defaultValue;
                setFrequency(habit.mode);
                choices.open = false;
                choices.querySelector('summary').focus({preventScroll:true});
                form.querySelector('.habit-fields').scrollTop = 0;
            };
            return button;
        });
        choices.querySelector('div').replaceChildren(...buttons);
    }

    function reset(date,archived=[]){
        form.reset();
        start.value = date;
        start.onchange = ()=>resumeChoices(archived);
        resumeChoices(archived);
        setFrequency('weekly',false);
        const lang = locale();
        const full = new Intl.DateTimeFormat(lang,{weekday:'long'});
        const short = new Intl.DateTimeFormat(lang,{weekday:lang.startsWith('ar')?'narrow':'short'});
        // Monday first, as in the calendar. Store Sunday as zero.
        weekdays.replaceChildren(...Array.from({length:7},(_,i)=>{
            const day = new Date(2026,5,1+i);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'dayToggle';
            button.dataset.dow = day.getDay();
            button.title = full.format(day);
            button.setAttribute('aria-label',button.title);
            button.setAttribute('aria-pressed','true');
            button.textContent = short.format(day).slice(0,2);
            return button;
        }));
        form.querySelector('.habit-fields').scrollTop = 0;
    }
    function read(){
        clearError();
        if(!name.value.trim()) return report(t('Saisis un nom.'),name);
        if(!isValidDateKey(start.value)) return report(t('Choisis une date valide.'),start);
        const mode = frequency.dataset.selectedMode;
        const payload = {name:name.value.trim(),startDate:start.value,mode};
        if(mode==='weekly'){
            payload.daysOfWeek = Array.from(weekdays.querySelectorAll('[aria-pressed=true]'),button=>Number(button.dataset.dow));
            if(!payload.daysOfWeek.length) return report(t('Sélectionne au moins un jour.'),weekdays.firstElementChild);
        } else if(mode==='interval'){
            const n = interval.valueAsNumber;
            if(!Number.isSafeInteger(n) || n<1) return report(t('Indique un nombre entier de jours supérieur à zéro.'),interval);
            payload.everyXDays = n;
        } else {
            const n = monthly.valueAsNumber;
            if(!Number.isInteger(n) || n<1 || n>31) return report(t('Choisis un jour entre 1 et 31.'),monthly);
            payload.dayOfMonth = n;
        }
        return payload;
    }
    return {reset,read,report};
}
