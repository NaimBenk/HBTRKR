// Prayer times from the position of the sun, computed on the device: no account,
// no request, and the planning works offline. Same equations as praytimes.org.
export const prayerNames = ['fajr','dhuhr','asr','maghrib','isha'];
export const prayerLabels = {fajr:'Fajr',dhuhr:'Dhuhr',asr:'Asr',maghrib:'Maghrib',isha:'Isha'};
export const prayerAngles = [12,15,18];

const rad = Math.PI/180;
const sin = d => Math.sin(d*rad), cos = d => Math.cos(d*rad), tan = d => Math.tan(d*rad);
const wrap = (value,size) => ((value%size)+size)%size;

function sun(day){
    const g = wrap(357.529+.98560028*day,360), q = wrap(280.459+.98564736*day,360);
    const l = wrap(q+1.915*sin(g)+.02*sin(2*g),360), tilt = 23.439-.00000036*day;
    const ascension = Math.atan2(cos(tilt)*sin(l),cos(l))/rad/15;
    return {declination:Math.asin(sin(tilt)*sin(l))/rad,equation:q/15-wrap(ascension,24)};
}

const formats = new Map();
// Minutes ahead of UTC at noon that day: the clock on the wall, summer time included.
function clockOffset(date,zone){
    if(!formats.has(zone)) formats.set(zone,new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',
        year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}));
    const noon = new Date(date+'T12:00:00Z');
    const part = Object.fromEntries(formats.get(zone).formatToParts(noon).map(({type,value})=>[type,Number(value)]));
    return (Date.UTC(part.year,part.month-1,part.day,part.hour,part.minute)-noon)/60000;
}

// Minutes after midnight for the five prayers and sunrise.
export function prayerTimes(date,{place,angle = 12,asr = 1,offsets = {}}){
    const {lat,lon,zone} = place;
    const day = Date.parse(date+'T00:00:00Z')/86400000+2440587.5-2451545-lon/360;
    const noon = hour => wrap(12-sun(day+hour/24).equation,24);
    // Hours between noon and the moment the sun stands at this angle below the horizon.
    const reach = (below,hour) => {
        const {declination} = sun(day+hour/24);
        return Math.acos((-sin(below)-sin(declination)*sin(lat))/(cos(declination)*cos(lat)))/rad/15;
    };
    const dhuhr = noon(12), sunrise = noon(6)-reach(.833,6), maghrib = noon(18)+reach(.833,18);
    const shadow = -Math.atan(1/(asr+tan(Math.abs(lat-sun(day+13/24).declination))))/rad;
    const night = 24-(maghrib-sunrise);
    // In June the sky never gets dark enough at 18°: take that share of the night instead.
    const twilight = (hours,edge,step) => Number.isFinite(hours) ? hours : edge+step*night*angle/60;
    const raw = {
        fajr:twilight(noon(5)-reach(angle,5),sunrise,-1), sunrise, dhuhr, asr:noon(13)+reach(shadow,13), maghrib,
        isha:twilight(noon(18)+reach(angle,18),maghrib,1)
    };
    const shift = clockOffset(date,zone)-lon*4;
    return Object.fromEntries(Object.entries(raw).map(([name,hours])=>
        [name,wrap(Math.round(hours*60+shift)+(offsets[name] || 0),1440)]));
}

const overseas = {971:'America/Guadeloupe',972:'America/Martinique',973:'America/Cayenne',974:'Indian/Reunion',975:'America/Miquelon',
    976:'Indian/Mayotte',977:'America/St_Barthelemy',978:'America/Marigot',986:'Pacific/Wallis',987:'Pacific/Tahiti',988:'Pacific/Noumea'};
// Official list of French communes (geo.api.gouv.fr), by name or postcode.
export async function searchPlaces(query,signal){
    const text = query.trim();
    if(text.length < 2) return [];
    const by = /^\d{5}$/.test(text) ? 'codePostal' : 'nom';
    const url = 'https://geo.api.gouv.fr/communes?'+new URLSearchParams({[by]:text,fields:'nom,centre,codesPostaux,codeDepartement',boost:'population',limit:'7'});
    const response = await fetch(url,{signal});
    if(!response.ok) throw new Error('places-'+response.status);
    return (await response.json()).filter(town=>town.centre?.coordinates).map(town=>{
        const [lon,lat] = town.centre.coordinates;
        return {name:town.nom,code:by === 'codePostal' ? text : town.codesPostaux?.[0] || town.codeDepartement || '',lat,lon,
            zone:overseas[town.codeDepartement] || overseas[String(town.codesPostaux?.[0]).slice(0,3)] || 'Europe/Paris'};
    });
}

function validZone(zone){
    try { return typeof zone === 'string' && !!new Intl.DateTimeFormat('en',{timeZone:zone}); } catch { return false; }
}
export function readPrayer(value){
    const place = value?.place;
    const known = place && typeof place.name === 'string' && Math.abs(place.lat) <= 66 && Math.abs(place.lon) <= 180 && validZone(place.zone);
    return {
        on:value?.on === true && !!known,
        place:known ? {name:place.name.slice(0,80),code:String(place.code || '').slice(0,10),lat:place.lat,lon:place.lon,zone:place.zone} : null,
        angle:prayerAngles.includes(value?.angle) ? value.angle : 12,
        asr:value?.asr === 2 ? 2 : 1,
        offsets:Object.fromEntries(prayerNames.filter(name=>Number.isInteger(value?.offsets?.[name]) && value.offsets[name] && Math.abs(value.offsets[name]) <= 60)
            .map(name=>[name,value.offsets[name]]))
    };
}
