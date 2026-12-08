/** Region / topic / title read from a kenresearch.com report URL slug (keyword based). */

// ---------- slug -> region / sector / title ----------
const REGIONS = ['asia-pacific', 'middle-east', 'north-america', 'latin-america', 'south-east-asia', 'southeast-asia', 'saudi-arabia', 'south-africa', 'south-korea', 'new-zealand', 'united-states', 'united-kingdom', 'hong-kong', 'sri-lanka', 'costa-rica', 'czech-republic',
  'global', 'europe', 'africa', 'gcc', 'uae', 'ksa', 'uk', 'usa', 'us', 'india', 'china', 'japan', 'indonesia', 'malaysia', 'singapore', 'thailand', 'vietnam', 'philippines', 'australia', 'canada', 'germany', 'france', 'italy', 'spain', 'brazil', 'mexico', 'argentina', 'chile', 'colombia', 'peru', 'egypt', 'nigeria', 'kenya', 'turkey', 'qatar', 'kuwait', 'oman', 'bahrain', 'pakistan', 'bangladesh', 'korea', 'taiwan', 'russia', 'poland', 'netherlands', 'sweden', 'norway', 'denmark', 'finland', 'switzerland', 'belgium', 'ireland', 'israel', 'morocco', 'ghana', 'ethiopia', 'iran', 'iraq', 'jordan', 'lebanon', 'uk'];
// Keywords match the START of a hyphen-separated token of the slug ("auto" would hit "automation",
// so full-word entries end with "$" meaning "whole token").
const kw = (list: string) => new RegExp('(^|-)(' + list.replace(/\$/g, '(?=-|$)') + ')');
const SECTORS: Array<[string, RegExp]> = [
  ['Technology & software', kw('inventory|customer|enterprise|camera|video|graphics|computer|memory|hardware|reality|virtual|atm|pay$|security|mobile|online|cctv|printer|display|led-display|storage|server|api$|crm|erp|chatbot|machine-learning|speech|voice|software|saas|cloud|artificial|ai$|cyber|data|iot|telecom|5g|semiconductor|blockchain|digital|technolog|hr-tech|edtech|analytics|robot|automation|it$|computing|metaverse|ar$|vr$|ict|internet|wireless|network|sensor|electronic|drone|satellite')],
  ['Healthcare & pharma', kw('blood|insulin|immunoassay|gene|hyaluronic|dermal|wound|opioid|aesthetic|poc$|fillers|treatment-of|oncolog|stem-cell|pain|ultrasound|catheter|syringe|prosthe|hearing|contact-lens|medical|elderly|hair-transplant|botulinum|dialysis|health|medic|pharma|hospital|diagnos|drug|clinical|dental|biotech|therap|surgical|patient|cancer|vaccine|sepsis|wellness|genom|ophthal|orthop|cardio|diabet|telemedicine|life-science|biolog|laborator|implant|cosmeceutical|nutraceutical|veterinary|animal-health|mri|imaging|ivd')],
  ['Food & beverage', kw('fruit|vegetable|protein|mushroom|milk|drink|powder-milk|egg|bread|noodle|pasta|cheese|honey|salt|nut$|nuts|plant-based|vegan|pet-food|food|beverage|chocolate|dairy|bakery|snack|coffee|tea$|beer|wine|juice|meat|seafood|rice|grocery|confection|water|spirits|edible|nutrition|supplement|organic|sugar|flour|cereal|restaurant|catering|frozen|beverages|alcohol|vodka|whisk|brew|packaged|ingredient|flavou?r|sweetener|infant|bottled|dessert|ice-cream|spice|palm-oil|olive-oil|cooking-oil')],
  ['Automotive & mobility', kw('car-|cold-chain|rental|forklift|taxi|ride-hailing|parking|motorbike|bicycle|e-mobility|spare-parts|auto-parts|lubricants-auto|car$|cars$|automotive|automobile|autonomous|vehicle|ev$|ev-|electric-vehicle|motorcycle|two-wheeler|truck|tyre|tire|aviation|airline|airport|aircraft|aerospace|shipping|logistics|freight|railway|rail$|mobility|fleet|ride|marine|vessel|port$|ports$|cargo|warehous|courier|last-mile|supply-chain|e-bike|scooter|bus$|transport')],
  ['Financial services', kw('bank|insurance|insurtech|fintech|payment|lending|loan|finance|financ|wealth|credit|mortgage|invest|crypto|bnpl|remittance|asset-management|trading|neobank|pension|leasing|microfinance|fund')],
  ['Energy & utilities', kw('electric|diesel|turboexpander|generator|substation|cable|wire$|insulator|energy|solar|wind|oil|gas$|power|battery|batteries|hydrogen|nuclear|renewable|utilit|coal|fuel|petroleum|lithium|grid|charging|biofuel|biomass|geothermal|turbine|lng|pipeline|transformer|electricity|carbon|smart-meter|water-treatment|wastewater')],
  ['Consumer & retail', kw('golf|care-products|razor|candle|stationery|bicycle-sports|camping|yoga|sunglass|umbrella|leather|apparel|fashion|footwear|cosmetic|beauty|personal-care|retail|commerce|toy|furniture|luxury|jewel|sportswear|pet$|pets|household|appliance|consumer|fitness|athletic|baby|grooming|fragrance|perfume|skincare|haircare|hair|mattress|home-|garment|watch|eyewear|bag|lingerie|diaper|gift|e-commerce|marketplace|shopping|d2c|loyalty')],
  ['Real estate & construction', kw('concrete|insulation|fire|led$|lift|crane|scaffold|plywood|tiles|sanitary|door|window|glazing|asphalt|bitumen|real-estate|construction|building|cement|housing|property|infrastructure|steel|interior|hvac|flooring|elevator|paint|prefab|brick|roofing|facade|lighting|smart-home|co-working|coworking|warehouse|data-center|residential|commercial-real')],
  ['Industrial & chemicals', kw('acid|waste|recycl|pvc|pipe|pipes|membrane|cables|iron|box|printing|print|nitrogen|oxygen|solvent|dye|pigment|silicon|graphite|additive|catalyst|surfactant|chemical|industrial|machinery|packaging|plastic|paper|textile|mining|metal|equipment|pump|valve|adhesive|coating|manufactur|3d-print|bearing|tool|glass|rubber|polymer|aluminium|aluminum|copper|fastener|welding|filtration|lubricant|container|label|fibre|fiber|resin|composite|ceramic|abrasive|compressor|gear|motor')],
  ['Agriculture', kw('agri|farm|crop|fertili|seed|livestock|fish|poultry|forestry|irrigation|aquaculture|pesticide|tractor|greenhouse|horticulture|dairy-farm|feed')],
  ['Travel, education & media', kw('travel|tourism|hotel|hospitality|education|school|training|gaming|game|media|entertainment|streaming|sport|event|film|music|publishing|learning|e-learning|tutor|university|skill|recruit|staffing|advertis|marketing|outsourc|consulting|translation|cinema|theme-park|resort|cruise|wedding|ott|podcast|content|esport')],
];
const STOP = new Set(['market', 'markets', 'global', 'industry', 'report', 'reports', 'size', 'share', 'and', 'of', 'the', 'in', 'for', 'to', 'a', 'on', 'by', 'forecast', 'analysis', 'growth', 'outlook', 'trends', 'industry-reports']);
export interface Slug { slug: string; region: string; sector: string; topic: string[]; title: string }
const slugCache = new Map<string, Slug>();
export function slugInfo(n: string): Slug {
  const hit = slugCache.get(n); if (hit) return hit;
  const raw = n.split('/').filter(Boolean).pop() ?? '';
  const slug = raw.toLowerCase();
  let region = 'Not stated';
  let rest = slug;
  for (const r of REGIONS) { if (slug === r || slug.startsWith(r + '-')) { region = r.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()); rest = slug.slice(r.length + 1); break; } }
  if (['Uae', 'Ksa', 'Uk', 'Usa', 'Us', 'Gcc'].includes(region)) region = region.toUpperCase();
  const sector = SECTORS.find(([, re]) => re.test(rest))?.[0] ?? 'Other';
  const topic = rest.split('-').filter(t => t && !STOP.has(t) && !/^\d+$/.test(t));
  const ACR = new Set(['us', 'uk', 'usa', 'uae', 'ksa', 'gcc', 'ai', 'iot', 'ev', 'hr', 'it', 'cpg', 'b2b', 'b2c', 'apac', 'mena', 'saas', 'erp', 'crm', 'atm', 'led', 'pvc', 'cctv', 'gps', 'rfid', 'api', 'ict', 'vr', 'ar', 'ott', 'bnpl', 'lng', 'hvac', 'mri', 'ivd', 'poc', 'ems', 'pos', 'nfc', '3d', '5g']);
  const SMALL = new Set(['and', 'of', 'in', 'the', 'for', 'to', 'on', 'by', 'with']);
  const title = slug.split('-').filter(Boolean).map((w, i) => ACR.has(w) ? w.toUpperCase() : (i > 0 && SMALL.has(w)) ? w : w[0]!.toUpperCase() + w.slice(1)).join(' ');
  const out = { slug, region, sector, topic, title };
  slugCache.set(n, out); return out;
}
