import { icon } from './icons.mjs';
import { afterClose, dismissOutside, openPopup } from './dialog.mjs';
import { stylePicker } from './picker.mjs';
import { prayerAngles, prayerLabels, prayerNames, prayerTimes, searchPlaces } from './prayer.mjs';

function el(tag,className,text){
    const node = document.createElement(tag);
    if(className) node.className = className;
    if(text !== undefined) node.textContent = text;
    return node;
}
const clock = minutes => String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');

export function openPrayerSettings({t,read,save,today}){
    const dialog = el('dialog','glass work-dialog prayer-dialog');
    dialog.setAttribute('aria-labelledby','prayerTitle');
    dismissOutside(dialog);
    dialog.addEventListener('close',()=>afterClose(()=>dialog.remove()));
    const form = el('form','work-form');
    form.onsubmit = event=>event.preventDefault();

    const head = el('header','work-row');
    const title = el('h2','',t('Heures de prière'));
    title.id = 'prayerTitle';
    const close = el('button','close-button');
    close.type = 'button';
    close.setAttribute('aria-label',t('Fermer'));
    close.onclick = ()=>dialog.close();
    head.append(title,close);

    const shown = el('label','setting-row compact-setting',t('Afficher sur le planning'));
    const toggle = el('input');
    toggle.type = 'checkbox';
    toggle.name = 'prayer-shown';
    toggle.onchange = ()=>{
        if(!read().place){ toggle.checked = false; search.focus(); return; }
        update({on:toggle.checked});
    };
    shown.append(toggle);

    // Town: a combobox fed by the official list of communes.
    const town = el('label','prayer-town',t('Ville'));
    const search = el('input','app-input');
    search.type = 'search';
    search.name = 'prayer-town';
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.placeholder = t('Nom ou code postal');
    search.setAttribute('role','combobox');
    search.setAttribute('aria-controls','prayerPlaces');
    search.setAttribute('aria-expanded','false');
    search.setAttribute('aria-autocomplete','list');
    const list = el('div','prayer-places');
    list.id = 'prayerPlaces';
    list.setAttribute('role','listbox');
    list.setAttribute('aria-label',t('Ville'));
    list.hidden = true;
    const status = el('p','frost-muted prayer-status');
    status.setAttribute('role','status');
    let timer, request, active = -1;
    function highlight(index){
        const options = [...list.children];
        active = options.length ? (index+options.length)%options.length : -1;
        options.forEach((option,i)=>option.setAttribute('aria-selected',String(i === active)));
        if(active >= 0) search.setAttribute('aria-activedescendant',options[active].id);
        else search.removeAttribute('aria-activedescendant');
    }
    function hideList(){
        clearTimeout(timer);
        request?.abort();
        list.hidden = true;
        list.replaceChildren();
        search.setAttribute('aria-expanded','false');
        highlight(0);
    }
    function choose(place){
        hideList();
        status.textContent = '';
        search.value = place.name;
        update({place,on:true});
    }
    search.oninput = ()=>{
        clearTimeout(timer);
        request?.abort();
        const query = search.value;
        if(query.trim().length < 2) return hideList();
        timer = setTimeout(async ()=>{
            request = new AbortController();
            const {signal} = request;
            try {
                const places = await searchPlaces(query,signal);
                if(signal.aborted) return;
                status.textContent = places.length ? '' : t('Aucune ville trouvée.');
                list.replaceChildren(...places.map((place,index)=>{
                    const option = el('button','choice-item');
                    option.type = 'button';
                    option.id = 'prayerPlace-'+index;
                    option.tabIndex = -1;
                    option.setAttribute('role','option');
                    option.append(el('span','',place.name),el('bdi','frost-muted',place.code));
                    option.onclick = ()=>choose(place);
                    return option;
                }));
                list.hidden = !places.length;
                search.setAttribute('aria-expanded',String(!!places.length));
                highlight(0);
            } catch(error){
                if(error.name !== 'AbortError') status.textContent = t('Recherche indisponible. Vérifie ta connexion.');
            }
        },180);
    };
    search.onkeydown = event=>{
        const step = {ArrowDown:1,ArrowUp:-1}[event.key];
        if(step && list.children.length){ event.preventDefault(); highlight(active+step); }
        else if(event.key === 'Enter'){ event.preventDefault(); list.children[active]?.click(); }
        else if(event.key === 'Escape' && !list.hidden){ event.preventDefault(); event.stopPropagation(); hideList(); }
    };
    search.onfocus = ()=>search.select();
    search.onblur = ()=>setTimeout(()=>{
        if(list.contains(document.activeElement)) return;
        hideList();
        search.value = read().place?.name || '';
    },160);
    const locate = el('button','note-action');
    locate.type = 'button';
    locate.title = t('Utiliser ma position');
    locate.setAttribute('aria-label',locate.title);
    locate.append(icon('target'));
    locate.hidden = !navigator.geolocation;
    locate.onclick = ()=>{
        status.textContent = t('Recherche de ta position…');
        navigator.geolocation.getCurrentPosition(({coords})=>{
            // Two decimals, about a kilometre, are enough here and stay discreet.
            const round = value=>Math.round(value*100)/100;
            choose({name:t('Ma position'),code:'',lat:round(coords.latitude),lon:round(coords.longitude),
                zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
        },()=>{ status.textContent = t('Position indisponible. Cherche ta ville.'); },{maximumAge:3600000,timeout:12000});
    };
    const box = el('div','prayer-search');
    box.append(search,locate);
    town.append(box);

    const times = el('ul','prayer-times');
    const note = el('p','frost-muted prayer-note',t('Calculées d’après le soleil. Chaque mosquée a ses réglages : ajuste une prière minute par minute pour suivre la tienne.'));

    const method = el('details','work-details');
    method.append(el('summary','',t('Méthode de calcul')));
    const fields = el('div','work-fields');
    function pick(label,options,value,change){
        const field = el('label','',t(label));
        const select = el('select','goal-select');
        select.name = 'prayer-option-'+fields.children.length;
        for(const [key,name] of options) select.add(new Option(name,key));
        select.value = value;
        select.onchange = ()=>change(Number(select.value));
        field.append(select);
        fields.append(field);
        stylePicker(select,t(label));
    }
    const angleNames = {12:'12° · '+t('Musulmans de France'),15:'15°',18:'18°'};
    pick('Angle Fajr et Isha',prayerAngles.map(angle=>[angle,angleNames[angle]]),read().angle,angle=>update({angle}));
    pick('Asr',[[1,t('Ombre égale à l’objet')],[2,t('Ombre double (hanafite)')]],read().asr,asr=>update({asr}));
    method.append(fields);

    const mosque = el('a','app-button app-button--ghost');
    mosque.href = 'https://mawaqit.net/fr/';
    mosque.target = '_blank';
    mosque.rel = 'noopener noreferrer';
    mosque.append(icon('share'),t('Voir ma mosquée sur Mawaqit'));

    function update(change){
        save({...read(),...change});
        paint();
    }
    function paint(){
        const settings = read();
        toggle.checked = settings.on;
        const ready = !!settings.place;
        for(const part of [times,note,method,mosque]) part.hidden = !ready;
        if(!ready) return;
        const values = prayerTimes(today(),settings);
        times.replaceChildren(...prayerNames.map(name=>{
            const row = el('li');
            const shift = settings.offsets[name] || 0;
            const tune = el('div','prayer-tune');
            const adjust = step=>{
                const button = el('button','note-action',step < 0 ? '−' : '+');
                button.type = 'button';
                button.dataset.step = name+step;
                button.setAttribute('aria-label',t(prayerLabels[name])+' '+(step < 0 ? '−1' : '+1')+' min');
                button.disabled = Math.abs(shift+step) > 60;
                button.onclick = ()=>{
                    update({offsets:{...read().offsets,[name]:shift+step}});
                    times.querySelector('[data-step="'+name+step+'"]')?.focus({preventScroll:true});
                };
                return button;
            };
            tune.append(adjust(-1),el('bdi','',shift ? (shift > 0 ? '+' : '−')+Math.abs(shift) : '0'),adjust(1));
            tune.classList.toggle('is-set',!!shift);
            row.append(el('span','',t(prayerLabels[name])),el('time','',clock(values[name])),tune);
            return row;
        }));
    }
    search.value = read().place?.name || '';
    form.append(head,town,list,status,times,note,shown,method,mosque);
    dialog.append(form);
    document.body.append(dialog);
    paint();
    openPopup(dialog);
    if(read().place) close.focus({preventScroll:true});
    else search.focus({preventScroll:true});
}
