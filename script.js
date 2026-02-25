// Hent en tilfældig motorcykel direkte fra Wikidata (stor mængde) + billede fra Wikimedia
// Krav: vis altid felterne cc, hk, vægt, tophastighed, moment, tankvolumen (med '—' hvis ukendt), samt billede

const btn = document.getElementById('btnNew');
const imgWrap = document.getElementById('imgWrap');
const titleEl = document.getElementById('title');
const badgesEl = document.getElementById('badges');
const attrEl = document.getElementById('attr');

const WDQS = 'https://query.wikidata.org/sparql'; // WDQS har CORS og JSON output

function pretty(n, unit){ if(n==null) return '—'; const x=Number(n); if(Number.isNaN(x)) return '—'; return unit?`${x} ${unit}`:`${x}` }

async function wdqs(query){
  const url = `${WDQS}?format=json&query=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers:{ 'Accept':'application/sparql-results+json' }});
  if(!res.ok) throw new Error('WDQS '+res.status);
  return await res.json();
}

function randLetter(){ return 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random()*26)]; }

async function getRandomCandidate(){
  // Vælg et tilfældigt bogstav og find mc‑items med cc, så vi har mindst ét sikkert felt
  const letter = randLetter();
  const q = `SELECT ?item ?itemLabel WHERE {
  ?item wdt:P31/wdt:P279* wd:Q34493 .  # instance of / subclass of motorcycle
  ?item wdt:P2233 ?cc .                # engine displacement
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,da" }
  FILTER(CONTAINS(LCASE(?itemLabel), "${letter}"))
} LIMIT 200`;
  let data = await wdqs(q);
  let arr = data?.results?.bindings || [];
  // fallback hvis tomt
  if(arr.length===0){
    const q2 = `SELECT ?item ?itemLabel WHERE {
      ?item wdt:P31/wdt:P279* wd:Q34493 .
      ?item wdt:P2233 ?cc .
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en,da" }
    } LIMIT 500`;
    data = await wdqs(q2); arr = data?.results?.bindings || [];
  }
  if(arr.length===0) throw new Error('Ingen kandidater fundet');
  const pick = arr[Math.floor(Math.random()*arr.length)];
  return { id: pick.item.value.replace('http://www.wikidata.org/entity/',''), label: pick.itemLabel?.value };
}

async function getDetails(qid){
  const q = `SELECT ?item ?itemLabel ?image ?cc ?power ?mass ?topspeed ?torque ?fuelcap WHERE {
  VALUES ?item { wd:${qid} }
  OPTIONAL { ?item wdt:P2233 ?cc. }        # cc (engine displacement)
  OPTIONAL { ?item wdt:P516  ?power. }      # power output
  OPTIONAL { ?item wdt:P2067 ?mass. }       # mass (kg)
  OPTIONAL { ?item wdt:P2052 ?topspeed. }   # top speed (km/h)
  OPTIONAL { ?item wdt:P2238 ?torque. }     # torque (Nm)
  OPTIONAL { ?item wdt:P2054 ?fuelcap. }    # fuel capacity (L)
  OPTIONAL { ?item wdt:P18   ?image. }      # image (Commons)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,da" }
}`;
  const data = await wdqs(q);
  const b = data?.results?.bindings?.[0];
  if(!b) return null;
  const v = k => (b[k] && b[k].value) ? b[k].value : null;
  return {
    label: v('itemLabel'),
    image: v('image'),
    cc: v('cc'),
    power: v('power'),
    mass: v('mass'),
    topspeed: v('topspeed'),
    torque: v('torque'),
    fuelcap: v('fuelcap')
  };
}

async function commonsImage(query){
  const url = `https://commons.wikimedia.org/w/api.php?action=query&origin=*&format=json&prop=pageimages|imageinfo&generator=search&gsrsearch=${encodeURIComponent(query+' motorcycle')}&gsrlimit=1&piprop=thumbnail&pithumbsize=1000&iiprop=extmetadata|url`;
  try{ const r = await fetch(url); if(!r.ok) return null; const d = await r.json();
    const pages = d?.query?.pages; if(!pages) return null; const first = Object.values(pages)[0];
    const urlImg = first?.thumbnail?.source || first?.imageinfo?.[0]?.url;
    const title = first?.title; const artist = first?.imageinfo?.[0]?.extmetadata?.Artist?.value; const lic = first?.imageinfo?.[0]?.extmetadata?.LicenseShortName?.value;
    const attr = title ? `Wikimedia: ${title}${artist? ' – '+artist: ''}${lic? ' ('+lic+')':''}` : 'Wikimedia Commons';
    return urlImg? {url:urlImg, attr}: null;
  }catch(e){ return null }
}

function toHp(powerVal){
  if(powerVal==null) return null;
  const n = Number(powerVal); if(!isFinite(n)) return null;
  // Heuristik: hvis tallet er stort, antag watt og konverter til hk
  // 1 hk (metric) ≈ 735.5 W
  if(n>1000) return Math.round(n/735.5); // W → hk
  // Ellers antag at det allerede er hk
  return Math.round(n);
}

async function loadRandom(){
  // Nulstil UI
  imgWrap.innerHTML = '<div class="ph">Henter…</div>';
  titleEl.textContent = '';
  badgesEl.innerHTML='';
  attrEl.textContent='';

  try{
    const cand = await getRandomCandidate();
    const d = await getDetails(cand.id);
    if(!d) throw new Error('Ingen detaljer');

    const title = d.label || cand.label || 'Ukendt model';

    // Billede
    let img = d.image || null; let attr='';
    if(!img){
      const fb = await commonsImage(title); if(fb){ img = fb.url; attr = fb.attr; }
    } else {
      attr = `Wikidata/Wikimedia: ${title}`;
    }

    // Felter – med fallback '—'
    const cc = pretty(d.cc, '');
    const hk = d.power!=null ? `${toHp(d.power)} hk` : '—';
    const weight = pretty(d.mass, 'kg');
    const top = pretty(d.topspeed, 'km/t');
    const torque = pretty(d.torque, 'Nm');
    const tank = pretty(d.fuelcap, 'L');

    // Render
    titleEl.textContent = title;
    imgWrap.innerHTML = img ? `<img src="${img}" alt="${title}"/>` : `<div class="ph">Intet billede</div>`;

    const badges=[
      `<span class="badge">⛽ ${cc || '—'} ${cc!=='—'?'cc':''}</span>`,
      `<span class="badge">⚡ ${hk}</span>`,
      `<span class="badge">⚖️ ${weight}</span>`,
      `<span class="badge">🚀 ${top}</span>`,
      `<span class="badge">🔧 ${torque}</span>`,
      `<span class="badge">🛢️ ${tank}</span>`
    ];
    badgesEl.innerHTML = badges.join('');
    attrEl.textContent = attr;
  }catch(e){
    console.error(e);
    titleEl.textContent = 'Kunne ikke hente data';
    imgWrap.innerHTML = '<div class="ph">Fejl – prøv igen</div>';
    badgesEl.innerHTML = '';
  }
}

btn.addEventListener('click', loadRandom);
window.addEventListener('DOMContentLoaded', loadRandom);
