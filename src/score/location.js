// ---------- Location: how far a job is from home, and how much that lowers its priority.
// Home is in the north (Haifa). Up to NEAR_KM the job counts in full; from there the factor falls
// in a straight line to FAR_FACTOR at FAR_KM; past FAR_KM (the south) the job is not relevant.
// Remote work counts in full; hybrid work is halfway between its distance factor and 1.
// The match score itself is not changed: location only orders and filters suggestions.
const HOME = { name: 'Haifa', lat: 32.794, lon: 34.989 };
const NEAR_KM = 35;
const FAR_KM = 110; // keeps Rehovot and Yavne (105 km), leaves out Ashdod (114), Jerusalem (115) and everything south
const FAR_FACTOR = 0.6;
const UNKNOWN_FACTOR = 0.8;

// Approximate centers of the cities where Israeli tech jobs are; names in English and Hebrew
const CITIES = [
  [['haifa', 'חיפה', 'matam', 'מת"ם'], 32.794, 34.989], [['yokneam', 'yoqneam', 'yokne\'am', 'יקנעם'], 32.659, 35.106],
  [['nesher', 'נשר'], 32.766, 35.044], [['kiryat ata', 'קרית אתא'], 32.809, 35.106], [['kiryat bialik', 'קרית ביאליק'], 32.828, 35.086],
  [['kiryat motzkin', 'קרית מוצקין'], 32.837, 35.078], [['tirat carmel', 'טירת כרמל'], 32.761, 34.972], [['nazareth', 'נצרת'], 32.702, 35.297],
  [['nof hagalil', 'נוף הגליל', 'nazareth illit'], 32.709, 35.327], [['migdal haemek', 'מגדל העמק'], 32.676, 35.241],
  [['afula', 'עפולה'], 32.608, 35.289], [['karmiel', 'כרמיאל'], 32.919, 35.296], [['acre', 'akko', 'עכו'], 32.928, 35.082],
  [['nahariya', 'נהריה'], 33.006, 35.094], [['tefen', 'תפן'], 32.98, 35.27], [['misgav', 'משגב'], 32.86, 35.25],
  [['tiberias', 'טבריה'], 32.795, 35.531], [['safed', 'tsfat', 'צפת'], 32.965, 35.496], [['kiryat shmona', 'קרית שמונה'], 33.207, 35.571],
  [['zichron yaakov', 'zikhron', 'זכרון יעקב'], 32.571, 34.953], [['caesarea', 'קיסריה'], 32.519, 34.904], [['or akiva', 'אור עקיבא'], 32.508, 34.919],
  [['hadera', 'חדרה'], 32.434, 34.919], [['pardes hanna', 'פרדס חנה'], 32.473, 34.972], [['netanya', 'נתניה'], 32.332, 34.86],
  [['kfar saba', 'כפר סבא'], 32.175, 34.907], [['raanana', 'ra\'anana', 'רעננה'], 32.184, 34.871], [['hod hasharon', 'הוד השרון'], 32.15, 34.892],
  [['herzliya', 'herzliyya', 'הרצליה'], 32.166, 34.844], [['ramat hasharon', 'רמת השרון'], 32.146, 34.84], [['rosh haayin', 'rosh ha\'ayin', 'ראש העין'], 32.096, 34.957],
  [['petah tikva', 'petach tikva', 'petah tiqva', 'פתח תקווה', 'פתח תקוה'], 32.087, 34.887], [['bnei brak', 'בני ברק'], 32.081, 34.833],
  [['ramat gan', 'רמת גן'], 32.068, 34.824], [['givatayim', 'גבעתיים'], 32.072, 34.811], [['tel aviv', 'tel-aviv', 'tlv', 'jaffa', 'yafo', 'תל אביב', 'יפו'], 32.085, 34.782],
  [['holon', 'חולון'], 32.016, 34.779], [['bat yam', 'בת ים'], 32.023, 34.751], [['or yehuda', 'אור יהודה'], 32.029, 34.856],
  [['airport city', 'איירפורט סיטי'], 32.005, 34.874], [['yehud', 'יהוד'], 32.033, 34.888], [['lod', 'לוד'], 31.951, 34.895],
  [['ramla', 'רמלה'], 31.929, 34.866], [['modiin', 'modi\'in', 'מודיעין'], 31.899, 35.008], [['rishon lezion', 'rishon le', 'ראשון לציון'], 31.964, 34.804],
  [['ness ziona', 'nes ziona', 'נס ציונה'], 31.93, 34.799], [['rehovot', 'רחובות'], 31.894, 34.811], [['yavne', 'יבנה'], 31.878, 34.739],
  [['jerusalem', 'ירושלים'], 31.778, 35.218], [['beit shemesh', 'בית שמש'], 31.747, 34.989], [['ashdod', 'אשדוד'], 31.804, 34.655],
  [['kiryat gat', 'קרית גת'], 31.61, 34.764], [['ashkelon', 'אשקלון'], 31.669, 34.574], [['sderot', 'שדרות'], 31.525, 34.596],
  [['beer sheva', 'beersheba', 'be\'er sheva', 'beer-sheva', 'באר שבע'], 31.252, 34.791], [['dimona', 'דימונה'], 31.069, 35.033],
  [['eilat', 'אילת'], 29.558, 34.952],
];
const REGION_KM = [[/north|צפון|galil|גליל/i, 45], [/sharon|שרון/i, 70], [/center|central|מרכז|gush dan|גוש דן/i, 90], [/south|דרום|negev|נגב/i, 190]];

function kmBetween(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// location: the posting's words for where the job is; workMode: On-site / Hybrid / Remote / Unknown.
// Returns { km, city, factor, relevant, note }; km is null when the place is unknown.
function locationFit(location, workMode) {
  const text = String(location || '').toLowerCase();
  // A whole name, not part of a longer word ("lod" is not in "melody")
  const has = (n) => {
    const esc = n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-zא-ת])${esc}($|[^a-zא-ת])`).test(text);
  };
  let best = null;
  for (const [names, lat, lon] of CITIES) {
    if (names.some(has)) {
      const km = kmBetween(HOME, { lat, lon });
      // A posting that names several places: the nearest one counts
      if (!best || km < best.km) best = { km, city: names[0] };
    }
  }
  if (!best) for (const [re, km] of REGION_KM) if (re.test(text)) { best = { km, city: text.match(re)[0] }; break; }
  const remote = workMode === 'Remote' || /remote|מרחוק/i.test(text);
  if (remote) return { km: best ? Math.round(best.km) : null, city: best?.city || 'remote', factor: 1, relevant: true, note: 'remote' };
  if (!best) return { km: null, city: '', factor: UNKNOWN_FACTOR, relevant: true, note: 'location not stated' };
  const km = Math.round(best.km);
  if (km > FAR_KM) return { km, city: best.city, factor: 0, relevant: false, note: `${km} km from ${HOME.name}: too far` };
  let factor = km <= NEAR_KM ? 1 : 1 - ((km - NEAR_KM) / (FAR_KM - NEAR_KM)) * (1 - FAR_FACTOR);
  if (workMode === 'Hybrid') factor += (1 - factor) / 2;
  factor = Math.round(factor * 100) / 100;
  return { km, city: best.city, factor, relevant: true, note: `${km} km from ${HOME.name}${workMode === 'Hybrid' ? ', hybrid' : ''}` };
}
// ---------- end of location
